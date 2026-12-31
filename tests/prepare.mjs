import assert from "node:assert/strict";
import { buffer } from "node:stream/consumers";

// 用两个独立标签页复现手动搬运字段。工作台与模拟页之间没有产品级的数据通道。
export async function checkPreparation(page, lab, origin) {
  await page.goto(origin + "/");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = (name) => page.getByRole("textbox", { name, exact: true });
  const saved = () => page.locator(".save-indicator.saved").waitFor();
  await saved();
  const images = [];
  for (const name of ["回声峡谷.png", "暮色灯塔.png"]) {
    await button("预览 " + name).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("下载原图").click()]);
    const bytes = await buffer(await download.createReadStream());
    assert.equal(bytes.toString("ascii", 1, 4), "PNG");
    images.push({ name, buffer: bytes, mimeType: "image/png" });
    await button("关闭").click();
  }
  assert.notDeepEqual(images[0].buffer, images[1].buffer);
  for (const locale of ["zh", "en"]) {
    await button(locale === "zh" ? "中文" : "English").click();
    const title = await input("标题").inputValue();
    const body = await input("正文").inputValue();
    const tags = await page.locator(".tags>span").allTextContents();
    await button("预览").click();
    assert.equal(await page.locator(".preview h2").count(), 2);
    await button("编辑").click();
    await lab.goto(origin + "/lab.html?scene=plain&lang=" + locale);
    const field = (name) => lab.locator('[data-editor="A"] [data-expected="' + name + '"]');
    assert.equal(await field("title").inputValue(), "");
    await field("title").fill(title);
    await field("body").fill(body);
    await field("tags").fill(tags.join(","));
    await field("category").selectOption("update");
    await field("audience").selectOption("public");
    await field("images").setInputFiles(images);
    assert.equal(await field("body").inputValue(), body);
    assert.deepEqual(
      await field("images").evaluate((el) => Array.from(el.files, (f) => f.name)),
      images.map((i) => i.name),
    );
    await field("submit").click();
    await lab.getByText("已模拟提交，未向任何平台发送。").waitFor();
  }
  await button("中文").click();
  await button("受限").click();
  await page.getByLabel("选择素材", { exact: true }).setInputFiles(images);
  await page.locator(".asset img").nth(1).waitFor();
  await saved();
  await page.reload();
  await saved();
  assert.equal(await page.locator(".asset img").count(), 2);
  for (const image of images) await button("移除 " + image.name).click();
  await button("公开").click();
  await saved();
  assert.equal(await page.locator(".asset img").count(), 2);
}
