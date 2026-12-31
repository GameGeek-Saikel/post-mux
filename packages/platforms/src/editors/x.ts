import type { EditorSpec } from "./types.ts";

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
// twitter-text v3 的单权重区间。复合表情按一个字素处理。
const single = /[\u0000-\u10ff\u2000-\u200d\u2010-\u201f\u2032-\u2037]/u;
const emoji = /[\p{Emoji_Presentation}\u20e3\ufe0f]/u;

function count(text: string) {
  // 按网页输入框的换行方式估算。只改计数时的副本，保留原稿。
  const normalized = text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(
      /(?:https?:\/\/|(?<![\w.@])www\.)[^\s<>"，。！？、；：（）「」【】“”]+/giu,
      (match) => {
        const tail = match.match(/[.,;:!?]*$/u)?.[0] ?? "";
        const url = match.slice(0, match.length - tail.length);
        const closing = (url.match(/\)/g)?.length ?? 0) - (url.match(/\(/g)?.length ?? 0);
        const outside = Math.min(Math.max(0, closing), url.match(/\)*$/)?.[0].length ?? 0);
        const address = url.slice(0, url.length - outside);
        if (!URL.canParse(/^www\./i.test(address) ? "https://" + address : address)) return match;
        return "x".repeat(23) + ")".repeat(outside) + tail;
      },
    );
  let length = 0;
  for (const { segment } of graphemes.segment(normalized)) {
    if (emoji.test(segment)) length += 2;
    else for (const char of segment) length += single.test(char) ? 1 : 2;
  }
  const label = "加权长度估算 " + length + " / 280";
  if (length <= 280) return { label, used: length };
  return { label, used: length, warning: "预计超出普通短帖上限 " + (length - 280) + "，请精简或拆分。原文已保留。" };
}

export default {
  client: "桌面网页 · 普通短帖",
  modes: ["plain"],
  fields: ["message"],
  placeholders: { message: "What’s happening?" },
  width: 600,
  font: 20,
  lineHeight: 1.2,
  counter: true,
  accent: "#0f1419",
  manual: "请在 X 核对提及对象、话题和链接，再手动添加配图。长帖权限需另行确认。",
  evidence: "已核对网页发布弹窗与单框排版。按普通短帖估算，中日韩文字和表情计 2，带协议或 www. 的网址按 23 计。实际粘贴待复核。",
  source: "https://docs.x.com/fundamentals/counting-characters",
  count,
} satisfies EditorSpec;
