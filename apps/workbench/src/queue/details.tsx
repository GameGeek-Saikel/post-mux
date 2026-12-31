import { AssetPreview } from "../asset-preview.tsx";
import { useRef, useState } from "react";
import { safeLink } from "@post-mux/platforms/src/render.ts";
import { Dialog } from "../dialog.tsx";
import { Logo } from "../platforms/logo.tsx";
import { platformName } from "../platforms/destination.ts";
import {
  adapter,
  routes,
  scenarioName,
  states,
  web,
  type Job,
  type Frozen,
  type Proposal,
  type Plan,
} from "./jobs.ts";
import type { Controller } from "./controller.ts";

export type Modal =
  | { type: "authorize"; items: Proposal[]; hold: boolean }
  | { type: "retry" | "manual" | "receipt" | "copy"; job: Job };

export const stamp = (at: number) => new Date(at).toLocaleString("zh-CN", { hour12: false });
export const scope = (f: Frozen["frame"]) =>
  (f.locale === "zh" ? "中文" : "EN") + " · " + (f.audience === "public" ? "公开" : "仅成员");
export const identity = (f: Frozen["frame"]) =>
  (f.account || "本地作者") + " / " + (f.destination || "模拟板块");

function Snapshot({ snapshot: s, plan, expand = false }: { snapshot: Frozen; plan: Plan; expand?: boolean }) {
  const f = s.frame;
  return (
    <div className="q-snapshot">
      <div className="q-flex">
        <Logo id={s.platformId} />
        <strong>{platformName(s.platformId, f.name)}</strong>
        <span>{identity(f)}</span>
        <span className="push">{scope(f)}</span>
      </div>
      <small>
        {s.projectName} · {f.version} · {s.kind}　{routes[plan.route]} / {scenarioName(plan)}　{adapter(plan)}
        {web(plan) && (s.connection ? " · 映射 v" + s.connection.revision : " · 自动识别")}
      </small>
      <details open={expand}>
        <summary>
          {f.title || "展开稿件"}　·　{f.assets.length} 个素材
        </summary>
        <pre>{web(plan) ? [f.title, f.body, f.tags].filter(Boolean).join("\n\n") : f.combined}</pre>
        {web(plan) && <small>模拟表单按字段填写。含分类控件时默认选择「项目更新」。</small>}
        {f.releaseUrl && <small>稿件链接　{f.releaseUrl}</small>}
        <div className="q-files">
          {s.assets.map((a, i) => (
            <figure key={a.id}>
              <AssetPreview asset={a} />
              <figcaption>
                {i + 1} · {a.name}
              </figcaption>
            </figure>
          ))}
        </div>
      </details>
    </div>
  );
}

export function QueueDialog({
  modal,
  controller,
  close,
  done,
}: {
  modal: Modal;
  controller: Controller;
  close: () => void;
  done: () => void;
}) {
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const latch = useRef(false);
  async function act(op: () => Promise<void>) {
    if (latch.current) return;
    latch.current = true;
    setBusy(true);
    setError("");
    try {
      await op();
      done();
    } catch (e) {
      setError(e instanceof Error ? e.message : "未能保存，请重试。");
      latch.current = false;
      setBusy(false);
      setAccepted(false);
    }
  }
  const dismiss = () => {
    if (!latch.current) close();
  };
  const issue = error && (
    <p className="q-error" role="alert">
      {error}
    </p>
  );
  if (modal.type === "copy")
    return (
      <Dialog title="手动复制整稿" close={close}>
        <p>剪贴板不可用，请选中并复制稿件。</p>
        <textarea
          rows={12}
          readOnly
          value={modal.job.snapshot.frame.combined}
          onFocus={(e) => e.target.select()}
        />
      </Dialog>
    );
  if (modal.type === "receipt") {
    const j = controller.get().jobs.find((j) => j.id === modal.job.id) ?? modal.job;
    return (
      <Dialog title="任务回执 · 仅本机模拟" wide close={close}>
        <div className="q-record">
          <div className="q-flex">
            <b>{states[j.state]}</b>
            <span>{stamp(j.updated)}</span>
            <span className="push">第 {j.attempt} 次执行</span>
          </div>
          <dl>
            <dt>任务 ID</dt>
            <dd>{j.id}</dd>
            <dt>批次 ID</dt>
            <dd>{j.batchId}</dd>
            <dt>目标</dt>
            <dd>
              {j.snapshot.targetId} · {j.adapter}
            </dd>
            {j.snapshot.connection && (
              <>
                <dt>映射</dt>
                <dd>
                  {j.snapshot.connection.mapKey} · v{j.snapshot.connection.revision}
                </dd>
              </>
            )}
            <dt>结果凭据</dt>
            <dd>{j.receipt || "暂无发布凭据"}</dd>
          </dl>
          <ol>
            {j.events.map((e, i) => (
              <li key={i}>
                <time>{stamp(e.at)}</time>
                <b>{states[e.state]}</b>
                {e.message}
                {e.receipt && e.receipt !== j.receipt && "　" + e.receipt}
              </li>
            ))}
          </ol>
          <Snapshot snapshot={j.snapshot} plan={j.plan} expand />
        </div>
      </Dialog>
    );
  }
  if (modal.type === "manual") {
    const j = modal.job,
      requireLink = j.state !== "awaiting-confirmation";
    return (
      <Dialog title="核对手动结果" close={dismiss}>
        <p>
          确认「{platformName(j.snapshot.platformId, j.snapshot.frame.name)}」的模拟发布已完成。
          该记录仅保存在本地队列。
        </p>
        <label>
          已核对的发布链接{requireLink ? "（必填）" : "（可选）"}
          <input
            type="url"
            placeholder="https://example.org/post/123"
            value={link}
            maxLength={2048}
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        {issue}
        <footer>
          <button className="secondary" onClick={dismiss}>
            取消
          </button>
          <button
            className="primary"
            disabled={busy || (requireLink && !link.trim())}
            onClick={() =>
              void act(() => controller.resolve(j.id, "published", link.trim() ? safeLink(link) : ""))
            }
          >
            确认已发布
          </button>
        </footer>
      </Dialog>
    );
  }
  const retry = modal.type === "retry" ? modal.job : null;
  const items: Proposal[] =
    modal.type === "authorize"
      ? modal.items
      : [
          {
            snapshot: modal.job.snapshot,
            plan: { route: "hook", scenario: "success" },
            issues: [],
            warning: "模拟拒绝原因已修正。沿用原任务 ID 和稿件，仅重试此目标。",
          },
        ];
  const hold = controller.get().paused || (modal.type === "authorize" && modal.hold);
  const submits = items.filter((p) => p.plan.route === "auto" || p.plan.route === "hook").length;
  return (
    <Dialog title={retry ? "重新授权此目标" : "核对批次 · " + items.length + " 个目标"} wide close={dismiss}>
      <div className="q-checklist">
        {items.map((item) => (
          <div key={item.snapshot.targetId}>
            <Snapshot {...item} />
            {item.warning && <p className="q-warn">{item.warning}</p>}
            {item.issues.map((msg) => (
              <p className="q-error" key={msg}>
                {msg}
              </p>
            ))}
          </div>
        ))}
      </div>
      <p className="q-explain">
        仅本机模拟。授权后将保存平台稿和原图快照。
        {submits ? submits + " 个目标会自动提交到模拟表单或接口。" : "本次无自动提交。"}
        辅助填写停在提交前。{hold ? "任务暂存，点击「继续运行」后执行。" : ""}
      </p>
      <label className="q-consent">
        <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
        我已核对账号、目的地、受众、稿件和附件，仅授权本次列出的操作。
      </label>
      {issue}
      <footer>
        <button className="secondary" disabled={busy} onClick={dismiss}>
          返回
        </button>
        <button
          className="primary"
          disabled={!accepted || busy || items.some((p) => p.issues.length > 0)}
          onClick={() =>
            void act(() => (retry ? controller.retry(retry.id) : controller.authorize(items, hold)))
          }
        >
          {retry ? "授权重试" : hold ? "确认并暂存" : "确认并运行"}
        </button>
      </footer>
    </Dialog>
  );
}
