import { sample } from "@post-mux/platforms/src/editors/sample.ts";
import { useState, type ClipboardEvent } from "react";
import { Info } from "lucide-react";
import { formatPlatformText, linkAllowed } from "@post-mux/platforms/src/format.ts";
import { editorFor } from "@post-mux/platforms/src/editors/index.ts";
import type { Format } from "@post-mux/platforms/src/editors/types.ts";
import { formats } from "./clipboard.tsx";

// 在惰性模板中解析，只重建可见文字和排版标签，忽略样式、脚本和资源节点。
export function previewPaste(source: string, platform?: string) {
  const template = document.createElement("template");
  template.innerHTML = source;
  const allowed = new Set(
    "p div h1 h2 h3 h4 h5 h6 em strong s del i b u br hr ol ul li blockquote pre code a".split(" "),
  );
  // 专栏试贴仅展示剪贴板里实际可见的链接文字。可视化编辑仍保留有效链接。
  if (platform === "reddit") for (const tag of ["table","thead","tbody","tr","td","th"]) allowed.add(tag);
  if (platform === "bilibili-article") allowed.delete("a");
  function append(parent: HTMLElement, item: Node) {
    if (item.nodeType === Node.TEXT_NODE) {
      parent.append(item.textContent ?? "");
      return;
    }
    if (
      !(item instanceof HTMLElement) ||
      item.hidden ||
      item.matches("script,style,template,iframe,object,embed,svg,math,form")
    )
      return;
    if (item.style.display === "none" || item.style.visibility === "hidden") return;
    const target = allowed.has(item.localName) ? document.createElement(item.localName) : parent;
    if (target !== parent) {
      if (item.localName === "a") {
        const url = item.getAttribute("href") ?? "";
        if (linkAllowed(url)) {
          target.dataset.tip = url;
          target.dataset.help = "";
          target.tabIndex = 0;
        }
      }
      if (item.localName === "ol" && /^\d{1,9}$/.test(item.getAttribute("start") ?? ""))
        target.setAttribute("start", item.getAttribute("start")!);
      parent.append(target);
    }
    let into = target;
    for (const tag of [
      item.style.fontWeight === "bold" || Number(item.style.fontWeight) >= 600 ? "strong" : "",
      item.style.fontStyle === "italic" ? "em" : "",
      item.style.textDecorationLine.includes("line-through") ? "s" : "",
    ]) {
      if (!tag || into.localName === tag) continue;
      const child = document.createElement(tag);
      into.append(child);
      into = child;
    }
    item.childNodes.forEach((node) => append(into, node));
  }
  const container = document.createElement("div");
  template.content.childNodes.forEach((node) => append(container, node));
  return container.innerHTML;
}

export function Rendered({ html, text, platform }: { html: string; text: string; platform: string }) {
  if (!html) {
    const chunks =
      platform === "x"
        ? text.split(/(https?:\/\/[^\s，。！？]+|(?<![\p{L}\p{N}_])(?:@[a-z0-9_]{1,15}|#[\p{L}\p{N}_]+))/giu)
        : [text];
    return (
      <div className="sim-preview sim-plain">
        {!text
          ? "（空）"
          : chunks.map((part, i) =>
              i % 2 ? (
                <span key={i} className="sim-handle">
                  {part}
                </span>
              ) : (
                part
              ),
            )}
      </div>
    );
  }
  // 只接受排版转换或试贴过滤后的内容。链接可查看目标，不触发导航。
  return (
    <div
      className="sim-preview"
      dangerouslySetInnerHTML={{ __html: html.replaceAll("<a href=", '<a tabindex="0" data-help data-tip=') }}
    />
  );
}

export function PasteTrial({
  format,
  platform,
  narrow,
}: {
  format: Format;
  platform: string;
  narrow: boolean;
}) {
  const spec = editorFor(platform);
  const [trial, setTrial] = useState<{ text: string; html: string }>();
  const [plain, setPlain] = useState(false);
  function showSample() {
    const output = formatPlatformText(sample, format, platform);
    setTrial({ text: output.text, html: output.html });
  }
  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    const html =
      format === "rich"
        ? previewPaste(event.clipboardData.getData("text/html"), platform)
        : format === "markdown"
          ? formatPlatformText(text, "markdown", platform).html
          : "";
    setTrial({ text, html });
  }
  return (
    <details
      className="sim-details"
      onToggle={(e) => {
        if (!e.currentTarget.open) setTrial(undefined);
      }}
    >
      <summary>本地试贴 · {formats[format]}</summary>
      <div className="trial-actions">
        <button className="pm-restore" onClick={showSample}>
          预览虚构样稿
        </button>
        <button
          type="button"
          aria-label="试贴说明"
          data-tip="只接收本次主动粘贴的内容，不保存。关闭即清空。"
          data-help
        >
          <Info />
        </button>
      </div>
      <textarea
        aria-label="本地试贴框"
        placeholder="在此粘贴，查看本地模拟结果"
        autoComplete="off"
        value=""
        onChange={() => {}}
        rows={2}
        onPaste={paste}
      />
      {trial && (
        <>
          <div className="trial-actions">
            {format !== "plain" && (
              <label>
                <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />{" "}
                只看纯文本
              </label>
            )}
            <button onClick={() => setTrial(undefined)}>清空试贴</button>
          </div>
          <div
            className="pm-sim"
            data-editor={platform}
            style={{ maxWidth: narrow ? 360 : spec.width, fontSize: spec.font, lineHeight: spec.lineHeight }}
          >
            <Rendered platform={platform} text={trial.text} html={plain ? "" : trial.html} />
          </div>
        </>
      )}
    </details>
  );
}
