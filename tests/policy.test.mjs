import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { manualEntry } from "../apps/extension/public/policy.js";

test("扩展只在本机分组路径注入脚本", async () => {
  const url = new URL("../apps/extension/public/manifest.json", import.meta.url);
  const manifest = JSON.parse(await readFile(url, "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.deepEqual(manifest.permissions.toSorted(), ["storage", "tabGroups"]);
  assert.deepEqual(manifest.content_scripts, [{ matches: ["http://127.0.0.1/post-mux-group/*"], js: ["group-tab.js"], run_at: "document_start" }]);
  for (const key of [
    "host_permissions",
    "optional_host_permissions",
    "optional_permissions",
  ]) {
    assert.deepEqual(manifest[key] ?? [], [], key);
  }
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'none'/);
});

test("手动备忘只保留名称和可选入口，不授予页面访问权限", () => {
  assert.deepEqual(manualEntry("  论坛  ", " https://example.invalid/write "), {
    name: "论坛",
    editorUrl: "https://example.invalid/write",
  });
  assert.deepEqual(manualEntry("客户端", ""), { name: "客户端" });
  for (const name of [" ", "名".repeat(81)]) assert.throws(() => manualEntry(name, ""));
  for (const url of [
    "http://a.test",
    "https://a.test/doc?foo=123",
    "https://u@a.test",
    "https://b.test/#abc",
    "https://a.test/api/webhooks/xxx",
    "javascript:alert(1)",
  ]) {
    assert.throws(() => manualEntry("论坛", url), url);
  }
});
