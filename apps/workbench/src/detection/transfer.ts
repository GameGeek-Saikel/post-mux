import { readProfile, type ContentType, type Profile } from "./profiles.ts";

export type Setup = {
  name: string;
  editorUrl: string;
  locale: "zh-CN" | "en";
  contentType: string;
  mapKey: string;
  revision: number;
  lab: boolean;
  labView?: string;
  fields: string[];
};

const visible = ["title", "body", "tags", "images", "category"] as const;
const types = { 帖子: "post", 文章: "article", 动态: "dynamic" } as const;
const prefix = "post-mux.setup:";
// 只传递模拟器已知选项，不保留完整搜索串或外站参数。
function labView(language: string) {
  const params = new URL(location.href).searchParams;
  const scene = params.get("scene") ?? "plain";
  const layout = params.get("layout") ?? "duplicate";
  return [
    ["plain", "rich", "delayed", "multiple", "draft", "redesign"].includes(scene) ? scene : "plain",
    ["duplicate", "moved", "removed"].includes(layout) ? layout : "duplicate",
    /^en\b/i.test(language) ? "en" : "zh",
  ].join("/");
}
const unavailable = "平台信息已失效，请从识别面板或扩展中重新打开。";
type Envelope = { expires: number; setup: Setup };
type Listener = (
  message: { type?: string; hash?: string },
  sender: { id?: string; tab?: unknown },
  reply: (tab: { id: number; windowId: number }) => void,
) => boolean | void;
type Browser = {
  runtime: {
    id: string;
    sendMessage(data: unknown): Promise<boolean>;
    onMessage: { addListener(fn: Listener): void; removeListener(fn: Listener): void };
  };
  tabs: { getCurrent(): Promise<{ id: number; windowId: number }> };
  storage: {
    session: { get(key: string): Promise<Record<string, Envelope>>; remove(key: string): Promise<void> };
  };
};

function extension() {
  const api = (globalThis as { chrome?: Browser }).chrome;
  if (!api?.runtime?.id) throw Error("扩展已失效，请重新打开识别面板。");
  return api;
}

export async function checkMapping(mapKey: string): Promise<{ revision: number; fields: string[] } | null> {
  if (!/^fields:v1:[a-f0-9]{64}$/.test(mapKey)) return null;
  const profile = await readProfile(mapKey);
  if (!profile) return null;
  const fields = visible.filter((field) => {
    const bound = profile.bindings[field];
    return bound && bound.source !== "ignore" && (!profile.confirmed || profile.confirmed.includes(field));
  });
  return { revision: profile.revision, fields };
}

export async function openSetup(profile: Profile, type: ContentType, language: string, matched: string[]) {
  const setup: Setup = {
    name: "模拟发帖页",
    editorUrl: "",
    locale: /^en\b/i.test(language) ? "en" : "zh-CN",
    contentType: types[type],
    mapKey: profile.key,
    revision: profile.revision,
    lab: true,
    labView: labView(language),
    fields: visible.filter((field) => matched.includes(field)),
  };
  if (location.protocol === "chrome-extension:") {
    const ok = await extension().runtime.sendMessage({ type: "platform-setup", setup });
    if (!ok) throw Error("工作台未打开，请重试。");
    return;
  }
  const token = crypto.randomUUID();
  const data: Envelope = { expires: Date.now() + 300_000, setup };
  const locks = await navigator.locks?.query();
  if (locks?.held?.some((item) => item.name === "post-mux-workspace")) {
    const channel = new BroadcastChannel(prefix);
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(reject, 2000);
        channel.onmessage = (e) => {
          if (e.data !== token) return;
          window.clearTimeout(timer);
          resolve();
        };
        channel.postMessage({ token, data });
      });
    } finally {
      channel.close();
    }
    return;
  }
  sessionStorage.setItem(prefix + token, JSON.stringify(data));
  location.assign("./index.html#setup=" + token);
}

// Only the workbench holding the workspace lock installs this listener.
export function listenForSetup(): () => void {
  if (location.protocol === "chrome-extension:") {
    const api = extension();
    const listener: Listener = (message, sender, reply) => {
      if (sender.id !== api.runtime.id || sender.tab || message?.type !== "locate-workbench") return;
      if (message.hash && /^#setup=[a-f0-9-]{36}$/.test(message.hash)) location.hash = message.hash;
      void api.tabs.getCurrent().then(reply);
      return true;
    };
    api.runtime.onMessage.addListener(listener);
    return () => api.runtime.onMessage.removeListener(listener);
  }
  const channel = new BroadcastChannel(prefix);
  channel.onmessage = (e) => {
    const { token, data } = e.data ?? {};
    if (!/^[a-f0-9-]{36}$/.test(token) || !data?.setup?.lab) return;
    sessionStorage.setItem(prefix + token, JSON.stringify(data));
    location.hash = "setup=" + token;
    channel.postMessage(token);
  };
  return () => channel.close();
}

export async function takeSetup(token: string): Promise<Setup> {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(token)) throw Error(unavailable);
  const key = prefix + token;
  let item: Envelope | undefined;
  if (location.protocol === "chrome-extension:") {
    const session = extension().storage.session;
    item = (await session.get(key))[key];
    if (item) await session.remove(key);
  } else {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (raw) item = JSON.parse(raw);
  }
  if (!item?.setup || !Number.isFinite(item.expires) || item.expires <= Date.now()) throw Error(unavailable);
  const { name, editorUrl, locale, contentType, mapKey, revision, lab, fields } = item.setup;
  if (!name || !["post", "article", "dynamic"].includes(contentType) || !["en", "zh-CN"].includes(locale))
    throw Error(unavailable);
  if (!lab && (mapKey || location.protocol !== "chrome-extension:")) throw Error(unavailable);
  const saved = await checkMapping(mapKey);
  if (mapKey && saved?.revision !== revision) throw Error("本机映射版本已变化，请重新识别。");
  return {
    name,
    editorUrl: lab ? "" : editorUrl,
    locale,
    contentType,
    mapKey,
    lab,
    ...(lab && item.setup.labView ? { labView: item.setup.labView } : {}),
    revision: saved?.revision ?? 0,
    fields: saved?.fields.filter((field) => fields.includes(field)) ?? [],
  };
}
