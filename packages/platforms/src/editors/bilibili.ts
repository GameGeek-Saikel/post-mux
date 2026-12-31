import type { EditorSpec } from "./types.ts";

export default {
  client: "桌面网页 · 动态",
  modes: ["plain"],
  fields: ["title", "body", "tags"],
  labels: { tags: "话题" },
  placeholders: {
    title: "好的标题更容易获得支持，选填20字",
    body: "有什么想和大家分享的？",
    tags: "# 选择话题",
  },
  titleMaxLength: 20,
  counter: true,
  width: 556,
  font: 15,
  lineHeight: 1.6,
  accent: "#00aeec",
  manual: "标题选填，最多 20 字。在右侧指定一个原生话题，UIA 仅关联唯一同名项。粘贴 #话题# 只会传递文字。",
  evidence: "桌面网页实测保留空行，去掉粗体与列表样式。计数按一次粘贴到空框估算，包含网页补入的尾空格。",
  count(text) {
    const visible = text.replace(/\u200b/g, "");
    // 空框粘贴后网页会补入一个空格。只在计数时模拟，复制内容保持原样。
    const label = String(visible ? visible.replace(/\r\n?/g, "\n").length + 1 : 0);
    return visible !== text
      ? { label, warning: "含零宽空格，计数已忽略。复制前请检查是否为编辑器占位符。" }
      : { label };
  },
} satisfies EditorSpec;
