import assert from "node:assert/strict";
import test from "node:test";
import example from "../examples/custom-platform.json" with { type: "json" };
import { builtins, parseProfile, renderPost, safeLink } from "../packages/platforms/src/render.ts";

const draft = {
  title: "夜间照明",
  summary: "码头调亮了",
  body: "## 灯塔\n\n**码头**已点亮。",
  tags: "场景,灯光",
};
const link = "https://forum.example.invalid/posts/34";
const preview = (id, overrides = {}) =>
  renderPost(
    builtins.find((item) => item.id === id),
    draft,
    "1.2",
    link,
    overrides,
  );

test("九个内置目标和自定义论坛均可离线生成平台稿", () => {
  assert.equal(builtins.length, 9);
  for (const item of builtins) {
    if (["qq-group", "discord"].includes(item.id)) assert.equal(item.editorUrl, undefined);
    else assert.equal(safeLink(item.editorUrl), item.editorUrl);
    const post = preview(item.id);
    assert.deepEqual(post.problems, []);
    assert.ok(post.combined.includes(link) && post.hint);
  }
  const custom = parseProfile({ ...example, name: "  论坛  " });
  assert.equal(custom.name, "论坛");
  assert.deepEqual(parseProfile(JSON.parse(JSON.stringify(custom))), custom);
  const post = renderPost(custom, draft, "1.2", link, {});
  assert.equal(post.title, "[1.2] 夜间照明");
  assert.equal(post.body, draft.body + "\n\n" + link);
  assert.deepEqual(post.problems, []);
});

test("仅接受自定义 v1 配置、公开模板和声明过的变量", () => {
  for (const change of [
    { schemaVersion: 2 },
    { id: "x" },
    { id: "local." },
    { id: "local.a/b" },
    { name: " " },
    { name: "x".repeat(81) },
    { contentType: false },
    { locale: null },
    { templates: [] },
    { templates: { title: "{{title}}" } },
    { templates: { body: "{{body}}", selector: "textarea" } },
    { authorization: true },
    { token: "private" },
    { mapping: {} },
    { script: "" },
    { editorUrl: null },
  ])
    assert.throws(() => parseProfile({ ...example, ...change }));
  for (const body of [
    "{{summary}}",
    "{{constructor}}",
    "{{title.toUpperCase()}}",
    "{{body}",
    "<script>doIt()</script>",
    "javascript:run()",
    "fetch('abc')",
    "Bearer abc",
    "a".repeat(10001),
    "https://site.invalid/new?text={{body}}",
  ])
    assert.throws(() => parseProfile({ ...example, templates: { body } }));
  const { editorUrl, templates, ...manual } = example;
  assert.deepEqual(parseProfile(manual), manual);
});

test("记录链接和编辑入口共用 HTTPS 校验，拒绝私密参数和授权回调", () => {
  assert.equal(safeLink(link + "?tid=32"), link + "?tid=32");
  for (const url of [
    "",
    "http://example.invalid",
    "javascript:alert(1)",
    "https://a:b@example.invalid/post",
    link + "#private",
    link + "?token=private",
    link + "?body=text",
    link + "?id=private",
    link + "?%74oken=private",
    link + "/%253Ftoken%253Dsecret",
    link + "/%3Cscript%3E",
    "https://discord.com/api/webhooks/012/secret",
    "https://example.invalid/oauth/authorize",
  ]) {
    assert.throws(() => safeLink(url));
    assert.throws(() => parseProfile({ ...example, editorUrl: url }));
  }
  const result = renderPost(example, draft, "1.2", link + "?token=private", {});
  assert.ok(result.problems.length);
  assert.ok(!result.combined.includes("private"));
});

test("平台稿按目标排版，X 优先摘要，群聊默认不添加任何提醒", () => {
  assert.equal(preview("heybox").tags, "场景、灯光");
  assert.equal(preview("reddit").combined, draft.title + "\n\n灯塔\n\n码头已点亮。\n\n" + link);
  assert.ok(preview("patreon").combined.includes(draft.summary));
  assert.equal(preview("afdian").format, "rich");
  assert.match(preview("afdian").parts.find((p) => p.field === "body").output.html, /<strong>/);
  assert.deepEqual(preview("afdian", { title: "" }).problems, []);
  assert.equal(preview("x").combined, "码头调亮了\n\n" + link + "\n\n#场景 #灯光");
  assert.equal(preview("bilibili").body, "灯塔\n\n码头已点亮。\n\n" + link);
  assert.equal(preview("bilibili").tags, "#场景# #灯光#");
  const article = preview("bilibili-article");
  assert.equal(article.format, "rich");
  assert.equal(article.title, draft.title);
  assert.match(article.parts.find((part) => part.field === "body").output.html, /<strong>码头<\/strong>/);
  assert.doesNotMatch(article.combined, /#场景#|#灯光#/);
  assert.equal(preview("discord").combined, "**夜间照明**\n\n" + draft.body + "\n\n" + link);
  assert.equal(preview("qq-group").combined, "夜间照明\n\n码头调亮了\n\n" + link);
  for (const body of ["@everyone", "@here", "<@&123>", "@全体成员", "<qqbot-at-everyone />"]) {
    const result = preview("discord", { body });
    assert.equal(result.body, body);
    assert.ok(result.problems.some((message) => message.includes("提醒")));
  }
});

test("空白覆盖、逐字段继承和一次性替换互不干扰", () => {
  const custom = parseProfile(example);
  const raw = { ...draft, title: "{{version}}", body: "{{title}} $&" };
  const post = renderPost(custom, raw, "1.2", link, {});
  assert.equal(post.title, "[1.2] {{version}}");
  assert.equal(post.body, "{{title}} $&\n\n" + link);
  const fixed = renderPost(custom, raw, "", "", { title: "{{title}}", body: "独立正文", tags: "" });
  assert.deepEqual(fixed.problems, []);
  assert.equal(fixed.title, "{{title}}");
  assert.equal(fixed.body, "独立正文");
  assert.equal(fixed.tags, "");
  assert.equal(fixed.summary, draft.summary);
  assert.equal(preview("x", { body: "" }).body, "");
  assert.ok(preview("x", { body: "" }).problems.length);
});

test("缺少母稿或模板参数时提示具体缺失项", () => {
  const empty = { title: "", summary: "", body: "", tags: "" };
  for (const item of builtins) {
    const post = renderPost(item, empty, "1.2", link, {});
    assert.ok(post.problems.length);
    assert.equal(post.combined, "");
  }
  const result = renderPost(parseProfile(example), empty, "", "", {});
  for (const key of ["版本号", "正文", "标题", "发布链接"]) {
    assert.ok(
      result.problems.some((message) => message.includes(key)),
      key,
    );
  }
});
