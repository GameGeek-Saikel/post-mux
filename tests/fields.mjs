import { chromium } from "playwright-core";
import { once } from "node:events";
import assert from "node:assert/strict";
import { startServer } from "../scripts/serve.mjs";
import { checkScanning } from "./detection.mjs";
import { checkCalibration } from "./calibration.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const errors = [];
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.POST_MUX_BROWSER
      ? { executablePath: process.env.POST_MUX_BROWSER }
      : { channel: "msedge" }),
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  context.setDefaultTimeout(6600);
  context.on("page", (page) => {
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on("console", (m) => {
      if (m.type() === "error") {
        errors.push(m.text());
        console.error(m.text());
      }
    });
  });
  await context.route("**/*", (route) => {
    const req = route.request();
    if (new URL(req.url()).origin === origin && req.method() === "GET") return route.continue();
    errors.push("不应发出请求 " + req.method() + " " + new URL(req.url()).origin);
    return route.abort();
  });
  const page = await context.newPage();
  try {
    await checkScanning(page, origin);
    console.log("✓ 无标注中英文、富文本、延迟加载、多编辑器、旧稿选区和零事件");
    const isolated = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    isolated.setDefaultTimeout(7000);
    isolated.on("page", (tab) => tab.on("pageerror", (e) => errors.push(e.message)));
    await isolated.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin && route.request().method() === "GET")
        return route.continue();
      errors.push("Unexpected network request");
      return route.abort();
    });
    const calibration = await isolated.newPage();
    await checkCalibration(calibration, origin);
    await isolated.close();
    console.log("✓ 校准、撤销、版本化复用、失效、隔离");
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(await page.locator("[data-detector]").allTextContents());
    if (process.env.POST_MUX_SHOTS)
      await page.screenshot({ path: process.env.POST_MUX_SHOTS + "/failed.png" });
    throw e;
  }
} finally {
  await browser?.close();
  server.close();
}
