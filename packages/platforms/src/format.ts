import type { Nodes, Definition } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import type { Format } from "./editors/types.ts";

const parser = unified().use(remarkParse).use(remarkGfm).freeze();
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export type TableRenderer = (rows: string[][]) => string | undefined;

export type Output = {
  fillSource?: string;
  text: string;
  html: string;
  plain: string;
  changes: { line: number; message: string }[];
  issues: string[];
};

export function linkAllowed(url: string) {
  if (!/^https?:\/\/[^/\s\\]+/i.test(url) || /[\s\\\u0000-\u001f\u007f]/.test(url)) return false;
  try {
    const target = new URL(url);
    return !target.username && !target.password;
  } catch {
    return false;
  }
}

export function literal(text: string): Output {
  return { text, plain: text, html: "", changes: [], issues: [] };
}

export function formatText(source: string, mode: Format, discord = false): Output {
  return formatPlatformText(source, mode, discord ? "discord" : "");
}

// 从同一语法树生成平台预览和两种剪贴板表示。原始 HTML 永远不进入输出。
export function formatPlatformText(source: string, mode: Format, platform: string, tableRenderer?: TableRenderer): Output {
  try {
    return convert(source, mode, platform, tableRenderer);
  } catch {
    return { ...literal(""), issues: ["排版解析失败，请检查内容。原稿已保留。"] };
  }
}

function convert(source: string, mode: Format, platform: string, tableRenderer?: TableRenderer): Output {
  const discord = platform === "discord";
  const expandLinks = platform === "bilibili-article" && mode === "rich";
  const root = parser.parse(source);
  const definitions = new Map<string, Definition>();
  const referenced = new Set<string>();
  const changes = new Map<string, number>();
  const issues = new Set<string>();
  const replacements: [number, number, string][] = [];
  const tables: [number, number, string][] = [];
  const plainMode = mode === "plain";
  function collect(node: Nodes) {
    if (node.type === "linkReference") referenced.add(node.identifier);
    if (node.type === "definition" && !definitions.has(node.identifier))
      definitions.set(node.identifier, node);
    if ("children" in node) node.children.forEach(collect);
  }
  collect(root);
  function omit(node: Nodes, replacement = "") {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start != null && end != null) replacements.push([start, end, replacement]);
  }
  function inlineLink(label: string, url: string) {
    return "[" + (label || "链接").replace(/[\\[\]*_~`]/g, ch => "\\" + ch) + "](" +
      url.replaceAll("(", "%28").replaceAll(")", "%29") + ")";
  }
  function visit(node: Nodes, parent?: Nodes): { plain: string; html: string } {
    function note(message: string) {
      if (!changes.has(message)) changes.set(message, node.position?.start.line ?? 1);
    }
    if (node.type === "table" && platform && platform !== "qq-group") {
      if (platform === "reddit" && !plainMode) {
        note("保留表格，请核对列对齐");
        const rows = node.children.map(row => visit(row, node));
        const head = rows[0]!.html.replaceAll("<td>", "<th>").replaceAll("</td>", "</th>");
        return { plain: rows.map(row => row.plain).join("\n"),
          html: "<table><thead>" + head + "</thead><tbody>" + rows.slice(1).map(r => r.html).join("") + "</tbody></table>" };
      }
      const mark = replacements.length;
      const rows = node.children.map(row => row.children.map(cell => visit(cell, row)));
      const heads = rows[0]!;
      const width = Math.max(...rows.map(row => row.length));
      if (tableRenderer && node.position && parent?.type === "root" &&
          (width >= 5 || (platform === "x" && rows.length >= 6)) &&
          rows.every(row => row.every(cell => !cell.html.includes("<a ")))) {
        const label = tableRenderer(rows.map(row => row.map(cell => cell.plain)));
        if (label) {
          note("宽表已转为 PNG，随稿附上。请核对图片及顺序");
          const span: [number, number, string] = [node.position.start.offset!, node.position.end.offset!, label];
          tables.push(span);
          replacements.length = mark;
          replacements.push(span);
          return {plain: label, html: "<p>" + escape(label) + "</p>"};
        }
      }
      note("表格已按行转换为带列名的条目，空值显示为 —");
      if (width * rows.length > 10000 || heads.reduce((n,c) => n + c.html.length,0) * rows.length > 500000) {
        issues.add("表格展开后过长。请拆分表格或在草稿中改用图片。");
        return { plain: "", html: "" };
      }
      const lines = (rows.length === 1 ? [[]] : rows.slice(1)).map(row =>
        Array.from({ length: width }, (_, i) => {
          const key = heads[i]?.plain || "列" + (i + 1);
          const value = row[i]?.plain || "—";
          return { plain: key + "：" + value,
            html: "<strong>" + (heads[i]?.html || escape(key)) + "</strong>：" + (row[i]?.html || "—") };
        }));
      const plain = lines.map(line => line.map(item => item.plain).join(" · ")).join("\n");
      if (discord && mode === "markdown") {
        replacements.length = mark;
        omit(node, plain);
      }
      return { plain, html: lines.map(line => "<p>" + line.map(item => item.html).join(" · ") + "</p>").join("") };
    }
    const children = "children" in node ? node.children.map(child => visit(child, node)) : [];
    const plain = children.map((child) => child.plain).join("");
    const html = children.map((child) => child.html).join("");
    const text = (value: string) => ({ plain: value, html: escape(value) });
    const wrap = (tag: string) => ({ plain, html: "<" + tag + ">" + html + "</" + tag + ">" });
    const blocks = (sep: string) =>
      children
        .map((child) => child.plain)
        .filter(Boolean)
        .join(sep);
    switch (node.type) {
      case "root":
        let combined = "";
        const chatBlocks: string[] = [];
        let previous = 0;
        children.forEach((child, index) => {
          if (!child.plain) return;
          const current = node.children[index]!.position;
          const gap = Math.max(1, (current?.start.line ?? previous + 2) - previous);
          if (combined) {
            combined += "\n".repeat(gap);
            if (gap > 2 && !plainMode && !discord) note("连续空行在预览中合并为段落间距");
          }
          if (discord && !plainMode) chatBlocks.push((combined ? "<br>".repeat(gap - 1) : "") + child.html);
          combined += child.plain;
          previous = current?.end.line ?? previous;
        });
        return { plain: combined, html: discord && !plainMode ? chatBlocks.join("") : html };
      case "text":
        if (mode === "markdown" && !discord && node.value.includes("\n")) note("段内单次换行可能合并为空格");
        return {
          plain: node.value,
          html: escape(node.value).replaceAll("\n", discord || mode === "rich" ? "<br>" : " "),
        };
      case "paragraph":
        if (discord && node.position && /(^|\n)-# /.test(plain)) {
          // 仅处理源文本行首的标记。跨行格式可能含嵌套标签，保留原排版。
          const lines = source.slice(node.position.start.offset, node.position.end.offset).split(/\r?\n/);
          const rendered = html.split("<br>");
          if (
            rendered.length === lines.length &&
            node.children.every(
              (child) => child.type === "text" || child.position?.start.line === child.position?.end.line,
            )
          ) {
            const subtext = (line: string, i: number) =>
              lines[i]?.startsWith("-# ") && line.startsWith("-# ");
            return {
              plain: plain
                .split("\n")
                .map((line, i) => (subtext(line, i) ? line.slice(3) : line))
                .join("\n"),
              html:
                "<p>" +
                rendered
                  .map((line, i) => (subtext(line, i) ? "<small>" + line.slice(3) + "</small>" : line))
                  .join("<br>") +
                "</p>",
            };
          }
        }
        return wrap("p");
      case "heading":
        if (plainMode) note("标题将变成普通段落");
        else if (discord && node.depth > 3) {
          note("Discord 仅支持一至三级标题");
          const prefix = "#".repeat(node.depth) + " ";
          return { plain: prefix + plain, html: "<p>" + prefix + html + "</p>" };
        }
        return wrap("h" + node.depth);
      case "strong":
      case "emphasis":
      case "delete":
        if (discord && node.type === "strong" && source.startsWith("__", node.position?.start.offset)) {
          if (plainMode) note("下划线将转为普通文字");
          return wrap("u");
        }
        if (plainMode) note("加粗、斜体或删除线将转为普通文字");
        return wrap(node.type === "strong" ? "strong" : node.type === "delete" ? "s" : "em");
      case "break":
        return { plain: "\n", html: "<br>" };
      case "thematicBreak":
        return { plain: "——", html: "<hr>" };
      case "inlineCode":
      case "code": {
        if (plainMode) note("代码保留文字和缩进，去除代码样式");
        const code = "<code>" + escape(node.value) + "</code>";
        return { plain: node.value, html: node.type === "code" ? "<pre>" + code + "</pre>" : code };
      }
      case "blockquote":
        if (plainMode) note("引用转为带竖线的文字");
        return { plain: blocks("\n\n").replace(/^/gm, "│ "), html: "<blockquote>" + html + "</blockquote>" };
      case "list": {
        if (plainMode) note("列表转为文本编号或项目符号");
        const first = node.start ?? 1;
        const start = first === 1 ? "" : ' start="' + first + '"';
        return {
          plain: children
            .map(
              (child, i) => (node.ordered ? first + i + ". " : "• ") + child.plain.replaceAll("\n", "\n  "),
            )
            .join("\n"),
          html: node.ordered ? "<ol" + start + ">" + html + "</ol>" : "<ul>" + html + "</ul>",
        };
      }
      case "listItem": {
        const check = node.checked == null ? "" : node.checked ? "☑ " : "☐ ";
        if (check) note("任务状态需在平台核对");
        return { plain: check + blocks("\n"), html: "<li>" + check + html + "</li>" };
      }
      case "definition":
        if (discord || !referenced.has(node.identifier) || definitions.get(node.identifier) !== node) {
          omit(node);
          if (!discord || !referenced.has(node.identifier)) note("未使用的引用地址不会复制");
          return text("");
        }
        if (mode === "markdown" && !linkAllowed(node.url))
          issues.add("请检查引用链接，只支持无账号凭据的 HTTP 或 HTTPS 网址。");
        return text("");
      case "link":
      case "linkReference": {
        const url = node.type === "link" ? node.url : definitions.get(node.identifier)?.url;
        if (url === "mailto:" + plain && /^[^\s@]+@[^\s@]+$/.test(plain)) {
          note("邮箱按可见文字预览，请核对公开范围");
          return text(plain);
        }
        if (!url || !linkAllowed(url)) {
          issues.add("请检查链接，只支持无账号凭据的 HTTP 或 HTTPS 网址。");
          return text(plain);
        }
        if (discord && node.type === "linkReference") {
          note("引用链接已转为行内链接");
          omit(node, inlineLink(plain, url));
        }
        if (plain !== url && plainMode) note("文字链接会展开为完整网址");
        if (!plain.trim()) note("空链接将显示网址，请核对地址");
        // 专栏粘贴时可能只保留链接文字。把目标写到文字后，保留原有行内样式。
        if (expandLinks) {
          if (!plain.trim()) return text(url);
          if (plain === url) return { plain, html };
          note("专栏外链展开为完整网址，请在投稿页核对能否点击");
          return { plain: plain + " " + url, html: html + " " + escape(url) };
        }
        return {
          plain: plain === url || !plain.trim() ? url : plain + " " + url,
          html: '<a href="' + escape(url) + '">' + (plain.trim() ? html : escape(url)) + "</a>",
        };
      }
      case "html":
        issues.add("稿件包含原始 HTML，请移除或放进代码块后再复制。");
        return text("");
      case "image":
      case "imageReference": {
        const url = node.type === "image" ? node.url : definitions.get(node.identifier)?.url;
        if (platform && platform !== "qq-group" && url && linkAllowed(url)) {
          if (parent?.type === "link" || parent?.type === "linkReference") {
            issues.add("请将图片地址和外层链接拆成两个链接，避免嵌套链接丢失。");
            return text(node.alt || "");
          }
          const label = node.alt || "媒体";
          note("远程素材保留为链接，不下载文件");
          omit(node, inlineLink(label, url));
          const value = label + " " + url;
          return { plain: value, html: expandLinks ? escape(value) :
            '<a href="' + escape(url) + '">' + escape(label) + '</a>' };
        }
        if (platform && platform !== "qq-group") issues.add("请从草稿导入本地素材并移除图片标记，或填写 HTTP(S) 地址。");
        note("第 " + (node.position?.start.line ?? 1) + " 行需手动插图，图片地址不复制");
        omit(node);
        return text("");
      }
      case "table":
        note(
          mode === "markdown"
            ? discord
              ? "Discord 可能直接显示表格源码，建议改用代码块"
              : "表格对齐方式需在平台核对"
            : "表格按文本分列，需核对对齐",
        );
        if (mode === "markdown" && discord && node.position)
          return text(source.slice(node.position.start.offset, node.position.end.offset));
        return {
          plain: blocks("\n"),
          html:
            mode === "markdown" && !discord
              ? "<table>" + html + "</table>"
              : "<pre>" + escape(blocks("\n")) + "</pre>",
        };
      case "tableRow":
        return { plain: children.map((c) => c.plain).join(" | "), html: "<tr>" + html + "</tr>" };
      case "tableCell":
        return platform && platform !== "reddit" && platform !== "qq-group" ? { plain, html } : wrap("td");
      case "footnoteReference":
        note("脚注标记和位置需核对");
        return text("[" + node.identifier + "]");
      case "footnoteDefinition": {
        const prefix = "[" + node.identifier + "] ";
        return { plain: prefix + blocks("\n"), html: "<p>" + escape(prefix) + "</p>" + html };
      }
      default:
        return { plain, html };
    }
  }
  const { plain, html } = visit(root);
  let markdown = source;
  for (const [start, end, alt] of replacements.reverse()) {
    markdown = markdown.slice(0, start) + alt + markdown.slice(end);
  }
  if (discord && replacements.length && root.children.at(-1)?.type === "definition") markdown = markdown.replace(/(?:\r?\n)+$/, "");
  let fillSource = source;
  for (const [start, end, label] of tables.reverse()) fillSource = fillSource.slice(0,start) + label + fillSource.slice(end);
  return {
    ...(tables.length ? { fillSource } : {}),
    text: mode === "markdown" ? markdown : plain,
    plain,
    html: plainMode ? "" : html,
    changes: Array.from(changes, ([message, line]) => ({ message, line })),
    issues: [...issues],
  };
}
