import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { startServer } from "../scripts/serve.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
const errors = [];

async function exercise(test) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
    serviceWorkers: "block",
  });
  const sent = [];
  context.setDefaultTimeout(10000);
  context.on("page", (page) => page.on("pageerror", (e) => errors.push(e.message)));
  await context.route("**/*", (route) => {
    const r = route.request(),
      url = new URL(r.url());
    if (url.origin === origin) {
      if (r.method() === "GET") return route.continue();
      if (r.method() === "POST" && url.pathname === "/__mock/webhook") {
        sent.push(r.postDataJSON());
        return route.continue();
      }
    }
    errors.push("非预期请求 " + r.method() + " " + url.origin + url.pathname);
    return route.abort();
  });
  try {
    const page = await context.newPage();
    const saved = () => page.locator(".save-indicator.saved").waitFor();
    const dialog = page.getByRole("dialog");
    const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
    const click = (name, scope) => button(name, scope).click();
    const field = (name) => page.getByLabel(name, { exact: true });
    const job = (id) => page.locator(`[data-job][data-target="${id}"]`);
    const wait = (id, state) =>
      page.locator(`[data-job][data-target="${id}"][data-state="${state}"]`).waitFor();
    async function batch(scenarios, hold = false) {
      if (!(await button("核对批次").isVisible())) await click("选择目标");
      for (const [id, scenario] of Object.entries(scenarios)) {
        await field("执行方式 " + id).selectOption("hook");
        await field("模拟场景 " + id).selectOption(scenario);
      }
      if (hold && !(await field("运行方式").isDisabled())) await field("运行方式").selectOption("hold");
      await click("核对批次");
      await dialog.getByRole("checkbox").check();
      await click(hold ? "确认并暂存" : "确认并运行", dialog);
      await dialog.waitFor({ state: "hidden" });
    }
    await page.goto(origin + "/#queue");
    await saved();
    await click("高级模拟");
    await test({ page, context, button, click, field, job, wait, saved, batch, dialog, sent });
  } finally {
    await context.close();
  }
}

try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.POST_MUX_BROWSER
      ? { executablePath: process.env.POST_MUX_BROWSER }
      : { channel: "msedge" }),
  });
  await exercise(async ({ page, click, field, job, wait, saved, batch, sent }) => {
    await batch({ bilibili: "success", heybox: "success", x: "success", reddit: "success" }, true);
    await wait("reddit", "queued");
    await click("撤销授权", job("bilibili"));
    await wait("bilibili", "cancelled");
    await click("平台稿");
    await page.locator('button[data-target="reddit"]').click();
    await click("Reddit 社区");
    await field("目的地").fill("r/test");
    await click("保存目标");
    await saved();
    await click("发布队列");
    await wait("reddit", "blocked");
    await wait("heybox", "queued");
    await click("草稿工作台");
    await click("下移 回声峡谷.png");
    await saved();
    await click("发布队列");
    await wait("heybox", "blocked");
    await wait("x", "blocked");
    await click("继续运行");
    await page.reload();
    await wait("bilibili", "cancelled");
    assert.equal(sent.length, 0);
    console.log("✓ 分目标撤销、修改社区目的地、调整图片顺序，均停止未提交任务");
  });

  await exercise(async ({ page, click, field, job, wait, batch, dialog, sent, button }) => {
    await batch({ bilibili: "reject" });
    await wait("bilibili", "failed");
    await batch({ x: "review", reddit: "success" }, true);
    await wait("reddit", "queued");
    await click("重试", job("bilibili"));
    await dialog.getByRole("checkbox").check();
    await click("授权重试", dialog);
    await wait("bilibili", "queued");
    await page.waitForTimeout(600);
    assert.equal(sent.length, 1, "授权重试不得解除其他任务的暂停");
    await click("继续运行");
    await wait("bilibili", "published");
    await wait("x", "under-review");
    await wait("reddit", "published");
    assert.equal(await button("重试", job("x")).count(), 0);
    await click("核对结果", job("x"));
    await wait("x", "under-review");
    await field("筛选任务").selectOption("action");
    assert.equal(await page.locator("[data-job]").count(), 1);
    await field("筛选任务").selectOption("all");
    assert.equal(await page.locator("[data-job]").count(), 3);
    await click("选择目标");
    await field("执行方式 x").selectOption("auto");
    await page.locator('[data-plan="x"] .q-error').waitFor();
    assert.ok(await button("核对批次").isDisabled());
    await click("清空选择");
    await field("执行方式 bilibili").selectOption("assist");
    await page.locator('[data-plan="bilibili"] .q-error').waitFor();
    assert.ok(await button("核对批次").isDisabled());
    assert.equal(sent.length, 4);
    console.log("✓ 暂停期间重试不启动其他任务，审核中和已发布目标不能跨通道重复提交");
  });

  await exercise(async ({ page, wait, job, batch, sent, click }) => {
    const posted = page.waitForRequest((r) => r.method() === "POST");
    await batch({ bilibili: "timeout", heybox: "success" });
    const request = await posted;
    await wait("bilibili", "submitting");
    const id = request.postDataJSON().id;
    // 模拟服务先记录受理，再延迟响应。刷新必须发生在提交状态仍可见时。
    await page.reload();
    await wait("bilibili", "unknown");
    await wait("heybox", "blocked");
    assert.equal(await job("bilibili").getAttribute("data-job"), id);
    await click("核对结果", job("bilibili"));
    await wait("bilibili", "published");
    assert.equal(sent.length, 1);
    console.log("✓ 提交中刷新保留待核对，未执行任务授权过期，查询后未重发");
  });

  await exercise(async ({ page, button, wait, click, field, batch, sent }) => {
    await batch({ bilibili: "timeout", x: "success", reddit: "success" });
    await wait("bilibili", "submitting");
    await click("暂停队列");
    await wait("bilibili", "unknown");
    await wait("x", "queued");
    await click("撤销未提交");
    await wait("x", "cancelled");
    await wait("reddit", "cancelled");
    await click("继续运行");
    await click("平台稿");
    await page.locator('button[data-target="heybox"]').click();
    await click("加入发布队列");
    assert.ok(await page.locator('[data-plan="heybox"] input').isChecked());
    await field("执行方式 heybox").selectOption("auto");
    await page.setViewportSize({ width: 390, height: 844 });
    const fits = () => page.locator(".q-area").evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    assert.ok(await fits(), "窄屏目标列表溢出");
    await click("核对批次");
    const dialog = page.getByRole("dialog");
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    assert.ok(await button("确认并运行", dialog).isDisabled());
    await click("返回", dialog);
    await page.getByRole("button", { name: /任务与回执/ }).click();
    assert.ok(await fits(), "窄屏任务列表溢出");
    assert.equal(sent.length, 1);
    console.log("✓ 暂停执行、批量撤销、平台稿入口、取消确认与窄屏布局");
  });
  await exercise(async ({ page, click, field, job, wait, batch, sent }) => {
    await batch({ bilibili: "success" }, true);
    await batch({ x: "success" }, true);
    await click("撤销本批未提交项", page.locator(".q-batch").first());
    await wait("x", "cancelled");
    await wait("bilibili", "queued");
    await click("继续运行");
    await wait("bilibili", "published");
    assert.equal(sent.length, 1);
    await click("选择目标");
    await field("执行方式 heybox").selectOption("auto");
    await field("运行方式").selectOption("hold");
    await click("核对批次");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("checkbox").check();
    await click("确认并暂存", dialog);
    await wait("heybox", "queued");
    await click("继续运行");
    await click("选择目标");
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /任务与回执/ }).click();
    assert.equal(await job("heybox").getAttribute("data-state"), "queued");
    await click("继续运行");
    await wait("heybox", "published");
    assert.equal(sent.length, 1);
    console.log("✓ 仅撤销所选批次，离开演练区后待执行的网页任务暂停");
  });
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
