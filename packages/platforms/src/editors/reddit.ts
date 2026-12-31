import type { EditorSpec } from "./types.ts";

export default {
  client: "桌面网页 · 社区文字帖",
  modes: ["rich", "markdown", "plain"],
  fields: ["title", "body"],
  titleRows: 1,
  titleMaxLength: 300,
  tools: ["bold", "italic", "strike", "heading", "link", "bullet", "ordered", "quote", "code"],
  placeholders: { title: "标题", body: "正文文本" },
  width: 732,
  font: 16,
  lineHeight: 1.25,
  accent: "#0045ac",
  manual: "在目的地填 r/社区名可直达社区发帖页。粘贴源码前切换到 Markdown，按版规补充标记和媒体。",
  evidence: "已在桌面网页核对标题和富文本粘贴，含小标题、引用、强调、列表和链接。社区要求可能不同。",
  source: "https://support.reddithelp.com/hc/en-us/articles/205191185-How-do-I-format-my-comment-or-post",
  count(text) {
    const label = `约 ${Array.from(text).length} 字符`;
    return text.includes(">!") && text.includes("!<")
      ? { label, warning: "检测到 Reddit 剧透标记。请在平台预览中确认内容已遮挡。" }
      : { label };
  },
} satisfies EditorSpec;
