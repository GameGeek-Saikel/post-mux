import assert from "node:assert/strict";
import test from "node:test";
import x from "../packages/platforms/src/editors/x.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";

test("X uses the entire plain message and estimates NFC, emoji, topics and shortened links", () => {
  assert.deepEqual(x.fields, ["message"]);
  assert.deepEqual(x.modes, ["plain"]);
  assert.match(x.count("更新 café 👨‍👩‍👧‍👦").label, / 12 \/ 280/);
  assert.equal(x.count("café").label, x.count("cafe\u0301").label);
  assert.match(x.count("🎉 #新\nhttps://example.com/deep/path?q=1。").label, / 32 \/ 280/);
});

test("X warns above the standard weighted limit", () => {
  const full = "新".repeat(140);
  assert.equal(x.count(full).warning, undefined);
  assert.match(x.count(full + "a").warning, /超出普通短帖上限 1，/);
});

test("X normalizes pasted line endings only for counting and handles punctuation around URLs", () => {
  assert.equal(x.count("a\r\n甲\r\n🙋🏽").used, 7);
  assert.equal(x.count("（www.example.com）").used, 27);
  assert.equal(x.count("(https://example.com/wiki/Title_(topic)).").used, 26);
  assert.equal(x.count("#公告 @user").used, 11);
});

test("X opens the compose dialog and copies literal text without truncation or formatting", () => {
  const profile = builtins.find(({ id }) => id === "x");
  assert.equal(profile.editorUrl, "https://x.com/compose/post");
  const message = "**标题**\n\n" + "中".repeat(141);
  const post = renderPost(profile, { title: "", body: "", tags: "", summary: "" }, "", "", { message });
  assert.equal(post.parts[0].output.text, message);
  assert.equal(post.parts[0].output.html, "");
  assert.equal(x.count(message).used, 292);
});
