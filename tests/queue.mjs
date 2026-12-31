import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { startServer } from "../scripts/serve.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const errors = [];
const posts = [];
const lookups = [];
let browser;

async function checkQueue(page) {
  const button = (scope, name) => scope.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const job = (id) => page.locator(`[data-job][data-target="${id}"]`);
  const state = (id, value) =>
    page.locator(`[data-job][data-target="${id}"][data-state="${value}"]`).waitFor();
  const saved = () => page.locator(".save-indicator.saved").waitFor();
  const mixed = { bilibili: "published", heybox: "failed", x: "unknown", reddit: "awaiting-confirmation" };
  const targets = Object.keys(mixed);
  const ids = {};
  const labels = {
    published: "已发布",
    failed: "明确失败",
    unknown: "待核对",
    "awaiting-confirmation": "待手动确认",
  };

  async function openQueue() {
    await saved();
    if (!(await button(page, "载入混合示例").isVisible())) await button(page, "发布队列").click();
  }

  async function checkBatch(statuses) {
    for (const id of targets) {
      await state(id, statuses[id]);
      assert.equal(await job(id).count(), 1, id + " 出现重复任务");
      const key = await job(id).getAttribute("data-job");
      assert.ok(key, id + " 缺少任务 ID");
      ids[id] ??= key;
      assert.equal(key, ids[id], id + " 任务 ID 发生变化");
    }
    assert.equal(await page.locator("[data-job]").count(), targets.length);
    assert.equal(new Set(Object.values(ids)).size, targets.length);
  }

  async function authorize(name) {
    const checkbox = dialog.getByRole("checkbox");
    const run = button(dialog, name);
    await checkbox.waitFor();
    assert.equal(await checkbox.isChecked(), false);
    assert.equal(await run.isDisabled(), true, "授权前不应允许执行");
    const before = posts.length;
    await checkbox.check();
    assert.equal(posts.length, before, "勾选授权不应发出请求");
    // 连点同一个确认控件，不把第二次点击落在已关闭弹窗下方的其他按钮上。
    await run.evaluate((element) => {
      element.click();
      if (element.isConnected) element.click();
    });
    await dialog.waitFor({ state: "hidden" });
  }

  async function receipt(id, published = false) {
    await button(job(id), "查看回执").click();
    const text = await dialog.textContent();
    assert.ok(text.includes(ids[id]), id + " 回执缺少任务 ID");
    assert.ok(text.includes(labels[await job(id).getAttribute("data-state")]), id + " 回执缺少状态");
    assert.match(
      text,
      id === "bilibili" || id === "heybox" ? /雾岛|旅行者/ : /Mistfall|Echo Gorge|Welcome back/,
    );
    if (published) assert.ok(text.includes("post-" + ids[id]), "缺少本地模拟接口回执");
    await button(dialog, "关闭").click();
  }

  async function cannotRetry(id) {
    const retry = button(job(id), "重试");
    assert.ok(!(await retry.count()) || (await retry.isDisabled()), id + " 不应允许直接重试");
  }

  await page.goto(origin + "/#queue");
  await openQueue();
  const all = page.getByLabel("全选目标");
  const bulk = page.getByRole("group", { name: "批量设置执行方式" });
  const chosen = page.locator(".q-row[data-selected=true]");
  assert.ok(await button(bulk, "UIA").isDisabled());
  await page.locator('[data-plan="x"] input').check();
  assert.ok(await all.evaluate(el => el.indeterminate));
  await button(bulk, "UIA").click();
  assert.equal(await chosen.count(), 1);
  await all.check();
  assert.equal(await chosen.count(), 9);
  assert.equal(await chosen.getByRole("button", { name: "UIA", pressed: true }).count(), 1);
  await button(bulk, "UIA").click();
  assert.equal(await chosen.getByRole("button", { name: "UIA", pressed: true }).count(), 8);
  assert.match(await page.locator('[data-plan="qq-group"]').innerText(), /仅手动复制/);
  await button(bulk, "手动复制").click();
  assert.equal(await chosen.getByRole("button", { name: "手动复制", pressed: true }).count(), 8);
  await all.uncheck();
  assert.equal(await chosen.count(), 0);
  await button(page, "载入混合示例").click();
  if (process.env.POST_MUX_SHOTS)
    await page.screenshot({ path: process.env.POST_MUX_SHOTS + "/m3-plan.png" });
  await button(page, "核对批次").click();
  if (process.env.POST_MUX_SHOTS)
    await page.screenshot({ path: process.env.POST_MUX_SHOTS + "/m3-auth.png" });
  const summary = await dialog.innerText();
  for (const name of [/哔哩哔哩|B 站/, /小黑盒/, /\bX\b/, /Reddit/]) assert.match(summary, name);
  assert.equal(posts.length, 0);
  await authorize("确认并运行");
  await checkBatch(mixed);
  if (process.env.POST_MUX_SHOTS) await page.screenshot({ path: process.env.POST_MUX_SHOTS + "/m3.png" });
  assert.equal(posts.length, 3);
  for (const [target, scenario] of [
    ["bilibili", "success"],
    ["heybox", "reject"],
    ["x", "timeout"],
  ]) {
    const sent = posts.find((post) => post.id === ids[target]);
    assert.equal(sent?.scenario, scenario, target + " 的提交与任务不对应");
    assert.ok(sent.payload.text.trim() && sent.payload.target.trim());
  }
  for (const id of targets) await receipt(id, id === "bilibili");
  console.log("✓ 批次授权、重复点击保护、三次本地提交与四份任务快照");

  await saved();
  await page.reload();
  await openQueue();
  await checkBatch(mixed);
  assert.equal(posts.length, 3, "刷新不应自动补发");
  for (const id of ["bilibili", "x", "reddit"]) await cannotRetry(id);
  await button(job("reddit"), "复制整稿").click();
  await page.waitForFunction(() => window.testClipboard?.length);
  assert.match(await page.evaluate(() => window.testClipboard), /Mistfall|Welcome back/);
  await state("reddit", "awaiting-confirmation");
  await button(job("reddit"), "确认手动发布").click();
  await button(dialog, "确认已发布").click();
  await state("reddit", "published");
  assert.equal(posts.length, 3, "手动确认不应向模拟接口提交");

  const previousLookups = lookups.length;
  await button(job("x"), "核对结果").click();
  await state("x", "published");
  assert.deepEqual(lookups.slice(previousLookups), [ids.x]);
  assert.equal(posts.length, 3, "超时任务只能查回执");
  await receipt("x", true);
  console.log("✓ 刷新恢复、手动复制与确认、超时后按任务 ID 查询而不重发");

  await button(job("heybox"), "重试").click();
  assert.equal(posts.length, 3);
  await authorize("授权重试");
  const complete = Object.fromEntries(targets.map((id) => [id, "published"]));
  await checkBatch(complete);
  assert.equal(posts.length, 4);
  const original = posts.find((post) => post.scenario === "reject");
  assert.deepEqual(posts.at(-1), { ...original, scenario: "success" }, "重试须保留原幂等键与稿件快照");
  await receipt("heybox", true);
  await saved();
  await page.reload();
  await openQueue();
  await checkBatch(complete);
  for (const id of targets) await cannotRetry(id);
  assert.equal(posts.length, 4, "已完成批次不得重发");
  console.log("✓ 仅明确失败项可授权重试，复用幂等键，重开后保持四项完成");
}

try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.POST_MUX_BROWSER
      ? { executablePath: process.env.POST_MUX_BROWSER }
      : { channel: "msedge" }),
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  context.setDefaultTimeout(10000);
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) {
      if (request.method() === "POST" && url.pathname === "/__mock/webhook" && !url.search) {
        posts.push(request.postDataJSON());
        return route.continue();
      }
      if (request.method() === "GET") {
        const lookup = /^\/__mock\/webhook\/([a-f0-9-]{36})$/.exec(url.pathname);
        if (lookup && !url.search) {
          lookups.push(lookup[1]);
          return route.continue();
        }
        if (
          /^\/(?:index\.html|lab\.html|logo\.svg|material\.css|hints\.js|assets\/[\w.-]+\.(?:css|js|svg|png|jpeg))?$/.test(
            url.pathname,
          )
        ) {
          return route.continue();
        }
      }
    }
    errors.push("非预期请求 " + request.method() + " " + url.origin + url.pathname);
    return route.abort();
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.testClipboard = text;
        },
      },
    });
  });
  await checkQueue(await context.newPage());
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
