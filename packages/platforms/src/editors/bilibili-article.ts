import type { EditorSpec } from "./types.ts";

export default {
  client: "桌面网页 · 专栏",
  modes: ["rich", "plain"],
  fields: ["title", "body"],
  tools: ["heading", "bold", "italic", "ordered", "bullet", "quote", "link"],
  placeholders: { title: "请输入标题（建议30字以内）", body: "请输入正文" },
  titleRows: 1,
  counter: true,
  width: 561,
  font: 17,
  lineHeight: 24 / 17,
  accent: "#00aeec",
  manual: "请在创作中心核对专栏的排版、封面和投稿设置。",
  evidence: "已核对小标题、引用、粗体、斜体和列表。外链展开为完整网址，能否点击需在投稿页核对。字数按纯文本估算。",
  count(text) {
    const used = text.replace(/\r\n?/g, "\n").length;
    const label = used + "/100000";
    return used > 100000 ? { label, warning: "正文可能超出专栏字数上限，请在投稿页核对。" } : { label };
  },
} satisfies EditorSpec;
