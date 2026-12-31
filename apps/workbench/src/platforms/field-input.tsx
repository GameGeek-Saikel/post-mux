import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { editorFor } from "@post-mux/platforms/src/editors/index.ts";
import { formatText, type Output } from "@post-mux/platforms/src/format.ts";
import { FormatToolbar } from "./format-toolbar.tsx";
import { RichInput } from "./rich-input.tsx";
import { InsertTools } from "./insert-tools.tsx";
import type { Field, Format, Tool } from "@post-mux/platforms/src/editors/types.ts";
import "./field-input.css";

type Props = {
  field: Field;
  platform: string;
  output: Output;
  counter: string;
  used: number | undefined;
  media: boolean;
  toggleMedia: (() => void) | undefined;
  format: Format;
  value: string;
  label: string;
  placeholder: string;
  change: (text: string) => void;
};

const marks = {
  bold: "**",
  italic: "*",
  strike: "~~",
  bullet: "- ",
  ordered: "1. ",
  quote: "> ",
  heading: "## ",
  link: "[",
  code: "`",
  rule: "---",
} as const;
type Mark = (typeof marks)[Tool];

function continueLine(input: HTMLTextAreaElement) {
  const { value, selectionStart: cursor, selectionEnd } = input;
  if (cursor !== selectionEnd) return;
  const start = value.slice(0, cursor).lastIndexOf("\n") + 1;
  const line = value.slice(start, cursor);
  const match = /^([ \t]*(?:>[ \t]*)*)(?:([-*+]|(\d{1,9})[.)])[ \t]+(\[[ xX]\][ \t]+)?)?/.exec(line);
  if (!match) return;
  const [prefix, indent = "", bullet = "", number, task] = match;
  if (!bullet && !indent.includes(">")) return;
  if (!line.slice(prefix.length).trim() && !value.slice(cursor).split("\n", 1)[0]?.trim()) {
    // 空列表项先退出列表，再退出外层引用。
    const outer = bullet ? indent : indent.replace(/>[ \t]*$/, "");
    return { start, text: outer.trim() ? outer : "" };
  }
  const next = number ? String(Number(number) + 1) + bullet.slice(-1) : bullet;
  return { start: cursor, text: "\n" + indent + (next ? next + " " : "") + (task ? "[ ] " : "") };
}

export function FieldInput({
  field,
  format,
  value,
  label,
  placeholder,
  change,
  platform,
  output,
  counter,
  used,
  media,
  toggleMedia,
}: Props) {
  const spec = editorFor(platform);
  // 专栏只在输出时展开网址。编辑时保留链接，以免修改其他段落后把展开结果写回源码。
  const editing = useMemo(
    () => platform === "bilibili-article" && format === "rich" ? formatText(value, "rich") : output,
    [platform, format, value, output],
  );
  const blocked = !!(output.issues.length || editing.issues.length || editing.changes.length);
  const [source, setSource] = useState(blocked);
  const ref = useRef<HTMLTextAreaElement>(null);
  const common = {
    id: "platform-" + field,
    className: "sim-input",
    "aria-label": label,
    value,
    placeholder,
    spellCheck: false,
  };
  if (field === "title") {
    const limit = spec.titleMaxLength;
    const over = !!limit && value.length > limit;
    return (
      <>
        {spec.titleRows ? (
          <textarea
            {...common}
            rows={spec.titleRows}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault();
            }}
            onChange={(e) => change(e.currentTarget.value.replace(/[\r\n]+/g, " "))}
          />
        ) : (
          <input {...common} type="text" onChange={(event) => change(event.currentTarget.value)} />
        )}
        {!!limit && (
          <span
            className="sim-title-count"
            data-over={over}
            data-tip={over ? "超出平台标题长度，请缩短后再粘贴" : "标题长度"}
          >
            {value.length}/{limit}
          </span>
        )}
      </>
    );
  }
  const long = field === "body" || field === "message";
  const editable = long && format !== "plain";

  function replace(start: number, end: number, text: string, select = text.length, length = 0) {
    const input = ref.current!;
    input.focus();
    input.setSelectionRange(start, end);
    // Chromium 将原生插入记为一次编辑，Ctrl+Z 可连同排版标记一起撤销。
    if (!document.execCommand?.("insertText", false, text)) {
      input.setRangeText(text);
      change(input.value);
    }
    input.setSelectionRange(start + select, start + select + length);
  }

  function apply(mark: Mark) {
    const { selectionStart: start, selectionEnd: end, value } = ref.current!;
    const selected = value.slice(start, end);
    if (mark === "---") {
      replace(end, end, "\n\n---\n\n");
    } else if (mark.endsWith(" ")) {
      const from = value.slice(0, start).lastIndexOf("\n") + 1;
      const nextLine = value.indexOf("\n", end);
      const to = selected.endsWith("\n") ? end - 1 : nextLine < 0 ? value.length : nextLine;
      const lines = (value.slice(from, to) || (mark === "> " ? "引用" : "列表项")).split("\n");
      const block = lines.map((line, i) => (mark === "1. " ? i + 1 + ". " : mark) + line).join("\n");
      replace(from, to, block, mark.length, block.length - mark.length);
    } else if (mark === "[") {
      const title = selected || "链接文字";
      replace(start, end, "[" + title + "](https://)", title.length + 3, 8);
    } else {
      const body = selected || (mark === "`" ? "代码" : "文字");
      const before = value.slice(0, start);
      const after = value.slice(end);
      const wrapped = before.endsWith(mark) && after.startsWith(mark);
      const bold = before.endsWith("**") && !before.endsWith("***") && after.startsWith("**");
      if (selected && wrapped && !(mark === "*" && bold)) {
        replace(start - mark.length, end + mark.length, selected, 0, selected.length);
      } else {
        replace(start, end, mark + body + mark, mark.length, body.length);
      }
    }
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.altKey) return;
    if (platform === "heybox" && long && event.key === "Enter" && event.shiftKey) {
      event.preventDefault();
      const start = value.slice(0, event.currentTarget.selectionStart).lastIndexOf("\n") + 1;
      replace(start, start, "\n", 0);
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === "enter") event.preventDefault();
      if (editable && !event.shiftKey && (key === "b" || key === "i")) {
        event.preventDefault();
        apply(key === "b" ? "**" : "*");
      }
    } else if (editable && event.key === "Enter" && !event.shiftKey) {
      const next = continueLine(event.currentTarget);
      if (!next) return;
      event.preventDefault();
      replace(next.start, event.currentTarget.selectionEnd, next.text);
    }
  }

  const count = counter && (
    <span
      className="sim-counter"
      data-tip={platform === "bilibili-article" ? "按纯文本估算，实际字数以专栏编辑器为准" : counter}
      style={{ "--used": used } as CSSProperties}
    >
      {counter}
    </span>
  );
  if (editable && format === "rich" && !source && !blocked)
    return (
      <>
        <RichInput
          id={common.id}
          html={editing.html}
          value={value}
          placeholder={placeholder}
          label={label}
          tools={spec.tools}
          change={change}
          source={() => setSource(true)}
        />
        {count}
      </>
    );
  return (
    <>
      {editable && (
        <FormatToolbar
          tools={spec.tools}
          label={label}
          visual={false}
          blocked={blocked}
          toggle={format === "rich" ? () => setSource(false) : undefined}
          run={(key) => apply(marks[key])}
        />
      )}
      <textarea
        {...common}
        ref={ref}
        rows={long ? 7 : field === "summary" ? 2 : 1}
        onKeyDown={keyDown}
        onChange={(event) => change(event.currentTarget.value)}
      />
      {long && (
        <InsertTools
          platform={platform}
          media={media}
          toggleMedia={toggleMedia}
          insert={(text) => {
            const input = ref.current!;
            replace(input.selectionStart, input.selectionEnd, text);
          }}
          history={(action) => {
            ref.current!.focus();
            document.execCommand(action);
          }}
        />
      )}
      {count}
    </>
  );
}
