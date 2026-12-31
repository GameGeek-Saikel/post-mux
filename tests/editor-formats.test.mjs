import assert from "node:assert/strict";
import test from "node:test";
import { sample } from "../packages/platforms/src/editors/sample.ts";
import { editorFor, validLayout } from "../packages/platforms/src/editors/index.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";
import { formatText } from "../packages/platforms/src/format.ts";
import { createProject, current, decodeWorkspace } from "../apps/workbench/src/model.ts";
import { destinations, storeTarget, withVariant, variant } from "../apps/workbench/src/platforms/state.ts";
import { propose, checkSource } from "../apps/workbench/src/queue/jobs.ts";
import forum from "../examples/custom-platform.json" with { type: "json" };

const draft = { title: "单独的标题", summary: "", tags: "更新", body: sample };
const profile = (id) => builtins.find((p) => p.id === id);

test("所有内置目标和自定义论坛按模式适配同一篇虚构稿件", () => {
  for (const platform of [...builtins, forum]) {
    const { modes, fields } = editorFor(platform.id);
    for (const format of modes) {
      const editor = { format, fields };
      assert.equal(validLayout(platform.id, editor), true);
      const result = renderPost(platform, draft, "v1", "https://example.org/release", {}, editor);
      assert.deepEqual(result.problems, [], platform.id);
      assert.deepEqual(
        result.parts.map((p) => p.field),
        fields,
      );
      const { output } = result.parts.find(({ field }) => ["body", "message"].includes(field));
      assert.match(output.text, /Port notes 🌙/);
      assert.match(output.text, /https:\/\/example.org\/log/);
      assert.match(output.text, /  keep indentation/);
      if (fields.includes("title")) assert.ok(!output.text.includes(draft.title));
      assert.doesNotMatch(
        result.combined + output.plain + output.text + output.html,
        /<img/,
      );
      if (platform.id !== "qq-group" && builtins.includes(platform)) assert.match(output.text, /example\.invalid\/map/);
      if (format === "plain") {
        assert.equal(output.html, "");
        assert.match(output.text, /• 灯塔开放\n  • East pier/);
        assert.doesNotMatch(output.text, /\*\*|## |\[查看日志\]/);
      } else {
        assert.match(output.html, /<strong>存档<\/strong>/);
        if (platform.id === "bilibili-article") {
          assert.match(output.html, /查看日志 https:\/\/example\.org\/log/);
          assert.doesNotMatch(output.html, /<a /);
        } else assert.match(output.html, /<a href="https:\/\/example.org\/log">查看日志<\/a>/);
        assert.match(output.plain, /查看日志 https:\/\/example.org\/log/);
        if (format === "markdown") assert.match(output.text, /\*\*存档\*\*/);
        else assert.equal(output.text, output.plain);
      }
    }
  }
});

test("外链图片、未引用的地址、原始 HTML 和凭据不能混入复制内容", () => {
  const md =
    "正文 ![图][photo] 和 [说明][doc]\n\n[photo]: https://example.org/private.png\n[doc]: https://example.org/guide";
  for (const mode of ["markdown", "rich", "plain"]) {
    const output = formatText(md, mode);
    assert.doesNotMatch(output.html + output.text + output.plain, /private.png|<img/);
    assert.match(output.text, /example.org\/guide/);
    assert.ok(formatText("[link](javascript:alert(1))", mode).issues.length);
    assert.ok(formatText("<span hidden>private</span>", mode).issues.length);
    assert.ok(formatText("[link](https://admin:pass@example.org/log)", mode).issues.length);
    assert.deepEqual(formatText("mail user@example.org", mode).issues, []);
  }
  const dangerous = renderPost(profile("patreon"), draft, "v1", "", {
    body: "[日志](https://example.org/path?token=fake)",
  });
  assert.ok(dangerous.problems.some((s) => s.includes("凭据") && !s.includes("fake")));
  const escaped = formatText("`<script>alert(1)</script>`\n\nA & B\n\n\nC", "rich");
  assert.match(escaped.html, /&lt;script&gt;/);
  assert.doesNotMatch(escaped.html, /<script/);
  assert.ok(escaped.plain.endsWith("A & B\n\n\nC"));
});

test("自定义布局可保存且不会让脚本、越界字段或空模板覆盖单框稿件", () => {
  const edit = { fields: ["message"], format: "markdown" };
  const empty = { title: "", summary: "", body: "", tags: "" };
  const post = renderPost(forum, empty, "", "", { message: "一条消息" }, edit);
  assert.deepEqual(post.problems, []);
  assert.equal(post.combined, "一条消息");
  assert.equal(validLayout("patreon", edit), false);
  assert.equal(validLayout(forum.id, { ...edit, fields: ["body", "title", "body"] }), false);
  assert.equal(validLayout(forum.id, { ...edit, fields: ["body", "title", "script"] }), false);
  assert.equal(validLayout(forum.id, { ...edit, fields: ["body", "title", "summary"] }), true);
  assert.equal(validLayout(forum.id, { ...edit, format: "script" }), false);
});

test("单框覆盖、模式和隐藏链接按目标与受众隔离，旧快照重新检查", () => {
  const project = createProject("样例", "1", "更新");
  delete project.platformIds; // 旧版项目默认启用全部平台。
  const release = project.releases[0];
  let ws = {
    schemaVersion: 2,
    projectId: project.id,
    releaseId: release.id,
    projects: [project],
    audience: "public",
    locale: "en",
  };
  current(ws).edition.drafts.en = { ...draft, body: "[公开说明](https://example.org/download)" };
  const target = (id) => destinations(ws).find((p) => p.profile.id === id).target;
  const editor = { format: "rich", fields: ["title", "body"] };
  ws = storeTarget(ws, withVariant(target("reddit"), { editor }));
  const plan = { route: "manual", scenario: "manual" };
  const old = propose(ws, "reddit", plan, []);
  assert.deepEqual(old.issues, []);
  ws = storeTarget(
    ws,
    withVariant(
      { ...target("x"), audience: "restricted" },
      {
        overrides: { message: "仅受限稿" },
        releaseUrl: "https://example.org/download",
      },
    ),
  );
  ws = decodeWorkspace(JSON.parse(JSON.stringify(ws)));
  assert.deepEqual(variant(target("reddit")).editor, editor);
  assert.equal(variant(target("x")).overrides.message, "仅受限稿");
  assert.deepEqual(variant({ ...target("x"), audience: "public" }).overrides, {});
  assert.throws(() => checkSource(ws, old.snapshot, plan), /受限发布链接/);
  assert.ok(!propose(ws, "reddit", plan, []).issues.join("").includes("download"));
  variant(target("reddit")).editor.fields.push("script");
  assert.throws(() => decodeWorkspace(ws), /格式不正确/);
});
