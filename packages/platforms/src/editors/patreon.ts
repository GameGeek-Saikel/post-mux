import type { EditorSpec } from "./types.ts";

export default {
  client: "桌面网页 · 会员帖",
  modes: ["rich", "plain"],
  fields: ["title", "summary", "body"],
  titleRows: 1,
  titleMaxLength: 512,
  tools: ["heading", "quote", "bold", "italic", "strike", "bullet", "ordered", "link"],
  labels: { summary: "导语" },
  placeholders: {
    title: "标题",
    summary: "可选",
    body: "开始撰写",
  },
  width: 760,
  font: 18,
  lineHeight: 1.6,
  accent: "#020202",
  manual:
    "打开新帖可能自动保存空白草稿。导语贴在正文开头。公开预览从公开稿单独复制，受限稿虚线下的内容放在付费墙下。请在 Patreon 核对付费墙、会员档位、头图和邮件预览。",
  evidence: "已实测桌面端标题及富文本正文，含引用、列表、强调和链接。导语是本地可选段落，虚线只标记付费墙位置。",
  source: "https://support.patreon.com/hc/en-us/articles/115004048046-Posting-to-your-Patreon",
} satisfies EditorSpec;
