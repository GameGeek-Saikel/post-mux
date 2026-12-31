import { specialError } from "../../packages/platforms/src/special.ts";
import { editorFor } from "../../packages/platforms/src/editors/index.ts";
import { heyboxParagraphs } from "../../packages/platforms/src/editors/heybox.ts";
import { formatPlatformText } from "../../packages/platforms/src/format.ts";
import { builtins, copyIssue } from "../../packages/platforms/src/render.ts";
import { mediaError, mediaKind, validateMedia } from "../../packages/platforms/src/media.ts";

const platforms = new Set(["bilibili", "bilibili-article", "heybox", "x", "reddit", "patreon", "afdian", "discord"]);
const fields = ["platform", "url", "title", "body", "summary", "format", "confirmed"];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

// 精确匹配工作台生成的地址。不能把普通网页、自定义配置或已有草稿交给系统打开。
function validTarget(platform, url) {
  if (!platforms.has(platform)) return false;
  if (platform === "discord") {
    return /^https:\/\/discord\.com\/channels\/[1-9]\d{16,19}\/[1-9]\d{16,19}$/.test(url);
  }
  if (
    platform === "reddit" &&
    /^https:\/\/www\.reddit\.com\/r\/[a-zA-Z0-9_]{2,21}\/submit\/\?type=TEXT$/.test(url)
  ) {
    return true;
  }
  return url === builtins.find((item) => item.id === platform)?.editorUrl;
}

function checkText(value) {
  check(
    value.isWellFormed() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffc]/u.test(value),
    "稿件含无法粘贴的字符，请检查控制符或附件占位符。",
  );
  const issue = copyIssue(value);
  if (issue) throw new Error(issue);
}

function summaryParagraph(value) {
  const text = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return "<p>" + text.replaceAll("\n", "<br>") + "</p>";
}

// 仅处理 formatText 和上面的纯文本导语生成的标记。保留链接文字，去掉列表编号等浏览器生成内容。
function visibleText(html) {
  return html
    .replace(/<\/t[dh]>/g, "\n").replace(/<br>|<hr>|<\/(?:p|h[1-6]|pre|li)>/g, "\n")
    .replace(/<[^>]*>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}

// 专栏的编号独占一行。Reddit 把编号和项目符号放在列表项开头。
function articleReadback(html, platform) {
  const stack = [];
  const marked = html.replace(/<ol(?: start="(\d+)")?>|<ul>|<\/[ou]l>|<li>/g, (tag, start) => {
    if (tag.startsWith("</")) stack.pop();
    else if (tag === "<ul>") stack.push(null);
    else if (tag.startsWith("<ol")) stack.push(Number(start ?? 1));
    else {
      const number = stack.at(-1) == null ? null : stack[stack.length - 1]++;
      if (platform === "reddit") return tag + (number == null ? "• " : number + ". ");
      if (number != null) return tag + "<p>" + number + ".</p>";
    }
    return tag;
  });
  // 每项中的段落已经提供了行尾，列表项本身不另加空行。
  return visibleText(marked.replaceAll("</li>", "")).replace(/\n$/, "");
}

export function prepareFill(input, allowMedia = false) {
  if (allowMedia) {
    const { media, ...request } = input;
    check(Array.isArray(media) && media.length > 0 && media.length <= 10, "素材列表无效。");
    check(JSON.stringify(request).length <= 256 * 1024, "稿件过大。");
    const job = prepareFill(request);
    const files = media.map(file => {
      check(file && typeof file === "object" && Object.keys(file).length === 2 &&
        typeof file.name === "string" && typeof file.src === "string", "请重新选择本地文件。");
      const { data, extension } = validateMedia(file.src);
      const stem = file.name.replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} _-]/gu, "_").slice(0, 60);
      return { kind: mediaKind(file.src), data, name: (stem || "file") + "." + extension };
    });
    const issue = mediaError(job.platform, media.map(f => f.src), job.format);
    check(!issue, issue);
    return { ...job, files };
  }
  if (input && Object.hasOwn(input, "special")) {
    const { special, ...request } = input;
    const job = prepareFill(request);
    const issue = specialError(job.platform, special);
    check(!issue && Object.keys(special).length > 0, issue || "特殊字段格式无效。");
    for (const value of Object.values(special).flat()) checkText(value);
    return { ...job, special };
  }
  check(
    input &&
      typeof input === "object" &&
      Object.getPrototypeOf(input) === Object.prototype &&
      Reflect.ownKeys(input).length === fields.length &&
      fields.every((field) => {
        const prop = Object.getOwnPropertyDescriptor(input, field);
        return prop && typeof prop.value === (field === "confirmed" ? "boolean" : "string");
      }),
    "辅助填写请求格式不正确。",
  );
  const { platform, url, title, format, confirmed } = input;
  check(confirmed, "请先阅读风险提示并确认本次填写。");
  check(validTarget(platform, url), "不支持该平台或发布地址，请核对目标。");
  const spec = editorFor(platform);
  check(spec.modes.includes(format), "目标平台不支持此编辑格式。");
  check(!/[\r\n\t\u2028\u2029]/.test(title), "标题必须是单行文字。");
  check(title.length <= (spec.titleMaxLength ?? 512), "标题过长，请缩短后重试。");
  if (spec.fields[0] === "message") check(!title, "消息框请只传入合并后的消息。");
  if (["patreon", "heybox", "reddit"].includes(platform)) check(title.trim(), "请补充平台标题。");
  check(platform === "patreon" || !input.summary, "当前平台没有单独的导语。");

  const body = input.body.replace(/\r\n?/g, "\n");
  const summary = input.summary.replace(/\r\n?/g, "\n");
  check(body.trim(), "请先填写正文。");
  check(body.length + summary.length <= 50_000, "稿件过长，请分段手动复制。");
  for (const value of [title, body, summary]) checkText(value);
  if (platform === "x" || platform === "discord") {
    check(!spec.count(body).warning, "消息超过普通账号的长度估算，请拆分或手动复制。");
  }

  // 纯文本与 Markdown 已是平台稿的最终复制内容。富文本仅从源码在本机重新渲染。
  let plain = body;
  let html = "";
  let convertedTable = false;
  if (platform === "heybox") {
    html = heyboxParagraphs(body);
  } else if (format !== "plain") {
    const rendered = formatPlatformText(body, format, platform);
    check(!rendered.issues.length, "请检查链接和原始 HTML，正文无法安全转换。");
    if (format === "rich") {
      convertedTable = rendered.changes.some(c => c.message.startsWith("表格已按行"));
      html = rendered.html;
      plain = rendered.plain;
    } else {
      check(rendered.text === body, "Markdown 含未处理的图片或引用，请重新核对正文。");
    }
  }
  check(plain.trim(), "正文转换后为空，请添加文字。");
  if (summary.trim()) {
    plain = summary + "\n\n" + plain;
    if (html) html = summaryParagraph(summary) + html;
  }
  const visible = format === "rich" ? visibleText(html) : plain;
  for (const value of [plain, html, visible]) checkText(value);
  const blocks = visible.split("\n").filter((line) => line.trim());
  check(blocks.length, "正文缺少可核对的文字。");
  const job = { platform, url, title, plain, html, blocks, format };
  if (convertedTable) job.convertedTable = true;
  if (html.includes("<table>")) job.tables = html.split("<table>").length - 1;
  if (html.includes("<a href=")) job.links = [...html.matchAll(/<a href="([^"]+)">/g)].map(m => new URL(visibleText(m[1])).href);
  if (["bilibili-article", "reddit"].includes(platform) && html) job.articleText = articleReadback(html, platform);
  return job;
}
