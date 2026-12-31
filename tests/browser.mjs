import { chromium } from "playwright-core";
import { once } from "node:events";
import assert from "node:assert/strict";
import { startServer } from "../scripts/serve.mjs";
import { checkLab } from "./lab.mjs";
import { checkWorkbench } from "./workbench.mjs";
import { checkPreparation } from "./prepare.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.POST_MUX_BROWSER
      ? { executablePath: process.env.POST_MUX_BROWSER }
      : { channel: "msedge" }),
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  context.setDefaultTimeout(6500);
  const errors = [];
  context.on("page", (page) => {
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
  });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin && ["GET", "HEAD"].includes(route.request().method())) return route.continue();
    errors.push("Unexpected request: " + url.origin);
    await route.abort();
  });
  const page = await context.newPage();
  const lab = await context.newPage();
  for (const tab of [page, lab]) {
    tab.on("pageerror", (error) => console.error("Page error", error.message));
  }
  if (process.env.POST_MUX_SHOTS) {
    const take = (tab, name) => tab.screenshot({ path: process.env.POST_MUX_SHOTS + "/" + name + ".png" });
    await page.goto(origin + "/");
    await page.locator(".save-indicator.saved").waitFor();
    await take(page, "workbench");
    await lab.goto(origin + "/lab.html");
    await lab.locator("[data-editor]").first().waitFor();
    await take(lab, "lab");
    await page.setViewportSize({ width: 390, height: 844 });
    await take(page, "phone");
    await page.setViewportSize({ width: 1440, height: 950 });
  }
  await checkPreparation(page, lab, origin);
  console.log("✓ 双语稿件和两张原图的本地模拟发帖演练");
  await Promise.all([
    checkLab(lab, origin).then(() => console.log("✓ 六种本地发帖场景与事件日志")),
    checkWorkbench(page, origin).then(() => console.log("✓ 工作台与保存恢复流程")),
  ]);
  assert.deepEqual(errors, []);
  console.log("✓ 未发现外部请求或浏览器错误");
} finally {
  await browser?.close();
  server.close();
}
