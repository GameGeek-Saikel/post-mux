import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import catalog from "../packages/platforms/catalog.json" with { type: "json" };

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
  const errors = [];
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
  await context.route(/^https?:\/\//, (route) => {
    errors.push("意外外部请求");
    return route.abort();
  });
  const isWorker = (worker) => worker.url().endsWith("/background.js");
  const worker =
    context.serviceWorkers().find(isWorker) ??
    (await context.waitForEvent("serviceworker", { predicate: isWorker }));
  const base = new URL(".", worker.url()).href;
  const workbench = await context.newPage();
  await workbench.goto(base + "index.html");
  const saved = () => workbench.locator(".save-indicator.saved").waitFor();
  await saved();
  const original = await workbench.evaluate(() => (window.testMarker = crypto.randomUUID()));
  const dialog = workbench.getByRole("dialog", { name: "添加平台", exact: true });
  const targets = workbench.locator("button[data-target]");
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  async function confirmTarget(name, address, count) {
    await dialog.waitFor();
    assert.equal(await dialog.getByLabel("平台名称", { exact: true }).inputValue(), name);
    assert.equal(await dialog.getByLabel("发帖入口", { exact: true }).inputValue(), address);
    assert.equal(await targets.count(), count - 1);
    await button(dialog, "保存平台").click();
    await dialog.waitFor({ state: "hidden" });
    await targets.nth(count - 1).waitFor({ state: "attached" });
    await saved();
    assert.equal(await targets.count(), count);
    assert.equal(await workbench.evaluate(() => window.testMarker), original, "原工作台被重新加载");
    assert.equal(context.pages().filter((p) => p.url().startsWith(base + "index.html")).length, 1);
  }

  const popup = await context.newPage();
  await popup.goto(base + "popup.html");
  await popup.locator("#manual[open]").waitFor();
  const address = "https://forum.invalid/write";
  await popup.locator("#name").fill("雾岛论坛");
  await popup.locator("#address").fill(address);
  await button(popup, "保存到本机").click();
  await button(popup, "用于平台稿").click();
  await confirmTarget("雾岛论坛", address, catalog.length + 1);
  console.log("✓ 手动备忘回到原工作台，确认后新增一个目标");

  const lab = await context.newPage();
  await lab.goto(base + "lab.html?scene=redesign");
  await button(lab, "添加当前平台").click();
  await button(lab, "分类详情").click();
  await button(lab, "分类候选 1").click();
  await lab.locator('[data-match="category"][data-source="manual"]').waitFor();
  await button(lab, "保存映射").click();
  await lab.locator('[data-revision="1"]').waitFor();
  await button(lab, "用于平台稿").click();
  await confirmTarget("模拟发帖页", "", catalog.length + 2);
  await workbench.locator('[data-mapping="1"]').first().waitFor();
  assert.deepEqual(await lab.locator("[data-count] strong").allTextContents(), Array(5).fill("0"));
  assert.deepEqual(errors, []);
  console.log("✓ 分类校准回到原工作台，第二个自定义目标关联本机映射 v1");
} finally {
  await context.close();
}
