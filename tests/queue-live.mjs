import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { startServer } from "../scripts/serve.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const width of [1440, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 860 }, serviceWorkers: "block" });
    page.setDefaultTimeout(5000);
    let checks = 0;
    const posts = [], errors = [];
    page.on("pageerror", err => errors.push(err.message));
    await page.route("**/*", async route => {
      const req = route.request();
      if (req.url() === origin + "/api/windows-fill") {
        if (req.method() === "GET")
          return route.fulfill({ json: { available: true, protocol: 3, token: "test-" + ++checks } });
        posts.push([req.postDataJSON().platform, req.headers()["x-post-mux-token"]]);
        const ok = posts.length !== 2;
        return route.fulfill({ json: { ok, message: ok ? "填写成功" : "目标已有草稿" } });
      }
      if (new URL(req.url()).origin === origin && req.method() === "GET") return route.continue();
      errors.push(req.url());
      return route.abort();
    });
    await page.addInitScript(() => {
      window.opened = [];
      window.open = (...args) => { window.opened.push([window.copied, ...args]); return null; };
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => {
        if (window.denyCopy) throw Error("denied");
        window.copied = text;
      } } });
    });
    const btn = (name, scope = page) => scope.getByRole("button", { name, exact: true });
    const dialog = page.getByRole("dialog");
    const row = id => page.locator('[data-plan="' + id + '"]');
    async function start() {
      await btn("核对批次").click();
      assert.equal(await dialog.locator(".q-batch-method").count(), posts.length ? 2 : 3);
      await btn("逐项确认", dialog).click();
    }
    async function confirm() {
      await dialog.getByRole("checkbox").waitFor();
      assert.ok(await btn("打开并填写").isDisabled());
      await dialog.getByRole("checkbox").check();
      await btn("打开并填写").click();
    }
    await page.goto(origin + "/#queue");
    await page.locator(".save-indicator.saved").waitFor();
    const all = page.getByLabel("全选目标");
    await all.check();
    await btn("核对批次").click();
    const list = dialog.locator(".q-live-list");
    assert.equal(await list.locator("li").count(), 9);
    assert.equal(await list.locator(".q-batch-method").count(), 0);
    assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
    await page.setViewportSize({ width, height: 500 });
    assert.ok(await list.evaluate(el => el.scrollHeight > el.clientHeight));
    assert.ok(await btn("逐项确认", dialog).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    await btn("取消", dialog).click();
    await page.setViewportSize({ width, height: 860 });
    await all.uncheck();
    await row("bilibili").getByRole("checkbox").check();
    await row("heybox").getByRole("checkbox").check();
    await btn("UIA", page.locator(".q-bulk")).click();
    await row("qq-group").getByRole("checkbox").check();
    await start();
    await confirm();
    await btn("下一项").click();
    await confirm();
    await dialog.getByText("目标已有草稿").waitFor();
    await btn("知道了").click();
    assert.deepEqual(posts, [["bilibili", "test-1"], ["heybox", "test-2"]]);
    assert.equal(await row("bilibili").getByRole("checkbox").isChecked(), false);
    assert.equal(await row("heybox").getByRole("checkbox").isChecked(), true);
    await start();
    await confirm();
    await btn("下一项").click();
    await btn("复制整稿").click();
    await btn("已粘贴，完成").click();
    assert.ok(await page.evaluate(() => window.copied?.length > 0));
    assert.deepEqual(posts[2], ["heybox", "test-3"]);
    assert.equal(posts.length, 3);
    assert.equal(await page.locator(".q-row[data-selected=true]").count(), 0);
    assert.deepEqual(await page.evaluate(() => window.opened), []);
    await row("reddit").locator(".q-edit").click();
    await btn("Reddit 社区").click();
    const states = dialog.locator(".pm-field-state");
    assert.deepEqual(await states.allTextContents(), ["未填写"]);
    await dialog.getByLabel("目的地", { exact: true }).fill("r/test");
    assert.deepEqual(await states.allTextContents(), ["未保存"]);
    await btn("保存目标").click();
    await btn("Reddit 社区").click();
    assert.deepEqual(await states.allTextContents(), ["已填写"]);
    await btn("取消", dialog).click();
    await btn("加入发布队列").click();
    async function manualReddit() {
      await btn("核对批次").click();
      await btn("逐项确认", dialog).click();
      await btn("复制并打开").click();
    }
    await page.evaluate(() => { window.denyCopy = true; });
    await manualReddit();
    await dialog.getByText("请选中上方整稿手动复制。").waitFor();
    assert.deepEqual(await page.evaluate(() => window.opened), []);
    await btn("停止", dialog).click();
    await page.evaluate(() => { window.denyCopy = false; });
    await manualReddit();
    const url = "https://www.reddit.com/r/test/submit/?type=TEXT";
    assert.equal(await dialog.getByRole("link").getAttribute("href"), url);
    assert.deepEqual(await page.evaluate(() => window.opened), [
      [await dialog.getByLabel("待复制整稿").inputValue(), url, "_blank", "noopener,noreferrer"],
    ]);
    await btn("已粘贴，完成").click();
    assert.equal(posts.length, 3);
    assert.deepEqual(errors, []);
    await page.close();
    console.log("✓ " + width + "px 真实队列逐站授权、非空停止、保留未完成项及 QQ 手动复制，全部请求均已拦截");
  }
} finally {
  await browser.close();
  server.close();
}
