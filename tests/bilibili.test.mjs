import assert from "node:assert/strict";
import test from "node:test";
import editor from "../packages/platforms/src/editors/bilibili.ts";
import { editorFor, validLayout } from "../packages/platforms/src/editors/index.ts";
import { formatPlatformText, formatText } from "../packages/platforms/src/format.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";

const dynamic = builtins.find(({ id }) => id === "bilibili");
const article = builtins.find(({ id }) => id === "bilibili-article");

test("B 站动态允许空标题，正文和话题按次序单独复制", () => {
  const draft = { title: "", summary: "不拼入", body: "更新\n\n🎮", tags: "游戏，公告" };
  const post = renderPost(dynamic, draft, "", "", {});
  assert.deepEqual(post.problems, []);
  assert.deepEqual(editor.modes, ["plain"]);
  assert.deepEqual(editor.fields.map((key) => post[key]).filter(Boolean), [draft.body, "#游戏# #公告#"]);
});

test("B 站计数忽略零宽占位符，提示作者检查", () => {
  const count = editor.count("更新🎮\u200b");
  assert.equal(count.label, editor.count("更新🎮").label);
  assert.match(count.warning, /零宽/);
  assert.equal(editor.count("更新🎮").warning, undefined);
});

test("B 站桌面动态的标题限制与空框粘贴计数", () => {
  assert.equal(editor.titleMaxLength, 20);
  assert.equal(editor.counter, true);
  assert.equal(editor.count("").label, "0");
  assert.equal(editor.count("\u200b").label, "0");
  assert.equal(editor.count("ABC12").label, "6");
  assert.equal(editor.count("甲乙加粗\r\n\r\nA1😀\r\n短句").label, "14");
});

test("B 站计数模拟的尾空格不进入剪贴板文本", () => {
  const draft = { title: "", summary: "", body: "甲乙加粗\n\nA1😀\n短句", tags: "" };
  const post = renderPost(dynamic, draft, "", "", {});
  const { output } = post.parts.find((part) => part.field === "body");
  assert.equal(output.text, draft.body);
  assert.equal(output.html, "");
  assert.equal(editor.count(output.text).label, "14");
});

test("B 站动态和专栏使用各自的投稿入口及字段布局", () => {
  assert.equal(dynamic.editorUrl, "https://t.bilibili.com/");
  assert.equal(dynamic.contentType, "dynamic");
  assert.equal(article.editorUrl, "https://member.bilibili.com/platform/upload/text/new-edit");
  assert.equal(article.contentType, "article");
  const spec = editorFor(article.id);
  assert.deepEqual(spec.fields, ["title", "body"]);
  assert.deepEqual(spec.modes, ["rich", "plain"]);
  assert.equal(validLayout(dynamic.id, { fields: spec.fields, format: "rich" }), false);
  assert.equal(validLayout(article.id, { fields: editor.fields, format: "plain" }), false);
});

test("B 站专栏的 30 字建议不截断长标题，计数不补动态尾空格", () => {
  const spec = editorFor(article.id);
  const title = "标题".repeat(16);
  const draft = { title, summary: "", body: "段落", tags: "" };
  assert.equal(renderPost(article, draft, "", "", {}).title, title);
  assert.equal(spec.titleMaxLength, undefined);
  assert.equal(spec.counter, true);
  assert.equal(spec.count("").label, "0/100000");
  assert.equal(spec.count(draft.body).label, "2/100000");
  assert.equal(spec.count("文".repeat(100000)).warning, undefined);
  assert.match(spec.count("文".repeat(100001)).warning, /上限/);
});

test("B 站专栏保留长标题及富文本，动态短标题和话题不进入专栏正文", () => {
  const draft = {
    title: "玩家在第一扇门前停了三分钟，试玩时该记下什么？",
    summary: "短摘要",
    body: "## 试玩记录\n\n按下 **E**。\n\n> 开门\n\n1. *位置*\n2. 动作\n\n- [日志](https://example.org/log) 🎮",
    tags: "更新,游戏",
  };
  const short = renderPost(dynamic, draft, "", "", { title: "试玩记录" });
  const post = renderPost(article, draft, "", "", {});
  assert.equal(short.title, "试玩记录");
  assert.equal(short.parts[1].output.html, "");
  assert.ok(draft.title.length > editor.titleMaxLength);
  assert.deepEqual(post.problems, []);
  const [title, body] = post.parts;
  assert.equal(title.output.text, draft.title);
  assert.equal(title.format, "plain");
  assert.equal(body.format, "rich");
  assert.equal(body.value, draft.body);
  assert.equal(
    body.output.html,
    "<h2>试玩记录</h2><p>按下 <strong>E</strong>。</p><blockquote><p>开门</p></blockquote>" +
      "<ol><li><p><em>位置</em></p></li><li><p>动作</p></li></ol>" +
      "<ul><li><p>日志 https://example.org/log 🎮</p></li></ul>",
  );
  assert.doesNotMatch(post.combined, /短摘要|更新|游戏/);
  const plain = renderPost(article, draft, "", "", {}, { format: "plain", fields: post.fields });
  assert.equal(plain.parts[1].output.html, "");
  assert.equal(plain.parts[1].output.text, short.parts[1].output.text);
});

test("B 站专栏行内及引用式链接保留样式，完整网址仅出现一次并转义", () => {
  const source =
    "开头\n\n[**详情**](https://example.org/details?a=1&b=2) 和 [*说明*][docs]\n\n" +
    "[docs]: https://example.org/docs";
  const output = formatPlatformText(source, "rich", article.id);
  assert.deepEqual(output.issues, []);
  assert.equal(
    output.html,
    "<p>开头</p><p><strong>详情</strong> https://example.org/details?a=1&amp;b=2 和 " +
      "<em>说明</em> https://example.org/docs</p>",
  );
  assert.equal(output.text, "开头\n\n详情 https://example.org/details?a=1&b=2 和 说明 https://example.org/docs");
  assert.equal(output.text, output.plain);
  assert.equal(output.changes.length, 1);
  assert.equal(output.changes[0].line, 3);
  assert.match(output.changes[0].message, /完整网址/);
  const original = formatText(source, "rich");
  assert.match(original.html, /<a href="https:\/\/example\.org\/docs"><em>说明<\/em><\/a>/);
  assert.deepEqual(formatPlatformText(source, "rich", "patreon"), original);
  assert.deepEqual(formatPlatformText(source, "plain", article.id), formatText(source, "plain"));
  assert.deepEqual(formatPlatformText(source, "markdown", "discord"), formatText(source, "markdown", true));
});

test("B 站专栏原址、空标签和自动链接不重复追加网址", () => {
  const url = "https://example.org/log";
  for (const source of [url, "[" + url + "](" + url + ")", "[](" + url + ")", "<" + url + ">"]) {
    const output = formatPlatformText(source, "rich", article.id);
    assert.equal(output.text, url);
    assert.equal(output.html, "<p>" + url + "</p>");
  }
});

test("B 站专栏展开网址前验证链接，凭据和危险协议继续被拦截", () => {
  for (const source of [
    "[详情](javascript:alert(1))",
    "[详情][ref]\n\n[ref]: https://user:pass@example.org/secret",
  ]) {
    const output = formatPlatformText(source, "rich", article.id);
    assert.ok(output.issues.length);
    assert.equal(output.html, "<p>详情</p>");
  }
  const draft = { title: "专栏", summary: "", body: "[详情](https://example.org/?token=fake)", tags: "" };
  const result = renderPost(article, draft, "", "", {});
  assert.ok(result.problems.some((message) => message.includes("凭据") && !message.includes("fake")));
});
