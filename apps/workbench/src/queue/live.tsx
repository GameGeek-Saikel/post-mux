import { SpecialCopy } from "../platforms/special.tsx";
import { ArrowRight, Copy, MousePointerClick, ShieldCheck } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Dialog } from "../dialog.tsx";
import { current, type Workspace } from "../model.ts";
import { destinationLabel, platformName } from "../platforms/destination.ts";
import { Logo } from "../platforms/logo.tsx";
import { compose, destinations, publishing, restrictedUrls } from "../platforms/state.ts";
import { reviewTarget } from "../platforms/issues.tsx";
import { WindowsFillDialog } from "../platforms/windows-fill.tsx";
import { scope } from "./details.tsx";
import type { Plan, Proposal } from "./jobs.ts";

export function prepareTarget(ws: Workspace, row: ReturnType<typeof destinations>[number], plan: Plan) {
  const { target, profile } = row;
  const { project, release } = current(ws);
  const composed = compose(release, profile, target, restrictedUrls(ws));
  const { frame, post, selectedAssets: assets } = composed;
  const review = reviewTarget(profile, target, composed);
  const issues = plan.route === "assist" ? [...review.errors] : [...post.problems];
  if (plan.route === "assist" && !review.entry && !issues.length) issues.push("请先设置平台发帖入口。");
  const proposal: Proposal = {
    snapshot: {
      projectId: ws.projectId, projectName: project.name, releaseId: ws.releaseId,
      kind: release.kind, platformId: profile.id, targetId: target.id,
      frame, assets, profile: JSON.stringify(profile), connection: null,
    },
    plan, issues, warning: composed.status === "published" ? "该稿件已标记发布，请核对是否重复。" : "",
  };
  const lab = publishing(ws).connections.some(c => c.platformId === profile.id && c.lab);
  const url = !lab && profile.id !== "qq-group" && !review.invalid ? review.entry ?? "" : "";
  return { proposal, profile, target, post, assets, url };
}

type Item = ReturnType<typeof prepareTarget>;
export type Batch = { source: Workspace; items: Item[] };
const name = (item: Item) => platformName(item.profile.id, item.profile.name);

export function LiveBatch({ batch, close, done, notify }: {
  batch: Batch;
  close: () => void;
  done: (id: string, result: string) => void;
  notify: (text: string) => void;
}) {
  const { items } = batch;
  const active = useRef(true);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [index, setIndex] = useState(-1);
  const [copyState, setCopyState] = useState<"ready" | "busy" | "copied" | "fallback">("ready");
  const item = items[index];
  const last = index === items.length - 1;
  function next(result: string) {
    done(item!.target.id, result);
    if (last) {
      close();
      notify("本批次已处理完毕。请到各平台核对，尚未发布或发送。");
    } else {
      setCopyState("ready");
      setIndex(index + 1);
    }
  }
  if (!item) {
    const assist = items.filter(entry => entry.proposal.plan.route === "assist").length;
    const manual = items.length - assist;
    const snapshot = items[0]!.proposal.snapshot;
    return (
      <Dialog title="核对批次" close={close}>
        <div className="q-batch-summary">
          <strong>{snapshot.projectName} · {snapshot.frame.version}</strong>
          <span>{items.length} 个目标</span>
          {assist > 0 && <span><MousePointerClick />{manual ? "UIA " + assist : "全部使用 UIA"}</span>}
          {manual > 0 && <span><Copy />{assist ? "手动复制 " + manual : "全部手动复制"}</span>}
        </div>
        <ol className="q-live-list" aria-label="执行顺序" tabIndex={0}>
          {items.map((entry, i) => {
            const { account, destination, audience } = entry.target;
            const detail = [account, destination].filter(Boolean).join(" · ");
            const uia = entry.proposal.plan.route === "assist";
            return (
              <li key={entry.target.id}>
                <span className="q-order" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <Logo id={entry.profile.id} />
                <div className="q-batch-name">
                  <b>{name(entry)}</b>
                  {detail && <small>{detail}</small>}
                </div>
                <span className="q-batch-scope" data-private={audience === "restricted"}>
                  {scope(entry.proposal.snapshot.frame)}
                </span>
                {assist > 0 && manual > 0 && (
                  <span className="q-batch-method" data-uia={uia}>
                    {uia ? <><MousePointerClick />UIA</> : <><Copy />手动复制</>}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <div className="q-batch-note">
          <ShieldCheck />
          <span>{assist > 0 ? "UIA 会逐站打开网页，确认后填写。平台可能自动保存草稿。" : "按顺序逐项复制，有网页入口时可同时打开。请粘贴后再继续。"}不会发布或发送。</span>
        </div>
        <footer>
          <button className="secondary" onClick={close}>取消</button>
          <button className="primary" onClick={() => setIndex(0)}>逐项确认<ArrowRight /></button>
        </footer>
      </Dialog>
    );
  }
  const progress = (index + 1) + " / " + items.length;
  if (item.proposal.plan.route === "assist") return (
    <WindowsFillDialog key={item.target.id} {...item} close={close} notify={notify}
      queue={{ progress, last, filled: () => next("已填写") }} />
  );
  const text = ["bilibili", "heybox", "afdian"].includes(item.profile.id)
    ? item.post.parts.filter(p => p.field !== "tags").map(p => p.output.text).filter(t => t.trim()).join("\n\n")
    : item.proposal.snapshot.frame.combined;
  const url = item.url;
  const noPage = item.profile.id === "qq-group" ? "请手动打开 QQ 群。" :
    item.profile.id === "discord" ? "未设置有效的频道链接，请手动打开 Discord 频道。" :
      "没有可用的网页入口，请手动打开目标。";
  async function copyText() {
    setCopyState("busy");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopyState("fallback");
      return;
    }
    setCopyState("copied");
    if (active.current && url) window.open(url, "_blank", "noopener,noreferrer");
  }
  return (
    <Dialog title={"手动复制 · " + progress} close={close}>
      <strong>{name(item)} · {scope(item.proposal.snapshot.frame)}</strong>
      {(item.target.account || item.target.destination) && (
        <div className="q-copy-target">
          {item.target.account && <p>账号 · {item.target.account}</p>}
          {item.target.destination && <p>{destinationLabel(item.profile.id)} · {item.target.destination}</p>}
        </div>
      )}
      {url ? (
        <div className="q-copy-entry">
          <span>{url}</span>
          {copyState !== "ready" && copyState !== "busy" && (
            <a href={url} target="_blank" rel="noopener noreferrer">手动打开网页</a>
          )}
        </div>
      ) : <p>{noPage}</p>}
      <textarea aria-label="待复制整稿" readOnly value={text} rows={6} onFocus={e => e.target.select()} />
      <SpecialCopy post={item.post} notify={notify} />
      {!!item.assets.length && <p>请手动添加文件 · {item.assets.map(a => a.name).join("、")}</p>}
      <p role="status">{copyState === "fallback" ? "请选中上方整稿手动复制。" :
        copyState === "copied" ? "已复制，请粘贴后再继续。" :
        url ? "复制成功后会在新标签页打开目标，请手动粘贴。" : "请粘贴后再继续，下一项可能覆盖剪贴板。"}</p>
      <footer>
        <button className="secondary" onClick={close}>停止</button>
        {copyState === "ready" || copyState === "busy"
          ? <button className="primary" disabled={copyState === "busy"} onClick={copyText}>{url ? "复制并打开" : "复制整稿"}</button>
          : <button className="primary" onClick={() => next("已复制")}>{last ? "已粘贴，完成" : "已粘贴，下一项"}</button>}
      </footer>
    </Dialog>
  );
}
