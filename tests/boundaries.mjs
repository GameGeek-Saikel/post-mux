import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { startServer } from "../scripts/serve.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const errors = [];
const button = (scope, name) => scope.getByRole("button", { name, exact: true });

async function checkTheme(page, selector) {
  const colors = () =>
    page.locator(selector).evaluate((el) => {
      const { color, backgroundColor } = getComputedStyle(el);
      return { color, backgroundColor };
    });
  const light = await colors();
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await colors();
  await page.emulateMedia({ colorScheme: "light" });
  assert.notEqual(dark.color, light.color, selector + " 前景色未随系统主题切换");
  assert.notEqual(dark.backgroundColor, light.backgroundColor, selector + " 背景色未随系统主题切换");
}

async function checkLogos(page) {
  const ids = await page.locator(".pm-list button[data-target]").evaluateAll((rows) =>
    Promise.all(
      rows.map(async (row) => {
        const id = row.dataset.target;
        const img = row.querySelector(".pm-logo img");
        if (!img || img.closest(".pm-logo").dataset.brand !== id) throw new Error(id + " 缺少对应品牌图标");
        await img.decode();
        if (!img.currentSrc.startsWith(location.origin + "/") && !img.currentSrc.startsWith("data:image/")) {
          throw new Error(id + " 图标必须使用本地资源");
        }
        if (!img.naturalWidth || !img.naturalHeight || !img.width || !img.height) {
          throw new Error(id + " 图标尺寸无效");
        }
        return id;
      }),
    ),
  );
  assert.deepEqual(ids.sort(), [
    "afdian",
    "bilibili",
    "bilibili-article",
    "discord",
    "heybox",
    "patreon",
    "qq-group",
    "reddit",
    "x",
  ]);
  const brand = (id) => page.locator(`.pm-list button[data-target="${id}"] .pm-logo img`);
  assert.equal(
    await brand("bilibili-article").getAttribute("src"),
    await brand("bilibili").getAttribute("src"),
  );
}

async function visibleInFull(locator) {
  await locator.waitFor();
  const fits = await locator.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return (
      rect.left >= 0 &&
      rect.right <= innerWidth &&
      rect.top >= 0 &&
      rect.bottom <= innerHeight &&
      el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollHeight <= el.clientHeight + 1
    );
  });
  assert.ok(fits, "提示超出视口或被截断 " + (await locator.innerText()));
}

async function checkNotice(page, dismiss) {
  const notice = page.locator(".boundaries");
  const trigger = button(notice, "查看发布与数据边界");
  const tip = page.getByRole("tooltip");
  const statement = "默认手动复制。Windows 辅助填写仅在你逐次确认后操作 Edge。请在目标平台核对账号、受众和附件后手动发布。";
  assert.ok(!(await page.locator(".shell").innerText()).includes(statement));
  await visibleInFull(trigger);
  await trigger.hover();
  await visibleInFull(tip);
  assert.ok((await tip.innerText()).includes(statement));
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });
  await page.locator(".crumb button").focus();
  await page.keyboard.press("Tab");
  await visibleInFull(tip);
  assert.ok(await trigger.evaluate((el) => el === document.activeElement), "Tab 未到达边界详情入口");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "发布与数据边界" });
  await dialog.waitFor();
  assert.ok((await dialog.innerText()).includes(statement));
  assert.match(await dialog.innerText(), /本地写稿，发布由你确认/);
  assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)));
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth), "边界详情横向溢出");
  for (const detail of ["受限稿", "剪贴板", "域名", "自动保存", "未加密", "卸载", "本机模拟"]) {
    assert.ok((await dialog.innerText()).includes(detail), "详情缺少 " + detail);
  }
  if (dismiss === "Escape") await page.keyboard.press("Escape");
  else {
    await page.keyboard.press("Tab");
    assert.ok(await button(dialog, "知道了").evaluate((el) => el === document.activeElement));
    await page.keyboard.press("Space");
  }
  await dialog.waitFor({ state: "hidden" });
  await notice.locator("button:focus").waitFor();
}

async function checkPage(page, width) {
  const saved = () => page.locator(".save-indicator.saved").waitFor({ state: "attached" });
  async function navigate(name) {
    const menu = button(page, "打开导航");
    if (await menu.isVisible()) await menu.click();
    await button(page.locator(".sidebar"), name).click();
  }
  await page.goto(origin);
  await saved();
  await checkTheme(page, ".writer");
  if (await button(page, "稿件设置").isVisible()) {
    await button(page, "稿件设置").click();
    await page.locator(".settings button:focus").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".side-toggle:focus").waitFor();
    await button(page, "打开导航").click();
    await button(page, "关闭导航").click();
    await page.locator(".nav-toggle:focus").waitFor();
  }
  const title = page.getByRole("textbox", { name: "标题", exact: true });
  const longTitle = "本机回归测试" + "LongTitle".repeat(15);
  await title.fill(longTitle);
  await saved();
  await checkNotice(page, "Escape");

  // 注入一次写入失败，保留未保存的修改，覆盖草稿页与平台稿页之间的切换。
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = put;
      throw new DOMException("测试配额不足", "QuotaExceededError");
    };
  });
  await page.getByRole("textbox", { name: "正文", exact: true }).fill("本次保存失败后仍需保留");
  const failure = page.locator(".failure[role=alert]");
  await visibleInFull(failure);
  assert.match(await failure.innerText(), /本机保存失败/);
  await visibleInFull(page.locator(".boundaries"));
  await navigate("平台稿");
  await page.locator(".pm-board").waitFor();
  await visibleInFull(failure);
  await visibleInFull(button(failure, "导出备份"));
  await visibleInFull(button(failure, "重试保存"));
  await button(failure, "重试保存").click();
  await saved();
  await checkTheme(page, ".pm-main");
  await checkLogos(page);
  const tip = page.getByRole("tooltip");
  const info = button(page, "平台说明");
  await info.click();
  await visibleInFull(tip);
  assert.match(await tip.innerText(), /动态/);
  await info.click();
  await tip.waitFor({ state: "hidden" });
  for (const [id, name] of [
    ["bilibili", "哔哩哔哩动态"],
    ["bilibili-article", "哔哩哔哩专栏"],
  ]) {
    const target = page.locator(`.pm-list button[data-target="${id}"]`);
    assert.ok((await target.getAttribute("aria-label")).includes(name));
    await target.hover();
    await visibleInFull(tip);
    assert.ok((await tip.innerText()).includes(name));
    await page.keyboard.press("Escape");
    await tip.waitFor({ state: "hidden" });
  }
  await checkNotice(page, "Space");
  await navigate("发布队列");
  const queue = page.locator(".q-top");
  await button(queue, "高级模拟").click();
  const localHelp = button(queue, "仅本机模拟");
  assert.match(await localHelp.getAttribute("data-tip"), /当前平台稿和原图的快照/);
  await button(queue, "载入混合示例").click();
  await button(page, "核对批次").click();
  const dialog = page.getByRole("dialog");
  const explanation = dialog.locator(".q-explain");
  assert.match(await explanation.innerText(), /仅本机模拟.*平台稿和原图快照/);
  assert.ok((await dialog.locator(".q-snapshot summary").first().innerText()).includes(longTitle));
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth), "核对批次弹窗横向溢出");
  assert.equal(await dialog.getByRole("checkbox").isChecked(), false);
  assert.equal(await button(dialog, "确认并运行").isDisabled(), true);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => window.clipboardAccessed), false);
  console.log(
    "✓ " + width + "px 明暗主题、本地品牌图标、边界提示与焦点恢复、保存失败、长标题与演练授权前提示",
  );
}

let browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.POST_MUX_BROWSER
      ? { executablePath: process.env.POST_MUX_BROWSER }
      : { channel: "msedge" }),
  });
  for (const viewport of [
    { width: 1440, height: 950 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    const context = await browser.newContext({ viewport, serviceWorkers: "block", colorScheme: "light" });
    context.setDefaultTimeout(8000);
    await context.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin && request.method() === "GET") return route.continue();
      errors.push("意外请求 " + request.method() + " " + url.origin);
      return route.abort();
    });
    await context.addInitScript(() => {
      window.clipboardAccessed = false;
      Object.defineProperty(navigator, "clipboard", {
        get() {
          window.clipboardAccessed = true;
          return undefined;
        },
      });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await checkPage(page, viewport.width);
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
