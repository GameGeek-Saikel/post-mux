import assert from "node:assert/strict";
import test from "node:test";
import {
  checkMapping,
  listenForSetup,
  openSetup,
  takeSetup,
} from "../apps/workbench/src/detection/transfer.ts";

test("扩展手动备忘与校准结果复用可写工作台，口令用后即失效", async (t) => {
  const base = "chrome-extension://local/";
  const mapKey = "fields:v1:" + "a".repeat(64);
  const bound = {
    source: "auto",
    fingerprint: { kind: "text", signature: "local-only", context: "", count: 1 },
  };
  const profile = {
    key: mapKey,
    revision: 2,
    rules: 1,
    confirmed: ["title", "tags"],
    bindings: { title: bound, category: bound, tags: { source: "ignore" }, submit: bound },
  };
  const entries = [{ name: "我的论坛", editorUrl: "https://example.test/write" }];
  const records = { [mapKey]: profile, "post-mux.manual.v1": entries };
  const saved = {};
  const session = {
    async get(key) {
      return key ? { [key]: saved[key] } : saved;
    },
    async set(data) {
      Object.assign(saved, data);
    },
    async remove(keys) {
      for (const k of [keys].flat()) delete saved[k];
    },
  };
  const listeners = new Set();
  const runtime = {
    id: "local",
    getURL: (path) => base + path,
    onMessage: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) },
    sendMessage(message) {
      const sender = {
        id: "local",
        url: base + (message.type === "locate-workbench" ? "background.js" : "popup.html"),
      };
      return new Promise((resolve, reject) => {
        for (const listener of listeners) if (listener(message, sender, resolve)) return;
        reject(Error("未收到消息"));
      });
    },
  };
  const tab = { id: 9, windowId: 5 };
  const tabs = {
    async getCurrent() {
      return tab;
    },
    async query() {
      return [{ id: 1, url: base + "index.html" }, tab];
    },
    async update(id, args) {
      assert.equal(id, 9);
      assert.deepEqual(args, { active: true });
    },
  };
  const dom = {};
  globalThis.location = new URL(base + "index.html");
  globalThis.chrome = {
    runtime,
    tabs,
    windows: { async update() {} },
    storage: {
      local: {
        async get() {
          return records;
        },
      },
      session,
    },
  };
  globalThis.document = {
    getElementById(id) {
      return (dom[id] ??= {
        replaceChildren(...children) {
          this.children = children;
        },
      });
    },
    createElement() {
      return {
        append(...children) {
          this.children = children;
        },
      };
    },
    querySelector() {
      return {};
    },
  };
  globalThis.window = { close() {} };
  t.after(() => {
    for (const k of ["window", "document", "chrome", "location"]) delete globalThis[k];
  });
  await import("../apps/extension/public/background.js");
  const stop = listenForSetup();
  await import("../apps/extension/public/popup.js");
  dom.manual.open = true;
  await dom.manual.ontoggle();
  const button = dom.entries.children[0].children[0];
  assert.equal(button.textContent, "用于平台稿");
  assert.equal(location.hash, "");
  await button.onclick();
  assert.match(location.hash, /^#setup=[a-f0-9-]{36}$/);
  const token = location.hash.slice(7);
  assert.deepEqual(await takeSetup(token), {
    ...entries[0],
    locale: "zh-CN",
    contentType: "post",
    mapKey: "",
    revision: 0,
    fields: [],
    lab: false,
  });
  await assert.rejects(takeSetup(token), /失效/);
  assert.deepEqual(await checkMapping(mapKey), { revision: 2, fields: ["title"] });
  runtime.sendMessage = async ({ setup }) => {
    assert.equal(setup.lab, true);
    assert.equal(setup.locale, "en");
    assert.equal(setup.contentType, "article");
    assert.equal(setup.editorUrl, "");
    assert.doesNotMatch(JSON.stringify(setup), /local-only|submit|private/);
    return true;
  };
  location.href = base + "lab.html?draft=private";
  await openSetup(profile, "文章", "en", ["title", "submit"]);
  saved["post-mux.setup:" + token] = { expires: Date.now() - 1, setup: {} };
  await assert.rejects(takeSetup(token), /失效/);
  stop();
});
