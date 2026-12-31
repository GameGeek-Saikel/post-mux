import assert from "node:assert/strict";
import test from "node:test";
import qq from "../packages/platforms/src/editors/qq-group.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";

test("普通 QQ 群只复制单框纯文本，按字素和手动换行估算长度", () => {
  assert.deepEqual(qq.fields, ["message"]);
  assert.deepEqual(qq.modes, ["plain"]);
  assert.equal(qq.count("公告\r\n👨‍👩‍👧‍👦").label, "约 4 字符");
  assert.equal(qq.count("字".repeat(10000)).label, "约 10000 字符");
});

test("群体提醒需要核对，普通网址照常显示", () => {
  for (const text of ["@全体成员", "＠ 所有人"]) assert.match(qq.count(text).warning, /全体提醒/);
  assert.equal(qq.count("https://example.org/@name").warning, undefined);
  assert.equal(qq.count("help@example.org").warning, undefined);
  assert.match(qq.count("通知\n@开发组").warning, /只含文字/);
  assert.match(qq.count("附件\ufffc").warning, /占位符/);
});

test("QQ 手动粘贴保留空行、表情与字面格式符，不生成富文本或所属群链接", () => {
  const profile = builtins.find(({ id }) => id === "qq-group");
  const message = "  **本周更新**\n\n  🔧  https://example.org/a\n";
  const draft = { title: "原标题", body: "原正文", summary: "", tags: "" };
  const post = renderPost(profile, draft, "", "", { message });
  assert.deepEqual(post.problems, []);
  assert.equal(post.parts.length, 1);
  assert.equal(post.parts[0].output.html, "");
  assert.equal(post.combined, message);
});
