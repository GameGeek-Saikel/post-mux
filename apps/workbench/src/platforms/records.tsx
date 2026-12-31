import { useState } from "react";
import { ExternalLink, CheckCircle2, History } from "lucide-react";
import { safeLink } from "@post-mux/platforms/src/render.ts";
import { destinationError, destinationHint, destinationLabel, destinationTitle, platformName } from "./destination.ts";
import { Dialog } from "../dialog.tsx";
import { type Destination, type Entry } from "./state.ts";
export const states = { pending: "待处理", published: "已发布", skipped: "已跳过" };

export function TargetDialog({
  mode,
  all,
  target,
  close,
  save,
}: {
  mode: "edit" | "new";
  all: Destination[];
  target: Destination;
  close: () => void;
  save: (t: Destination) => void;
}) {
  const custom = target.platformId.startsWith("local.");
  const [account, setAccount] = useState(mode === "new" ? "" : target.account);
  const [dest, setDest] = useState(mode === "new" ? "" : target.destination);
  const [error, setError] = useState("");
  function fieldState(value: string, original: string) {
    const changed = value.trim() !== (mode === "new" ? "" : original);
    return (
      <small className="pm-field-state" data-changed={changed}>
        {changed ? (value.trim() ? "未保存" : "待清空") : value.trim() ? "已填写" : "未填写"}
      </small>
    );
  }
  return (
    <Dialog title={mode === "new" ? (custom ? "新增目的地" : "新增" + destinationTitle(target.platformId)) : destinationTitle(target.platformId)} close={close}>
      <form className="pm-target-form"
        onSubmit={(e) => {
          e.preventDefault();
          const a = account.trim(),
            d = dest.trim();
          const invalid = destinationError(target.platformId, d);
          if (invalid) return setError(invalid);
          if (mode === "new" && !a && !d) return setError(custom ? "请填写账号别名或目的地。" : "请填写" + destinationLabel(target.platformId) + "。");
          if (
            all.some(
              (t) =>
                t.platformId === target.platformId &&
                (mode === "new" || t.id !== target.id) &&
                t.account === a &&
                t.destination === d,
            )
          )
            return setError("此账号和目的地已经存在。");
          const next =
            mode === "new"
              ? {
                  ...target,
                  id: "target." + crypto.randomUUID(),
                  variants: [],
                  records: [],
                  audience: "public" as const,
                }
              : target;
          save({ ...next, account: a, destination: d });
        }}
      >
        {custom && <label>
          <span>账号别名（可选）{fieldState(account, target.account)}</span>
          <input
            aria-label="账号别名"
            value={account}
            maxLength={80}
            onChange={(e) => { setError(""); setAccount(e.target.value); }}
            aria-describedby="pm-account-hint"
          />
          <small id="pm-account-hint">使用浏览器当前登录的账号，别名仅作本机备注</small>
        </label>}
        <label>
          <span>{destinationLabel(target.platformId)}{target.platformId === "discord" ? "（UIA 必填）" : "（可选）"}{fieldState(dest, target.destination)}</span>
          <input
            aria-label="目的地"
            value={dest}
            inputMode={
              target.platformId === "qq-group" ? "numeric" : target.platformId === "discord" ? "url" : "text"
            }
            maxLength={120}
            onChange={(e) => { setError(""); setDest(e.target.value); }}
            aria-describedby="pm-destination-hint"
          />
          <small id="pm-destination-hint">{destinationHint(target.platformId)}</small>
        </label>
        <p>
          仅在本次更新中记录，请勿填写密码或密钥。
          {mode === "new" ? "新目标从公开母稿开始。" : "不改变平台上的登录状态。"}
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" className="secondary" onClick={close}>
            取消
          </button>
          <button className="primary">保存目标</button>
        </footer>
      </form>
    </Dialog>
  );
}
export function ConfirmDialog({
  platformId,
  frame,
  save,
  close,
}: {
  platformId: string;
  frame: Entry["frame"];
  save: (url: string) => void;
  close: () => void;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  return (
    <Dialog title="标记已发布" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            save(url.trim() ? safeLink(url) : "");
          } catch (err) {
            setError(err instanceof Error ? err.message : "请核对链接。");
          }
        }}
      >
        <strong>
          {platformName(platformId, frame.name)} · {frame.locale === "zh" ? "中文" : "英文"} ·{" "}
          {frame.audience === "public" ? "公开" : "受限"}
        </strong>
        <p>
          {frame.account || "当前账号"} / {frame.destination || "默认位置"}
        </p>
        <div className="pm-sample pm-short">{frame.combined}</div>
        <p>请确认已在目标平台手动发布。工作台只记录当前稿件和图序，不会发送内容。</p>
        <label>
          帖子链接（可选）
          <input
            aria-label="帖子链接"
            value={url}
            type="url"
            maxLength={2048}
            placeholder="https://"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" className="secondary" onClick={close}>
            取消
          </button>
          <button className="primary">
            <CheckCircle2 />
            确认已发布
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
export function HistoryDialog({
  platformId,
  entries,
  close,
}: {
  platformId: string;
  entries: Entry[];
  close: () => void;
}) {
  return (
    <Dialog title="历史记录" wide close={close}>
      <p>仅显示当前目标、语言和受众的手动记录，按时间倒序排列。</p>
      {entries.length === 0 && (
        <div className="pm-no-log">
          <History />
          尚未记录发布或跳过操作
        </div>
      )}
      {entries.map(({ at, frame: f, link, state }, i) => (
        <details className="pm-record" key={at + "-" + i} open={i === 0}>
          <summary>
            {states[state]} · {new Date(at).toLocaleString("zh-CN")} · {platformName(platformId, f.name)} ·{" "}
            {f.version}
          </summary>
          <p>
            {f.account || "当前账号"} / {f.destination || "默认位置"} · {f.locale === "zh" ? "中文" : "英文"}{" "}
            · {f.audience === "public" ? "公开" : "受限"}
          </p>
          {link && (
            <a className="pm-link" href={link} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              {link}
            </a>
          )}
          <div className="pm-sample">{f.combined || "未填写"}</div>
          <dl>
            {[
              ["标题", f.title],
              ["摘要", f.summary],
              ["正文", f.body],
              ["标签", f.tags],
              ["发布链接", f.releaseUrl],
              ["图序", f.assets.map((a) => a.name).join(" → ")],
            ].map(
              ([name, value]) =>
                !!value && (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
          </dl>
        </details>
      ))}
    </Dialog>
  );
}
