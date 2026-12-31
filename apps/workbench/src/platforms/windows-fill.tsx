import { specialRows } from "@post-mux/platforms/src/special.ts";
import { useEffect, useRef, useState } from "react";
import { CircleAlert, ClipboardCheck, ExternalLink, LoaderCircle, TriangleAlert } from "lucide-react";
import type { PlatformProfile } from "@post-mux/platforms/src/render.ts";
import { Dialog } from "../dialog.tsx";
import { formats } from "./clipboard.tsx";
import { Logo } from "./logo.tsx";
import { platformName } from "./destination.ts";
import type { Destination, compose } from "./state.ts";
import type { Asset } from "../model.ts";
import { mediaKind, placement } from "@post-mux/platforms/src/media.ts";
import { fillPolicies } from "./fill-policy.ts";
import "./windows-fill.css";

const endpoint = "/api/windows-fill";
const localOnly = "请从 Windows 本机服务打开工作台，并确保已安装 Microsoft Edge。";
const checkPartial = "可能已经写入部分内容，请先到平台检查草稿。";

export function offerMedia(id: string) {
  return Object.hasOwn(fillPolicies, id);
}
export function canOfferWindowsFill(id: string) {
  return (
    window.top === window.self &&
    location.protocol === "http:" &&
    ["127.0.0.1", "localhost"].includes(location.hostname) &&
    offerMedia(id)
  );
}

type Props = {
  queue?: { progress: string; last: boolean; filled: () => void };
  assets: Asset[];
  profile: PlatformProfile;
  target: Destination;
  post: ReturnType<typeof compose>["post"];
  url: string;
  close: () => void;
  notify: (message: string) => void;
};

type Phase =
  | { status: "checking" | "running" }
  | { status: "ready"; token: string }
  | { status: "unavailable" | "failed" | "filled"; message: string };

function selection({ profile, target, post, url, assets }: Props) {
  const main = post.parts.find((part) => part.field === "body" || part.field === "message")!;
  const request = {
    platform: profile.id,
    url,
    title: main.field === "message" ? "" : post.title,
    summary: profile.id === "patreon" ? post.summary : "",
    format: post.format,
    body: post.format === "rich" ? main.output.fillSource ?? main.value : main.output.text,
    confirmed: true,
    ...(Object.keys(post.special).length ? { special: post.special } : {}),
  };
  const context = [target.id, target.locale, target.audience, target.account, target.destination];
  return { request, assets, preview: main.output.text, revision: JSON.stringify([context, request]) };
}

export function WindowsFillDialog(props: Props) {
  const { profile, target, close, notify, queue } = props;
  const policy = fillPolicies[profile.id]!;
  const [{ request, assets, preview, revision }] = useState(() => selection(props));
  const [accepted, setAccepted] = useState(false);
  const [phase, setPhase] = useState<Phase>({ status: "checking" });
  const pending = useRef<AbortController | null>(null);
  const stale = selection(props).revision !== revision || assets.length !== props.assets.length ||
    assets.some((a, i) => a.id !== props.assets[i]?.id || a.src !== props.assets[i]?.src || a.name !== props.assets[i]?.name);
  const running = phase.status === "running";
  const blocked = stale
    ? "平台稿或目标已更改，请关闭后重新确认。"
    : phase.status === "unavailable"
      ? phase.message
      : "";
  const complete = phase.status === "filled" || phase.status === "failed";

  // 令牌仅在本次对话框内有效。检查可用性时不传稿件或目标。
  useEffect(() => {
    const check = new AbortController();
    async function load() {
      try {
        const res = await fetch(endpoint, { cache: "no-store", redirect: "error", signal: check.signal });
        const data = await res.json();
        if (check.signal.aborted) return;
        if (res.ok && data.available === true && typeof data.token === "string" && data.token) {
          if (data.protocol !== 3) {
            setPhase({ status: "unavailable", message: "工作台和本机填写服务版本不一致。请重启本机工作台服务并刷新页面。尚未提交稿件或文件。" });
            return;
          }
          setPhase({ status: "ready", token: data.token });
        } else {
          setPhase({ status: "unavailable", message: data.message || localOnly });
        }
      } catch {
        if (!check.signal.aborted) setPhase({ status: "unavailable", message: localOnly });
      }
    }
    void load();
    return () => {
      check.abort();
      pending.current?.abort();
    };
  }, []);

  function dismiss() {
    if (pending.current) {
      pending.current.abort();
      notify("已请求停止。" + checkPartial);
    }
    if (phase.status === "filled" && queue) queue.filled();
    close();
  }

  async function fill() {
    if (phase.status !== "ready" || !accepted || pending.current || stale) return;
    const controller = new AbortController();
    pending.current = controller;
    setPhase({ status: "running" });
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", "X-Post-Mux-Token": phase.token,
          ...(assets.length ? { "X-Post-Mux-Media": "1" } : {}) },
        body: JSON.stringify(assets.length ? { ...request, media: assets.map(({name,src}) => ({name,src})) } : request),
        signal: controller.signal,
      });
      const result = await res.json();
      if (controller.signal.aborted) return;
      if (res.ok && result.ok === true) {
        setPhase({ status: "filled", message: result.message || "已填写，尚未发布。" });
      } else if ([400, 403, 405, 409, 413, 415].includes(res.status)) {
        setPhase({ status: "unavailable", message: (result.message || "请求未通过检查。") + " 本次未启动填写。" });
      } else {
        setPhase({ status: "failed", message: result.message || "未能完成填写。" });
      }
    } catch {
      if (!controller.signal.aborted) setPhase({ status: "failed", message: "未收到本机服务的结果。" });
    } finally {
      pending.current = null;
    }
  }

  return (
    <Dialog title={"Windows 辅助填写" + (queue ? " · " + queue.progress : "")} close={dismiss} focusInput={false}>
      <div className="pm-fill">
        <div className="pm-fill-target">
          <Logo id={profile.id} />
          <div>
            <strong>{platformName(profile.id, profile.name)}</strong> ·{" "}
            {target.locale === "zh" ? "中文" : "English"} ·{" "}
            {target.audience === "public" ? "公开稿" : "受限稿"} · {formats[request.format]}
            <small>{request.url}</small>
            {(target.account || target.destination) && (
              <small>本机备注 · {[target.account, target.destination].filter(Boolean).join(" · ")}</small>
            )}
          </div>
        </div>
        {running ? (
          <p role="status" className="pm-fill-status">
            <LoaderCircle className="spin" />
            正在打开 Edge 并填写，请勿切换窗口或操作键鼠。
          </p>
        ) : complete ? (
          <>
            <p className="pm-fill-status" role={phase.status === "failed" ? "alert" : "status"}>
              {phase.status === "failed" ? <CircleAlert className="error" /> : <ClipboardCheck />}
              {phase.message}
            </p>
            <p>
              {phase.status === "failed"
                ? checkPartial
                : "请在平台核对账号、正文、受众、标签与附件，确认无误后亲自发布。"}
            </p>
          </>
        ) : blocked ? (
          <p role="alert">{blocked}</p>
        ) : (
          <>
            <div className="pm-fill-sample">
              {request.title && <strong className="truncate">{request.title}</strong>}
              {request.summary && <div className="truncate">导语 · {request.summary}</div>}
              <div className="pm-fill-excerpt">{preview}</div>
            </div>
            {request.special && <div className="pm-special-review">
              <strong>将同步到平台</strong>
              {specialRows(request.special).map(({ label, values }) =>
                <div key={label}>{label} · {values.join("、")}</div>)}
            </div>}
            {props.post.settings.flair && <p>请在 Reddit 手选 Flair · {props.post.settings.flair}</p>}
            {!!assets.length && (
              <section className="pm-fill-files">
                <strong>将上传 {assets.length} 个文件</strong>
                <ul>
                  {assets.map(a => (
                    <li key={a.id}>
                      <span>{placement(profile.id, mediaKind(a.src))}</span>
                      {a.name}
                    </li>
                  ))}
                </ul>
                <small>文件会先暂存到系统临时目录，再上传到平台。</small>
              </section>
            )}
            <div className="pm-fill-risk">
              <TriangleAlert />
              <div>
                <strong>{policy.title}</strong>
                <div>{policy.reason}</div>
                <a href={policy.url + "#:~:text=" + encodeURIComponent(policy.fragment)}
                   target="_blank" rel="noopener noreferrer">
                  {policy.clause} <ExternalLink aria-hidden="true" />
                </a>
              </div>
            </div>
            <ul className="pm-fill-notes">
              <li>请核对 Edge 登录账号。平台可能自动保存未发布的稿件{assets.length ? "和文件" : ""}，包括私密内容。</li>
              <li>本机服务会读取网页控件、覆盖剪贴板并粘贴稿件，<strong>不会自动发布或发送</strong>。</li>
              <li>仅支持 Windows 版 Edge（测试中）。在专用窗口新建标签页，填写时请勿切换窗口或操作键鼠。</li>
            </ul>
            <label>
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.currentTarget.checked)}
              />
              我已了解风险，仅授权本次填写
            </label>
          </>
        )}
        <footer>
          {queue && phase.status === "filled" ? (
            <button className="primary" onClick={queue.filled}>{queue.last ? "完成批次" : "下一项"}</button>
          ) : complete || (blocked && !running) ? (
            <button className="primary" onClick={dismiss}>
              知道了
            </button>
          ) : (
            <>
              <button className="secondary" onClick={dismiss}>
                {running ? "停止填写" : "取消"}
              </button>
              {!running && (
                <button className="primary" disabled={!accepted || phase.status !== "ready"} onClick={fill}>
                  {phase.status === "checking" ? "正在检查…" : "打开并填写"}
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
