import type { Asset } from "../model.ts";

// 只绘制本地纯文字。需要点击的链接仍保留在正文中。
export function tableImage(rows: string[][], index: number): Asset | undefined {
  if (typeof document === "undefined" || rows.length > 36 || rows.length < 2) return;
  const cols = Math.max(...rows.map(row => row.length));
  if (cols > 12 || rows.some(row => row.some(value => value.length > 80 || /https?:|[\r\n]/i.test(value)))) return;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const font = '24px "Microsoft YaHei", system-ui, sans-serif';
  ctx.font = "bold " + font;
  const widths = Array.from({length: cols}, (_, i) =>
    Math.ceil(Math.max(76, ...rows.map(row => ctx.measureText(row[i] || "—").width + 48))));
  const width = widths.reduce((a,b) => a+b, 0);
  if (width > 2400) return;
  canvas.width = width;
  canvas.height = rows.length * 64;
  ctx.textBaseline = "middle";
  rows.forEach((row, y) => {
    ctx.fillStyle = !y ? "#193149" : y % 2 ? "#ffffff" : "#edf3f8";
    ctx.fillRect(0, y * 64, width, 64);
    ctx.fillStyle = y ? "#132d46" : "#ffffff";
    ctx.font = y ? font : "bold " + font;
    let x = 24;
    widths.forEach((w,i) => {
      ctx.fillText(row[i] || "—", x, y * 64 + 32);
      x += w;
    });
  });
  let key = 0;
  for (const ch of JSON.stringify(rows)) key = (Math.imul(31, key) + ch.codePointAt(0)!) >>> 0;
  const src = canvas.toDataURL("image/png");
  if (!src.startsWith("data:image/png;base64,") || src.length > 13_000_000) return;
  return { id: "table-" + index + "-" + key, name: "表格-" + index + ".png", src };
}
