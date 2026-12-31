import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { resolve } from "node:path";

// 只在 Playwright 的临时浏览器配置中加载当前构建。
const dist = resolve("dist");
const context = await chromium.launchPersistentContext("", {
  ...(process.env.POST_MUX_BROWSER
    ? { executablePath: process.env.POST_MUX_BROWSER }
    : { channel: "msedge" }),
  headless: true,
  ignoreDefaultArgs: ["--disable-extensions"],
  args: ["--disable-extensions-except=" + dist, "--load-extension=" + dist],
});
try {
  context.setDefaultTimeout(9000);
  const worker =
    context.serviceWorkers().find((w) => w.url().endsWith("/background.js")) ??
    (await context.waitForEvent("serviceworker", { predicate: (w) => w.url().endsWith("/background.js") }));
  // 模拟同一窗口的两次本地跳转。扩展无需发布网站权限。
  for (const digit of ["1", "2"]) {
    const target = await context.newPage();
    const url = "http://127.0.0.1:19735/post-mux-group/" + digit.repeat(48);
    await target.route(url, route => route.fulfill({ contentType: "text/html", body: "<title>Post Mux</title>" }));
    await target.goto(url);
    await worker.evaluate(async count => {
      for (let attempt = 0; attempt < 40; attempt++) {
        const groups = await chrome.tabGroups.query({ title: "Post Mux" });
        if (groups.length === 1 && (await chrome.tabs.query({ groupId: groups[0].id })).length === count) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw Error("未复用 Post Mux 标签组");
    }, Number(digit));
  }
  const origin = new URL(worker.url()).host;
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("chrome-extension://" + origin + "/index.html");
  await page.locator(".save-indicator.saved").waitFor();
  assert.equal(await page.locator(".asset img").count(), 2);
  await page.getByRole("link", { name: "模拟发帖页" }).click();
  await page.locator("[data-editor]").waitFor();
  await page.locator('[data-scene="redesign"]').click();
  await page.getByRole("button", { name: "添加当前平台" }).click();
  await page.getByRole("button", { name: "分类详情" }).click();
  await page.getByRole("button", { name: "分类候选 1", exact: true }).click();
  await page.getByRole("button", { name: "保存映射" }).click();
  await page.locator('[data-revision="1"]').waitFor();
  const saved = await page.evaluate(async () => Object.keys(await chrome.storage.local.get(null)));
  assert.ok(saved.some((k) => k.startsWith("fields:v1:")));
  await page.locator(".back").click();
  await page.locator(".save-indicator.saved").waitFor();
  const popup = await context.newPage();
  await popup.goto("chrome-extension://" + origin + "/popup.html");
  await popup.locator("#manual[open]").waitFor();
  assert.equal(await popup.locator("#scan, #consent").count(), 0);
  assert.doesNotMatch(await popup.locator("body").innerText(), /不读取或填写第三方页面|请勿填入密钥/);
  const tip = popup.getByRole("tooltip");
  await popup.getByRole("button", { name: "本机与发布说明" }).click();
  await tip.waitFor();
  assert.match(await tip.innerText(), /不读取或填写第三方页面/);
  await popup.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });
  await popup.locator("#name").focus();
  await popup.keyboard.press("Tab");
  await tip.waitFor();
  assert.match(await tip.innerText(), /请勿填入密钥/);
  const restarted = context.waitForEvent("serviceworker", {
    predicate: (w) => w.url() === worker.url() && w !== worker,
  });
  await popup.evaluate(() => {
    setTimeout(() => chrome.runtime.reload(), 0);
  });
  await restarted;
  const fresh = await context.newPage();
  await fresh.goto("chrome-extension://" + origin + "/lab.html?scene=redesign");
  await fresh.getByRole("button", { name: "添加当前平台" }).click();
  await fresh.locator('[data-revision="1"]').waitFor();
  await fresh.locator('[data-match="category"][data-source="manual"]').waitFor();
  console.log("✓ 临时扩展重载后恢复校准映射");
  fresh.on("pageerror", (e) => errors.push(e.message));
  await fresh.getByRole("button", { name: "关闭识别" }).click();
  assert.deepEqual(errors, []);
  console.log("✓ MV3 临时扩展加载、示例保存及模拟页往返");
} finally {
  await context.close();
}
