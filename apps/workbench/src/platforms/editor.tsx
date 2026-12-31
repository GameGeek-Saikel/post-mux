import { AssetPreview } from "../asset-preview.tsx";
import { type ReactNode, type Ref, useImperativeHandle, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ChartNoAxesColumn,
  ExternalLink,
  Eye,
  History,
  Images,
  Info,
  Link2,
  Monitor,
  PenLine,
  RotateCcw,
  ScanLine,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { editorFor, type Preferences } from "@post-mux/platforms/src/editors/index.ts";
import type { Field, Format } from "@post-mux/platforms/src/editors/types.ts";
import { renderPost, type PlatformProfile } from "@post-mux/platforms/src/render.ts";
import type { Asset, Draft } from "../model.ts";
import { variant, type Destination } from "./state.ts";
import { CustomFields } from "./custom-fields.tsx";
import { CopySteps, formats, names } from "./clipboard.tsx";
import { FieldInput } from "./field-input.tsx";
import { PasteTrial, Rendered } from "./paste.tsx";
import "./editor.css";

type Props = {
  settings: ReactNode;
  ref: Ref<{ reveal(line: number): void }>;
  profile: PlatformProfile;
  target: Destination;
  post: ReturnType<typeof renderPost>;
  draft: Draft;
  assets: Asset[];
  version: string;
  mapped: string[];
  changed: boolean;
  change: (field: Field, value?: string) => void;
  layout: (value: Preferences) => void;
};

export function PlatformEditor({
  settings,
  ref,
  profile,
  target,
  post,
  draft,
  assets,
  version,
  mapped,
  changed,
  change,
  layout,
}: Props) {
  const { format, fields, parts } = post;
  const { overrides, releaseUrl, editor } = variant(target);
  const spec = editorFor(profile.id);
  const [preview, setPreview] = useState(false);
  const [plain, setPlain] = useState(false);
  const [media, setMedia] = useState(false);
  const [narrow, setNarrow] = useState(false);
  useImperativeHandle(ref, () => ({ reveal }));
  const custom = profile.id.startsWith("local.");
  const baseline = useMemo(
    () => renderPost(profile, draft, version, releaseUrl, {}, editor),
    [profile, draft, version, releaseUrl, editor],
  );
  const main = parts.find((p) => p.field === "message" || p.field === "body")!;
  const { output } = main;
  const visible = format === "rich" ? output.plain : output.text;
  const count = spec.count?.(visible) ?? { label: "约 " + Array.from(visible).length + " 字符" };
  const short = (profile.id === "x" || profile.id === "qq-group") && !Object.hasOwn(overrides, "message");
  const useSummary = !!post.summary.trim();
  const messageSource = overrides.body !== undefined ? "平台正文" : useSummary ? "使用摘要" : "使用正文";
  const switchSource = useSummary ? "使用摘要 · 改用正文" : "使用正文 · 改用摘要";
  const revision = JSON.stringify([
    version,
    profile,
    parts.map((p) => p.value),
    releaseUrl,
    post.problems,
    assets.map((asset) => asset.id),
  ]);
  function reveal(line: number) {
    setPreview(false);
    const id = "platform-" + main.field;
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      // 专栏的链接展开只影响输出。可视化编辑时，直接定位到首个会展开的链接。
      if (profile.id === "bilibili-article" && field?.isContentEditable) {
        const link = Array.from(field.querySelectorAll<HTMLAnchorElement>("a[data-tip]")).find(
          (item) => item.textContent !== item.dataset.tip,
        );
        if (link) {
          field.focus({ preventScroll: true });
          link.scrollIntoView({ block: "nearest" });
          window.getSelection()?.selectAllChildren(link);
        }
        return;
      }
      if (!(field instanceof HTMLTextAreaElement)) return;
      const lines = field.value.split("\n");
      const row = Math.min(line, lines.length) - 1;
      const index = lines.slice(0, row).reduce((n, part) => n + part.length + 1, 0);
      field.focus();
      field.setSelectionRange(index, index + lines[row]!.length);
    });
  }
  return (
    <div className="pm-sheet">
      <div className="pm-edit-area">
        <div className="pm-composer">
          <div className="sim-bar">
            <div className="pm-tabs" role="group" aria-label="编辑视图">
              <div className="sim-modes">
                <button
                  aria-label="本地编辑"
                  data-tip="本地编辑"
                  aria-pressed={!preview}
                  onClick={() => setPreview(false)}
                >
                  <PenLine />
                </button>
                <button
                  aria-label="粘贴预览"
                  data-tip={"粘贴预览 · " + spec.client}
                  aria-pressed={preview}
                  onClick={() => setPreview(true)}
                >
                  <Eye />
                </button>
              </div>
              <button
                aria-pressed={narrow}
                aria-label="窄屏预览"
                data-tip={narrow ? "切回桌面宽度" : "模拟窄屏宽度"}
                onClick={() => setNarrow(!narrow)}
              >
                {narrow ? <Monitor /> : <Smartphone />}
              </button>
              {spec.modes.length > 1 && (
                <select
                  aria-label="复制格式"
                  value={format}
                  onChange={(e) => {
                    setPlain(false);
                    layout({ format: e.currentTarget.value as Format, fields });
                  }}
                >
                  {spec.modes.map((mode) => (
                    <option key={mode} value={mode}>
                      {formats[mode]}
                    </option>
                  ))}
                </select>
              )}
              {changed && (
                <button
                  type="button"
                  aria-label="稿件已变更"
                  data-help
                  data-tip="当前稿与上次记录不同，旧稿保留在历史记录中。"
                >
                  <History />
                </button>
              )}
            </div>
            <CopySteps
              key={format + fields.join()}
              platform={profile.id}
              post={post}
              revision={revision}
              labels={spec.labels}
            />
          </div>
          {custom && <CustomFields fields={fields} change={(next) => layout({ fields: next, format })} />}
          {preview && format === "rich" && (
            <label className="sim-toggle">
              <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
              模拟接收方只保留纯文本
            </label>
          )}
          <div
            className="pm-sim"
            data-editor={custom ? "custom" : profile.id}
            data-audience={target.audience}
            style={{
              maxWidth: narrow ? 360 : spec.width,
              fontSize: spec.font,
              lineHeight: spec.lineHeight,
            }}
          >
            {parts.map(({ field, value, format: mode, output: item }) => {
              const manual = Object.hasOwn(overrides, field);
              const original = baseline.parts.find((p) => p.field === field)?.value ?? "";
              const label = names[field];
              const inherited = field !== "message" && value === draft[field];
              const source = inherited ? "继承母稿" : "自动适配";
              const isMain = field === main.field;
              const sourceDetail = field === "message" && short ? messageSource : label;
              return (
                <div className="sim-field" data-field={field} key={field}>
                  <div className="pm-field-title">
                    <label htmlFor={preview ? undefined : "platform-" + field}>
                      {spec.labels?.[field] ?? label}
                    </label>
                    {mapped.includes(field) && (
                      <button
                        type="button"
                        className="pm-bound"
                        aria-label={label + "已映射"}
                        data-tip="已映射，粘贴时请手动核对字段"
                        data-help
                      >
                        <ScanLine />
                      </button>
                    )}
                    {manual ? (
                      <button
                        aria-label={"恢复" + label + "继承"}
                        data-tip={"恢复" + label + "继承，移除本平台的修改"}
                        className="pm-restore"
                        onClick={() => change(field)}
                      >
                        <RotateCcw />
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={label + source}
                        data-tip={sourceDetail + " · " + source + " · " + formats[mode]}
                        data-help
                      >
                        {inherited ? <Link2 /> : <Sparkles />}
                      </button>
                    )}
                    {isMain && short && overrides.body !== undefined ? (
                      <button
                        aria-label="平台正文 · 恢复继承"
                        data-tip="移除平台正文的修改，恢复继承"
                        onClick={() => change("body")}
                      >
                        <RotateCcw />
                      </button>
                    ) : isMain && short && draft.summary.trim() && !overrides.summary ? (
                      <button
                        aria-label={switchSource}
                        data-tip={switchSource}
                        onClick={() => change("summary", useSummary ? "" : undefined)}
                      >
                        <ArrowLeftRight />
                      </button>
                    ) : null}
                    {isMain && profile.id !== "bilibili" && (
                      <div className="sim-stats">
                        <button
                          type="button"
                          aria-label={"字数统计 · " + count.label}
                          data-tip={count.label}
                          data-help
                        >
                          <ChartNoAxesColumn />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="sim-control" hidden={preview}>
                    <FieldInput
                      key={mode}
                      platform={profile.id}
                      media={media}
                      toggleMedia={assets.length ? () => setMedia(!media) : undefined}
                      output={item}
                      used={count.used}
                      counter={isMain && spec.counter ? count.label : ""}
                      field={field}
                      format={mode}
                      value={value}
                      label={"平台" + label}
                      placeholder={spec.placeholders[field] ?? "填写" + label}
                      change={(text) => change(field, text)}
                    />
                  </div>
                  {preview && (
                    <Rendered
                      platform={isMain ? profile.id : ""}
                      text={item.text}
                      html={mode === "rich" && plain ? "" : item.html}
                    />
                  )}
                  {manual && !preview && (
                    <details className="pm-compare">
                      <summary>对照继承内容</summary>
                      <p>{original || "（空）"}</p>
                    </details>
                  )}
                </div>
              );
            })}
            {(preview || media) && !!assets.length && (
              <div className="sim-media">
                <button type="button" aria-label="手动配图" data-tip="在平台按顺序手动上传配图" data-help>
                  <Images />
                </button>
                {assets.map((asset, i) => (
                  <figure key={asset.id}>
                    <a href={asset.src} download={asset.name} data-tip={"下载素材 · " + asset.name}>
                      <AssetPreview asset={asset} />
                    </a>
                    <figcaption>{i + 1}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </div>
        </div>
        {settings}
      </div>
      <div className="sim-tools">
        {!post.problems.length && (
          <details className="sim-details">
            <summary>复制内容</summary>
            {parts.map((p) => (
              <div key={p.field}>
                <b>
                  {names[p.field]} · {p.format === "rich" ? "纯文本回退" : formats[p.format]}
                </b>
                <pre>{p.output.text || "（空）"}</pre>
                {p.format === "rich" && (
                  <>
                    <b>HTML</b>
                    <pre>{p.output.html}</pre>
                  </>
                )}
              </div>
            ))}
          </details>
        )}
        <PasteTrial key={format} format={format} platform={profile.id} narrow={narrow} />
        <div className="sim-evidence">
          <button type="button" aria-label="模拟说明" data-tip={spec.client + " · " + spec.evidence} data-help>
            <Info />
          </button>
          {spec.source && (
            <a
              href={spec.source}
              aria-label="查看官方说明"
              data-tip="查看官方说明"
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
