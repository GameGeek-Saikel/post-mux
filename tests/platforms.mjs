import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { buffer } from "node:stream/consumers";
import { chromium } from "playwright-core";
import catalog from "../packages/platforms/catalog.json" with { type: "json" };
import { startServer } from "../scripts/serve.mjs";

const example = JSON.parse(
  await readFile(new URL("../examples/custom-platform.json", import.meta.url), "utf8"),
);
const builtins = catalog.map(({ id }) => id);
const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const errors = [];
let browser;

async function checkPlatforms(page) {
  const context = page.context();
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  const saved = () => page.locator(".save-indicator.saved").waitFor();
  const targets = page.locator("button[data-target]");
  const active = page.locator('button[data-target][data-active="true"]');
  const dialog = page.getByRole("dialog");
  const add = page.getByRole("dialog", { name: "添加平台", exact: true });
  const select = async (id) => {
    await page.locator(`button[data-target="${id}"]`).click();
    assert.equal(await active.getAttribute("data-target"), id);
  };
  const state = async (expected) => assert.equal(await active.getAttribute("data-state"), expected);
  async function openDrafts() {
    await saved();
    await click("平台稿");
    await targets.first().waitFor();
  }
  async function importProfile(config) {
    await field("选择平台配置").setInputFiles({
      name: "test-platform.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(config)),
    });
  }

  await page.goto(origin + "/");
  await openDrafts();
  const ids = await targets.evaluateAll((rows) => rows.map((row) => row.dataset.target));
  assert.deepEqual(ids.sort(), [...builtins].sort());
  for (const id of builtins) {
    await select(id);
    await state("pending");
    const name = ["x", "qq-group", "discord"].includes(id) ? "平台消息" : "平台正文";
    assert.ok((await field(name).evaluate(el=>el.isContentEditable?el.innerText:el.value)).trim(), id + " 缺少平台稿");
  }
  await select("bilibili");
  if (process.env.POST_MUX_SHOTS) {
    await saved();
    await page.mouse.move(0, 0);
    await page.screenshot({ path: process.env.POST_MUX_SHOTS + "/m23.png", animations: "disabled" });
  }

  const headline = "仅用于哔哩哔哩的标题";
  const firstBody = await field("平台正文").inputValue();
  const link = "https://forum.example.invalid/posts/101";
  for (const key of ["标签"]) {
    const input = field("平台" + key);
    const inherited = await input.inputValue();
    await input.fill("仅此处修改" + key);
    await click("恢复" + key + "继承");
    assert.equal(await input.inputValue(), inherited);
  }
  await field("平台标题").fill(headline);
  await click("复制正文");
  await page.waitForFunction(() => window.testClipboard?.length > 0);
  assert.equal(await page.evaluate(() => window.testClipboard), firstBody);
  await state("pending");
  await click("标记已发布");
  await dialog.getByLabel("帖子链接").fill(link);
  await click("确认已发布");
  await dialog.waitFor({ state: "hidden" });
  await state("published");
  await select("bilibili-article");
  await state("pending");
  assert.notEqual(await field("平台标题").inputValue(), headline);
  const articleTitle = "只用于专栏的标题";
  await field("平台标题").fill(articleTitle);
  await click("草稿工作台");
  const changedTitle = "修改后的母稿标题";
  const changedBody = "第二次修订的正文，不应进入第一次的历史记录。";
  await field("标题").fill(changedTitle);
  await field("正文").fill(changedBody);
  await openDrafts();
  await select("bilibili");
  assert.equal(await field("平台标题").inputValue(), headline);
  assert.ok((await field("平台正文").inputValue()).includes(changedBody));
  await select("heybox");
  await click("跳过");
  await state("skipped");
  await saved();
  await page.reload();
  await openDrafts();
  await select("heybox");
  await state("skipped");
  await select("bilibili-article");
  await state("pending");
  assert.equal(await field("平台标题").inputValue(), articleTitle);
  assert.ok((await field("平台正文").innerText()).includes(changedBody));
  await select("bilibili");
  assert.equal(await field("平台标题").inputValue(), headline);
  await click("历史记录");
  const history = await dialog.textContent();
  assert.ok(history.includes(headline) && history.includes(firstBody.split("\n")[0]));
  assert.ok(!history.includes(changedBody));
  assert.ok(history.includes(link) || (await dialog.locator(`a[href="${link}"]`).count()) > 0);
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await click("恢复标题继承");
  assert.equal(await field("平台标题").inputValue(), changedTitle);
  await saved();
  console.log("✓ 九个内置目标、动态和专栏独立编辑、手动状态、母稿继承、发布快照与刷新恢复");

  await page.goto(origin + "/lab.html?scene=redesign");
  await click("添加当前平台");
  await click("分类详情");
  await click("分类候选 1");
  await click("保存映射");
  await page.locator('[data-revision="1"]').waitFor();
  await click("用于平台稿");
  await add.getByLabel("平台名称").fill("本地模拟论坛");
  await add.getByLabel("标题模板").fill("[{{version}}] {{title}}");
  if (process.env.POST_MUX_SHOTS)
    await page.screenshot({ path: process.env.POST_MUX_SHOTS + "/m23-config.png" });
  await click("保存平台");
  await add.waitFor({ state: "hidden" });
  await saved();
  assert.equal(await targets.count(), builtins.length + 1);
  const forum = await active.getAttribute("data-target");
  assert.ok(forum && !builtins.includes(forum));
  await state("pending");
  await page.locator('[data-mapping="1"]').first().waitFor();
  assert.equal(await field("平台标题").inputValue(), "[v1.2.0] " + changedTitle);
  assert.equal(await page.locator(".pm-bound").count(), 3);
  const [file] = await Promise.all([page.waitForEvent("download"), click("导出配置")]);
  const exported = JSON.parse((await buffer(await file.createReadStream())).toString());
  assert.equal(exported.name, "本地模拟论坛");
  const allowed = ["schemaVersion", "id", "name", "locale", "contentType", "editorUrl", "templates"];
  for (const key of Object.keys(exported)) assert.ok(allowed.includes(key), "不应导出 " + key);
  for (const key of Object.keys(exported.templates ?? {})) assert.ok(["title", "body"].includes(key));
  assert.doesNotMatch(JSON.stringify(exported), /fields:v1:/);
  assert.ok(!JSON.stringify(exported).includes(changedBody));

  // 只打开模拟站。无论本页跳转还是新标签页，返回后都不能凭打开行为认定已发布。
  const isLab = (url) => url.origin === origin && url.pathname === "/lab.html";
  const [lab] = await Promise.all([
    Promise.race([context.waitForEvent("page"), page.waitForURL(isLab).then(() => page)]),
    click("打开目标"),
  ]);
  await lab.waitForURL(isLab);
  assert.equal(new URL(lab.url()).searchParams.get("scene"), "redesign");
  if (lab === page) {
    await page.goBack();
    await openDrafts();
  } else {
    await lab.close();
  }
  await select(forum);
  await state("pending");
  await saved();
  console.log("✓ 模拟论坛校准、新增自定义目标、配置导出与打开后手动确认");

  await click("打开目标");
  await page.waitForURL(isLab);
  await click("添加当前平台");
  await page.locator('[data-revision="1"]').waitFor();
  await click("分类详情");
  await click("分类候选 2");
  await click("保存映射");
  await page.locator('[data-revision="2"]').waitFor();
  await click("用于平台稿");
  await click("关联映射");
  await page.locator('[data-mapping="2"]').waitFor();
  await saved();
  assert.equal(await targets.count(), builtins.length + 1);
  assert.equal(await field("平台标题").inputValue(), "[v1.2.0] " + changedTitle);
  await importProfile(exported);
  await add.getByText(/另存为新平台/).waitFor();
  await click("取消");
  assert.equal(await targets.count(), builtins.length + 1);
  console.log("✓ 再次校准更新原平台的映射，导入同 ID 配置不覆盖原稿");

  for (const forbidden of [{ grant: "send" }, { script: "unsupported" }]) {
    await importProfile({ ...example, ...forbidden });
    await page
      .locator('[role="alert"], .toast, [role="status"]:not(.save-indicator)')
      .filter({ hasText: /拒绝|未知|不支持|不允许|非法|格式|失败|字段|错误|禁止|权限|无效/ })
      .first()
      .waitFor();
    assert.equal(await add.count(), 0);
    assert.equal(await targets.count(), builtins.length + 1);
    await saved();
    await page.reload();
    await openDrafts();
    assert.equal(await targets.count(), builtins.length + 1);
  }
  await importProfile(example);
  assert.equal(await add.getByLabel("平台名称").inputValue(), example.name);
  await add.getByLabel("平台名称").fill("从配置导入的论坛");
  await click("保存平台");
  await add.waitFor({ state: "hidden" });
  await saved();
  assert.equal(await targets.count(), builtins.length + 2);
  await state("pending");
  console.log("✓ 拒绝越权字段和脚本，合法示例可核对并保存");
  await field("发布链接").fill("https://forum.example.invalid/releases/1");
  await click("账号与目的地");
  await field("账号别名").fill("游戏组");
  await field("目的地").fill("开发日志");
  await click("保存目标");
  await click("新增目的地");
  await field("目的地").fill("公告");
  await click("保存目标");
  assert.equal(await targets.count(), builtins.length + 3);
  await field("目标受众").selectOption("restricted");
  await field("平台正文").fill("仅供内部测试");
  await field("发布链接").fill("https://forum.example.invalid/limited");
  await field("目标受众").selectOption("public");
  assert.equal(await field("发布链接").inputValue(), "");
  assert.ok(!(await field("平台正文").inputValue()).includes("仅供内部测试"));
  await click("编辑平台");
  await dialog.getByLabel("平台名称").fill("改名论坛");
  await click("保存平台");
  await click("归档平台");
  await click("确认归档");
  assert.equal(await targets.count(), builtins.length + 1);
  await click("已归档平台");
  await dialog.getByRole("button", { name: /改名论坛/ }).click();
  assert.equal(await targets.count(), builtins.length + 3);
  assert.equal(await field("发布链接").inputValue(), "https://forum.example.invalid/releases/1");
  await saved();
  await page.setViewportSize({ width: 390, height: 844 });
  await select("x");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (process.env.POST_MUX_SHOTS)
    await page.screenshot({ path: process.env.POST_MUX_SHOTS + "/m23-phone.png" });
  console.log("✓ 多目的地、受限链接隔离、改名归档恢复及窄屏布局");

  await page.setViewportSize({ width: 1440, height: 960 });
  async function newProject(name) {
    await click("新建项目");
    await dialog.locator("input[name=name]").fill(name);
    await click("创建");
    await page.getByRole("button", { name: "添加平台预设", exact: true }).waitFor();
    assert.equal(await targets.count(), 0);
  }
  await newProject("新平台列表");
  await click("发布队列");
  await click("前往平台稿");
  await click("添加平台预设");
  await click("小黑盒");
  await click("Reddit");
  await field("组合名称").fill("游戏更新");
  await click("保存组合");
  await click("添加 2 个平台");
  await click("新建更新");
  await dialog.locator("input[name=version]").fill("v2");
  await click("创建");
  await saved();
  await page.reload();
  await targets.first().waitFor();
  assert.equal(await targets.count(), 2);
  await newProject("复用平台组合");
  await click("游戏更新 · 2");
  assert.equal(await targets.count(), 2);
  await click("添加平台");
  await click("全选");
  await click("取消全选");
  await click("应用更改");
  assert.equal(await targets.count(), 0);
  console.log("✓ 新项目为空，队列空状态、跨更新继承、跨项目复用及清空平台列表");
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
  context.setDefaultTimeout(7500);
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
  await context.route("**/*", (route) => {
    const request = route.request();
    if (new URL(request.url()).origin === origin && request.method() === "GET") return route.continue();
    errors.push("阻止非本地读取请求 " + request.method() + " " + new URL(request.url()).origin);
    return route.abort();
  });
  // 验证页面提供给剪贴板的文本，保留用户系统剪贴板。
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
  await checkPlatforms(await context.newPage());
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
