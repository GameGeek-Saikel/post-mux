export const mediaTypes = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/quicktime": "mov", "audio/mpeg": "mp3", "audio/wav": "wav",
  "application/pdf": "pdf", "text/plain": "txt",
} as const;
export type Mime = keyof typeof mediaTypes;
export type MediaKind = "image" | "video" | "audio" | "attachment";
export const maxMediaBytes = 32 * 1024 * 1024;

export function mediaKind(src: string): MediaKind {
  const kind = src.slice(5, src.indexOf("/"));
  return kind === "image" || kind === "video" || kind === "audio" ? kind : "attachment";
}

export function validateMedia(src: string) {
  const split = src.indexOf(",");
  const mime = src.slice(5, split - 7) as Mime;
  if (!Object.hasOwn(mediaTypes, mime) || src.slice(0, split) !== "data:" + mime + ";base64")
    throw Error("不支持的本地素材类型。");
  const data = src.slice(split + 1);
  const bytes = data.length * 0.75 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  if (bytes > maxMediaBytes || !data || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
    throw Error("素材为空、编码有误或超过单文件 32 MB。");
  if (mime.startsWith("image/") && bytes > 10 * 1024 * 1024) throw Error("单张图片不能超过 10 MB。");
  const h = atob(data.slice(0, 24));
  const matches = {
    "image/png": h.startsWith("\x89PNG\r\n\x1a\n"),
    "image/jpeg": h.startsWith("\xff\xd8\xff"),
    "image/webp": h.startsWith("RIFF") && h.slice(8, 12) === "WEBP",
    "image/gif": /^GIF8[79]a/.test(h),
    "video/mp4": h.slice(4, 8) === "ftyp",
    "video/quicktime": ["ftyp", "moov", "mdat"].includes(h.slice(4, 8)),
    "audio/mpeg": h.startsWith("ID3") || (h.charCodeAt(0) === 255 && (h.charCodeAt(1) & 224) === 224),
    "audio/wav": h.startsWith("RIFF") && h.slice(8, 12) === "WAVE",
    "application/pdf": h.startsWith("%PDF-"),
    "text/plain": !h.includes("\0"),
  };
  if (!matches[mime]) throw Error("文件头与声明的格式不符。");
  return { mime, bytes, extension: mediaTypes[mime], data };
}

export function placement(site: string, kind: MediaKind) {
  if (site === "discord") return "附件";
  if (site === "patreon") return kind === "attachment" ? "附件" : "正文";
  if (site === "x" && ["image","video"].includes(kind)) return "帖子媒体";
  if (site === "reddit" && ["image","video"].includes(kind)) return "正文";
  if (kind !== "image") return "";
  if (site === "bilibili" || site === "heybox") return "配图";
  return ["afdian","bilibili-article"].includes(site) ? "正文" : "";
}

export function mediaError(site: string, sources: string[], format: string) {
  const kinds = sources.map(mediaKind);
  if (!kinds.length) return "";
  if (kinds.some(k => !placement(site, k))) {
    if (kinds.includes("attachment")) return "当前编辑器尚未适配 PDF、TXT 附件。请排除文件，需要时在正文中提供链接。";
    if (site === "bilibili-article") return "站内视频或音乐需使用 BV / au 链接。请补充链接并排除本地文件。";
    if (site === "heybox") return "图文只接收图片，视频需独立投稿。请排除不兼容素材。";
    return "当前编辑器无法接收部分素材。请改用远程链接或排除不兼容文件。";
  }
  if (site === "reddit" && format === "markdown") return "正文媒体需要富文本编辑器。请切换模式或排除文件。";
  if (site === "bilibili" && kinds.length > 9) return "动态配图请控制在九张以内。";
  if (site === "x" && kinds.length > 4) return "短帖最多按四个媒体项填写，请调整选择。";
  if (sources.length > 10) return "每次辅助填写最多处理 10 个文件。";
  if (sources.reduce((n,s) => n + s.length, 0) > 45 * 1024 * 1024) return "素材总量过大，请减少文件。";
  return "";
}
