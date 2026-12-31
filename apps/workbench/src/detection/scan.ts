import type { Candidate, Kind, ScanGroup } from "@post-mux/core/src/fields.ts";
import { isFixture } from "./mount.tsx";

const editable = '[contenteditable]:not([contenteditable="false" i])';
const controls =
  'input, textarea, select, button, [role="button"], [role="combobox"], [role="textbox"], ' + editable;
const boundary = 'form, [role="form"], dialog, [role="dialog"]';
const skip = [
  "[hidden]",
  "[inert]",
  "[disabled]",
  "[readonly]",
  ":disabled",
  '[aria-disabled="true"]',
  '[aria-readonly="true"]',
  '[aria-hidden="true"]',
  '[role="search"]',
  '[role="searchbox"]',
  '[role="toolbar"]',
  '[role="navigation"]',
  "nav",
  "datalist",
  "template",
].join(",");
const unrelated =
  /搜索|搜寻|查找|登录|注册|密码|账号|用户名|验证码|评论|回复|回帖|留言|\b(search|query|login|log in|sign in|signup|register|password|username|captcha|comment[s]?|reply|replies)\b/i;
const otherAction =
  /保存|草稿|暂存|预览|取消|返回|关闭|删除|加粗|斜体|下划线|\b(save|draft|preview|cancel|back|close|delete|bold|italic|underline)\b/i;

// 只有词典中的固定代号会进入指纹。随机 ID、原始标签和占位提示留在扫描页。
const terms: [string, RegExp][] = [
  ["t", /标题|题目|主题|\b(title|headline|subject)\b/],
  [
    "b",
    /正文|内容|文案|写点什么|撰写|编辑器|\b(body|article|content|message|editor|description|write your update)\b/,
  ],
  ["k", /标签|关键[词字]|话题|\b(tags?|keywords?|hashtags?)\b/],
  ["i", /图片|图像|配图|照片|封面|附件|\b(images?|photos?|pictures?|cover|attachments?|upload)\b/],
  ["c", /分类|分区|版块|类别|板块|\b(category|categories|section|forum|board|channel|flair)\b/],
  ["g", /游戏|\bgames?\b/],
  ["a", /受众|可见|权限|隐私|谁可以看|\b(audience|visibility|privacy|access)\b/],
  ["p", /发布|发表|投稿|发帖|发送|提交|\b(publish|post|submit|send)\b/],
];

function clean(text: string | null) {
  return (text ?? "").slice(0, 160).replace(/\s+/g, " ").trim();
}

function words(text: string) {
  return text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[^\p{L}]+/gu, " ")
    .trim()
    .toLowerCase();
}

function signals(text: string) {
  const normalized = words(text);
  return terms
    .filter(([, pattern]) => pattern.test(normalized))
    .map(([code]) => code)
    .join("");
}

function kindOf(node: HTMLElement): Kind | null {
  if (node.localName === "input") {
    switch ((node as HTMLInputElement).type) {
      case "file":
        return "file";
      case "button":
      case "submit":
        return "button";
      case "text":
        return node.matches('[role="combobox"]') ? "select" : "text";
      default:
        return null;
    }
  }
  if (node.localName === "textarea") return "textarea";
  if (node.matches('select, [role="combobox"]')) return "select";
  if (node.matches('button, [role="button"]')) return "button";
  if (node.matches(editable)) return "rich";
  if (node.matches('[role="textbox"]'))
    return node.getAttribute("aria-multiline") === "true" ? "textarea" : "text";
  return null;
}

function visible(node: HTMLElement) {
  if (node.closest(skip) || node.parentElement?.closest(editable)) return false;
  const view = node.ownerDocument.defaultView;
  if (!view) return false;
  if (![...node.getClientRects()].some((rect) => rect.width > 0 && rect.height > 0)) return false;
  for (let ancestor: HTMLElement | null = node; ancestor; ancestor = ancestor.parentElement) {
    const css = view.getComputedStyle(ancestor);
    if (css.display === "none" || css.visibility !== "visible" || css.opacity === "0") return false;
  }
  return true;
}

// 逐个读取静态文本节点。包装式标签可能包含输入框、选项或整个编辑器。
function caption(element: Element | null) {
  if (!element || element.closest('textarea, select, option, [role="textbox"], ' + editable)) return "";
  let text = "";
  function walk(parent: Element) {
    for (const child of parent.childNodes) {
      if (text.length >= 160) break;
      if (child.nodeType === 3) text += child.nodeValue?.slice(0, 160) ?? "";
      if (child.nodeType === 1) {
        const el = child as Element;
        if (!el.matches(controls + ', [hidden], [aria-hidden="true"], svg, script, style, output, option'))
          walk(el);
      }
    }
  }
  walk(element);
  return clean(text);
}

function accessibleName(node: HTMLElement) {
  const by = clean(node.getAttribute("aria-labelledby"));
  const referenced = by
    ? by
        .split(" ")
        .map((id) => caption(node.ownerDocument.getElementById(id)))
        .join(" ")
    : "";
  return clean(referenced) || clean(node.getAttribute("aria-label"));
}

function labelFor(node: HTMLElement, kind: Kind) {
  const named = accessibleName(node);
  if (kind === "button") {
    // 对原生按钮，value 属性是按钮文案。保留它以识别与无障碍名称不一致的草稿按钮。
    const text = node.matches('input[type="submit" i], input[type="button" i]')
      ? clean(node.getAttribute("value"))
      : caption(node);
    return named && text && named !== text ? named + " " + text : named || text;
  }
  if (named) return named;
  const labels = "labels" in node ? (node as HTMLInputElement).labels : null;
  const text = labels?.length ? Array.from(labels, caption).join(" ") : caption(node.closest("label"));
  if (text) return clean(text);
  const nearby = node.previousElementSibling;
  return nearby?.matches("label, span, legend, [role=heading]") ? caption(nearby) : "";
}

function feature(node: HTMLElement, kind: Kind) {
  const label = labelFor(node, kind);
  const hints = ["placeholder", "aria-placeholder", "data-placeholder", "title"];
  const hint = hints.map((key) => clean(node.getAttribute(key))).filter(Boolean);
  if (
    (kind === "rich" || kind === "textarea") &&
    node.parentElement?.querySelector(':scope > [role="toolbar"]')
  ) {
    hint.push("toolbar");
  }
  const rawName = words(clean(node.getAttribute("name")));
  const idWords = words(clean(node.id))
    .split(" ")
    .filter((token) => signals(token));
  const name = new Set([rawName, ...idWords].join(" ").split(" ").filter(Boolean));
  if (kind === "button" && node.matches('[type="submit" i]')) name.add("submit");
  const properties = {
    kind,
    label,
    name: [...name].join(" "),
    hint: hint.join(" "),
    accept: kind === "file" ? clean(node.getAttribute("accept")).toLowerCase() : "",
  };
  const text = words(
    [label, rawName, clean(node.id), properties.hint, node.getAttribute("autocomplete")].join(" "),
  );
  if (unrelated.test(text) || (kind === "button" && otherAction.test(text))) return null;
  const semantic = signals(rawName + " " + label) || signals(properties.name) || signals(properties.hint);
  return { node, properties, semantic, signature: kind + "." + (semantic || "-") };
}

type Entry = NonNullable<ReturnType<typeof feature>>;

function isBody({ properties, semantic }: Entry) {
  return (
    properties.kind === "rich" ||
    properties.kind === "textarea" ||
    (properties.kind === "text" && semantic.includes("b"))
  );
}

function isTitle({ properties, semantic }: Entry) {
  return properties.kind === "text" && semantic.includes("t");
}

function isPublish({ properties, semantic }: Entry) {
  return properties.kind === "button" && semantic.includes("p");
}

function regionTitle(root: HTMLElement) {
  return accessibleName(root) || caption(root.querySelector(":scope > :is(h1,h2,h3,legend,[role=heading])"));
}

function add(groups: Map<HTMLElement, Entry[]>, root: HTMLElement, entry: Entry) {
  const entries = groups.get(root) ?? [];
  entries.push(entry);
  groups.set(root, entries);
}

// 无表单标记时，优先取同时含正文和发布按钮的最小区域，避免合并相邻的撰写区。
function inferRegions(loose: Entry[], groups: Map<HTMLElement, Entry[]>) {
  const regions = new Map<HTMLElement, Entry[]>();
  for (const entry of loose) {
    for (let root = entry.node.parentElement; root; root = root.parentElement) {
      add(regions, root, entry);
      if (root.localName === "body") break;
    }
  }
  const selected = new Set<HTMLElement>();
  for (const entry of loose.filter(isBody)) {
    let best: HTMLElement | null = null;
    let score = 0;
    for (let root = entry.node.parentElement; root; root = root.parentElement) {
      const items = regions.get(root);
      if (!items) break;
      if (best && items.filter(isBody).length > 1) break;
      const weight =
        Number(items.some(isPublish)) * 4 +
        Number(items.some(isTitle)) * 2 +
        Number(root.matches("article, section, [role=region]"));
      if (weight > score) {
        score = weight;
        best = root;
      }
    }
    if (best) selected.add(best);
  }
  for (const entry of loose) {
    for (let root = entry.node.parentElement; root; root = root.parentElement) {
      if (!selected.has(root)) continue;
      add(groups, root, entry);
      break;
    }
  }
}

const temporaryIds = new WeakMap<HTMLElement, string>();

function temporaryIdentity(root: HTMLElement) {
  let id = temporaryIds.get(root);
  if (!id) {
    const nonce = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
    id = "temporary." + nonce;
    temporaryIds.set(root, id);
  }
  return id;
}

function editorIdentity(root: HTMLElement, entries: Entry[], title: string, total: number) {
  const role = root.matches('form, [role="form"]')
    ? "f"
    : root.matches('dialog, [role="dialog"]')
      ? "d"
      : "r";
  if (total === 1) return [role, 1, 1, signals(title) || "-"].join(".");

  // 多个编辑器可能交换顺序。只使用区域名称和主要控件的静态特征，索引层在保存前计算摘要。
  const structure = entries
    .filter((entry) => isTitle(entry) || isBody(entry) || isPublish(entry))
    .map(({ properties }) => JSON.stringify([properties.kind, properties.label.normalize("NFKC")]))
    .sort();
  return JSON.stringify(["multiple", role, title.normalize("NFKC"), structure]);
}

function describe(root: HTMLElement, entries: Entry[], index: number, total: number): ScanGroup {
  const nodes = new Map<string, HTMLElement>();
  const counts = new Map<string, number>();
  for (const { signature } of entries) counts.set(signature, (counts.get(signature) ?? 0) + 1);
  const candidates: Candidate[] = entries.map(({ node, properties, signature }, order) => {
    const key = "g" + index + "n" + order;
    nodes.set(key, node);
    const context = [entries[order - 1]?.signature ?? "^", entries[order + 1]?.signature ?? "$"].join("/");
    const fingerprint = { kind: properties.kind, signature, context, count: counts.get(signature)! };
    return { ...properties, key, order, fingerprint };
  });
  const title = regionTitle(root) || "发帖区";
  return {
    root,
    nodes,
    candidates,
    title: total > 1 ? title + "（" + (index + 1) + "）" : title,
    identity: editorIdentity(root, entries, title, total),
  };
}

/** 只识别内置模拟页或队列创建的模拟表单。 */
export function scanPage(doc: Document | ShadowRoot): ScanGroup[] {
  if (!isFixture(doc)) return [];
  const groups = new Map<HTMLElement, Entry[]>();
  const loose: Entry[] = [];
  for (const node of doc.querySelectorAll<HTMLElement>(controls)) {
    const kind = kindOf(node);
    if (!kind || !visible(node)) continue;
    const entry = feature(node, kind);
    if (!entry) continue;
    const owner = "form" in node ? (node as HTMLInputElement).form : null;
    const root = owner ?? node.closest<HTMLElement>(boundary);
    if (root) add(groups, root, entry);
    else loose.push(entry);
  }
  inferRegions(loose, groups);
  const editors = [...groups].filter(([root, entries]) => {
    const name = words([regionTitle(root), root.id, root.getAttribute("name")].join(" "));
    if (unrelated.test(name) || root.querySelector('input[type="password"]')) return false;
    return entries.some(isBody) || (entries.some(isTitle) && entries.some(isPublish));
  });
  editors.sort(([a], [b]) => (a.compareDocumentPosition(b) & 4 ? -1 : 1));
  const results = editors.map(([root, entries], index) => describe(root, entries, index, editors.length));
  const counts = new Map<string, number>();
  for (const { identity } of results) counts.set(identity, (counts.get(identity) ?? 0) + 1);
  for (const group of results) {
    if (counts.get(group.identity)! > 1) group.identity = temporaryIdentity(group.root);
  }
  return results;
}
