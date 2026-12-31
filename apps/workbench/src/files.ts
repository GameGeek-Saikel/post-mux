import { mediaTypes, validateMedia, maxMediaBytes } from "@post-mux/platforms/src/media.ts";
import { current, exportMarkdown, exportWorkspace, type Asset, type Workspace } from "./model.ts";

export function download(ws: Workspace, format: "md" | "json") {
  const data = format === "md" ? current(ws) : undefined;
  const filename =
    format === "json"
      ? "post-mux-" + new Date().toISOString().slice(0, 10)
      : [data!.project.name, data!.release.version, ws.audience, ws.locale]
          .join("-")
          .replace(/[\\/:*?"<>|\x00-\x1F]/g, "_");
  const text = format === "json" ? exportWorkspace(ws) : exportMarkdown(ws);
  downloadText(
    text,
    filename + "." + format,
    format === "json" ? "application/json" : "text/markdown;charset=utf-8",
  );
}

export function downloadText(text: string, filename: string, type = "application/json") {
  const blob = new Blob([text], {
    type,
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export async function readAsset(file: File): Promise<Asset> {
  const type = file.type === "audio/x-wav" ? "audio/wav" : file.type === "audio/mp3" ? "audio/mpeg" : file.type;
  if (!Object.hasOwn(mediaTypes, type) || file.size > maxMediaBytes)
    throw Error("请选择图片、MP4、MOV、MP3、WAV、PDF 或 TXT，单文件不超过 32 MB。");
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("文件读取失败，请重新选择。"));
    reader.readAsDataURL(type === file.type ? file : file.slice(0, file.size, type));
  });
  validateMedia(src);
  if (!file.type.startsWith("image/")) return { id: crypto.randomUUID(), name: file.name, src };
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    throw new Error("图片无法解码，请检查 " + file.name);
  }
  return { id: crypto.randomUUID(), name: file.name, src };
}
