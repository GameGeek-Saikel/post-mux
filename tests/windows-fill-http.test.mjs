import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, request } from "node:http";
import test from "node:test";
import { createWindowsFill } from "../scripts/windows-fill/index.mjs";

const sample = {
  platform: "afdian",
  url: "https://afdian.com/edit/article",
  format: "rich",
  title: "示例标题",
  body: "**示例正文**",
  summary: "",
  confirmed: true,
};

// 所有请求都在临时回环端口终止。即使在 Windows 上也只调用这里的替身。
async function fixture(t, options = {}) {
  const jobs = [];
  const handle = createWindowsFill({
    available: true,
    ...options,
    run: async (job, signal) => {
      jobs.push(job);
      return options.run ? options.run(job, signal) : "filled";
    },
  });
  const server = createServer(async (req, res) => {
    if (!(await handle(req, res))) res.writeHead(404).end("{}");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = server.address().port;
  const host = "127.0.0.1:" + port;
  const alternate = "localhost:" + port;
  function send({ method = "GET", path = "/api/windows-fill", body, headers = {}, signal } = {}) {
    return new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port,
          method,
          path,
          signal,
          agent: false,
          headers: { host, "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", ...headers },
        },
        async (res) => {
          let text = "";
          res.setEncoding("utf8");
          for await (const chunk of res) text += chunk;
          resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(text) });
        },
      );
      req.on("error", reject);
      req.end(body);
    });
  }
  const token = async () => (await send()).data.token;
  const post = (id, { headers, ...options } = {}) =>
    send({
      method: "POST",
      body: JSON.stringify(sample),
      ...options,
      headers: {
        origin: "http://" + host,
        "content-type": "application/json",
        "x-post-mux-token": id,
        ...headers,
      },
    });
  return { send, token, post, jobs, host, alternate };
}

test("只接受同源工作台请求，拒绝外站、导航和错误端口", async (t) => {
  const { send, post, token, jobs, host } = await fixture(t);
  for (const headers of [
    { host: "untrusted.invalid:4386" },
    { host: "127.0.0.1:1" },
    { origin: "null" },
    { origin: "https://example.org" },
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "" },
    { "sec-fetch-dest": "document" },
  ]) {
    assert.equal((await send({ headers })).status, 403);
    assert.equal((await post(await token(), { headers })).status, 403);
  }
  assert.equal((await post(await token(), { headers: { origin: "" } })).status, 403);
  assert.equal((await send({ path: "/api/windows-fill?target=other" })).status, 403);
  assert.equal((await send({ path: "/unrelated" })).status, 404);
  assert.equal((await send({ method: "DELETE", headers: { origin: "http://" + host } })).status, 405);
  assert.deepEqual(jobs, []);
});

test("确认凭据受主机、时效和单次使用约束，成功响应不含原稿", async (t) => {
  let now = 10;
  const { send, post, token, jobs, alternate } = await fixture(t, { now: () => now });
  const grant = await send();
  assert.equal(grant.data.available, true);
  assert.equal(grant.data.protocol, 3);
  assert.equal(grant.headers["cache-control"], "no-store");
  assert.equal(grant.headers["cross-origin-resource-policy"], "same-origin");
  assert.equal(grant.headers["access-control-allow-origin"], undefined);
  assert.equal((await post("")).status, 403);
  assert.equal(
    (await post(await token(), { headers: { host: alternate, origin: "http://" + alternate } })).status,
    403,
  );
  now += 300_000;
  assert.equal((await post(grant.data.token)).status, 403);
  const id = await token();
  const result = await post(id, { headers: { "content-type": "application/json; charset=utf-8" } });
  assert.equal(result.status, 200);
  assert.equal(result.data.ok, true);
  assert.doesNotMatch(JSON.stringify(result.data), /示例/);
  assert.equal((await post(id)).status, 403);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].html, "<p><strong>示例正文</strong></p>");
});

test("拒绝错误编码、越界负载与未确认的稿件，不启动系统填写", async (t) => {
  const { post, token, jobs } = await fixture(t);
  const id = await token();
  assert.equal((await post(id, { headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await post(id)).status, 403);
  const large = "字".repeat(90_000);
  for (const headers of [{}, { "transfer-encoding": "chunked" }]) {
    assert.equal((await post(await token(), { headers, body: large })).status, 413);
  }
  for (const body of ["{", Buffer.from([0xc3, 0x28]), JSON.stringify({ ...sample, confirmed: false })]) {
    assert.equal((await post(await token(), { body })).status, 400);
  }
  assert.deepEqual(jobs, []);
});

test("单次只运行一项，客户端断开会取消任务并释放占用", { timeout: 5000 }, async (t) => {
  const started = Promise.withResolvers();
  const stopped = Promise.withResolvers();
  const { post, token, jobs } = await fixture(t, {
    run: async (_, signal) => {
      if (jobs.length !== 1) return "filled";
      started.resolve();
      await once(signal, "abort");
      stopped.resolve();
      return "failed";
    },
  });
  const request = new AbortController();
  const pending = post(await token(), { signal: request.signal });
  await started.promise;
  assert.equal((await post(await token())).status, 409);
  assert.equal(jobs.length, 1);
  request.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await stopped.promise;
  assert.equal((await post(await token())).status, 200);
});

test("无法启动时不返回凭据，失败时不泄露脚本输出或异常详情", async (t) => {
  const off = await fixture(t, { available: false });
  const grant = await off.send();
  assert.equal(grant.data.available, false);
  assert.equal(grant.data.token, undefined);
  assert.equal((await off.post("x")).status, 403);
  assert.deepEqual(off.jobs, []);
  const { post, token, jobs } = await fixture(t, {
    run: async () => {
      if (jobs.length === 1) throw Error(sample.title);
      return jobs.length === 2 ? sample.title : "occupied";
    },
  });
  for (const code of [500, 422, 422]) {
    const result = await post(await token());
    assert.equal(result.status, code);
    assert.equal(result.data.ok, false);
    assert.doesNotMatch(result.data.message, /示例/);
  }
});

test("X 区分编辑器重建、空正文、分段差异和内嵌对象，不回传稿件", async (t) => {
  const cases = [
    ["x-unavailable", "撰写框"],
    ["x-empty", "未从 X"],
    ["x-lines", "换行"],
    ["x-object", "内嵌对象"],
  ];
  let status;
  const { post, token } = await fixture(t, { run: async () => status });
  for (const [code, detail] of cases) {
    status = code;
    const body = JSON.stringify({
      ...sample,
      platform: "x",
      title: "",
      format: "plain",
      url: "https://x.com/compose/post",
      body: "示例正文",
    });
    const result = await post(await token(), { body });
    assert.equal(result.status, 422);
    assert.equal(result.data.ok, false);
    assert.ok(result.data.message.includes(detail));
    assert.doesNotMatch(result.data.message, /示例正文/);
  }
});

test("文件仅通过显式媒体请求进入本机辅助器", async t => {
  const { token, post, jobs } = await fixture(t);
  const media = [{name:"示例.png",src:"data:image/png;base64,iVBORw0KGgo="}];
  const body = JSON.stringify({...sample,media});
  assert.equal((await post(await token(), {body})).status,400);
  const headers = {"x-post-mux-media":"1"};
  assert.equal((await post(await token(), {body,headers})).status,200);
  assert.deepEqual(jobs[0].files,[{name:"示例.png",kind:"image",data:"iVBORw0KGgo="}]);
  assert.equal(jobs.length,1);
  const dynamic = { ...sample, platform: "bilibili", url: "https://t.bilibili.com/", format: "plain", media };
  assert.equal((await post(await token(), {body: JSON.stringify(dynamic), headers})).status, 200);
  assert.equal(jobs[1].platform, "bilibili");
  assert.equal(jobs[1].files.length, 1);
});
