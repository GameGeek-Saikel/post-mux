import assert from "node:assert/strict";

export async function checkLab(page, origin) {
  const scene = (id) => page.locator(`[data-scene="${id}"]`).click();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const field = (name, slot = "A") => page.locator(`[data-editor="${slot}"] [data-expected="${name}"]`);
  const counts = () =>
    page
      .locator("[data-count]")
      .evaluateAll((items) =>
        Object.fromEntries(
          items.map((item) => [item.dataset.count, Number(item.querySelector("strong").textContent)]),
        ),
      );
  const idle = { click: 0, input: 0, upload: 0, autosave: 0, submit: 0 };

  await page.goto(origin + "/lab.html");
  await page.locator('[data-scene="plain"][aria-pressed="true"]').waitFor();
  const tip = page.getByRole("tooltip");
  assert.doesNotMatch(await page.locator("main").innerText(), /不读取工作台草稿|只读扫描时|匹配 7 个/);
  await button("模拟范围").click();
  await tip.waitFor();
  assert.match(await tip.innerText(), /不上传文件或发送帖子/);
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });
  await button("普通表单").hover();
  await tip.waitFor();
  assert.match(await tip.innerText(), /匹配 7 个/);
  await page.keyboard.press("Escape");
  assert.deepEqual(await counts(), idle);
  const ordinaryTitle = await field("title").getAttribute("id");
  assert.deepEqual(
    await page
      .locator('[data-editor] [data-expected]:not([data-expected="ignore"])')
      .evaluateAll((nodes) => nodes.map((node) => node.dataset.expected).sort()),
    ["audience", "body", "category", "images", "submit", "tags", "title"],
  );
  assert.equal(await page.locator('.noise input[data-expected="ignore"]').count(), 4);
  await page.getByRole("switch", { name: "预期标注" }).click();
  await page
    .locator("code.expected")
    .filter({ hasText: /^title$/ })
    .waitFor();
  await button("English").click();
  await page.getByRole("textbox", { name: "Title", exact: true }).waitFor();
  await button("中文").click();
  await page.getByRole("textbox", { name: "标题", exact: true }).waitFor();
  assert.deepEqual(await counts(), idle);

  await field("title").click();
  await field("title").fill("仅用于本地验证");
  const autosaves = page.locator('[data-event="autosave"]');
  await autosaves.first().waitFor();
  await field("images").setInputFiles({
    name: "sample.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'),
  });
  await autosaves.nth(1).waitFor();
  await field("submit").click();
  await page.locator('[data-event="submit"]').waitFor();
  assert.deepEqual(await counts(), { click: 2, input: 1, upload: 1, autosave: 2, submit: 1 });
  assert.doesNotMatch(await page.locator(".log-panel").innerText(), /仅用于本地验证|sample\.svg/);
  await button("清空日志").click();
  assert.deepEqual(await counts(), idle);
  assert.equal(await field("title").inputValue(), "仅用于本地验证");

  await scene("rich");
  await page.locator('[contenteditable="true"]').waitFor();
  await field("body").click();
  await field("body").evaluate((editor) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "纯文本");
    clipboardData.setData("text/html", "<b>带格式的正文</b>");
    editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  assert.equal(await field("body").innerHTML(), "纯文本");

  await scene("delayed");
  await page.getByText("正在加载编辑器…").waitFor();
  await field("body").waitFor();
  assert.deepEqual(await counts(), idle);

  await scene("multiple");
  await field("title", "B").fill("第二篇");
  assert.equal(await field("title").inputValue(), "");
  assert.equal(await field("title", "B").inputValue(), "第二篇");

  await scene("draft");
  const draft = await field("body").inputValue();
  assert.ok(draft.trim());
  assert.equal(await field("audience").inputValue(), "members");
  await page.locator('[data-attachment="existing"]').waitFor();
  assert.deepEqual(await counts(), idle);
  await field("body").fill("改动");
  await button("重置场景").click();
  assert.equal(await field("body").inputValue(), draft);
  assert.deepEqual(await counts(), idle);

  await scene("redesign");
  const categories = page.locator('select[name="category"]');
  const variant = page.getByLabel("改版类型");
  await categories.nth(1).waitFor();
  assert.equal(await categories.count(), 2);
  assert.equal(await field("category").count(), 1);
  await variant.selectOption("removed");
  await categories.first().waitFor({ state: "detached" });
  await variant.selectOption("moved");
  await field("category").waitFor();
  assert.equal(await categories.count(), 1);
  assert.notEqual(await field("title").getAttribute("id"), ordinaryTitle);
  assert.deepEqual(await counts(), idle);
}
