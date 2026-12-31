import type { PlatformProfile } from "@post-mux/platforms/src/render.ts";

// 只提取发帖所需的路径段。旧稿里的目的地仍可以是普通备注。
const channel = /^(?:https:\/\/discord\.com\/channels\/)?([1-9]\d{16,19})\/([1-9]\d{16,19})\/?$/i;
const community = /^(?:https:\/\/(?:www\.)?reddit\.com\/|\/)?r\/([a-z0-9_]{2,21})\/?$/i;

// 仅在显示时区分动态和专栏，保留旧稿与发布记录里的原平台名。
export function platformName(id: string, name: string) {
  return id === "bilibili" ? name + "动态" : name;
}

export function groupNumber(value: string) {
  return /^[1-9]\d{4,11}$/.test(value) ? value : "";
}

export function destinationTitle(id: string) {
  if (id === "discord") return "Discord 频道";
  if (id === "reddit") return "Reddit 社区";
  if (id === "qq-group") return "QQ 群号";
  return "账号与目的地";
}

export function destinationLabel(id: string) {
  if (id === "discord") return "频道链接";
  if (id === "reddit") return "社区";
  if (id === "qq-group") return "群号";
  return "目的地";
}

export function destinationHint(id: string) {
  if (id === "bilibili" || id === "bilibili-article") return "使用 B 站固定投稿入口，无需填写。";
  if (id === "discord") return "https://discord.com/channels/服务器ID/频道ID";
  if (id === "reddit") return "例如 r/gamedev，留空时在 Reddit 选择社区";
  if (id === "heybox") return "关联社区，最多 2 个";
  if (id === "qq-group") return "请输入数字群号";
  return "例如 开发日志板块";
}

export function destinationError(id: string, value: string) {
  if (id === "qq-group" && value && !groupNumber(value)) return "请填写数字群号。";
  if (id === "discord" && !channel.test(value) && /[:/?#]|^\d+$/.test(value))
    return "请复制文字频道链接，需要服务器 ID 和频道 ID。";
  if (id === "reddit" && !community.test(value) && /[:/?#]/.test(value))
    return "请填写 r/社区名，或粘贴社区主页链接。";
  return "";
}

export function composeUrl(profile: Pick<PlatformProfile, "id" | "editorUrl">, destination: string) {
  if (profile.id === "discord") {
    const parts = channel.exec(destination);
    return parts ? "https://discord.com/channels/" + parts[1] + "/" + parts[2] : undefined;
  }
  if (profile.id === "reddit") {
    const name = community.exec(destination)?.[1];
    if (name) return "https://www.reddit.com/r/" + name + "/submit/?type=TEXT";
  }
  return profile.editorUrl;
}
