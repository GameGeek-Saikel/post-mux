import type { EditorSpec } from "./types.ts";

const characters = new Intl.Segmenter("zh", { granularity: "grapheme" });

export default {
  client: "QQ Windows 版 · 普通群聊",
  modes: ["plain"],
  fields: ["message"],
  labels: { message: "群消息" },
  placeholders: { message: "" },
  width: 568,
  font: 15,
  lineHeight: 1.5,
  accent: "#0099ff",
  manual: "本机回车换行。粘贴前请核对群名，图片、文件和成员提醒需在 QQ 中添加。",
  evidence: "已核对 Windows 聊天窗工具栏。普通群聊按纯文本和换行模拟，组合表情按一个字符估算。群聊粘贴及长度限制待复核。",
  source: "https://im.qq.com/index/#/windows",
  count(text) {
    let length = 0;
    for (const _ of characters.segment(text)) length++;
    const label = "约 " + length + " 字符";
    if (/[@＠]\s*(?:全体|所有)(?:成员|人)/u.test(text))
      return { label, warning: "含全体提醒文字。请移除后，在 QQ 群内单独确认提醒范围。" };
    if (text.includes("\ufffc"))
      return { label, warning: "消息含附件占位符。请移除占位符，并在 QQ 中重新添加图片或文件。" };
    if (/(?:^|\s)[@＠][\p{L}\p{N}_]/u.test(text))
      return { label, warning: "复制的 @ 名称只含文字。要提醒成员，请在 QQ 中选择对方。" };
    return { label };
  },
} satisfies EditorSpec;
