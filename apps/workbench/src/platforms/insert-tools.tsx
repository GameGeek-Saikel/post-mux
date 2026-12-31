import { AtSign, Hash, Smile, Image, Undo2, Redo2 } from "lucide-react";
import { useRef } from "react";
const emoji = [
  "😀",
  "😂",
  "🥳",
  "😉",
  "😍",
  "😅",
  "🤔",
  "😭",
  "👍",
  "🙌",
  "👏",
  "🙏",
  "💪",
  "👀",
  "❤️",
  "💡",
  "🎉",
  "🔥",
  "✨",
  "🚀",
  "✅",
  "⚠️",
  "🐛",
  "🎮",
];

export function InsertTools({
  platform,
  insert,
  history,
  media,
  toggleMedia,
}: {
  platform: string;
  media: boolean;
  toggleMedia: (() => void) | undefined;
  insert: (text: string) => void;
  history: (command: "undo" | "redo") => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  if (!["heybox", "bilibili", "x", "discord", "qq-group"].includes(platform)) return null;
  return (
    <div className="sim-insert" role="group" aria-label="快捷插入">
      <button
        type="button"
        data-action="emoji"
        aria-label="插入表情"
        data-tip="插入表情"
        onClick={(e) => {
          const pop = panel.current!;
          const box = e.currentTarget.getBoundingClientRect();
          pop.showPopover({ source: e.currentTarget });
          pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, box.left)) + "px";
          pop.style.top =
            Math.max(
              8,
              box.bottom + pop.offsetHeight + 8 <= innerHeight
                ? box.bottom + 4
                : box.top - pop.offsetHeight - 4,
            ) + "px";
          pop.querySelector("button")?.focus();
        }}
      >
        <Smile />
      </button>
      {toggleMedia && platform !== "discord" && (
        <button
          type="button"
          data-action="images"
          aria-label="预览配图"
          aria-pressed={media}
          data-tip={media ? "收起素材" : "查看和下载本机素材"}
          onClick={toggleMedia}
        >
          <Image />
        </button>
      )}
      <button
        type="button"
        data-action="mention"
        aria-label="插入 @"
        data-tip="插入 @ 字符，在平台选择账号"
        onClick={() => insert("@")}
      >
        <AtSign />
      </button>
      {platform === "x" && (
        <button
          type="button"
          data-action="topic"
          aria-label="插入话题"
          data-tip="插入话题"
          onClick={() => insert("#")}
        >
          <Hash />
        </button>
      )}
      {platform === "heybox" && (
        <>
          <button
            type="button"
            data-action="undo"
            aria-label="撤销"
            data-tip="撤销 (Ctrl+Z)"
            onClick={() => history("undo")}
          >
            <Undo2 />
          </button>
          <button
            type="button"
            data-action="redo"
            aria-label="重做"
            data-tip="重做 (Ctrl+Y)"
            onClick={() => history("redo")}
          >
            <Redo2 />
          </button>
        </>
      )}
      <div ref={panel} className="sim-emoji" popover="auto" aria-label="表情">
        {emoji.map((face) => (
          <button
            type="button"
            key={face}
            onClick={() => {
              panel.current!.hidePopover();
              insert(face);
            }}
          >
            {face}
          </button>
        ))}
      </div>
    </div>
  );
}
