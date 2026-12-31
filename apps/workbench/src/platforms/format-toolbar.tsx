import {
  Bold,
  CodeXml,
  FileCode2,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Strikethrough,
  TextCursorInput,
} from "lucide-react";
import type { Tool } from "@post-mux/platforms/src/editors/types.ts";

const entries = {
  bold: ["加粗", Bold, "Ctrl+B"],
  italic: ["斜体", Italic, "Ctrl+I"],
  strike: ["删除线", Strikethrough],
  heading: ["小标题", Heading2],
  bullet: ["无序列表", List],
  ordered: ["有序列表", ListOrdered],
  quote: ["引用", Quote],
  code: ["行内代码", CodeXml],
  link: ["插入链接", Link2],
  rule: ["分隔线", Minus],
} as const;
const defaults: Tool[] = ["bold", "italic", "strike", "bullet", "ordered", "quote", "code", "link"];

export function FormatToolbar({
  label,
  tools = defaults,
  run,
  visual,
  toggle,
  blocked,
}: {
  label: string;
  tools: readonly Tool[] | undefined;
  run: (tool: Tool) => void;
  visual: boolean;
  toggle: (() => void) | undefined;
  blocked: boolean;
}) {
  return (
    <div className="sim-format" role="group" aria-label={label + "排版"}>
      <div>
        {tools.map((key) => {
          const [name, Icon, shortcut] = entries[key];
          return (
            <button
              type="button"
              key={key}
              aria-label={name}
              data-tip={shortcut ? name + " (" + shortcut + ")" : name}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run(key)}
            >
              <Icon />
            </button>
          );
        })}
      </div>
      {toggle && (
        <button
          type="button"
          aria-label={visual ? "编辑源码" : "可视化编辑"}
          aria-disabled={blocked}
          data-tip={
            blocked
              ? "此稿含无法无损编辑的格式，请在源码中修改"
              : visual
                ? "编辑 Markdown 源码"
                : "可视化编辑"
          }
          onClick={() => {
            if (!blocked) toggle();
          }}
        >
          {visual ? <FileCode2 /> : <TextCursorInput />}
        </button>
      )}
    </div>
  );
}
