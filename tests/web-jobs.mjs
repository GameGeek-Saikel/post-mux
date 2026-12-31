import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { startServer } from "../scripts/serve.mjs";

const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const errors = [];
let browser;

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const job = (page, id) => page.locator(`[data-job][data-target="${id}"]`);
const title = (lab) => lab.locator('input[name="title"]');
const body = (lab) => lab.locator('textarea[name="body"]');
const count = async (lab, kind) => Number(await lab.locator(`[data-count="${kind}"] strong`).textContent());
const files = (lab) =>
  lab.locator('input[type="file"]').evaluate((node) => [...node.files].map((file) => file.name));
const expectedFiles = ["回声峡谷.png", "暮色灯塔.png"];

async function openQueue(page) {
  await page.locator(".save-indicator.saved").waitFor();
  if (!(await page.locator('[data-plan="bilibili"]').isVisible())) await button(page, "发布队列").click();
  await page.locator('[data-plan="bilibili"]').waitFor();
  const advanced = button(page, "高级模拟");
  if (await advanced.getAttribute("aria-pressed") === "false") await advanced.click();
}

async function runBatch(page, plans) {
  for (const [id, route, scenario] of plans) {
    const row = page.locator(`[data-plan="${id}"]`);
    await row.getByLabel("执行方式 " + id, { exact: true }).selectOption(route);
    await row.getByLabel("模拟场景 " + id, { exact: true }).selectOption(scenario);
  }
  await button(page, "核对批次").click();
  const dialog = page.getByRole("dialog");
  const run = button(dialog, "确认并运行");
  assert.ok(await run.isDisabled());
  await dialog.getByRole("checkbox").check();
  assert.equal(await page.locator("[data-lab-job]").count(), 0, "授权前不应操作模拟页");
  await run.click();
  await dialog.waitFor({ state: "hidden" });
  // 等到全部任务停止执行后再查看表单，避免切换到其他任务时隐藏正在填写的模拟页。
  for (const [id, , scenario, state] of plans) {
    const row = job(page, id);
    await row.waitFor();
    await page
      .locator(
        `[data-job][data-target="${id}"]:not([data-state="queued"],[data-state="filling"],[data-state="submitting"])`,
      )
      .waitFor();
    assert.equal(await row.getAttribute("data-state"), state, scenario + " · " + (await row.innerText()));
  }
  assert.equal(await page.locator("[data-job]").count(), plans.length);
}

async function show(page, id) {
  const row = job(page, id);
  const key = await row.getAttribute("data-job");
  assert.ok(key);
  const lab = page.locator(`[data-lab-job="${key}"]`);
  const showForm = button(row, "查看表单");
  if (!(await lab.isVisible())) await showForm.click();
  await lab.locator("[data-rehearsal]").waitFor();
  assert.equal(await lab.locator("[data-lab-task]").getAttribute("data-lab-task"), key);
  return lab;
}

async function checkPublished(page, id, lab) {
  assert.equal(await count(lab, "click"), 1);
  assert.equal(await count(lab, "submit"), 1);
  assert.equal(await count(lab, "upload"), 1);
  assert.deepEqual(await files(lab), expectedFiles);
  assert.equal(await lab.locator('select[name="audience"]').inputValue(), "public");
  const receipt = await lab.locator("[data-lab-receipt]").getAttribute("data-lab-receipt");
  assert.match(receipt, /^lab-[a-f\d-]{36}$/);
  await button(job(page, id), "查看回执").click();
  const dialog = page.getByRole("dialog");
  assert.ok((await dialog.innerText()).includes(receipt), "队列回执与模拟页面不一致");
  await button(dialog, "关闭").click();
}

async function checkScenarios(page) {
  await page.goto(origin + "/#queue");
  await openQueue(page);
  const plans = [
    ["bilibili", "assist", "plain", "awaiting-confirmation"],
    ["heybox", "auto", "rich", "published"],
    ["x", "auto", "draft", "blocked"],
    ["reddit", "auto", "wrong-account", "blocked"],
    ["patreon", "auto", "upload-error", "blocked"],
    ["afdian", "auto", "duplicate", "blocked"],
    ["discord", "auto", "readonly", "blocked"],
  ];
  await runBatch(page, plans);
  const plain = await show(page, "bilibili");
  assert.match(await title(plain).inputValue(), /雾岛纪行 v1\.2\.0/);
  assert.match(await body(plain).inputValue(), /各位旅行者，欢迎回到雾岛！/);
  assert.match(await plain.locator('input[name="tags"]').inputValue(), /游戏更新/);
  assert.equal(await plain.locator('select[name="audience"]').inputValue(), "public");
  assert.deepEqual(await files(plain), expectedFiles);
  assert.ok((await count(plain, "input")) >= 4);
  assert.equal(await count(plain, "upload"), 1);
  assert.equal(await count(plain, "click"), 0);
  assert.equal(await count(plain, "submit"), 0);
  assert.equal(await plain.locator("[data-lab-receipt]").count(), 0);
  await plain.locator('form[data-editor="A"] button[type="submit"]').click();
  const manualId = await plain.locator("[data-lab-receipt]").getAttribute("data-lab-receipt");
  assert.match(manualId, /^lab-[a-f\d-]{36}$/);
  const assisted = job(page, "bilibili");
  await assisted.getByText(/已收到手动操作的模拟回执/).waitFor();
  assert.equal(await assisted.getAttribute("data-state"), "awaiting-confirmation");
  assert.equal(await button(assisted, "跳过").count(), 0);
  await button(assisted, "确认手动发布").click();
  await button(page.getByRole("dialog"), "确认已发布").click();
  await page.locator('[data-job][data-target="bilibili"][data-state="published"]').waitFor();
  await button(assisted, "查看回执").click();
  assert.ok((await page.getByRole("dialog").innerText()).includes(manualId));
  await button(page.getByRole("dialog"), "关闭").click();

  const rich = await show(page, "heybox");
  assert.match(await title(rich).inputValue(), /雾岛纪行/);
  const richText = rich.locator('[contenteditable="true"]');
  assert.match(await richText.textContent(), /旅行者[\s\S]*\n新增内容\n[\s\S]*回声峡谷/);
  assert.doesNotMatch(await richText.textContent(), /## /, "小黑盒平台稿会移除 Markdown 标题标记");
  assert.equal(await richText.locator("*").count(), 0, "富文本应通过纯文本节点填写");
  await checkPublished(page, "heybox", rich);
  if (process.env.POST_MUX_SHOTS) {
    await page.setViewportSize({ width: 1440, height: 1450 });
    await rich.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await rich.screenshot({ path: process.env.POST_MUX_SHOTS + "/m3-form.png", animations: "disabled" });
  }
  console.log("✓ 辅助填写保留待确认，富文本单次提交，文件顺序与回执可核对");

  for (const id of ["x", "reddit", "afdian", "discord"]) {
    const lab = await show(page, id);
    for (const event of ["click", "input", "upload", "autosave", "submit"]) {
      assert.equal(await count(lab, event), 0, id + " 不应触发 " + event);
    }
    assert.deepEqual(await files(lab), []);
    if (id === "x") {
      assert.equal(await title(lab).inputValue(), "North Shore · Night lighting");
      assert.match(await body(lab).inputValue(), /Adjusted the lights on the pier/);
      assert.equal(await lab.locator('select[name="audience"]').inputValue(), "members");
      assert.match(await lab.locator("[data-attachment]").innerText(), /pier-lights\.png/);
    } else {
      assert.equal(await title(lab).inputValue(), "");
      assert.equal(await body(lab).inputValue(), "");
    }
    if (id === "reddit") assert.match(await lab.locator("[data-lab-account]").innerText(), /其他账号/);
    if (id === "afdian") assert.equal(await lab.locator('select[name="category"]').count(), 2);
    if (id === "discord") assert.equal(await body(lab).isEditable(), false);
  }

  const failed = await show(page, "patreon");
  await failed.locator('[data-upload="failed"]').waitFor();
  assert.match(await body(failed).inputValue(), /Welcome back/);
  assert.equal(await count(failed, "upload"), 1);
  assert.equal(await count(failed, "submit"), 0);
  assert.equal(await count(failed, "click"), 0);
  assert.equal(await failed.locator("[data-lab-receipt]").count(), 0);
  console.log("✓ 旧稿、账号不符、重复和只读控件在填写前阻止，上传失败保留内容并停止提交");
}

async function checkMapped(page, change = false) {
  await page.goto(origin + "/");
  await page.locator(".save-indicator.saved").waitFor();
  await page.goto(origin + "/lab.html?scene=redesign&layout=duplicate&lang=zh");
  await button(page, "添加当前平台").click();
  await button(page, "分类详情").click();
  await button(page, "分类候选 2").click();
  await button(page, "保存映射").click();
  await page.locator('[data-revision="1"]').waitFor();
  await button(page, "用于平台稿").click();
  const dialog = page.getByRole("dialog", { name: "添加平台", exact: true });
  await dialog.getByLabel("平台名称").fill("模拟映射论坛");
  await dialog.getByLabel("标题模板").fill("[{{version}}] {{title}}");
  await button(dialog, "保存平台").click();
  await dialog.waitFor({ state: "hidden" });
  await page.locator('[data-mapping="1"]').first().waitFor();
  const id = await page.locator('button[data-target][data-active="true"]').getAttribute("data-target");
  assert.match(id, /^local\./);
  await openQueue(page);
  if (change) {
    await page.getByLabel("执行方式 " + id, { exact: true }).selectOption("auto");
    assert.equal(await page.getByLabel("模拟场景 " + id, { exact: true }).inputValue(), "mapped");
    await page.getByLabel("执行方式 bilibili", { exact: true }).selectOption("assist");
    await page.getByLabel("运行方式", { exact: true }).selectOption("hold");
    await button(page, "核对批次").click();
    const auth = page.getByRole("dialog");
    await auth.getByRole("checkbox").check();
    await button(auth, "确认并暂存").click();
    await job(page, id).waitFor();
    const other = await page.context().newPage();
    await other.goto(origin + "/lab.html?scene=redesign&layout=duplicate&lang=zh");
    await button(other, "添加当前平台").click();
    await other.locator('[data-revision="1"]').waitFor();
    await button(other, "分类详情").click();
    await button(other, "分类候选 1").click();
    await button(other, "保存映射").click();
    await other.locator('[data-revision="2"]').waitFor();
    await other.close();
    await page.locator(`[data-job][data-target="${id}"][data-state="blocked"]`).waitFor();
    assert.match(await job(page, id).innerText(), /映射版本/);
    assert.equal(await job(page, "bilibili").getAttribute("data-state"), "queued");
    await button(page, "继续运行").click();
    await page.locator('[data-job][data-target="bilibili"][data-state="awaiting-confirmation"]').waitFor();
    assert.equal(await page.locator("[data-lab-job]").count(), 1);
    console.log("✓ 在另一标签页更改校准版本，仅阻止关联的未发送任务");
    return;
  }
  await runBatch(page, [[id, "auto", "mapped", "published"]]);
  const lab = await show(page, id);
  assert.match(await title(lab).inputValue(), /^\[v1\.2\.0\] 雾岛纪行/);
  assert.deepEqual(
    await lab.locator('select[name="category"]').evaluateAll((nodes) => nodes.map((node) => node.value)),
    ["", "update"],
    "必须复用作者校准的第二个分类控件",
  );
  await checkPublished(page, id, lab);
  console.log("✓ M2 模拟页的第二个分类映射复用于新表单，动态 ID 不影响发布");
}

try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.POST_MUX_BROWSER
      ? { executablePath: process.env.POST_MUX_BROWSER }
      : { channel: "msedge" }),
  });
  for (const check of [checkScenarios, checkMapped, (page) => checkMapped(page, true)]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      serviceWorkers: "block",
    });
    try {
      context.setDefaultTimeout(12000);
      context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
      await context.route("**/*", (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (
          url.origin === origin &&
          request.method() === "GET" &&
          /^\/(?:index\.html|lab\.html|logo\.svg|material\.css|hints\.js|assets\/[\w.-]+\.(?:css|js|svg|png|jpeg))?$/.test(
            url.pathname,
          )
        )
          return route.continue();
        errors.push("非预期请求 " + request.method() + " " + url.origin + url.pathname);
        return route.abort();
      });
      await check(await context.newPage());
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
