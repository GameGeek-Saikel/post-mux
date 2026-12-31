import { formatPlatformText, literal, type TableRenderer } from "./format.ts";
import { editorFor, type Preferences } from "./editors/index.ts";
import type { Field } from "./editors/types.ts";
import type { PlatformProfile } from "@post-mux/adapter-sdk";
import catalog from "../catalog.json" with { type: "json" };

export type { PlatformProfile };
export const builtins: readonly PlatformProfile[] = catalog.map((row) => ({ ...row, schemaVersion: 1 }));

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const credentials =
  /(?:\b(?:authorization|bearer|cookie|password|api[_-]?key|(?:access[_-]?|refresh[_-]?)token|client[_-]?secret|session[_-]?id)\b[\s:=]+[^\s]+|eyJ[\w-]+\.[\w-]+\.[\w-]+|(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{10,}|\/(?:webhooks?|oauth2?|access_token|token|session|secret)(?:\/|[=?#]|$)|hooks\.slack\.com\/services\/)/i;
const executable =
  /[<>]|(?:javascript|vbscript|data|file)\s*:|\b(?:eval|fetch|Function|import|require|alert|setTimeout|setInterval)\s*\(|\b(?:window|document|globalThis)\s*[.[]|\$\{/i;
const controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/;

function publicText(value: string) {
  check(
    !controls.test(value) && !credentials.test(value) && !executable.test(value),
    "配置不能包含脚本、凭据、授权信息或隐藏控制符。",
  );
}

/** 仅保留可分享的 HTTPS 链接。带参数的论坛地址只接收公开的数字定位参数。 */
export function safeLink(value: string): string {
  const message = "请使用不含凭据、私密参数或片段的 HTTPS 链接。";
  check(typeof value === "string" && value.length <= 2048, message);
  const text = value.trim();
  check(/^https:\/\/[^/?#@\\\s]+(?:[/?]|$)/i.test(text) && !/[\s\\#{}]/.test(text), message);
  let url: URL;
  let decoded: string;
  try {
    url = new URL(text);
    decoded = decodeURIComponent(text);
  } catch {
    throw new Error(message);
  }
  check(!url.username && !url.password && !url.hash && !/[%\\#{}\r\n\t]/.test(decoded), message);
  check(!/%(?:2f|3f|40|26|3d)/i.test(text), message);
  publicText(decoded);
  for (const [key, param] of url.searchParams) {
    check(
      /^(id|tid|fid|pid|p|page|post_id|thread_id|topic_id)$/i.test(key) && /^\d{1,24}$/.test(param),
      message,
    );
  }
  return url.href;
}

function object(value: unknown, allowed: string[]): asserts value is Record<string, unknown> {
  check(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      [Object.prototype, null].includes(Object.getPrototypeOf(value)),
    "平台配置必须是 JSON 对象。",
  );
  for (const key of Reflect.ownKeys(value)) {
    check(
      typeof key === "string" &&
        allowed.includes(key) &&
        Object.hasOwn(Object.getOwnPropertyDescriptor(value, key)!, "value"),
      "平台配置含未知或不可导入的字段。",
    );
  }
}

function text(value: unknown, label: string, max: number, multiline = false) {
  check(
    typeof value === "string" && value.trim() && value.length <= max,
    label + "不能为空，最长 " + max + " 个字符。",
  );
  check(multiline || !/[\n\r\t]/.test(value), label + "不能包含换行或制表符。");
  publicText(value);
  return multiline ? value : value.trim();
}

const placeholders = /\{\{(title|body|version|releaseUrl)\}\}/g;

function template(value: unknown, body: boolean) {
  const source = text(value, body ? "正文模板" : "标题模板", body ? 10000 : 300, body);
  check(
    !/[{}]/.test(source.replace(placeholders, "")),
    "模板仅支持 {{title}}、{{body}}、{{version}} 和 {{releaseUrl}}。",
  );
  for (const link of source.matchAll(/https?:\/\/[^\s)]+/gi)) safeLink(link[0]);
  return source;
}

/** 导入与导出都重新构造白名单字段，不透传映射、授权或账户标识。 */
export function parseProfile(raw: unknown): PlatformProfile {
  object(raw, ["schemaVersion", "id", "name", "locale", "contentType", "editorUrl", "templates"]);
  check(raw.schemaVersion === 1, "仅支持 v1 平台配置。");
  const id = text(raw.id, "平台 ID", 64);
  check(
    /^local\.[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(id),
    "自定义平台 ID 须以 local. 开头，使用小写字母、数字和分隔符。",
  );
  const locale = text(raw.locale, "语言", 24);
  check(/^(?:zh|en)(?:-[a-zA-Z]{4})?(?:-[a-zA-Z]{2}|\-\d{3})?$/.test(locale), "请选择中文或英文。");
  const name = text(raw.name, "平台名称", 80);
  const contentType = text(raw.contentType, "内容类型", 48);
  let editorUrl: string | undefined;
  if (Object.hasOwn(raw, "editorUrl")) {
    check(typeof raw.editorUrl === "string", "编辑入口必须是 HTTPS 地址。");
    editorUrl = safeLink(raw.editorUrl);
  }
  let templates: PlatformProfile["templates"];
  if (Object.hasOwn(raw, "templates")) {
    const source = raw.templates;
    object(source, ["title", "body"]);
    const body = template(source.body, true);
    templates = Object.hasOwn(source, "title") ? { title: template(source.title, false), body } : { body };
  }
  return {
    schemaVersion: 1,
    id,
    name,
    locale,
    contentType,
    ...(editorUrl ? { editorUrl } : {}),
    ...(templates ? { templates } : {}),
  };
}

type Draft = { title: string; summary: string; body: string; tags: string };

function topics(tags: string, close: boolean) {
  return tags
    .split(/[,，、\n]/)
    .map((tag) => tag.replace(/[#\s]+/g, ""))
    .filter(Boolean)
    .map((tag) => "#" + tag + (close ? "#" : ""))
    .join(" ");
}

/** 调用方只传入当前语言和受众的母稿。替换结果与平台覆盖文本都不再参与模板解析。 */
export function renderPost(
  profile: PlatformProfile,
  draft: Draft,
  version: string,
  releaseUrl: string,
  overrides: Partial<Record<Field, string>>,
  editor?: Preferences,
  tableRenderer?: TableRenderer,
) {
  const { id, templates } = profile;
  const spec = editorFor(id);
  const format = editor?.format ?? spec.modes[0]!;
  const fields = id === "afdian" ? spec.fields : editor?.fields ?? spec.fields;
  const single = fields[0] === "message";
  const message = single ? overrides.message : undefined;
  const issues = new Set<string>();
  let url = "";
  if (releaseUrl.trim()) {
    try {
      url = safeLink(releaseUrl);
    } catch {
      issues.add("发布链接无效，请使用不含凭据和私密参数的 HTTPS 链接。");
    }
  }
  const values = {
    title: overrides.title ?? draft.title,
    body: overrides.body ?? draft.body,
    version,
    releaseUrl: url,
  };
  const labels = { title: "标题", body: "正文", version: "版本号", releaseUrl: "发布链接" };
  function expand(source: string) {
    return source.replace(placeholders, (_, key: keyof typeof values) => {
      if (message === undefined && !values[key].trim()) issues.add("模板缺少" + labels[key] + "。");
      return values[key];
    });
  }
  const title = (overrides.title ?? (templates?.title ? expand(templates.title) : draft.title)).replace(
    /[\r\n]+/g,
    " ",
  );
  const summary = overrides.summary ?? draft.summary;
  const short = id === "x" || id === "qq-group";
  const inherited = short && summary.trim() ? summary : draft.body;
  const linked = url && !inherited.includes(url) && inherited.trim() ? inherited + "\n\n" + url : inherited;
  const original = overrides.body ?? (templates ? expand(templates.body) : linked);
  const chat = id === "discord" || id === "qq-group";
  const tags = id === "afdian" ? "" :
    overrides.tags ??
    (id === "bilibili" || id === "x"
      ? topics(draft.tags, id === "bilibili")
      : chat
        ? ""
        : id === "heybox"
          ? draft.tags
              .split(/[,，、\n]/)
              .map((t) => t.trim())
              .filter(Boolean)
              .join("、")
          : draft.tags);

  const heading = id === "x" ? "" : id === "discord" && title.trim() ? "**" + title + "**" : title;
  const source = single
    ? (message ?? [heading, original, tags].filter((part) => part.trim()).join("\n\n"))
    : original;
  const manual = single ? message !== undefined : overrides.body !== undefined;
  // 纯文本框保留直接输入的文字。切换模式时仍从原稿生成纯文本，不修改已存的源码。
  const hasWideTable = !!tableRenderer && /(?:^|\n)\s*\|?\s*:?-+:?\s*\|\s*:?-+:?/.test(source);
  const direct = manual && format === "plain" && spec.modes.length === 1 && !hasWideTable;
  const output = direct ? literal(source) : formatPlatformText(source, format, id, tableRenderer);
  const content = manual || format !== "plain" || output.issues.length || output.fillSource ? source : output.text;
  const body =
    single && message === undefined
      ? format === "plain"
        ? formatPlatformText(original, "plain", id).text
        : original
      : content;
  const parts = fields.map((field) => {
    const main = field === "message" || field === "body";
    const value = main ? content : { title, tags, summary }[field];
    return {
      field,
      value,
      format: main ? format : ("plain" as const),
      output: main ? output : literal(value),
    };
  });
  const combined = parts
    .map((item) => item.output.text)
    .filter((part) => part.trim())
    .join("\n\n");
  if (message === undefined && !draft.body.trim() && !overrides.body?.trim() && !(short && summary.trim())) {
    issues.add("缺少当前语言和受众的正文，请补写稿件或跳过。");
  } else if (!output.text.trim() || !body.trim()) issues.add("平台正文为空，请填写或恢复继承。");
  if (["heybox", "reddit", "patreon"].includes(id) && !title.trim()) issues.add("请补充平台标题。");
  const sourceIssue = copyIssue(source);
  if (sourceIssue) issues.add(sourceIssue);
  for (const problem of output.issues) issues.add(problem);
  for (const item of parts) {
    for (const value of [item.output.text, item.output.plain, item.output.html]) {
      const issue = copyIssue(value);
      if (issue) issues.add(issue);
    }
  }
  const hint = spec.manual;
  return { title, summary, body, tags, parts, format, fields, problems: [...issues], hint, combined };
}

export function copyIssue(value: string) {
  if (
    /(?:[@＠]\s*(?:everyone|here)\b|[@＠]\s*(?:全体|所有)(?:成员|人)|<@(?:!|&)?\d+>|<qqbot-at-everyone\b)/i.test(
      value,
    )
  )
    return "稿件含群体或成员提醒，请先移除并在目标平台单独确认。";
  if (
    /(?:\b(?:authorization|cookie|password|api[_-]?key|access[_-]?token|client[_-]?secret)\s*[:=]\s*\S+|\bbearer\s+[\w.-]{8,}|(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{10,}|\/webhooks?\/\S+)/i.test(
      value,
    ) ||
    /[?&](?:amp;)?(?:token|auth|key|signature|password|access_token)=/i.test(value)
  )
    return "稿件可能含凭据或私密链接，请检查并移除后再复制。";
  return "";
}
