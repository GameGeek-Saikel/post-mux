import { chromium } from "playwright-core";
import { once } from "node:events";
import assert from "node:assert/strict";
import { startServer } from "../scripts/serve.mjs";

const server = startServer(0);
await once(server, "listening");
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
  page.setDefaultTimeout(4500);
  const button = name => page.getByRole("button", { name, exact: true });
  const click = name => button(name).click();
  const reload = async () => {
    await page.locator(".save-indicator.saved").waitFor();
    await page.reload();
    await page.locator(".save-indicator.saved").waitFor();
  };
  const shot = async name => {
    if (process.env.POST_MUX_SHOTS) await page.screenshot({ path: process.env.POST_MUX_SHOTS + "/" + name + ".png" });
  };
  await page.goto("http://127.0.0.1:" + server.address().port + "/");
  await button("管理版本 v1.2.0").hover();
  const row = page.locator(".versions .tree-row:has([aria-current])");
  await page.waitForTimeout(180);
  assert.ok(await row.evaluate(el => {
    const [name, more] = el.querySelectorAll("button");
    return getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)" &&
      getComputedStyle(more).backgroundColor === "rgba(0, 0, 0, 0)" &&
      name.getBoundingClientRect().right === more.getBoundingClientRect().left;
  }));
  if (process.env.POST_MUX_SHOTS) await page.locator(".project").first().screenshot({
    path: process.env.POST_MUX_SHOTS + "/project-row.png",
  });
  await click("管理版本 v1.1.0");
  await click("关闭");
  assert.equal(await row.locator("[aria-current]").innerText(), "v1.2.0");
  await click("管理版本 v1.2.0");
  await shot("version-menu");
  await click("存档版本");
  await reload();
  await click("存档管理");
  await click("恢复 雾岛纪行 / v1.2.0");
  await click("管理项目 雾岛纪行");
  await click("存档项目");
  await reload();
  await shot("empty-project");
  await click("写临时文章");
  await page.getByLabel("正文", { exact: true }).fill("临时正文");
  await click("平台稿");
  await click("添加平台预设");
  await click("小黑盒");
  await click("添加 1 个平台");
  await click("发布队列");
  await page.locator(".q-board").waitFor();
  await reload();
  await click("草稿工作台");
  await shot("temporary");
  await click("转为项目");
  await page.locator("dialog [name=name]").fill("新项目");
  await page.getByRole("dialog").getByRole("button", { name: "转为项目" }).click();
  await reload();
  assert.equal(await page.getByLabel("正文", { exact: true }).inputValue(), "临时正文");
  await click("平台稿");
  assert.equal(await page.locator("[data-target]").count(), 1);
  await click("管理版本 v1.0.0");
  await click("删除版本");
  await click("取消");
  await click("管理版本 v1.0.0");
  await click("删除版本");
  await click("确认删除");
  await reload();
  await click("新建版本");
  await page.locator("dialog [name=version]").fill("v2");
  await click("创建");
  await click("管理项目 新项目");
  await click("删除项目");
  await click("确认删除");
  await click("临时文章");
  await click("管理临时文章");
  await click("丢弃临时文章");
  await click("确认删除");
  await reload();
  await page.setViewportSize({ width: 320, height: 740 });
  await click("打开导航");
  await click("存档管理");
  await click("恢复 雾岛纪行");
  await click("打开导航");
  await click("管理项目 雾岛纪行");
  await click("删除项目");
  await click("确认删除");
  await reload();
  await button("写临时文章").waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await click("导出");
  const [backup] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: /工作区备份 · JSON/ }).click(),
  ]);
  assert.match(backup.suggestedFilename(), /json$/);
  await page.locator('input[aria-label="选择导入文件"]').setInputFiles({
    name: "demo.md", mimeType: "text/markdown", buffer: Buffer.from("# 标题\n\n导入到临时文章"),
  });
  await click("创建临时文章");
  await reload();
  assert.equal(await page.getByLabel("正文", { exact: true }).inputValue(), "导入到临时文章");
  assert.deepEqual(errors, []);
  console.log("✓ 项目与版本存档恢复、删除确认、零项目、临时文章、队列与转为项目");
} finally {
  await browser.close();
  server.close();
}
