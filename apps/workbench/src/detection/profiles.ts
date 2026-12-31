import { fields, type Bindings, type Fingerprint } from "@post-mux/core/src/fields.ts";

export type Profile = { key: string; revision: number; rules: 1; bindings: Bindings; confirmed?: string[] };
export const contentTypes = ["帖子", "文章", "动态"] as const;
export type ContentType = (typeof contentTypes)[number];

type ExtensionStorage = {
  get(key: string): Promise<Record<string, unknown>>;
  set(data: Record<string, unknown>): Promise<void>;
};

function extensionStore() {
  const browser = (
    globalThis as { chrome?: { runtime?: { id?: string }; storage?: { local?: ExtensionStorage } } }
  ).chrome;
  return browser?.runtime?.id ? browser.storage?.local : undefined;
}

// 路径和编辑器只参与本机索引。查询串、片段和页面原文均不写入映射。
export async function scopeKey(identity: string, type: ContentType, page: URL = new URL(location.href)) {
  const path = page.pathname;
  const bytes = new TextEncoder().encode(JSON.stringify([page.protocol, page.host, path, type, identity]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "fields:v1:" + Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

function cleanFingerprint(raw: Fingerprint): Fingerprint {
  if (
    !raw ||
    !["text", "textarea", "rich", "file", "select", "button"].includes(raw.kind) ||
    typeof raw.signature !== "string" ||
    typeof raw.context !== "string" ||
    !Number.isSafeInteger(raw.count) ||
    raw.count < 1
  )
    throw new Error("本机控件特征格式有误");
  return { kind: raw.kind, signature: raw.signature, context: raw.context, count: raw.count };
}

function normalized(input: Bindings) {
  const output: Bindings = {};
  for (const field of fields) {
    const item = input[field];
    if (!item) continue;
    if (item.source === "ignore") output[field] = { source: "ignore" };
    else if (item.source === "manual" || item.source === "auto") {
      output[field] = { source: item.source, fingerprint: cleanFingerprint(item.fingerprint) };
    } else throw new Error("本机字段映射格式有误");
  }
  return output;
}

export function equivalent(a: Bindings, b: Bindings) {
  return JSON.stringify(normalized(a)) === JSON.stringify(normalized(b));
}

function decode(key: string, value: unknown): Profile | null {
  if (value === undefined) return null;
  const row = value as Profile;
  if (
    !row ||
    row.key !== key ||
    row.rules !== 1 ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 1 ||
    !row.bindings
  )
    throw new Error("无法读取此页的映射版本");
  const profile: Profile = { key, rules: 1, revision: row.revision, bindings: normalized(row.bindings) };
  if (Array.isArray(row.confirmed))
    profile.confirmed = fields.filter((field) => row.confirmed?.includes(field));
  return profile;
}

// 扩展重载会让旧页面的上下文失效。此时不得将映射交给网站的 IndexedDB。
async function localAccess(key: string, change?: (row: Profile | null) => Profile): Promise<Profile | null> {
  if (location.protocol === "chrome-extension:") {
    const store = extensionStore();
    if (!store) throw new Error("扩展存储不可用，请刷新页面后重试。");
    const existing = decode(key, (await store.get(key))[key]);
    if (!change) return existing;
    const next = change(existing);
    await store.set({ [key]: next });
    return next;
  }
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("post-mux-field-maps", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("profiles", { keyPath: "key" });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise<Profile | null>((resolve, reject) => {
      const tx = db.transaction("profiles", change ? "readwrite" : "readonly");
      const table = tx.objectStore("profiles");
      const get = table.get(key);
      let row: Profile | null = null;
      let failure: unknown;
      get.onsuccess = () => {
        try {
          row = decode(key, get.result);
          if (change) {
            row = change(row);
            table.put(row);
          }
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.onabort = () => reject(failure ?? tx.error);
      tx.oncomplete = () => resolve(row);
    });
  } finally {
    db.close();
  }
}

export const readProfile = (key: string) => localAccess(key);
export async function saveProfile(
  key: string,
  bindings: Bindings,
  revision: number,
  confirmed?: string[],
): Promise<Profile> {
  const next = normalized(bindings);
  const result = await localAccess(key, (row) => {
    if (
      row &&
      equivalent(row.bindings, next) &&
      (!confirmed || JSON.stringify(row.confirmed) === JSON.stringify(confirmed))
    ) {
      return row;
    }
    if ((row?.revision ?? 0) !== revision) throw new Error("其他窗口已更新映射，请关闭面板后重新打开");
    return { key, rules: 1, revision: revision + 1, bindings: next, ...(confirmed ? { confirmed } : {}) };
  });
  if (!result) throw new Error("未能写入映射");
  return result;
}
