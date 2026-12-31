import assert from "node:assert/strict";
import test from "node:test";
import editor from "../packages/platforms/src/editors/afdian.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";
import { compose, initialTarget, withVariant } from "../apps/workbench/src/platforms/state.ts";

const profile = builtins.find(({ id }) => id === "afdian");

test("爱发电直达文章编辑页，标题选填，不输出标签", () => {
  assert.equal(profile.editorUrl, "https://afdian.com/edit/article");
  const draft = { title: "", summary: "", body: "文章正文", tags: "备选" };
  const post = renderPost(profile, draft, "1.0", "", {});
  assert.deepEqual(post.problems, []);
  assert.equal(post.parts.find((part) => part.field === "body").output.text, "文章正文");
});

test("爱发电文章默认富文本，纯文本回退保留段落、列表与链接地址", () => {
  const draft = {
    title: "文章标题",
    summary: "",
    body: "**更新**\n第二行\n\n1. *说明*\n2. [详情](https://example.org/post)\n\n> 摘录\n\n---",
    tags: "备选",
  };
  const post = renderPost(profile, draft, "1.0", "", {});
  const [title, body] = post.parts;
  assert.equal(post.tags, "");
  assert.equal(post.parts.length, 2);
  assert.ok(!post.combined.includes("备选"));
  assert.deepEqual(post.problems, []);
  assert.deepEqual([title.format, body.format], ["plain", "rich"]);
  assert.equal(
    body.output.html,
    "<p><strong>更新</strong><br>第二行</p><ol><li><p><em>说明</em></p></li>" +
      '<li><p><a href="https://example.org/post">详情</a></p></li></ol><blockquote><p>摘录</p></blockquote><hr>',
  );
  const plain = renderPost(profile, draft, "1.0", "", {}, { format: "plain", fields: editor.fields });
  assert.equal(plain.parts[1].output.html, "");
  assert.equal(body.output.text, "更新\n第二行\n\n1. 说明\n2. 详情 https://example.org/post\n\n│ 摘录\n\n——");
  assert.equal(plain.parts[1].output.text, body.output.text);
});

test("爱发电分字段复制，切换回公开稿后不带出赞助者链接或配图", () => {
  const edition = (name) => ({
    drafts: { zh: { title: name, summary: "摘要", body: "更新\n\n说明", tags: "日志" } },
    assets: [{ id: name, name: name + ".png" }],
  });
  const release = { version: "1.0", editions: { public: edition("公开"), restricted: edition("赞助者") } };
  const target = withVariant(
    { ...initialTarget(profile), audience: "restricted" },
    { releaseUrl: "https://example.org/limited" },
  );
  assert.deepEqual(editor.modes, ["rich", "plain"]);
  assert.match(compose(release, profile, target).post.body, /example\.org\/limited/);
  const { post, frame } = compose(release, profile, { ...target, audience: "public" });
  assert.deepEqual(
    editor.fields.map((key) => post[key]),
    ["公开", "更新\n\n说明"],
  );
  assert.deepEqual(
    frame.assets.map((item) => item.name),
    ["公开.png"],
  );
});

test("爱发电忽略旧布局的标签，按稿件保留发布设置并保护受限稿", () => {
  const draft = { title: "标题", summary: "", body: "正文", tags: "原始标签" };
  const edition = { drafts: { zh: draft }, assets: [] };
  const release = { version: "1", editions: { public: edition, restricted: edition } };
  const target = initialTarget(profile);
  const old = withVariant(target, { editor: { format: "plain", fields: ["title", "body", "tags"] }, overrides: { tags: "旧稿标签" } });
  const { post } = compose(release, profile, old);
  assert.equal(post.combined, "标题\n\n正文");
  assert.deepEqual(post.special, {});
  const settings = { plan: "所有赞助者", preview: "关闭", album: "测试合集" };
  const selected = withVariant(old, { settings });
  assert.deepEqual(compose(release, profile, selected).post.special, settings);
  const limited = { ...selected, audience: "restricted" };
  assert.deepEqual(compose(release, profile, limited).post.special, {});
  const unsafe = withVariant(limited, { settings: { plan: "所有人可见" } });
  assert.match(compose(release, profile, unsafe).post.problems.join(""), /所有人可见/);
});
