import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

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
  context.setDefaultTimeout(10000);
  const errors = [];
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
  await context.route(/^https?:\/\//, (route) => {
    errors.push("扩展演练尝试访问网络");
    return route.abort();
  });
  const isWorker = (worker) => worker.url().endsWith("/background.js");
  const worker =
    context.serviceWorkers().find(isWorker) ??
    (await context.waitForEvent("serviceworker", { predicate: isWorker }));
  const page = await context.newPage();
  const button = (scope, name) => scope.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const job = (target) => page.locator(`[data-job][data-target="${target}"]`);
  const state = (target, status) =>
    page.locator(`[data-job][data-target="${target}"][data-state="${status}"]`).waitFor();

  // Observe real IndexedDB transactions without substituting results or changing the data.
  await page.addInitScript(() => {
    window.hookTransactions = [];
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = original.apply(this, args);
      if (this.name === "post-mux-mock-webhook") window.hookTransactions.push(tx.mode);
      return tx;
    };
    window.addEventListener("securitypolicyviolation", (event) => {
      if (event.effectiveDirective === "connect-src") window.hookTransactions.push("network");
    });
  });
  const transactions = () => page.evaluate(() => window.hookTransactions);
  await page.goto(new URL("index.html#queue", worker.url()).href);
  await page.locator(".save-indicator.saved").waitFor();
  await button(page, "载入混合示例").click();
  await button(page, "核对批次").click();
  const authorize = dialog.getByRole("checkbox");
  const run = button(dialog, "确认并运行");
  assert.equal(await authorize.isChecked(), false);
  assert.equal(await run.isDisabled(), true);
  await authorize.check();
  assert.deepEqual(await transactions(), []);
  await run.click();
  await dialog.waitFor({ state: "hidden" });

  const expected = { bilibili: "published", heybox: "failed", x: "unknown", reddit: "awaiting-confirmation" };
  const ids = {};
  for (const [target, status] of Object.entries(expected)) {
    await state(target, status);
    ids[target] = await job(target).getAttribute("data-job");
    assert.ok(ids[target]);
  }
  assert.equal(await page.locator("[data-job]").count(), 4);
  assert.equal(new Set(Object.values(ids)).size, 4);
  assert.deepEqual(await transactions(), ["readwrite", "readwrite", "readwrite"]);
  console.log("✓ 扩展混合批次授权与四项结果，手动任务未写入模拟接口");

  await page.reload();
  await state("x", "unknown");
  assert.deepEqual(await transactions(), [], "刷新后不能自动重发或查询");
  await button(job("x"), "核对结果").click();
  await state("x", "published");
  assert.deepEqual(await transactions(), ["readonly"], "核对超时任务只能读取已有回执");
  assert.equal(await job("x").getAttribute("data-job"), ids.x);
  await button(job("x"), "查看回执").click();
  await dialog.waitFor();
  assert.ok((await dialog.textContent()).includes("post-" + ids.x));
  await button(dialog, "关闭").click();
  for (const target of ["bilibili", "heybox", "reddit"]) await state(target, expected[target]);
  assert.deepEqual(errors, []);
  console.log("✓ 重开后使用扩展 IndexedDB 核对超时回执，无 HTTP 请求");
} finally {
  await context.close();
}
