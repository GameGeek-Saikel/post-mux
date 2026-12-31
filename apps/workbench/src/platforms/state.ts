import { nativeFields, specialError, validSettings, type Settings } from "@post-mux/platforms/src/special.ts";
import { tableImage } from "./table-image.ts";
import { validLayout, type Preferences } from "@post-mux/platforms/src/editors/index.ts";
import type { Field } from "@post-mux/platforms/src/editors/types.ts";
import {
  builtins,
  parseProfile,
  renderPost,
  safeLink,
  type PlatformProfile,
} from "@post-mux/platforms/src/render.ts";
import type { Audience, Draft, Locale, Project, Release, Workspace } from "../model.ts";

export type Connection = {
  platformId: string;
  mapKey: string;
  revision: number;
  lab: boolean;
  labView?: string;
};
type Scope = { locale: Locale; audience: Audience };
type Variant = Scope & {
  overrides: Partial<Record<Field, string>>;
  releaseUrl: string;
  editor?: Preferences;
  excluded?: string[];
  settings?: Settings;
};
type Frame = Scope &
  Draft & {
    name: string;
    version: string;
    contentType: string;
    account: string;
    destination: string;
    releaseUrl: string;
    settings?: Settings;
    combined: string;
    assets: { id: string; name: string }[];
  };
export type Entry = { at: number; state: "published" | "skipped" | "pending"; link: string; frame: Frame };
export type Destination = Scope & {
  id: string;
  platformId: string;
  account: string;
  destination: string;
  variants: Variant[];
  records: Entry[];
};
type Board = { projectId: string; releaseId: string; targets: Destination[] };
export type Preset = { name: string; ids: string[] };
export type Publishing = {
  presets?: Preset[];
  custom: PlatformProfile[];
  archived: string[];
  connections: Connection[];
  boards: Board[];
};
export function publishing(ws: Workspace): Publishing {
  return ws.publishing ?? { custom: [], archived: [], connections: [], boards: [] };
}
export function profiles(state: Publishing) {
  return [...builtins, ...state.custom];
}
export function initialTarget(profile: PlatformProfile): Destination {
  return {
    id: profile.id,
    platformId: profile.id,
    account: "",
    destination: "",
    locale: profile.locale.toLowerCase().startsWith("en") ? "en" : "zh",
    audience: "public",
    variants: [],
    records: [],
  };
}
function active(ws: Workspace, b: Board) {
  return ws.projectId === b.projectId && ws.releaseId === b.releaseId;
}
// 旧项目没有平台列表，沿用升级前可用的全部平台。
export function projectPlatforms(ws: Workspace) {
  return ws.projects.find(p => p.id === ws.projectId)?.platformIds ?? profiles(publishing(ws)).map(p => p.id);
}
export function setProjectPlatforms(ws: Workspace, ids: string[], state = publishing(ws)) {
  const existing = profiles(publishing(ws)).map(p => p.id);
  return writeState({
    ...ws,
    projects: ws.projects.map(p => p.id === ws.projectId
      ? { ...p, platformIds: [...new Set(ids)] }
      : p.platformIds ? p : { ...p, platformIds: existing }),
  }, state);
}
export function destinations(ws: Workspace) {
  if (!ws.releaseId) return [];
  const state = publishing(ws);
  const saved = state.boards.find((b) => active(ws, b))?.targets ?? [];
  const enabled = new Set(projectPlatforms(ws));
  return profiles(state)
    .filter((p) => enabled.has(p.id) && !state.archived.includes(p.id))
    .flatMap((profile) => {
      const primary = saved.find((t) => t.id === profile.id) ?? initialTarget(profile);
      const more = saved.filter((t) => t.id !== profile.id && t.platformId === profile.id);
      return [primary, ...more].map((target) => ({ profile, target }));
    });
}
export function writeState(ws: Workspace, state: Publishing): Workspace {
  return { ...ws, schemaVersion: 3, publishing: state };
}
export function storeTarget(ws: Workspace, target: Destination) {
  const state = publishing(ws);
  const board = state.boards.find((b) => active(ws, b)) ?? {
    projectId: ws.projectId,
    releaseId: ws.releaseId,
    targets: [],
  };
  const targets = board.targets.some((t) => t.id === target.id)
    ? board.targets.map((t) => (t.id === target.id ? target : t))
    : [...board.targets, target];
  return writeState(ws, {
    ...state,
    boards: [...state.boards.filter((b) => !active(ws, b)), { ...board, targets }],
  });
}
export function sameScope(a: Scope, b: Scope) {
  return a.audience === b.audience && a.locale === b.locale;
}
export function variant(target: Destination): Variant {
  return (
    target.variants.find((v) => sameScope(v, target)) ?? {
      audience: target.audience,
      locale: target.locale,
      overrides: {},
      releaseUrl: "",
    }
  );
}
export function withVariant(
  target: Destination,
  change: Partial<Pick<Variant, "overrides" | "releaseUrl" | "editor" | "excluded" | "settings">>,
) {
  return {
    ...target,
    variants: [...target.variants.filter((v) => !sameScope(v, target)), { ...variant(target), ...change }],
  };
}
// 只比较同一次更新中明确填在受限版本的发布链接。提示不回显受限数据。
export function restrictedUrls(ws: Workspace) {
  const items = publishing(ws).boards.find((b) => active(ws, b))?.targets ?? [];
  const links = new Set<string>();
  for (const target of items) {
    for (const v of target.variants) {
      if (v.audience !== "restricted" || !v.releaseUrl.trim()) continue;
      try {
        links.add(safeLink(v.releaseUrl));
      } catch {
        // 未完成的入口由平台稿校验，不能用半截网址匹配公开内容。
      }
    }
  }
  return links;
}

export function includesRestricted(value: string, links: Set<string>) {
  if (!links.size) return false;
  for (const match of value.replaceAll("&amp;", "&").matchAll(/https?:\/\/[^\s<>"'，。；、）\]]+/gi)) {
    try {
      const url = new URL(match[0].replace(/[).,;!]+$/, ""));
      url.hash = "";
      if (links.has(url.href)) return true;
    } catch {
      continue;
    }
  }
  return false;
}

export function compose(
  release: Release,
  profile: PlatformProfile,
  target: Destination,
  privateLinks = new Set<string>(),
) {
  const edition = release.editions[target.audience];
  const draft = edition.drafts[target.locale];
  const { overrides, releaseUrl, editor, excluded = [] } = variant(target);
  const selectedAssets = edition.assets.filter(asset => !excluded.includes(asset.id));
  const tables: typeof selectedAssets = [];
  const rendered = renderPost(profile, draft, release.version, releaseUrl, overrides, editor, rows => {
    if (!builtins.includes(profile) || profile.id === "qq-group" || tables.length >= 10) return;
    const file = tableImage(rows, tables.length + 1);
    if (!file) return;
    tables.push(file);
    return "见附表 " + tables.length;
  });
  const settings = variant(target).settings ?? {};
  const special = nativeFields(profile.id, rendered.tags, settings);
  const post = { ...rendered, special, settings };
  const invalid = specialError(profile.id, special);
  if (invalid) post.problems.push(invalid);
  if (profile.id === "heybox" && target.audience === "restricted" && settings.visibility === "所有人可见")
    post.problems.push("受限稿不能设置为所有人可见，请调整权限。");
  if (profile.id === "afdian" && target.audience === "restricted" && special.plan === "所有人可见")
    post.problems.push("赞助者稿不能设置为所有人可见，请更换方案。");
  selectedAssets.push(...tables);
  if (
    target.audience === "public" &&
    (Object.values(settings).some(value => includesRestricted(value, privateLinks)) ||
    (profile.id === "patreon" && includesRestricted(post.tags, privateLinks)) ||
    post.parts.some(({ output }) =>
      [output.text, output.plain, output.html].some((value) => includesRestricted(value, privateLinks)),
    ))
  ) {
    post.problems.push("公开稿含本次更新的受限发布链接。请检查链接、正文和平台模板。");
  }
  const frame: Frame = {
    name: profile.name,
    version: release.version,
    contentType: profile.contentType,
    account: target.account,
    destination: target.destination,
    locale: target.locale,
    audience: target.audience,
    releaseUrl,
    title: post.title,
    summary: post.summary,
    body: post.body,
    tags: post.tags,
    combined: post.combined,
    ...(Object.keys(settings).length ? { settings } : {}),
    assets: selectedAssets.map(({ id, name }) => ({ id, name })),
  };
  const history = target.records.filter((r) => sameScope(r.frame, target));
  const last = history[0];
  // 手动记录保留当时的文本与图序。内容、账号或目的地变化后，当前稿需重新核对。
  const changed = !!last && JSON.stringify(last.frame) !== JSON.stringify(frame);
  const status = !last || changed ? "pending" : last.state;
  return { post, frame, history, status, changed, edition, draft, selectedAssets, tables };
}

function valid(condition: unknown): asserts condition {
  if (!condition) throw new Error("平台稿、目标或历史记录格式不正确。");
}
function object(value: unknown, keys: string): asserts value is Record<string, unknown> {
  valid(value && typeof value === "object" && !Array.isArray(value));
  const names = keys.split(" ");
  valid(Object.keys(value).length === names.length && names.every((k) => Object.hasOwn(value, k)));
}
function str(v: unknown) {
  valid(typeof v === "string");
  return v;
}
function list<T>(data: unknown, decode: (x: unknown) => T, id?: (item: T) => string): T[] {
  valid(Array.isArray(data));
  const items = data.map(decode);
  if (id) valid(new Set(items.map(id)).size === items.length);
  return items;
}
function scope(data: Record<string, unknown>): Scope {
  const { locale, audience } = data;
  valid(locale === "zh" || locale === "en");
  valid(audience === "public" || audience === "restricted");
  return { locale, audience };
}
function decodeVariant(data: unknown, platformId: string): Variant {
  const hasEditor = !!data && typeof data === "object" && Object.hasOwn(data, "editor");
  const hasSettings = !!data && typeof data === "object" && Object.hasOwn(data, "settings");
  const hasExcluded = !!data && typeof data === "object" && Object.hasOwn(data, "excluded");
  object(data, "locale audience overrides releaseUrl" + (hasEditor ? " editor" : "") + (hasExcluded ? " excluded" : "") + (hasSettings ? " settings" : ""));
  if (hasSettings) valid(validSettings(platformId, data.settings));
  let editor: Preferences | undefined;
  if (hasEditor) {
    object(data.editor, "format fields");
    editor = data.editor as Preferences;
    if (platformId === "afdian" && JSON.stringify(editor.fields) === '["title","body","tags"]')
      editor = { ...editor, fields: ["title", "body"] };
    valid(validLayout(platformId, editor));
  }
  const value = data.overrides;
  valid(value && typeof value === "object" && !Array.isArray(value));
  const overrides: Variant["overrides"] = {};
  for (const [name, f] of Object.entries(value)) {
    valid(["title", "body", "tags", "summary", "message"].includes(name));
    overrides[name as Field] = str(f);
  }
  return {
    ...scope(data),
    overrides,
    ...(editor ? { editor } : {}),
    ...(hasSettings ? { settings: data.settings as Settings } : {}),
    ...(hasExcluded ? { excluded: list(data.excluded, str, (id) => id) } : {}),
    releaseUrl: str(data.releaseUrl),
  };
}
function decodeEntry(data: unknown, platformId: string): Entry {
  object(data, "at state link frame");
  const { at, state, frame: f } = data;
  valid(typeof at === "number" && Number.isSafeInteger(at) && at > 0 && at < 8.64e15);
  valid(state === "published" || state === "skipped" || state === "pending");
  const link = str(data.link);
  if (link) {
    valid(state === "published");
    safeLink(link);
  }
  const hasSettings = !!f && typeof f === "object" && Object.hasOwn(f, "settings");
  object(
    f,
    "name version contentType account destination locale audience releaseUrl title summary body tags combined assets" + (hasSettings ? " settings" : ""),
  );
  if (hasSettings) valid(validSettings(platformId, f.settings));
  const assets = list(
    f.assets,
    (a) => {
      object(a, "id name");
      return { id: str(a.id), name: str(a.name) };
    },
    (a) => a.id,
  );
  return {
    at,
    state,
    link,
    frame: {
      name: str(f.name),
      version: str(f.version),
      contentType: str(f.contentType),
      account: str(f.account),
      destination: str(f.destination),
      ...scope(f),
      releaseUrl: str(f.releaseUrl),
      title: str(f.title),
      summary: str(f.summary),
      body: str(f.body),
      tags: str(f.tags),
      combined: str(f.combined),
      ...(hasSettings ? { settings: f.settings as Settings } : {}),
      assets,
    },
  };
}
export function decodePublishing(value: unknown, projects: Project[], local: boolean): Publishing {
  const hasPresets = !!value && typeof value === "object" && Object.hasOwn(value, "presets");
  object(value, (local ? "custom archived connections boards" : "custom archived boards") + (hasPresets ? " presets" : ""));
  const custom = list(
    value.custom,
    (p) => parseProfile(p),
    (p) => p.id,
  );
  const ids = new Set([...builtins, ...custom].map((p) => p.id));
  const presets = hasPresets ? list(value.presets, item => {
    object(item, "name ids");
    const name = str(item.name);
    const members = list(item.ids, str, id => id);
    valid(name.length > 0 && name.length <= 40 && name === name.trim());
    valid(members.length > 0 && members.every(id => ids.has(id)));
    return { name, ids: members };
  }, preset => preset.name) : undefined;
  const archived = list(value.archived, str, (id) => id);
  valid(archived.every((id) => custom.some((p) => p.id === id)));
  const connections = local
    ? list(
        value.connections,
        (c) => {
          const hasView = !!c && typeof c === "object" && Object.hasOwn(c, "labView");
          object(c, "platformId mapKey lab revision" + (hasView ? " labView" : ""));
          const { lab, revision } = c;
          const platformId = str(c.platformId),
            mapKey = str(c.mapKey);
          valid(
            ids.has(platformId) &&
              /^fields:v1:[a-f0-9]{64}$/.test(mapKey) &&
              typeof lab === "boolean" &&
              typeof revision === "number" &&
              Number.isSafeInteger(revision) &&
              revision > 0,
          );
          if (hasView) {
            const labView = str(c.labView);
            valid(
              lab &&
                /^(plain|rich|delayed|multiple|draft|redesign)\/(duplicate|moved|removed)\/(zh|en)$/.test(
                  labView,
                ),
            );
            return { platformId, mapKey, revision, lab, labView };
          }
          return { platformId, mapKey, revision, lab };
        },
        (c) => c.platformId,
      )
    : [];
  const boards = list(
    value.boards,
    (b) => {
      object(b, "projectId releaseId targets");
      const projectId = str(b.projectId),
        releaseId = str(b.releaseId);
      valid(projects.find((p) => p.id === projectId)?.releases.some((r) => r.id === releaseId));
      const targets = list(
        b.targets,
        (t) => {
          object(t, "id platformId account destination locale audience variants records");
          const id = str(t.id),
            platformId = str(t.platformId);
          valid(ids.has(platformId) && (id === platformId || /^target\.[0-9a-f-]{36}$/.test(id)));
          return {
            id,
            platformId,
            account: str(t.account),
            destination: str(t.destination),
            ...scope(t),
            variants: list(
              t.variants,
              (v) => decodeVariant(v, platformId),
              (v) => v.locale + v.audience,
            ),
            records: list(t.records, entry => decodeEntry(entry, platformId)),
          };
        },
        (t) => t.id,
      );
      return { projectId, releaseId, targets };
    },
    (b) => JSON.stringify([b.projectId, b.releaseId]),
  );
  return { custom, archived, connections, boards, ...(presets ? { presets } : {}) };
}
