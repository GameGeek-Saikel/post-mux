import { validateMedia } from "@post-mux/platforms/src/media.ts";
import { decodePublishing, profiles, publishing, type Publishing } from "./platforms/state.ts";
export type Locale = "zh" | "en";
export type Audience = "public" | "restricted";
export type Asset = { id: string; name: string; src: string };
export type Draft = { title: string; summary: string; body: string; tags: string };
export type Edition = { drafts: Record<Locale, Draft>; assets: Asset[] };
export type Release = {
  archived?: boolean;
  id: string;
  version: string;
  kind: string;
  editions: Record<Audience, Edition>;
  updatedAt: number;
};
export type Project = { archived?: boolean; temporary?: boolean; id: string; name: string; platformIds?: string[]; releases: Release[] };
export type Workspace = {
  schemaVersion: 2 | 3;
  publishing?: Publishing;
  projects: Project[];
  projectId: string;
  releaseId: string;
  locale: Locale;
  audience: Audience;
};

function newDraft(): Draft {
  return { title: "", summary: "", body: "", tags: "" };
}

function newEdition(): Edition {
  return { drafts: { zh: newDraft(), en: newDraft() }, assets: [] };
}

export function createRelease(version: string, kind: string): Release {
  return {
    id: crypto.randomUUID(),
    version,
    kind,
    editions: { public: newEdition(), restricted: newEdition() },
    updatedAt: Date.now(),
  };
}

export function createProject(name: string, version: string, kind: string): Project {
  return { id: crypto.randomUUID(), name, platformIds: [], releases: [createRelease(version, kind)] };
}

export function current(ws: Workspace) {
  const project = ws.projects.find((p) => p.id === ws.projectId);
  const release = project?.releases.find((r) => r.id === ws.releaseId);
  if (!project || !release || project.archived || release.archived) throw new Error("找不到当前项目或对应的更新。");
  const edition = release.editions[ws.audience];
  return { project, release, edition, draft: edition.drafts[ws.locale] };
}

function check(ok: unknown, message = "备份中的字段格式不正确。"): asserts ok {
  if (!ok) throw new Error(message);
}

function fields(data: unknown, keys: string): asserts data is Record<string, unknown> {
  check(data && typeof data === "object" && !Array.isArray(data));
  const expected = keys.split(" ");
  check(
    Object.keys(data).length === expected.length && expected.every((k) => Object.hasOwn(data, k)),
    "备份包含未知字段或缺少必填字段。",
  );
}

function text(value: unknown, allowEmpty = false): string {
  check(typeof value === "string" && (allowEmpty || value.trim().length > 0));
  return value;
}

function items<T extends { id: string }>(data: unknown, decode: (item: unknown) => T): T[] {
  check(Array.isArray(data));
  const list = data.map(decode);
  check(new Set(list.map((item) => item.id)).size === list.length, "同一列表中存在重复 ID。");
  return list;
}

const checkedMedia = new WeakMap<object, string>();

function asset(data: unknown): Asset {
  fields(data, "id name src");
  const src = text(data.src);
  if (checkedMedia.get(data) !== src) {
    validateMedia(src);
    checkedMedia.set(data, src);
  }
  const result = { id: text(data.id), name: text(data.name), src };
  checkedMedia.set(result, src);
  return result;
}

function draft(data: unknown): Draft {
  fields(data, "title summary body tags");
  return {
    title: text(data.title, true),
    summary: text(data.summary, true),
    body: text(data.body, true),
    tags: text(data.tags, true),
  };
}

function edition(data: unknown): Edition {
  fields(data, "drafts assets");
  fields(data.drafts, "zh en");
  return {
    drafts: { zh: draft(data.drafts.zh), en: draft(data.drafts.en) },
    assets: items(data.assets, asset),
  };
}

// v1 只有公开稿。保留原文和素材顺序，受限版本从空稿开始。
function release(data: unknown, legacy: boolean): Release {
  const archived = !!data && typeof data === "object" && Object.hasOwn(data, "archived");
  fields(data, (legacy ? "id version kind updatedAt drafts assets" : "id version kind updatedAt editions") + (archived ? " archived" : ""));
  if (archived) check(data.archived === true);
  const updatedAt = data.updatedAt;
  check(
    typeof updatedAt === "number" &&
      Number.isSafeInteger(updatedAt) &&
      updatedAt >= 0 &&
      updatedAt <= 8.64e15,
  );
  const editions = legacy
    ? { public: { drafts: data.drafts, assets: data.assets }, restricted: newEdition() }
    : data.editions;
  fields(editions, "public restricted");
  return {
    id: text(data.id),
    ...(archived ? { archived: true } : {}),
    version: text(data.version),
    kind: text(data.kind),
    updatedAt,
    editions: { public: edition(editions.public), restricted: edition(editions.restricted) },
  };
}

/** 从本地数据库或备份读取同一套格式，拒绝未知版本和无效的当前选择。 */
export function decodeWorkspace(data: unknown, local = true): Workspace {
  const schema = data && typeof data === "object" && "schemaVersion" in data ? data.schemaVersion : null;
  check(schema === 1 || schema === 2 || schema === 3, "暂不支持此备份版本。");
  const legacy = schema === 1;
  const keys = "schemaVersion projects projectId releaseId locale";
  fields(data, legacy ? keys : keys + (schema === 3 ? " audience publishing" : " audience"));
  const audience = legacy ? "public" : data.audience;
  check(audience === "public" || audience === "restricted");
  check(data.locale === "zh" || data.locale === "en");
  const projects = items(data.projects, (p) => {
    const scoped = !!p && typeof p === "object" && Object.hasOwn(p, "platformIds");
    const archived = !!p && typeof p === "object" && Object.hasOwn(p, "archived");
    const temporary = !!p && typeof p === "object" && Object.hasOwn(p, "temporary");
    fields(p, "id name releases" + (scoped ? " platformIds" : "") + (archived ? " archived" : "") + (temporary ? " temporary" : ""));
    if (archived) check(p.archived === true);
    if (temporary) check(p.temporary === true && !archived);
    const platformIds = scoped ? items(p.platformIds, id => ({ id: text(id) })).map(v => v.id) : undefined;
    const releases = items(p.releases, (r) => release(r, legacy));
    if (temporary) check(releases.length === 1 && !releases[0]!.archived);
    return { id: text(p.id), name: text(p.name), releases, ...(archived ? { archived: true } : {}), ...(temporary ? { temporary: true } : {}), ...(platformIds ? { platformIds } : {}) };
  });
  const ws: Workspace = {
    schemaVersion: schema === 3 ? 3 : 2,
    ...(schema === 3 ? { publishing: decodePublishing(data.publishing, projects, local) } : {}),
    projects,
    projectId: data.projectId === "" ? "" : text(data.projectId),
    releaseId: data.releaseId === "" ? "" : text(data.releaseId),
    locale: data.locale,
    audience,
  };
  check(projects.filter(p => p.temporary).length <= 1);
  const active = projects.filter(p => !p.archived);
  if (!ws.projectId) check(!active.length && !ws.releaseId);
  else if (!ws.releaseId) check(active.some(p => p.id === ws.projectId && p.releases.every(r => r.archived)));
  else current(ws);
  const ids = new Set(profiles(publishing(ws)).map(p => p.id));
  check(projects.every(p => p.platformIds?.every(id => ids.has(id)) ?? true), "项目中存在未知平台。");
  return ws;
}

export function parseWorkspace(text: string): Workspace {
  return decodeWorkspace(JSON.parse(text.replace(/^\uFEFF/, "")), false);
}

/** 导出稿件、目标和手动记录，排除仅在本机有效的映射关联。 */
export function exportWorkspace(ws: Workspace): string {
  if (!ws.publishing) return JSON.stringify(ws, null, 2);
  const { custom, archived, boards, presets } = ws.publishing;
  return JSON.stringify({ ...ws, publishing: { custom, archived, boards, presets } }, null, 2);
}

/** 第一行注释保存当前稿件的元数据，空一行后保留 Markdown 正文。附件仅存入 JSON。 */
export function exportMarkdown(ws: Workspace): string {
  const { title, summary, tags, body } = current(ws).draft;
  const meta = JSON.stringify({ title, summary, tags })
    .replaceAll("-", "\\u002d")
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e");
  return `<!-- post-mux:v1 ${meta} -->\n\n${body}`;
}

export function parseMarkdown(text: string): Draft {
  const source = text.replace(/^\uFEFF/, "");
  if (source.startsWith("<!-- post-mux:")) {
    const header = /^<!-- post-mux:v1 ([^\r\n]+) -->\r?\n\r?\n/.exec(source);
    check(header?.[1], "无法读取 Markdown 稿件头。");
    const meta: unknown = JSON.parse(header[1]);
    fields(meta, "title summary tags");
    return draft({ ...meta, body: source.slice(header[0].length) });
  }
  const heading = /^# [^\r\n]+(?:\r?\n(?:\r?\n)?|$)/.exec(source);
  if (!heading) return { ...newDraft(), body: source };
  return { ...newDraft(), title: heading[0].slice(2).trim(), body: source.slice(heading[0].length) };
}
