import type { Asset } from "./model.ts";
import { mediaKind } from "@post-mux/platforms/src/media.ts";

export function AssetPreview({ asset, large = false }: { asset: Asset; large?: boolean }) {
  const kind = mediaKind(asset.src);
  if (kind === "image") return <img className={large ? "large-asset" : undefined} src={asset.src} alt={asset.name} />;
  if (large && kind === "video") return <video controls className="large-asset" src={asset.src} />;
  if (large && kind === "audio") return <audio controls src={asset.src} />;
  return <strong aria-label={asset.name}>{kind === "attachment" ? "附件" : kind === "audio" ? "音频" : "视频"}</strong>;
}
