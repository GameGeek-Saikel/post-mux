import type { EditorSpec } from "./types.ts";

function count(text: string) {
  // 保留 Markdown 标记和网址。按 UTF-16 估算，换行统一计一次。
  const length = text.replace(/\r\n?/g, "\n").length;
  const label = "消息长度估算 " + length + " / 2000";
  if (length <= 2000) return { label };
  const warning =
    length > 4000
      ? "预计超过 Nitro 的 4000 字符上限，请精简或拆分。"
      : "预计超过普通账号和 Nitro Basic 的 2000 字符上限。请精简、拆分或核对 Nitro 权益。";
  return { label, warning: warning + "粘贴长消息可能会转成文本附件。" };
}

export default {
  client: "桌面网页 · 文字频道",
  modes: ["markdown", "plain"],
  fields: ["message"],
  tools: ["bold", "italic", "strike", "code", "link", "quote", "heading", "bullet", "ordered"],
  placeholders: { message: "给 #频道发消息" },
  width: 890,
  font: 16,
  lineHeight: 1.375,
  accent: "#4752c4",
  manual: "核对服务器、频道和身份组提醒。Discord 仍会解析纯文本中的格式符号。在频道内按 Shift+Enter 换行。",
  evidence: "已在桌面网页暗色文字频道核对未发送的多行 Markdown、引用、空行和表情。未验证发送后的显示效果。",
  source: "https://support.discord.com/hc/en-us/articles/360034632292-Sending-Messages",
  count,
} satisfies EditorSpec;
