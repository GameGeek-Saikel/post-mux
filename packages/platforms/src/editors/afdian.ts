import type { EditorSpec } from "./types.ts";

export default {
  client: "桌面网页 · 写文章",
  modes: ["rich", "plain"],
  fields: ["title", "body"],
  tools: ["heading", "bold", "italic", "ordered", "bullet", "quote", "rule", "link"],
  counter: true,
  placeholders: {
    title: "标题（选填，所有人可见）",
    body: "写点什么...",
  },
  width: 640,
  font: 16,
  lineHeight: 1.7,
  accent: "#946ce6",
  manual: "标题和封面所有人可见。请核对可见范围、作品集和文字预览。未指定的设置保持平台原状。",
  evidence: "已实测文章标题及富文本正文，含引用、列表、强调和链接。页面可能恢复旧稿。文章页未见标签输入框，不输出草稿标签。",
  source: "https://guide.afdian.com/creator/tier-rule",
} satisfies EditorSpec;
