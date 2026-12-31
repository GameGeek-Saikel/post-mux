export const declarations = {
  visibility: ["权限设置", "所有人可见", "仅粉丝可见", "仅自己可见"],
  authorship: ["内容声明", "原创", "转载"],
  repost: ["转载权限", "未经授权禁止转载或摘编", "转载请注明作者及出处"],
  notice: ["其他声明", "包含AI辅助创作", "包含剧透", "虚构演绎，仅供娱乐"],
} as const;

export const afdianOptions = {
  plan: ["选择方案", "所有人可见", "所有赞助者"],
  preview: ["文字预览", "开启", "关闭"],
  album: ["加入作品集"],
} as const;
const choices = { ...declarations, ...afdianOptions };

export type Setting = keyof typeof choices | "topic" | "communities" | "topics" | "flair";
export type Settings = Partial<Record<Setting, string>>;
export const settingKeys: Record<string, Setting[]> = {
  bilibili: ["topic"],
  "bilibili-article": ["topic"],
  heybox: ["communities", "topics", "visibility", "authorship", "repost", "notice"],
  afdian: ["plan", "preview", "album"],
  reddit: ["flair"],
};

export function validSettings(id: string, value: unknown): value is Settings {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.entries(value).every(([key, v]) => settingKeys[id]?.includes(key as Setting) &&
      typeof v === "string" && (key === "album" || key === "plan" || !Object.hasOwn(choices, key) ||
        choices[key as keyof typeof choices].some((option, i) => i > 0 && option === v)));
}

export function splitTags(value: string) {
  return [...new Set(value.split(/[,，、\n]/u).map(t => t.trim()).filter(Boolean))];
}
export function suggestions(value: string) {
  return splitTags(value.replace(/#\s+#/g, "、")).map(t => t.replace(/^#|#$/g, "")).filter(Boolean);
}

export type Special = Partial<Record<keyof typeof choices, string>> & {
  topics?: string[];
  tags?: string[];
  communities?: string[];
};
export function nativeFields(id: string, tags: string, settings: Settings): Special {
  const { topic, topics, communities, flair, ...choices } = settings;
  if (id === "patreon" && tags.trim()) return { tags: splitTags(tags) };
  if ((id === "bilibili" || id === "bilibili-article") && topic?.trim()) return { topics: suggestions(topic) };
  if (id === "afdian") return Object.fromEntries(Object.entries(choices).map(([k,v]) => [k,v.trim()]));
  if (id !== "heybox") return {};
  return {
    ...choices,
    ...(communities?.trim() ? { communities: splitTags(communities) } : {}),
    ...(topics?.trim() ? { topics: suggestions(topics) } : {}),
  };
}

export function specialError(id: string, input: Special) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "特殊字段格式无效。";
  for (const [key, value] of Object.entries(input)) {
    const limit = key === "tags" && id === "patreon" ? 50 :
      key === "topics" && ["bilibili", "bilibili-article"].includes(id) ? 1 :
      id === "heybox" ? (key === "topics" ? 5 : key === "communities" ? 2 : 0) : 0;
    if (limit) {
      const label = key === "tags" ? "标签" : key === "communities" ? "社区" : "话题";
      if (!Array.isArray(value) || !value.length || value.length > limit || new Set(value).size !== value.length)
        return label + "需选择 1 至 " + limit + " 个不同的名称。";
      const max = key === "tags" ? 25 : 80;
      if (value.some(t => typeof t !== "string" || !t || t.trim() !== t || [...t].length > max ||
        /[\u0000-\u001f\u007f\u2028\u2029]/u.test(t) || /[\uD800-\uDFFF]/u.test(t)))
        return "每个" + label + "最多 " + max + " 个字符，不能包含换行或控制符。";
    } else if (id === "afdian" && (key === "album" || key === "plan")) {
      if (typeof value !== "string" || !value || value !== value.trim() || value.length > 160 ||
        /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(value)) return "请填写单行完整的方案或作品集名称。";
      if (key === "plan" && value !== "所有人可见" && value !== "所有赞助者" &&
        !/^￥\d+(?:\.\d+)? 及以上 - .+$/u.test(value)) return "请照抄爱发电方案的完整名称，包含金额和档位名。";
    } else if (!Object.hasOwn(choices, key) || !validSettings(id, { [key]: value })) {
      return "该平台不支持所选发布设置。";
    }
  }
  return "";
}
export function specialRows(fields: Special) {
  return Object.entries(fields).map(([key, value]) => ({
    label: key === "topics" ? "话题" : key === "tags" ? "标签" : key === "communities" ? "社区" :
      choices[key as keyof typeof choices][0],
    values: Array.isArray(value) ? value : [value],
  }));
}
