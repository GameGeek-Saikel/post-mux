import type { EditorSpec } from "./types.ts";

// 小黑盒会合并纯文本的连续换行。附上普通段落，不把原稿当作 HTML 解析。
export function heyboxParagraphs(text: string): string {
  if (!/[\r\n]/.test(text)) return "";
  return text
    .split(/\r\n?|\n/)
    .map((line) => "<p>" + line.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") + "</p>")
    .join("");
}

export default {
  client: "桌面网页 · 图文",
  fields: ["title", "body", "tags"],
  modes: ["plain"],
  titleMaxLength: 30,
  labels: { tags: "关联话题" },
  placeholders: { title: "填写标题", body: "正文文案", tags: "添加话题" },
  width: 636,
  font: 16,
  lineHeight: 25 / 16,
  accent: "#273242",
  manual:
    "输入可能自动保存。请在图集选封面，在右侧指定社区（最多 2 个）、话题（最多 5 个）和发布设置。@ 用户和游戏卡片需在平台插入。",
  evidence:
    "已实测图文页的标题、分段、空行、列表文字、网址和表情。多行正文附带普通段落以保留空行，Markdown 不会自动排版。",
} satisfies EditorSpec;
