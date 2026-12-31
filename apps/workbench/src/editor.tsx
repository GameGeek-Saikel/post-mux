import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bold,
  Check,
  CodeXml,
  Copy,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  PenLine,
  Quote,
  Strikethrough,
} from "lucide-react";
import type { Draft, Locale } from "./model.ts";

type Props = {
  inert: boolean;
  draft: Draft;
  allowCopy: (value: string) => boolean;
  locale: Locale;
  missing: boolean;
  onChange: (change: Partial<Draft>) => void;
  onLocale: (locale: Locale) => void;
  focus: boolean;
  onFocus: (value: boolean) => void;
  notify: (message: string) => void;
};

function GrowingText({
  value,
  change,
  label,
  placeholder,
}: {
  value: string;
  change: (value: string) => void;
  label: string;
  placeholder: string;
}) {
  const el = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const input = el.current!;
    const fit = () => {
      input.style.height = "auto";
      input.style.height = input.scrollHeight + "px";
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(input.parentElement!);
    return () => ro.disconnect();
  }, [value]);
  return (
    <textarea
      ref={el}
      rows={1}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => change(e.target.value)}
    />
  );
}

export function Editor({
  inert,
  allowCopy,
  draft,
  locale,
  missing,
  onChange,
  onLocale,
  focus,
  onFocus,
  notify,
}: Props) {
  const [preview, setPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const body = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFocus(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onFocus]);
  function format(left: string, right = left, sample = "文字", line = false) {
    const field = body.current!;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const text = draft.body;
    const first = line ? text.slice(0, start).lastIndexOf("\n") + 1 : start;
    const last =
      line && start === end ? (text.indexOf("\n", end) === -1 ? text.length : text.indexOf("\n", end)) : end;
    const selected = text.slice(first, last) || sample;
    const segment = line
      ? selected
          .split("\n")
          .map((s, i) => (left === "1. " ? i + 1 + ". " : left) + s)
          .join("\n")
      : left + selected + right;
    onChange({ body: text.slice(0, first) + segment + text.slice(last) });
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(first + left.length, first + segment.length - right.length);
    });
  }
  const tools = [
    ["二级标题", Heading2, () => format("## ", "", "标题", true)],
    ["加粗", Bold, () => format("**")],
    ["斜体", Italic, () => format("*")],
    ["删除线", Strikethrough, () => format("~~")],
    ["无序列表", List, () => format("- ", "", "列表项", true)],
    ["有序列表", ListOrdered, () => format("1. ", "", "列表项", true)],
    ["引用", Quote, () => format("> ", "", "引用", true)],
    ["行内代码", CodeXml, () => format("`")],
    ["插入链接", Link2, () => format("[", "](https://)", "链接文字")],
  ] as const;
  async function copy() {
    if (!allowCopy(draft.body)) return;
    try {
      await navigator.clipboard.writeText(draft.body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      notify("无法访问剪贴板，请选中正文后手动复制。");
    }
  }

  return (
    <section inert={inert} className="writer" aria-label="母稿编辑器">
      <div className="editor-top">
        <div className="locale-picker" aria-label="编辑语言">
          {(["zh", "en"] as const).map((l) => (
            <button
              key={l}
              aria-pressed={l === locale}
              aria-label={l === "zh" ? "中文" : "English"}
              data-tip={l !== locale && missing ? "该语言尚未填写" : undefined}
              onClick={() => onLocale(l)}
            >
              {l === "zh" ? "中文" : "English"}
              {l !== locale && missing && <span className="missing" />}
            </button>
          ))}
        </div>
        <div className="flex-spacer" />
        <button
          className="icon-btn"
          aria-label={preview ? "编辑" : "预览"}
          data-tip={preview ? "返回编辑" : "预览 Markdown"}
          onClick={() => setPreview(!preview)}
        >
          {preview ? <PenLine /> : <Eye />}
        </button>
        <button
          className="icon-btn"
          aria-label={focus ? "退出专注" : "专注模式"}
          data-tip={focus ? "退出专注 (Esc)" : "专注模式"}
          onClick={() => onFocus(!focus)}
        >
          {focus ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      {preview ? (
        <article className="preview">
          <h1>{draft.title || "未填写标题"}</h1>
          {draft.summary && <p className="lead">{draft.summary}</p>}
          {!draft.body && <p className="dim">当前语言暂无正文</p>}
          <Markdown
            skipHtml
            remarkPlugins={[remarkGfm]}
            components={{
              img: ({ alt, src }) => <span className="link-text" title={src}>[远程素材 · {alt || "链接"}]</span>,
              a: ({ children, href }) => (
                <span className="link-text" title={href}>
                  {children}
                </span>
              ),
            }}
          >
            {draft.body}
          </Markdown>
        </article>
      ) : (
        <>
          <div className="heading-fields">
            <GrowingText
              value={draft.title}
              change={(title) => onChange({ title })}
              label="标题"
              placeholder={locale === "zh" ? "输入标题" : "Add a title"}
            />
            <GrowingText
              value={draft.summary}
              change={(summary) => onChange({ summary })}
              label="摘要"
              placeholder={locale === "zh" ? "添加简短摘要…" : "Write a short summary…"}
            />
          </div>
          <div className="tools" role="toolbar" aria-label="Markdown 格式">
            {tools.map(([label, Icon, fn], i) => (
              <button
                key={label}
                data-tip={label}
                aria-label={label}
                className={i === 4 || i === 7 ? "divider" : ""}
                onMouseDown={(e) => e.preventDefault()}
                onClick={fn}
              >
                <Icon />
              </button>
            ))}
            <span className="flex-spacer" />
            <button
              onClick={copy}
              disabled={!draft.body}
              aria-label="复制正文"
              data-tip={copied ? "已复制" : "复制正文"}
            >
              {copied ? <Check /> : <Copy />}
            </button>
          </div>
          <textarea
            ref={body}
            className="body-text"
            aria-label="正文"
            spellCheck={false}
            value={draft.body}
            onChange={(e) => onChange({ body: e.target.value })}
            onKeyDown={(e) => {
              if (!e.ctrlKey && !e.metaKey) return;
              const key = e.key.toLowerCase();
              if (key === "b" || key === "i") {
                e.preventDefault();
                format(key === "b" ? "**" : "*");
              }
            }}
            placeholder={
              locale === "zh" ? "从这里开始写正文，支持 Markdown…" : "Write your update in Markdown…"
            }
          />
        </>
      )}
      <div className="editor-bottom">
        <button
          type="button"
          data-help
          data-tip={"Markdown · " + (draft.body ? draft.body.split("\n").length : 0) + " 行"}
        >
          {Array.from(draft.body.trim()).length} 字符
        </button>
        <span className="flex-spacer" />
        {(!draft.body.trim() || !draft.title.trim()) && (
          <span className="empty-language">{locale === "zh" ? "中文" : "英文"}稿待补充</span>
        )}
      </div>
    </section>
  );
}
