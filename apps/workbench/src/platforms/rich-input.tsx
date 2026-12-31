import { useLayoutEffect, useRef, useState } from "react";
import TurndownService from "turndown";
import { Check, X } from "lucide-react";
import { linkAllowed } from "@post-mux/platforms/src/format.ts";
import type { Tool } from "@post-mux/platforms/src/editors/types.ts";
import { previewPaste } from "./paste.tsx";
import { FormatToolbar } from "./format-toolbar.tsx";

const markdown = new TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  emDelimiter: "*",
  hr: "---",
});
markdown.addRule("strike", {
  filter: (node) => ["DEL", "S", "STRIKE"].includes(node.nodeName),
  replacement: (content) => "~~" + content + "~~",
});
const escapeText = markdown.escape.bind(markdown);
markdown.escape = (text) => escapeText(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;");

// 以 Markdown 保存。超链接只在脱离文档的副本中还原地址。
function toMarkdown(field: HTMLElement) {
  const copy = field.cloneNode(true) as HTMLElement;
  // 单段列表项的 p 会让 Turndown 在列表末尾多添一行。保留多段与嵌套列表的结构。
  for (const p of copy.querySelectorAll("li > p:only-child")) {
    if (p.parentNode?.childNodes.length === 1) p.replaceWith(...p.childNodes);
  }
  for (const a of copy.querySelectorAll("a")) {
    const href = a.dataset.tip || a.getAttribute("href") || "";
    if (linkAllowed(href)) a.setAttribute("href", href);
    else a.removeAttribute("href");
  }
  return markdown.turndown(copy);
}

function plainLines(text: string) {
  const container = document.createElement("div");
  for (const [i, line] of text.replace(/\r\n?/g, "\n").split("\n").entries()) {
    if (i) container.append(document.createElement("br"));
    container.append(line);
  }
  return container.innerHTML;
}

// 全选时把边界扩到外层，避免 Chromium 将旧链接延续到整份粘贴内容。
function expandSelection(field: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (!field.contains(range.commonAncestorContainer)) return;
  const node = range.commonAncestorContainer;
  const anchor = (node instanceof Element ? node : node.parentElement)?.closest("a");
  if (range.toString() === (field.textContent ?? "")) range.selectNodeContents(field);
  else if (anchor && range.toString() === anchor.textContent) range.selectNode(anchor);
}

const commands = {
  bold: "bold",
  italic: "italic",
  strike: "strikeThrough",
  ordered: "insertOrderedList",
  bullet: "insertUnorderedList",
  rule: "insertHorizontalRule",
};

export function RichInput({
  id,
  html,
  value,
  placeholder,
  label,
  tools,
  change,
  source,
}: {
  id: string;
  html: string;
  value: string;
  placeholder: string;
  label: string;
  tools: readonly Tool[] | undefined;
  change: (text: string) => void;
  source: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef<string | undefined>(undefined);
  const [link, setLink] = useState<{ range: Range; url: string }>();
  useLayoutEffect(() => {
    // 输入时保留浏览器的原生选区、输入法和撤销记录。
    if (previous.current === value) return;
    ref.current!.innerHTML = previewPaste(html);
    previous.current = value;
    setLink(undefined);
  }, [html, value]);

  function sync() {
    const next = toMarkdown(ref.current!);
    if (previous.current !== next) {
      previous.current = next;
      change(next);
    }
  }

  function insertTag(tag: "code" | "a", url = "") {
    const el = document.createElement(tag);
    el.textContent = window.getSelection()?.toString() || url || "代码";
    if (url) {
      el.dataset.tip = url;
      el.dataset.help = "";
    }
    document.execCommand("insertHTML", false, el.outerHTML);
  }

  function run(tool: Tool) {
    const field = ref.current!;
    field.focus();
    const selection = window.getSelection();
    if (!selection?.rangeCount || !field.contains(selection.anchorNode)) return;
    if (tool === "link") {
      const text = selection.toString();
      setLink({ range: selection.getRangeAt(0).cloneRange(), url: linkAllowed(text) ? text : "" });
    } else if (tool === "code") insertTag("code");
    else if (tool === "heading" || tool === "quote") {
      const tag = tool === "heading" ? "h2" : "blockquote";
      const element =
        selection.anchorNode instanceof Element ? selection.anchorNode : selection.anchorNode?.parentElement;
      document.execCommand("formatBlock", false, element?.closest(tag) ? "p" : tag);
    } else document.execCommand(commands[tool]);
  }

  function finishLink(save: boolean) {
    if (!link) return;
    const field = ref.current!;
    const selection = window.getSelection();
    setLink(undefined);
    if (!selection || !field.contains(link.range.commonAncestorContainer)) return;
    field.focus();
    selection.removeAllRanges();
    selection.addRange(link.range);
    if (save && linkAllowed(link.url.trim())) insertTag("a", link.url.trim());
  }

  return (
    <>
      <FormatToolbar tools={tools} label={label} run={run} visual toggle={source} blocked={false} />
      {link && (
        <div className="sim-link">
          <input
            autoFocus
            type="url"
            aria-label="链接地址"
            value={link.url}
            placeholder="https://"
            onKeyDown={(e) => {
              if (e.key === "Escape") finishLink(false);
              if (e.key === "Enter") {
                e.preventDefault();
                if (linkAllowed(link.url.trim())) finishLink(true);
              }
            }}
            onChange={(e) => setLink({ ...link, url: e.currentTarget.value })}
          />
          <button
            className="icon-btn"
            type="button"
            aria-label="插入"
            disabled={!linkAllowed(link.url.trim())}
            onClick={() => finishLink(true)}
          >
            <Check />
          </button>
          <button className="icon-btn" type="button" aria-label="取消插入" onClick={() => finishLink(false)}>
            <X />
          </button>
        </div>
      )}
      <div
        ref={ref}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        id={id}
        data-placeholder={placeholder}
        className="sim-input sim-preview sim-rich"
        contentEditable
        spellCheck={false}
        onDrop={(event) => event.preventDefault()}
        onInput={(event) => {
          if (!(event.nativeEvent as InputEvent).isComposing) sync();
        }}
        onCompositionEnd={sync}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && ["enter", "u"].includes(event.key.toLowerCase()))
            event.preventDefault();
        }}
        onPaste={(event) => {
          event.preventDefault();
          const rich = previewPaste(event.clipboardData.getData("text/html"));
          const text = event.clipboardData.getData("text/plain");
          const fragment = rich || plainLines(text);
          if (!fragment) return;
          expandSelection(event.currentTarget);
          document.execCommand("insertHTML", false, fragment);
        }}
      />
    </>
  );
}
