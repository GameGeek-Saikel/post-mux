import { CircleX, TriangleAlert } from "lucide-react";
import { editorFor } from "@post-mux/platforms/src/editors/index.ts";
import type { PlatformProfile } from "@post-mux/platforms/src/render.ts";
import { mediaError } from "@post-mux/platforms/src/media.ts";
import type { compose, Destination } from "./state.ts";
import { composeUrl } from "./destination.ts";
import { offerMedia } from "./windows-fill.tsx";

export function reviewTarget(profile: PlatformProfile, target: Destination, composed: ReturnType<typeof compose>) {
  const { post, selectedAssets } = composed;
  const spec = editorFor(profile.id);
  const main = post.parts.find(p => p.field === "body" || p.field === "message")!.output;
  const count = spec.count?.(post.format === "rich" ? main.plain : main.text);
  const fileError = offerMedia(profile.id)
    ? mediaError(profile.id, selectedAssets.map(asset => asset.src), post.format)
    : "";
  const errors = [...post.problems];
  if (fileError) errors.push(fileError);
  const warnings: { text: string; line?: number }[] = main.changes.map(({ line, message }) => ({
    text: "第 " + line + " 行 · " + message, line,
  }));
  if (count?.warning) {
    if (profile.id === "discord" || profile.id === "x") errors.push(count.warning);
    else warnings.unshift({ text: count.warning });
  }
  if (spec.titleMaxLength && post.title.length > spec.titleMaxLength)
    errors.push("标题超过 " + spec.titleMaxLength + " 字，请缩短。");
  const entry = composeUrl(profile, target.destination);
  const invalid = !!entry && new URL(entry).hostname.replace(/\.$/, "").endsWith(".invalid");
  const setupError = invalid ? "示例域名不可打开，请先编辑发帖入口。"
    : profile.id === "discord" && !entry ? "辅助填写前，请在账号与目的地中设置 Discord 文字频道链接。" : "";
  const blockFill = errors.length > 0 || !!setupError;
  if (setupError) errors.push(setupError);
  const severity = errors.length ? "error" : warnings.length ? "warning" : undefined;
  const summary = [
    errors.length ? errors.length + " 项错误" : "",
    warnings.length ? warnings.length + " 项警告" : "",
  ].filter(Boolean).join(" · ");
  const tip = [summary, errors[0], warnings[0]?.text].filter(Boolean).join("\n");
  return { errors, warnings, severity, tip, entry, invalid, fileError, blockFill };
}

export function IssueSummary({ review, locate }: { review: ReturnType<typeof reviewTarget>; locate: (line: number) => void }) {
  const { errors, warnings, severity } = review;
  if (!severity) return null;
  const lines = [...errors.map(text => ({ text, line: undefined })), ...warnings];
  const action = (line?: number) => line !== undefined && (
    <button type="button" aria-label={"定位到第 " + line + " 行"} onClick={() => locate(line)}>
      定位
    </button>
  );
  const labels = <>
    {errors.length > 0 && <strong className="pm-error-label"><CircleX />错误 {errors.length}</strong>}
    {warnings.length > 0 && <strong className="pm-warning-label"><TriangleAlert />警告 {warnings.length}</strong>}
  </>;
  return (
    <div className="pm-review" data-level={severity}>
      {lines.length === 1 ? (
        <div className="pm-review-line" role={errors.length ? "alert" : undefined}>
          {labels}<span>{lines[0]!.text}</span>{action(lines[0]!.line)}
        </div>
      ) : (
        <details>
          <summary className="pm-review-line">{labels}<span>{lines[0]!.text}</span></summary>
          <ul>
            {lines.map(({ text, line }, i) => (
              <li key={i} className={i < errors.length ? "pm-error-label" : "pm-warning-label"}>
                {i < errors.length ? <CircleX aria-label="错误" /> : <TriangleAlert aria-label="警告" />}
                <span>{text}</span>{action(line)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
