import assert from "node:assert/strict";
import { buffer } from "node:stream/consumers";

export async function checkWorkbench(page, origin) {
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const body = field("正文");
  const version = (name) => page.locator(".versions").getByText(name, { exact: true }).click();
  const images = () => page.locator(".asset img").evaluateAll((nodes) => nodes.map((img) => img.alt));
  const saved = () => page.locator(".save-indicator.saved").waitFor();
  async function reopen() {
    await saved();
    await page.reload();
    await saved();
  }
  async function download(button, ext) {
    const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
    assert.ok(file.suggestedFilename().endsWith("." + ext));
    return {
      name: file.suggestedFilename(),
      mimeType: ext === "json" ? "application/json" : "text/markdown",
      buffer: await buffer(await file.createReadStream()),
    };
  }
  async function restore(file) {
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), click("导入文件")]);
    await picker.setFiles(file);
    await click("确认替换");
    await saved();
  }

  await page.goto(origin + "/");
  await saved();
  const initial = await body.inputValue();
  const names = await images();
  assert.equal(names.length, 2);
  await click("上移 " + names[1]);
  const reordered = [names[1], names[0]];
  assert.deepEqual(await images(), reordered);
  await click("English");
  assert.notEqual(await body.inputValue(), initial);
  assert.deepEqual(await images(), reordered);
  await click("受限");
  assert.equal(await body.inputValue(), "");
  assert.deepEqual(await images(), []);
  await body.fill("Members only");
  await reopen();
  assert.equal(await body.inputValue(), "Members only");
  await click("公开");
  await click("中文");
  assert.equal(await body.inputValue(), initial);
  assert.deepEqual(await images(), reordered);

  await click("新建项目");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("项目名称").fill("回归测试");
  await dialog.getByLabel("初始版本").fill("v1");
  await click("创建");
  await body.fill("第一版");
  await click("新建更新");
  await dialog.getByLabel("版本号").fill("v2");
  await click("创建");
  assert.equal(await body.inputValue(), "");
  const draft = "## 第二版\n\n保留 **Markdown** 格式。";
  await field("标题").fill("新版本");
  await field("摘要").fill("更新摘要");
  await body.fill(draft);
  await click("English");
  assert.equal(await body.inputValue(), "");
  await click("中文");
  await version("v1");
  assert.equal(await body.inputValue(), "第一版");
  await click("雾岛纪行");
  await version("v1.1.0");
  assert.notEqual(await body.inputValue(), initial);
  await version("v1.2.0");
  assert.equal(await body.inputValue(), initial);
  await click("回归测试");
  await version("v2");
  await reopen();
  assert.equal(await body.inputValue(), draft);
  await click("English");
  assert.equal(await body.inputValue(), "");
  await click("中文");

  await click("导出");
  const md = await download(page.getByRole("button", { name: /当前稿件.*Markdown/ }), "md");
  assert.ok(md.buffer.toString().endsWith(draft));
  assert.doesNotMatch(md.buffer.toString(), /Members only|data:image|第一版/);
  await field("标题").fill("临时标题");
  await field("摘要").fill("");
  await body.fill("临时正文");
  await restore(md);
  assert.equal(await field("标题").inputValue(), "新版本");
  assert.equal(await field("摘要").inputValue(), "更新摘要");
  assert.equal(await body.inputValue(), draft);

  await click("导出");
  const json = await download(page.getByRole("button", { name: /工作区备份.*JSON/ }), "json");
  const backup = JSON.parse(json.buffer.toString());
  assert.deepEqual(
    backup.projects.map((p) => p.releases.length),
    [2, 2],
  );
  assert.match(json.buffer.toString(), /Members only/);
  await body.fill("不在备份内");
  await click("雾岛纪行");
  await click("下移 " + reordered[0]);
  await restore(json);
  await reopen();
  assert.equal(await body.inputValue(), draft);
  await click("雾岛纪行");
  assert.deepEqual(await images(), reordered);
  await click("受限");
  await click("English");
  assert.equal(await body.inputValue(), "Members only");
  await saved();

  const reset = await page.evaluateHandle(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("测试配额不足", "QuotaExceededError");
    };
    return () => {
      IDBObjectStore.prototype.put = put;
    };
  });
  const pending = "保存失败时仍需保留的稿件";
  try {
    await body.fill(pending);
    await page.locator(".save-indicator.error").waitFor();
    assert.equal(await body.inputValue(), pending);
    const emergency = await download(page.getByRole("button", { name: "导出备份" }), "json");
    const ws = JSON.parse(emergency.buffer.toString());
    const project = ws.projects.find((p) => p.id === ws.projectId);
    const release = project.releases.find((r) => r.id === ws.releaseId);
    assert.equal(release.editions.restricted.drafts.en.body, pending);
  } finally {
    await reset.evaluate((restorePut) => restorePut());
    await reset.dispose();
  }
  await click("重试保存");
  await reopen();
  assert.equal(await body.inputValue(), pending);
}
