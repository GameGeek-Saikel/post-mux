import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("弹窗只管理手动备忘，不查询或操作当前标签页", async () => {
  const source = (file) => readFile(new URL("../apps/extension/public/" + file, import.meta.url), "utf8");
  const html = await source("popup.html");
  assert.doesNotMatch(html, /id="(?:approval|consent|scan)"|识别发帖字段|试填/);
  assert.match(html, /id="manual"/);
  assert.match(html, /id="workbench"/);
  for (const file of ["popup.js", "policy.js"]) {
    assert.doesNotMatch(
      await source(file),
      /chrome\.(?:scripting|tabs)|executeScript|detector\.js|pageAccess/,
    );
  }
});

test("后台仅接受自身顶层弹窗和内置模拟页的配置，拒绝旧注入脚本", async (t) => {
  const base = "chrome-extension://local/";
  const messages = [];
  const records = [];
  let receive;
  globalThis.chrome = {
    runtime: {
      id: "local",
      getURL: (path) => base + path,
      onMessage: { addListener: (listener) => (receive = listener) },
      async sendMessage(message) {
        messages.push(message);
        return { id: 8, windowId: 2 };
      },
    },
    storage: {
      session: {
        async get() {
          return {};
        },
        async set(data) {
          records.push(...Object.values(data));
        },
      },
    },
    tabs: { async update() {} },
    windows: { async update() {} },
  };
  t.after(() => delete globalThis.chrome);
  await import("../apps/extension/public/background.js");
  const setup = {
    name: "测试目标",
    editorUrl: "https://forum.invalid/write",
    mapKey: "fields:v1:" + "a".repeat(64),
    lab: true,
    labView: "plain/duplicate/zh",
    revision: 1,
    locale: "zh-CN",
    contentType: "post",
    fields: ["title", "body", "submit"],
  };
  const config = { type: "platform-setup", setup };
  function send(sender, message) {
    return new Promise((resolve) => {
      if (receive(message, { id: "local", frameId: 0, ...sender }, resolve) !== true) resolve(false);
    });
  }
  const popup = { url: base + "popup.html" };
  const lab = { url: base + "lab.html?scene=plain", tab: { id: 1 } };
  for (const sender of [
    { ...popup, id: "other" },
    { ...popup, frameId: 1 },
    { ...lab, frameId: 2 },
    { url: base + "index.html" },
    { url: "https://forum.invalid/lab.html", tab: { id: 3 } },
    { url: "http://127.0.0.1:4386/lab.html", tab: { id: 4 } },
    { url: "chrome-extension://other/popup.html" },
    { url: base + "lab.html.fake" },
    {},
  ]) {
    assert.equal(await send(sender, config), false, sender.url);
    assert.equal(await send(sender, "open-workbench"), false, sender.url);
  }
  assert.equal(await send(lab, { ...config, setup: { ...setup, lab: false } }), false);
  assert.equal(await send(lab, { ...config, setup: { ...setup, mapKey: "" } }), false);
  assert.equal(await send(lab, "open-workbench"), false);
  assert.deepEqual(records, []);
  assert.deepEqual(messages, []);

  assert.equal(await send(popup, "open-workbench"), true);
  assert.equal(
    await send(popup, { ...config, setup: { name: setup.name, editorUrl: setup.editorUrl } }),
    true,
  );
  assert.equal(await send(lab, config), true);
  assert.equal(messages.length, 3);
  assert.equal(records.length, 2);
  assert.equal(records[0].setup.mapKey, "");
  assert.equal(records[0].setup.lab, false);
  assert.equal(records[0].setup.editorUrl, setup.editorUrl);
  assert.equal(records[1].setup.editorUrl, "");
  assert.equal(records[1].setup.lab, true);
  assert.deepEqual(records[1].setup.fields, ["title", "body"]);
});
