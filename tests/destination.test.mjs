import assert from "node:assert/strict";
import test from "node:test";
import { composeUrl, destinationError } from "../apps/workbench/src/platforms/destination.ts";
import { builtins } from "../packages/platforms/src/render.ts";
const route = (id, destination = "") =>
  composeUrl(
    builtins.find((p) => p.id === id),
    destination,
  );

test("内置网页目标直接进入对应编辑器，不将备注作为跳转地址", () => {
  const expected = {
    bilibili: "https://t.bilibili.com/",
    "bilibili-article": "https://member.bilibili.com/platform/upload/text/new-edit",
    heybox: "https://www.xiaoheihe.cn/creator/editor/draft/image_text",
    x: "https://x.com/compose/post",
    reddit: "https://www.reddit.com/submit",
    patreon: "https://www.patreon.com/posts/new",
    afdian: "https://afdian.com/edit/article",
  };
  for (const [id, url] of Object.entries(expected)) {
    assert.equal(route(id), url);
    assert.equal(route(id, "https://forum.invalid/path"), url);
  }
  assert.equal(route("qq-group", "123456789"), undefined);
  assert.equal(
    composeUrl({ id: "local.forum", editorUrl: "https://forum.invalid/write" }, "other"),
    "https://forum.invalid/write",
  );
});

test("Discord 只识别频道，拒绝私信、邀请和带凭据或查询参数的地址", () => {
  const ids = "111111111111111111/222222222222222222";
  const channel = "https://discord.com/channels/" + ids;
  for (const value of [ids, channel, channel + "/"]) {
    assert.equal(destinationError("discord", value), "");
    assert.equal(route("discord", value), channel);
  }
  for (const value of [
    "https://discord.com/channels/@me/111111111111111111",
    "https://discord.gg/abc",
    "https://user@discord.com/channels/" + ids,
    "https://discord.com.invalid/channels/" + ids,
    channel + "?token=bad",
    channel + "/333333333333333333",
    "javascript:alert(1)",
    "111111111111111111",
  ]) {
    assert.equal(route("discord", value), undefined);
    assert.ok(destinationError("discord", value));
  }
  assert.equal(route("discord", "开发公告"), undefined);
});
test("Reddit 只从明确的社区路径提取名字", () => {
  for (const value of ["r/test", "/r/test/", "https://www.reddit.com/r/test/"]) {
    assert.equal(route("reddit", value), "https://www.reddit.com/r/test/submit/?type=TEXT");
    assert.equal(destinationError("reddit", value), "");
  }
  for (const value of ["r/../test", "r/test?redirect=bad", "https://reddit.com.invalid/r/test/", "test"]) {
    assert.equal(route("reddit", value), route("reddit"));
  }
});
