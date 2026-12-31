import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { startServer } from "../scripts/serve.mjs";
import { prepareFill } from "../scripts/windows-fill/policy.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const action = "Windows 辅助填写";

async function check(browser, viewport) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block" });
  const errors = [];
  const posts = [];
  let mode = "ok";
  let checks = 0;

  // 只放行静态文件。全部填写请求都在浏览器内响应，不让本机服务接触到操作令牌。
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.href === origin + "/api/windows-fill") {
      if (req.method() === "GET") {
        checks++;
        return route.fulfill({
          json:
            mode === "unavailable"
              ? { available: false, message: "模拟服务不可用" }
              : { available: true, protocol: mode === "legacy" ? undefined : 3, token: "mock-" + checks },
        });
      }
      if (req.method() === "POST") {
        posts.push({ token: req.headers()["x-post-mux-token"], data: req.postDataJSON() });
        if (mode === "pending") return;
        return route.fulfill({
          status: mode === "ok" ? 200 : 422,
          json: { ok: mode === "ok", message: mode === "ok" ? "模拟填写完成" : "模拟焦点变化" },
        });
      }
    } else if (url.origin === origin && req.method() === "GET" && !url.pathname.startsWith("/api/")) {
      return route.continue();
    }
    errors.push("意外请求 " + req.method() + " " + url.origin);
    return route.abort();
  });
  await context.addInitScript(() => {
    window.fillAborted = false;
    const fetch = window.fetch.bind(window);
    window.fetch = (url, init) => {
      if (url === "/api/windows-fill" && init?.method === "POST") {
        init.signal?.addEventListener("abort", () => {
          window.fillAborted = true;
        });
      }
      return fetch(url, init);
    };
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => errors.push(error.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const trigger = button(action);
  const dialog = page.getByRole("dialog", { name: action });
  const accept = dialog.getByRole("checkbox", { name: "我已了解风险，仅授权本次填写" });
  const submit = button("打开并填写");
  const select = (id) => page.locator('button[data-target="' + id + '"]').click();
  const rules = {
    patreon: ["www.patreon.com", "Abusive conduct"],
    afdian: ["afdian.com", "1.3.3"],
    x: ["help.x.com", "禁止事项"],
    bilibili: ["www.bilibili.com", "5.6（3）"],
    "bilibili-article": ["www.bilibili.com", "5.6（3）"],
    heybox: ["api.xiaoheihe.cn", "第一部分第 1 条"],
    reddit: ["support.reddithelp.com", "Approved programmatic activity"],
    discord: ["support.discord.com", "Self-Bots"],
  };
  const confirm = async () => {
    const before = checks;
    await trigger.click();
    await submit.waitFor();
    assert.equal(checks, before + 1);
    assert.equal(await accept.isChecked(), false);
    assert.equal(await submit.isDisabled(), true);
    const id = await page.locator(".pm-list [data-target][aria-pressed='true']").first().getAttribute("data-target");
    const [host, clause] = rules[id];
    const link = dialog.getByRole("link");
    const url = new URL(await link.getAttribute("href"));
    assert.equal(url.hostname, host);
    assert.ok(url.hash.startsWith("#:~:text="));
    assert.ok((await link.innerText()).includes(clause));
    assert.equal(await link.getAttribute("target"), "_blank");
    await accept.check();
  };
  await page.goto(origin);
  await page.locator(".save-indicator.saved").waitFor();
  if (await button("打开导航").isVisible()) await button("打开导航").click();
  await button("平台稿").click();
  await select("bilibili");
  assert.equal(await page.locator(".pm-account").count(), 0);
  const bodyInput = page.locator("#platform-body");
  await bodyInput.hover();
  assert.ok(await bodyInput.evaluate(el => el.offsetWidth === el.closest(".sim-field").clientWidth),
    "正文工具不占用输入区宽度");
  await page.locator(".pm-review summary").click();
  await button("定位到第 5 行").click();
  await page.waitForFunction(() => {
    const input = document.querySelector("#platform-body");
    return document.activeElement === input && input.value.slice(input.selectionStart, input.selectionEnd) === "新增内容";
  });
  await select("patreon");
  assert.equal(checks, 0);
  const icon = id => page.locator('.pm-list [data-target="' + id + '"]');
  assert.equal(await icon("patreon").getAttribute("data-level"), null, "普通附图不触发警告");
  assert.equal(await icon("bilibili").getAttribute("data-level"), "warning");
  assert.equal(await icon("discord").getAttribute("data-level"), "error");
  assert.match(await icon("discord").getAttribute("aria-description"), /文字频道链接/);
  const choices = page.locator(".pm-media-plan input");
  assert.equal(await choices.count(), 2);
  await choices.first().uncheck();
  await select("afdian");
  assert.equal(await choices.first().isChecked(),true);
  await select("patreon");
  assert.equal(await choices.first().isChecked(),false);
  const chosen = await page.locator(".pm-media-plan span").last().innerText();
  assert.ok(await page.locator(".pm-actions").evaluate((el) => el.scrollWidth <= el.clientWidth));

  await confirm();
  const notice = await dialog.innerText();
  assert.ok((await dialog.locator(".pm-fill-files").innerText()).includes(chosen));
  assert.doesNotMatch(await dialog.locator(".pm-fill-sample").innerText(), /临时目录/);
  for (const word of ["Patreon", "技术滥用", "Edge", "登录账号", "剪贴板", "保存", "不会自动发布"]) {
    assert.ok(notice.includes(word), "缺少风险说明 " + word);
  }
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await button("取消").click();
  await confirm();
  await page.keyboard.press("Escape");
  assert.equal(posts.length, 0);
  await confirm();
  // 连续操作只能使用本轮授权一次。
  await submit.evaluate((el) => {
    el.click();
    el.click();
  });
  await dialog.getByText("模拟填写完成").waitFor();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].token, "mock-" + checks);
  const data = posts[0].data;
  assert.deepEqual(Object.keys(data).sort(), [
    "body",
    "confirmed",
    "format",
    "media",
    "platform",
    "special",
    "summary",
    "title",
    "url",
  ]);
  assert.deepEqual(data.media.map(item=>item.name),[chosen]);
  assert.equal(data.confirmed, true);
  assert.equal(data.url, "https://www.patreon.com/posts/new");
  assert.equal(data.platform, "patreon");
  assert.deepEqual(data.special.tags, ["Update", "Indie game", "Pixel art"]);
  assert.equal(data.format, "rich");
  assert.match(data.body, /## /);
  assert.ok(data.title && data.summary);
  assert.ok(prepareFill(data, true).plain.startsWith(data.summary + "\n\n"));
  await button("知道了").click();
  assert.equal(await page.locator('button[data-target="patreon"]').getAttribute("data-state"), "pending");

  mode = "pending";
  await select("afdian");
  await confirm();
  const started = page.waitForRequest((req) => req.method() === "POST");
  await submit.click();
  await started;
  await button("停止填写").click();
  assert.equal(await page.evaluate(() => window.fillAborted), true);
  assert.equal(posts.length, 2);
  assert.equal(posts[1].data.summary, "");
  assert.equal(posts[1].data.platform, "afdian");

  mode = "error";
  await select("x");
  await confirm();
  await submit.click();
  await dialog.getByText("模拟焦点变化").waitFor();
  assert.equal(await submit.count(), 0);
  await button("知道了").click();
  assert.equal(posts[2].data.title, "");
  assert.equal(posts[2].data.summary, "");
  assert.ok(posts[2].data.body);
  mode = "unavailable";
  await trigger.click();
  await dialog.getByText("模拟服务不可用").waitFor();
  assert.equal(await submit.count(), 0);
  await button("知道了").click();
  await select("discord");
  assert.equal(await trigger.isDisabled(), true);
  await select("qq-group");
  assert.equal(await trigger.count(), 0);
  assert.equal(posts.length, 3);
  if (viewport.width > 800) {
    mode = "ok";
    const channel = "https://discord.com/channels/100000000000000001/100000000000000002";
    for (const id of ["bilibili", "bilibili-article", "heybox", "reddit", "discord"]) {
      await select(id);
      if (id === "reddit" || id === "discord") {
        await button(id === "reddit" ? "Reddit 社区" : "Discord 频道").click();
        await page.getByLabel("目的地", { exact: true }).fill(id === "reddit" ? "r/example" : channel);
        await button("保存目标").click();
      } else {
        await page.getByLabel("平台标题", { exact: true }).fill("本机标题");
      }
      await confirm();
      await submit.click();
      await button("知道了").click();
      const { data } = posts.at(-1);
      assert.equal(data.platform, id);
      const output = prepareFill(data, true);
      if (id === "discord") {
        assert.equal(output.url, channel);
        assert.equal(output.title, "");
      } else if (id === "reddit") {
        assert.equal(output.url, "https://www.reddit.com/r/example/submit/?type=TEXT");
      } else if (id === "bilibili-article") {
        assert.equal(output.url, "https://member.bilibili.com/platform/upload/text/new-edit");
        assert.equal(output.title, "本机标题");
        assert.equal(output.format, "rich");
        assert.ok(output.html);
      } else {
        assert.equal(output.title, "本机标题");
      }
    }
    assert.equal(posts.length, 8);
    assert.equal(new Set(posts.map((post) => post.token)).size, 8);
    await select("patreon");
    if (await button("编辑源码").isVisible()) await button("编辑源码").click();
    await page.getByLabel("平台正文", {exact:true}).fill("| 一 | 二 | 三 | 四 | 五 |\n| --- | --- | --- | --- | --- |\n| A | B | C | D | E |");
    await confirm();
    assert.match(await dialog.innerText(), /表格-1.png/);
    await submit.click();
    await button("知道了").click();
    const wide = posts.at(-1).data;
    assert.equal(wide.body, "见附表 1");
    assert.equal(wide.media.length,2);
    assert.match(wide.media.at(-1).src,/^data:image\/png;base64,/);
    assert.equal(prepareFill(wide,true).files.at(-1).kind,"image");
    await select("heybox");
    const heading = page.getByLabel("平台标题", { exact: true });
    await heading.fill("");
    assert.equal(await trigger.isDisabled(), true);
    assert.equal(await icon("heybox").getAttribute("data-level"), "error");
    assert.match(await icon("heybox").getAttribute("data-tip"), /错误.*警告/);
    await page.locator(".pm-review summary").click();
    assert.match(await page.locator(".pm-review").innerText(), /请补充平台标题/);
    await heading.fill("恢复标题");
    assert.equal(await icon("heybox").getAttribute("data-level"), "warning");
    assert.equal(await trigger.isEnabled(), true);
  }
  mode = "legacy";
  await select("bilibili");
  const beforeLegacy = posts.length;
  await trigger.click();
  await dialog.getByText(/版本不一致/).waitFor();
  assert.equal(await submit.count(), 0);
  assert.equal(posts.length, beforeLegacy);
  await button("知道了").click();
  assert.equal(context.pages().length, 1);
  assert.deepEqual(errors, []);
  await context.close();
  console.log("✓ " + viewport.width + "px 风险确认、授权隔离、取消、停止与填写结果，未启动系统填写");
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
    { width: 1280, height: 840 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    await check(browser, viewport);
  }
} finally {
  await browser?.close();
  server.close();
}
