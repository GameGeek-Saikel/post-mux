import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import { IDBFactory } from "fake-indexeddb";
import { startServer } from "../scripts/serve.mjs";
import { sendHook, lookupHook } from "../apps/workbench/src/queue/webhook.ts";

const payload = {
  target: "测试频道",
  audience: "restricted",
  text: "不会写入回执的测试稿",
  assets: ["回声峡谷.png", "暮色灯塔.png"],
};
const endpoint = "/__mock/webhook";
const nativeFetch = globalThis.fetch;

async function serverFor(t) {
  const server = startServer(0);
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return "http://127.0.0.1:" + server.address().port;
}

for (const extension of [false, true]) {
  test((extension ? "扩展离线存储" : "同源 HTTP") + " · 按编号核对，重复请求只受理一次", async (t) => {
    const origin = extension ? "chrome-extension://local" : await serverFor(t);
    globalThis.location = new URL(origin + "/index.html");
    globalThis.indexedDB = new IDBFactory();
    const calls = [];
    t.mock.method(globalThis, "fetch", (url, options) => {
      calls.push(url.href);
      assert.equal(extension, false);
      assert.equal(url.origin, origin);
      assert.equal(options.redirect, "error");
      const headers = new Headers(options.headers);
      // Node does not automatically add the browser's fetch metadata.
      if (options.method === "POST") headers.set("Origin", origin);
      else headers.set("Sec-Fetch-Site", "same-origin");
      return nativeFetch(url, { ...options, headers });
    });
    t.after(() => {
      delete globalThis.location;
      delete globalThis.indexedDB;
    });
    const id = crypto.randomUUID();
    assert.equal((await lookupHook(id)).state, "unknown");
    const rejection = await sendHook(id, "reject", payload);
    assert.equal(rejection.state, "failed");
    assert.equal(rejection.receipt, "");
    assert.deepEqual(await lookupHook(id), rejection);
    const [one, two] = await Promise.all([
      sendHook(id, "success", payload),
      sendHook(id, "success", payload),
    ]);
    assert.equal(one.state, "published");
    assert.equal(one.receipt, "post-" + id);
    assert.deepEqual(two, one);
    assert.deepEqual(await sendHook(id, "reject", payload), one);
    assert.deepEqual(await lookupHook(id), one);
    assert.doesNotMatch(JSON.stringify(one), /测试稿|频道|回声峡谷|暮色灯塔/);
    const review = crypto.randomUUID();
    const pending = await sendHook(review, "review", payload);
    assert.equal(pending.state, "under-review");
    assert.equal(pending.receipt, "review-" + review);
    assert.deepEqual(await sendHook(review, "success", payload), pending);
    const delayed = crypto.randomUUID();
    const timeout = await sendHook(delayed, "timeout", payload);
    assert.equal(timeout.state, "unknown");
    assert.equal(timeout.receipt, "");
    const found = await lookupHook(delayed);
    assert.equal(found.state, "published");
    assert.deepEqual(await sendHook(delayed, "success", payload), found);
    if (extension) assert.equal(calls.length, 0);
    else assert.ok(calls.every((url) => url.startsWith(origin + endpoint)) && calls.length > 0);
  });
}

test("拒绝跨源、错误主机、额外字段、完整文件路径和超限请求", async (t) => {
  const origin = await serverFor(t);
  const url = origin + endpoint;
  const id = crypto.randomUUID();
  const post = (body, extra = {}) =>
    nativeFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin, ...extra },
      body,
    }).then((r) => r.status);
  const task = { id, scenario: "success", payload };
  const json = JSON.stringify(task);
  assert.equal(await post(json, { Origin: "https://other.invalid" }), 403);
  assert.equal(await post(json, { "Sec-Fetch-Site": "cross-site" }), 403);
  assert.equal((await nativeFetch(url + "/" + id)).status, 403);
  assert.equal(await post(json, { "Content-Type": "text/plain" }), 415);
  assert.equal(await post("invalid"), 400);
  assert.equal(await post(JSON.stringify({ ...task, url: "https://other.invalid" })), 400);
  assert.equal(
    await post(JSON.stringify({ ...task, payload: { ...payload, assets: ["pics/image.png"] } })),
    400,
  );
  assert.equal(await post("a".repeat(256 * 1024 + 1)), 413);
  const raw = (host, chunks) =>
    new Promise((resolve, reject) => {
      const req = request(
        url,
        {
          method: "POST",
          headers: { host, origin, "content-type": "application/json", "transfer-encoding": "chunked" },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on("error", reject);
      for (const chunk of chunks) req.write(chunk);
      req.end();
    });
  assert.equal(await raw("other.invalid", [json]), 403);
  assert.equal(await raw(new URL(origin).host, ["a".repeat(200000), "b".repeat(100000)]), 413);
  const missing = await nativeFetch(url + "/" + id, { headers: { Origin: origin } });
  assert.equal((await missing.json()).state, "unknown");
});

test("非回环页面和异常附件不会发出请求", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw Error("禁止联网");
  });
  globalThis.location = new URL("https://other.invalid/");
  t.after(() => {
    delete globalThis.location;
  });
  const id = crypto.randomUUID();
  assert.equal((await sendHook(id, "success", payload)).state, "failed");
  assert.equal((await lookupHook(id)).state, "unknown");
  globalThis.location = new URL("http://127.0.0.1:4386/");
  assert.equal(
    (await sendHook(id, "success", { ...payload, assets: ["data:image/png;base64,xyz"] })).state,
    "failed",
  );
  assert.equal((await lookupHook("../")).state, "unknown");
  assert.equal(fetch.mock.callCount(), 0);
});
