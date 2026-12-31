import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import catalog from "../packages/platforms/catalog.json" with { type: "json" };

// 检查实际交付包，不为测试添加主机权限或内容脚本。
const dist = resolve("dist");
const manifest = JSON.parse(await readFile(resolve(dist, "manifest.json"), "utf8"));
assert.deepEqual(manifest.permissions, ["storage", "tabGroups"]);
assert.deepEqual(manifest.content_scripts, [{
  matches: ["http://127.0.0.1/post-mux-group/*"], js: ["group-tab.js"], run_at: "document_start",
}]);
for (const key of [
  "host_permissions",
  "optional_host_permissions",
  "optional_permissions",
]) {
  assert.deepEqual(manifest[key] ?? [], [], key);
}
assert.equal(manifest.externally_connectable, undefined);
for (const file of await readdir(dist, { recursive: true })) {
  assert.doesNotMatch(file, /(?:^|[\\/])detector(?:[.-]|$)/i);
  if (file.endsWith(".js")) {
    assert.doesNotMatch(
      await readFile(resolve(dist, file), "utf8"),
      /executeScript|post-mux-field-inspector/,
    );
  }
}
console.log("✓ 构建仅允许本机过渡页分组，无外站注入包");

const ids = [...catalog.map((item) => item.id), "custom-forum"];
const fixtures = new Map(ids.map((id) => ["https://" + id + ".invalid/new", id]));
function fixture(id) {
  const single = ["x", "discord", "qq-group"].includes(id);
  const body = ["bilibili-article", "heybox", "reddit", "patreon", "afdian"].includes(id)
    ? '<div role="textbox" contenteditable="true" id="body">旧稿</div>'
    : '<textarea id="body">旧稿</textarea>';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; form-action 'none'">
    <link rel="icon" href="data:,"><title>${id} 旧草稿</title></head>
    <body><form>
      ${single ? "" : '<input name="title" value="旧标题">'}
      ${body}
      <input type="file" accept="image/*"><button type="submit">发布</button>
    </form></body></html>`;
}

const context = await chromium.launchPersistentContext("", {
  ...(process.env.POST_MUX_BROWSER
    ? { executablePath: process.env.POST_MUX_BROWSER }
    : { channel: "msedge" }),
  headless: true,
  ignoreDefaultArgs: ["--disable-extensions"],
  args: [
    "--disable-extensions-except=" + dist,
    "--load-extension=" + dist,
    "--disable-background-networking",
    "--no-proxy-server",
    "--host-resolver-rules=MAP * ~NOTFOUND",
  ],
});
try {
  context.setDefaultTimeout(9000);
  const errors = [];
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
  await context.route(/^https?:\/\//, (route) => {
    const request = route.request();
    const id = fixtures.get(request.url());
    if (id && request.method() === "GET" && request.resourceType() === "document") {
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: fixture(id) });
    }
    errors.push("意外网络请求 " + request.method() + " " + request.resourceType());
    return route.abort();
  });
  const isWorker = (worker) => worker.url().endsWith("/background.js");
  const worker =
    context.serviceWorkers().find(isWorker) ??
    (await context.waitForEvent("serviceworker", { predicate: isWorker }));
  const popupUrl = new URL("popup.html", worker.url()).href;
  const popup = await context.newPage();
  const page = await context.newPage();
  page.on("filechooser", () => errors.push("意外打开文件选择器"));
  await page.addInitScript(() => {
    window.actions = [];
    for (const type of ["beforeinput", "input", "change", "click", "drop", "paste", "submit"]) {
      document.addEventListener(
        type,
        (event) => {
          if (type === "submit") event.preventDefault();
          window.actions.push(type);
        },
        true,
      );
    }
    window.addEventListener("DOMContentLoaded", () => {
      const fields = document.querySelectorAll("input, textarea, [contenteditable]");
      const check = [];
      for (const field of fields) {
        const property = field.isContentEditable ? "textContent" : field.type === "file" ? "files" : "value";
        const prototype = field.isContentEditable ? Node.prototype : Object.getPrototypeOf(field);
        const { get, set } = Object.getOwnPropertyDescriptor(prototype, property);
        const original = get.call(field);
        check.push(() => get.call(field) === original);
        Object.defineProperty(field, property, {
          get() {
            window.actions.push("读取 " + property);
            return get.call(this);
          },
          set(value) {
            window.actions.push("写入 " + property);
            set.call(this, value);
          },
        });
      }
      window.unchanged = () => check.every((same) => same());
      new MutationObserver(() => window.actions.push("修改页面")).observe(document.documentElement, {
        subtree: true,
        attributes: true,
        characterData: true,
        childList: true,
      });
    });
  });

  for (const [url, id] of fixtures) {
    await page.goto(url);
    await page.bringToFront();
    await popup.goto(popupUrl);
    // 弹窗在单独的扩展页加载，保持虚构表单为活动标签页。
    const access = await popup.evaluate(async () => {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      const current = await chrome.tabs.getCurrent();
      return {
        external: !!active && active.id !== current.id,
        visible: !!(active.url || active.title || active.pendingUrl),
        scripting: !!chrome.scripting,
      };
    });
    assert.deepEqual(access, { external: true, visible: false, scripting: false }, id);
    assert.equal(await popup.locator("#scan, #approval, #consent, [data-assist-fill]").count(), 0);
    await popup.locator("#name").fill(id);
    await popup.locator("#address").fill(url);
    await popup.getByRole("button", { name: "保存到本机" }).click();
    await popup.locator("#entries").getByText(id, { exact: true }).waitFor();
    assert.equal(page.url(), url);
    assert.deepEqual(await page.evaluate(() => window.actions), [], id);
    assert.equal(await page.evaluate(() => window.unchanged()), true, id);
    assert.equal(await page.locator("#post-mux-field-inspector, [data-detector]").count(), 0, id);
  }
  assert.deepEqual(errors, []);
  console.log("✓ 所有内置目标与自定义论坛的隔离表单无读写、点击、上传或提交事件");
} finally {
  await context.close();
}
