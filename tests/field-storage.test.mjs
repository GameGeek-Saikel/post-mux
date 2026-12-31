import assert from "node:assert/strict";
import test from "node:test";
import { readProfile, saveProfile, scopeKey } from "../apps/workbench/src/detection/profiles.ts";

test("来源、路径、内容类型和编辑器分别隔离，忽略查询串与片段", async () => {
  const key = (url, type = "帖子", editor = "A") => scopeKey(editor, type, new URL(url));
  const base = "https://local.invalid/compose";
  const original = await key(base);
  assert.match(original, /^fields:v1:[0-9a-f]{64}$/);
  assert.equal(await key(base + "?draft=123#editor"), original);
  for (const changed of [
    key("https://other.invalid/compose"),
    key("https://local.invalid:444/compose"),
    key("http://local.invalid/compose"),
    key(base + "/v2"),
    key(base, "文章"),
    key(base, "帖子", "B"),
  ]) {
    assert.notEqual(await changed, original);
  }
});

test("模拟页失去扩展存储权限时拒绝读写，不退回网站数据库", async (t) => {
  globalThis.location = new URL("chrome-extension://local/lab.html");
  t.after(() => delete globalThis.location);
  await assert.rejects(readProfile("fixture"), /扩展存储不可用/);
  await assert.rejects(saveProfile("fixture", {}, 0), /扩展存储不可用/);
});
