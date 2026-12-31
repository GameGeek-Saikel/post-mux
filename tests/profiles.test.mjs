import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../packages/platforms/catalog.json" with { type: "json" };
import custom from "../examples/custom-platform.json" with { type: "json" };

test("内置清单覆盖九个目标，动态和专栏的 ID 与自定义平台均不冲突", () => {
  const ids = catalog.map(({ id }) => id);
  assert.deepEqual(ids.sort(), [
    "afdian",
    "bilibili",
    "bilibili-article",
    "discord",
    "heybox",
    "patreon",
    "qq-group",
    "reddit",
    "x",
  ]);
  assert.equal(new Set([...ids, custom.id]).size, ids.length + 1);
});

test("示例和内置清单只包含平台描述字段", () => {
  const allowed = ["schemaVersion", "id", "name", "locale", "contentType", "editorUrl", "templates"];
  for (const profile of [...catalog, custom]) {
    assert.equal(profile.schemaVersion, 1);
    for (const key of ["id", "name", "locale", "contentType"]) {
      assert.ok(profile[key].trim());
    }
    for (const key of Object.keys(profile)) assert.ok(allowed.includes(key), key);
  }
});

test("自定义示例使用保留域名和独立命名空间", () => {
  assert.match(custom.id, /^local\./);
  const url = new URL(custom.editorUrl);
  assert.equal(url.protocol, "https:");
  assert.ok(url.hostname.endsWith(".invalid"));
  assert.ok(custom.templates.body.includes("{{body}}"));
});
