import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { startServer } from "../scripts/serve.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const errors = [];

// 记录每一次写入请求。用真实 ClipboardItem 检查一条请求里的多种表示，始终隔离系统剪贴板。
function mockClipboard() {
  window.writes = [];
  window.nextWrite = "ok";
  window.reads = 0;
  async function record(items) {
    window.writes.push(items);
    const action = window.nextWrite;
    window.nextWrite = "ok";
    if (action === "deny") throw new DOMException("拒绝写入", "NotAllowedError");
    if (action === "delay") await new Promise((resolve) => (window.finishWrite = resolve));
  }
  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: (text) => record([{ "text/plain": text }]),
      async write(items) {
        const payload = [];
        for (const item of items) {
          const formats = {};
          for (const type of item.types) formats[type] = await (await item.getType(type)).text();
          payload.push(formats);
        }
        await record(payload);
      },
      read() {
        window.reads++;
        throw new Error("禁止后台读取剪贴板");
      },
      readText() {
        window.reads++;
        throw new Error("禁止后台读取剪贴板");
      },
    },
  });
}

async function checkEditors(page) {
  const field = (name) => page.getByLabel(name, { exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const select = (id) => page.locator('button[data-target="' + id + '"]').click();
  const board = page.locator(".pm-main");
  const progress = /已复制|需重新复制/;
  const count = () => page.evaluate(() => window.writes.length);
  const next = (action) => page.evaluate((action) => (window.nextWrite = action), action);
  const plain = (text) => ({ "text/plain": text });
  const title = field("平台标题");
  const body = field("平台正文");
  const message = field("平台消息");
  const audience = field("目标受众");
  const format = field("复制格式");
  const fallback = page.getByRole("dialog", { name: "请手动复制", exact: true });
  async function copy(name, keyboard = false) {
    const before = await count();
    const trigger = button(name);
    if (keyboard) {
      await trigger.focus();
      await page.keyboard.press("Enter");
    } else await trigger.click();
    await page.waitForFunction((n) => window.writes.length > n, before);
    const history = await page.evaluate(() => window.writes);
    assert.equal(history.length, before + 1, "单次复制只应写入一次");
    assert.equal(history.at(-1).length, 1, "每次只应写入一个项目");
    assert.equal(
      await page.locator('button[data-active="true"][data-target]').getAttribute("data-state"),
      "pending",
    );
    return history.at(-1)[0];
  }

  await page.goto(origin);
  await page.locator(".save-indicator.saved").waitFor();
  await button("平台稿").click();
  for (const id of ["x", "qq-group", "discord"]) {
    await select(id);
    const inherited = await message.inputValue();
    assert.ok(inherited.trim());
    assert.equal(await button("复制正文").count(), 0);
    assert.equal(await button("复制标题").count(), 0);
    assert.deepEqual(await copy("复制消息", true), plain(inherited));
    await board
      .getByText(/已复制/)
      .first()
      .waitFor();
  }
  assert.equal(await count(), 3);
  await message.fill("拒绝复制 @everyone");
  assert.ok(await button("复制消息").isDisabled());
  await message.fill("频道消息\n\n**文字**");
  assert.deepEqual(await copy("复制消息"), plain("频道消息\n\n**文字**"));
  console.log("✓ X、QQ、Discord 单框键盘复制，群体提醒被阻止，手动进度不变");

  await select("bilibili");
  await title.fill("标题标记");
  await body.fill("分栏正文\n第二段");
  await field("平台标签").fill("");
  assert.ok(await button("复制标签").isDisabled());
  assert.deepEqual(await copy("复制标题", true), plain("标题标记"));
  await board.locator('[data-next="true"][aria-label="复制正文"]').waitFor();
  assert.deepEqual(await copy("复制正文"), plain("分栏正文\n第二段"));
  await board.locator('[data-next="true"]').waitFor({ state: "hidden" });
  await body.fill("新的分栏正文");
  await board
    .getByText(/需重新复制/)
    .first()
    .waitFor();
  assert.equal(await button("复制标题").getAttribute("data-done"), "true");
  assert.deepEqual(await copy("复制正文"), plain("新的分栏正文"));
  await field("稿件语言").selectOption("en");
  assert.doesNotMatch(await board.innerText(), progress);
  assert.doesNotMatch(await body.inputValue(), /分栏正文/);
  await copy("复制正文");
  await audience.selectOption("restricted");
  assert.equal(await body.inputValue(), "");
  assert.doesNotMatch(await board.innerText(), progress);
  await body.fill("受限稿标记");
  assert.deepEqual(await copy("复制正文"), plain("受限稿标记"));
  await audience.selectOption("public");
  assert.doesNotMatch(await board.innerText(), progress);
  assert.doesNotMatch(await body.inputValue(), /受限稿标记/);
  console.log("✓ 分字段复制、跳过空标签、改稿与语言和受众切换后进度失效");

  await select("bilibili-article");
  assert.equal(await button("复制标签").count(), 0);
  assert.equal(await body.evaluate((el) => el.isContentEditable), true);
  const articleTitle = "玩家在第一扇门前停了三分钟，试玩时该记下什么？";
  assert.equal(await title.evaluate((el) => el.tagName), "TEXTAREA");
  const articleUrl = "https://forum.invalid/playtest";
  const articleLink = "[试玩记录](" + articleUrl + ")";
  await title.fill(articleTitle);
  await button("编辑源码").click();
  await body.fill("## 观察笔记\n\n**仓库**门口 🎮\n\n- 时间\n- 动作\n\n" + articleLink);
  await button("可视化编辑").click();
  await body.locator("strong").filter({ hasText: "仓库" }).waitFor();
  const anchor = body.locator("a").filter({ hasText: "试玩记录" });
  assert.equal(await anchor.getAttribute("data-tip"), articleUrl);
  assert.ok(!(await body.innerText()).includes(articleUrl));
  await body.focus();
  await body.locator("h2").evaluate((heading) => window.getSelection().collapse(heading.firstChild, 0));
  await page.keyboard.insertText("新");
  assert.deepEqual(await copy("复制标题"), plain(articleTitle));
  const article = await copy("复制正文");
  assert.match(article["text/html"], /<h2>新观察笔记<\/h2>/);
  assert.match(article["text/html"], /<strong>仓库<\/strong>门口 🎮/);
  assert.match(article["text/html"], /<ul>.*时间.*动作.*<\/ul>/s);
  assert.ok(article["text/html"].includes("试玩记录 " + articleUrl));
  assert.equal(article["text/html"].split(articleUrl).length, 2);
  assert.equal(article["text/plain"], "新观察笔记\n\n仓库门口 🎮\n\n• 时间\n• 动作\n\n试玩记录 " + articleUrl);
  await button("编辑源码").click();
  const articleSource = await body.inputValue();
  assert.ok(articleSource.includes("新观察笔记") && articleSource.includes(articleLink));
  assert.equal(articleSource.split(articleUrl).length, 2, "可视化编辑不得把展开的网址重复写回源码");
  await select("bilibili");
  await field("稿件语言").selectOption("zh");
  assert.equal(await title.inputValue(), "标题标记");
  assert.equal(await body.inputValue(), "新的分栏正文");
  console.log("✓ B 站专栏单独复制长标题和富文本，链接只在复制时展开一次，动态保持原值");

  await select("reddit");
  const url = "https://forum.invalid/changelog";
  const source = "修复了 **存档** 问题\n\n- [日志](" + url + ")";
  await format.selectOption("markdown");
  await body.fill(source);
  await button("粘贴预览").click();
  await board.locator(".sim-preview strong").filter({ hasText: "存档" }).first().waitFor();
  assert.deepEqual(await copy("复制正文"), plain(source));
  await button("本地编辑").click();
  await format.selectOption("plain");
  const converted = await copy("复制正文");
  assert.ok(converted["text/plain"].includes("日志 " + url));
  assert.doesNotMatch(converted["text/plain"], /\*\*|\[日志\]/);
  await format.selectOption("rich");
  await body.locator("strong").filter({ hasText: "存档" }).waitFor();
  await button("编辑源码").click();
  assert.equal(await body.inputValue(), source, "模式切换保留原始 Markdown");
  await button("可视化编辑").click();
  assert.doesNotMatch(await board.innerText(), progress);
  const rich = await copy("复制正文");
  assert.deepEqual(Object.keys(rich).sort(), ["text/html", "text/plain"]);
  assert.match(rich["text/html"], /<strong>存档<\/strong>/);
  assert.ok(rich["text/html"].includes('href="' + url + '"'));
  assert.ok(rich["text/plain"].includes("日志 " + url));
  assert.doesNotMatch(rich["text/plain"], /\*\*|<strong>/);
  assert.doesNotMatch(JSON.stringify(rich), /受限稿标记|标题标记/);
  const trial = board.locator("details").filter({ has: field("本地试贴框") });
  const result = trial.locator(".sim-preview");
  await trial.locator("summary").click();
  await button("预览虚构样稿").click();
  await result.getByText("存档", { exact: true }).waitFor();
  await button("清空试贴").click();
  await field("本地试贴框").evaluate((element, data) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", data["text/plain"]);
    clipboardData.setData(
      "text/html",
      data["text/html"] +
        '<img src="https://example.invalid/pixel" onerror="alert(1)"><span hidden>隐藏内容</span>',
    );
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, rich);
  await result.locator("strong").waitFor();
  assert.equal(await result.locator("img, [onerror], [href]").count(), 0);
  assert.doesNotMatch(await result.innerText(), /隐藏内容/);
  await trial.getByRole("checkbox", { name: "只看纯文本" }).check();
  assert.equal(await result.textContent(), rich["text/plain"]);
  await trial.locator("summary").click();
  await result.waitFor({ state: "detached" });
  await next("deny");
  assert.deepEqual(await copy("复制正文"), rich);
  await fallback.waitFor();
  assert.equal(await field("待复制内容").inputValue(), rich["text/plain"]);
  assert.deepEqual(await copy("复制纯文本"), plain(rich["text/plain"]));
  await fallback.waitFor({ state: "hidden" });
  console.log("✓ Markdown 源码和粘贴预览、富文本单次双表示、剪贴板拒绝后主动回退");

  await next("delay");
  await copy("复制正文");
  await select("x");
  const beforeReturn = await count();
  await page.evaluate(async () => {
    window.finishWrite();
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.doesNotMatch(await board.innerText(), progress);
  assert.equal(await count(), beforeReturn, "切换窗口不应覆盖剪贴板");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const id of ["x", "bilibili", "bilibili-article", "heybox", "patreon", "afdian", "reddit"]) {
    await select(id);
    const current = id === "x" ? message : body;
    await current.waitFor();
    const fits = await current.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth + 1;
    });
    assert.ok(fits, id + " 窄屏输入框超出视口");
    await copy(id === "x" ? "复制消息" : "复制正文", true);
  }
  console.log("✓ 异步结果不污染新目标，切换窗口不触发写入，窄屏可用键盘复制");
  await select("discord");
  assert.ok(
    await message.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <=
        el.parentElement.querySelector(".sim-insert").getBoundingClientRect().top,
    ),
    "窄屏按钮不可遮住消息正文",
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await select("afdian");
  await title.fill("");
  await body.fill("Before");
  await body.press("Control+a");
  await body.evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "Fallback");
    clipboardData.setData(
      "text/html",
      '<p><strong>强调</strong> 与 <a href="https://forum.invalid/log">更新</a></p><ul><li>第一项</li><li>第二项</li></ul><img src="https://forum.invalid/tracker"><p hidden>隐私</p><script>throw "脚本"</script>',
    );
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, cancelable: true, bubbles: true }));
  });
  const pasted = await copy("复制正文");
  assert.match(pasted["text/html"], /<strong>强调<\/strong>/);
  assert.match(pasted["text/html"], /<ul>.*<li>.*第二项/s);
  assert.match(pasted["text/html"], /href="https:\/\/forum.invalid\/log"/);
  assert.doesNotMatch(JSON.stringify(pasted), /Fallback|tracker|脚本|隐私|Before/);
  assert.equal(await body.locator("script, img, [href]").count(), 0);
  await body.press("Control+z");
  assert.equal((await copy("复制正文"))["text/plain"], "Before");
  await body.press("Control+a");
  await button("加粗").click();
  assert.match((await copy("复制正文"))["text/html"], /<strong>Before<\/strong>/);
  await button("编辑源码").click();
  assert.equal(await body.inputValue(), "**Before**");
  await button("可视化编辑").click();
  await audience.selectOption("restricted");
  assert.doesNotMatch(await body.innerText(), /Before/);
  await audience.selectOption("public");
  assert.equal(await body.innerText(), "Before");
  await body.press("Control+a");
  await button("插入链接").click();
  await field("链接地址").fill("javascript:noop");
  assert.ok(await button("插入").isDisabled());
  await field("链接地址").fill("https://forum.invalid/update?year=2026&lang=en");
  await button("插入").click();
  assert.match(
    (await copy("复制正文"))["text/html"],
    /href="https:\/\/forum.invalid\/update\?year=2026&amp;lang=en"/,
  );
  await body.press("Control+a");
  await body.evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "甲\n乙\n\n丙");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, cancelable: true, bubbles: true }));
  });
  assert.equal((await copy("复制正文"))["text/plain"], "甲\n乙\n\n丙");
  console.log("✓ 可视化排版、富文本试贴、过滤外链资源、原生撤销与受众隔离");

  await select("heybox");
  await button("关联与发布设置").click();
  assert.ok(await board.locator(".pm-sheet .pm-special").evaluate(el =>
    el.matches(":focus") && el.scrollWidth <= el.clientWidth &&
    el.getBoundingClientRect().top < document.querySelector(".pm-actions").getBoundingClientRect().top));
  assert.equal(await board.locator(".pm-special select").count(), 4);
  await body.fill("第一段\n第二段");
  await body.press("Shift+Enter");
  assert.equal(await body.inputValue(), "第一段\n\n第二段");
  await button("撤销").click();
  assert.equal(await body.inputValue(), "第一段\n第二段");
  await button("重做").click();
  assert.equal(await body.inputValue(), "第一段\n\n第二段");
  assert.deepEqual(await copy("复制正文", true), {
    "text/plain": "第一段\n\n第二段",
    "text/html": "<p>第一段</p><p></p><p>第二段</p>",
  });
  await title.fill("仓库 <E>");
  assert.deepEqual(await copy("复制标题"), plain("仓库 <E>"));
  await body.fill("单行 **文案** 🎮");
  assert.deepEqual(await copy("复制正文"), plain("单行 **文案** 🎮"));
  const heyboxText = "<b>仓库</b> & 🎮\n按下 E\n\n\n- **原样**";
  await body.fill(heyboxText);
  const heyboxCopy = await copy("复制正文");
  assert.deepEqual(heyboxCopy, {
    "text/plain": heyboxText,
    "text/html": "<p>&lt;b&gt;仓库&lt;/b&gt; &amp; 🎮</p><p>按下 E</p><p></p><p></p><p>- **原样**</p>",
  });
  await page.evaluate(() => {
    window.savedWrite = navigator.clipboard.write;
    navigator.clipboard.write = undefined;
  });
  assert.deepEqual(await copy("复制正文"), plain(heyboxText));
  await page.evaluate(() => {
    navigator.clipboard.write = window.savedWrite;
    delete window.savedWrite;
  });
  await next("deny");
  assert.deepEqual(await copy("复制正文"), heyboxCopy);
  await fallback.waitFor();
  assert.equal(await field("待复制内容").inputValue(), heyboxText);
  assert.deepEqual(await copy("复制纯文本"), plain(heyboxText));
  await fallback.waitFor({ state: "hidden" });
  console.log("✓ 小黑盒多行正文附带转义段落和空行，单行与标题只复制纯文本，支持回退");
  await select("x");
  await message.fill("abcd");
  await message.evaluate((el) => el.setSelectionRange(1, 3));
  await button("插入表情").click();
  await button("🎉").click();
  assert.equal(await message.inputValue(), "a🎉d");
  await button("插入话题").click();
  assert.equal(await message.inputValue(), "a🎉#d");
  assert.equal(
    await board.locator(".sim-counter").evaluate((el) => el.style.getPropertyValue("--used")),
    "5",
  );
  await button("预览配图").click();
  assert.ok(await board.locator(".sim-media a[download]").count());
  await button("预览配图").click();
  await message.fill("分享 #更新 与 @demo");
  await button("粘贴预览").click();
  assert.deepEqual(await board.locator(".sim-handle").allTextContents(), ["#更新", "@demo"]);
  assert.deepEqual(await copy("复制消息"), plain("分享 #更新 与 @demo"));
  await button("本地编辑").click();
  console.log("✓ 小黑盒段落操作、X 选区插入表情与计数");

  await page.evaluate(() => {
    window.targets = [];
    window.open = (...args) => {
      window.targets.push(args);
      return null;
    };
  });
  const opened = () => page.evaluate(() => window.targets);
  const expected = [
    "https://t.bilibili.com/",
    "https://member.bilibili.com/platform/upload/text/new-edit",
    "https://www.xiaoheihe.cn/creator/editor/draft/image_text",
    "https://x.com/compose/post",
    "https://www.reddit.com/submit",
    "https://www.patreon.com/posts/new",
    "https://afdian.com/edit/article",
  ];
  const writesBefore = await count();
  for (const id of ["bilibili", "bilibili-article", "heybox", "x", "reddit", "patreon", "afdian"]) {
    await select(id);
    await button("打开目标").click();
  }
  await select("discord");
  await button("打开目标").click();
  await field("目的地").fill("https://discord.gg/invalid");
  await button("保存目标").click();
  await page.getByRole("dialog").getByRole("alert").waitFor();
  assert.equal((await opened()).length, expected.length);
  const channel = "https://discord.com/channels/111111111111111111/222222222222222222";
  await field("目的地").fill(channel);
  await button("保存目标").click();
  await button("打开目标").click();
  await select("reddit");
  await button("Reddit 社区").click();
  await field("目的地").fill("r/test");
  await button("保存目标").click();
  await button("打开目标").click();
  expected.push(channel, "https://www.reddit.com/r/test/submit/?type=TEXT");
  assert.deepEqual(
    await opened(),
    expected.map((url) => [url, "_blank", "noopener,noreferrer"]),
  );
  await select("qq-group");
  await button("设置群号").click();
  await field("目的地").fill("123456789");
  await button("保存目标").click();
  assert.equal(await count(), writesBefore);
  await button("复制群号").click();
  assert.deepEqual(await page.evaluate(() => window.writes.at(-1)), [plain("123456789")]);
  assert.equal((await opened()).length, expected.length);
  console.log("✓ 内置发布直达入口、目的地校验、无稿件外传、群号仅按需复制");
}

let browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.POST_MUX_BROWSER
      ? { executablePath: process.env.POST_MUX_BROWSER }
      : { channel: "msedge" }),
  });
  const context = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 1440, height: 960 },
  });
  context.setDefaultTimeout(8000);
  await context.route("**/*", (route) => {
    const request = route.request();
    if (new URL(request.url()).origin === origin && request.method() === "GET") return route.continue();
    errors.push("意外请求 " + request.method() + " " + new URL(request.url()).origin);
    return route.abort();
  });
  await context.addInitScript(mockClipboard);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await checkEditors(page);
  assert.equal(await page.evaluate(() => window.reads), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
