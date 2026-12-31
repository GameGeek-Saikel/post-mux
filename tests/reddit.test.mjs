import assert from "node:assert/strict";
import test from "node:test";
import editor from "../packages/platforms/src/editors/reddit.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";

const profile = builtins.find((item) => item.id === "reddit");
const draft = { title: "Update", summary: "Intro", body: "Two spaces  \n**New**\n\n- Bluffs", tags: "News" };

test("Reddit 社区帖默认使用富文本，标题与正文分开复制", () => {
  const post = renderPost(profile, draft, "", "", {});
  assert.deepEqual(post.problems, []);
  assert.equal(profile.editorUrl, "https://www.reddit.com/submit");
  assert.equal(editor.titleMaxLength, 300);
  assert.equal(post.format, "rich");
  assert.equal(post.parts[0].format, "plain");
  assert.equal(post.parts[0].output.text, draft.title);
  assert.match(post.parts[1].output.html, /<br><strong>New<\/strong>/);
  assert.match(post.parts[1].output.html, /<ul><li>/);
  assert.doesNotMatch(post.parts[1].output.plain, /\*\*|Update|Intro|News/);
});

test("Reddit 显式选择 Markdown 保留源码和硬换行，纯文本回退去除标记", () => {
  const render = (format) => renderPost(profile, draft, "", "", {}, { format, fields: editor.fields });
  const post = render("markdown");
  assert.deepEqual(
    editor.fields.map((key) => post[key]),
    [draft.title, draft.body],
  );
  assert.equal(post.parts[1].output.text, draft.body);
  assert.equal(render("plain").parts[1].output.text, "Two spaces\nNew\n\n• Bluffs");
});

test("Reddit 剧透语法提示人工检查遮挡效果", () => {
  assert.match(editor.count("Next: >!cliff!<").warning, /剧透/);
  assert.equal(editor.count("> 普通引用").warning, undefined);
});
