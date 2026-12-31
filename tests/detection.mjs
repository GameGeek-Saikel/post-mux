import assert from "node:assert/strict";

const names = {
  title: "标题",
  body: "正文",
  tags: "标签",
  images: "图片",
  category: "分类",
  audience: "可见范围",
  submit: "发布",
};

export async function checkScanning(page, origin) {
  const open = (scene, lang = "zh") => page.goto(`${origin}/lab.html?scene=${scene}&lang=${lang}`);
  const press = (name) => page.getByRole("button", { name, exact: true }).click();
  const scan = () => press("添加当前平台");

  async function expectMatches() {
    await page.locator('[data-match="title"][data-status="matched"]').waitFor();
    const statuses = await page
      .locator("[data-match]")
      .evaluateAll((items) =>
        Object.fromEntries(items.map(({ dataset }) => [dataset.match, dataset.status])),
      );
    assert.deepEqual(statuses, {
      title: "matched",
      body: "matched",
      tags: "matched",
      images: "matched",
      category: "matched",
      audience: "guarded",
      submit: "guarded",
    });
  }

  async function locate(field, target) {
    await press("定位" + names[field]);
    const marker = page.locator(".marker");
    await marker.waitFor();
    const [a, b] = await Promise.all([marker.boundingBox(), target.boundingBox()]);
    assert.ok(a && b, field + " 缺少高亮框或目标");
    const edges = ({ x, y, width, height }) => [x, y, x + width, y + height];
    const expected = edges(b);
    edges(a).forEach((edge, i) => {
      assert.ok(Math.abs(edge - expected[i]) <= 3.5, field + " 高亮位置偏离目标");
    });
  }

  for (const lang of ["zh", "en"]) {
    await open("plain", lang);
    const form = page.getByRole("form", { name: lang === "en" ? "Create a post" : "发布新帖" });
    await form.waitFor();
    // 移除实验页标注后，使用 HTML 字段名验证实际定位。
    await page.evaluate(() => {
      for (const node of document.querySelectorAll("[data-expected], [data-editor]")) {
        node.removeAttribute("data-expected");
        node.removeAttribute("data-editor");
      }
      document.querySelectorAll("code.expected").forEach((item) => item.remove());
    });
    await scan();
    await expectMatches();
    for (const field of Object.keys(names)) {
      await locate(field, form.locator(field === "submit" ? 'button[type="submit"]' : `[name="${field}"]`));
    }
  }

  await open("rich");
  await scan();
  await expectMatches();
  await locate("body", page.locator('[contenteditable="true"][aria-label="正文"]'));

  await open("delayed");
  await page.getByText("正在加载编辑器…").waitFor();
  assert.equal(await page.locator('textarea[name="body"]').count(), 0);
  await scan();
  await expectMatches();

  await open("multiple");
  await scan();
  await page.locator('[data-group="0"]').waitFor();
  const second = page.locator('[data-group="1"]');
  await second.click();
  await expectMatches();
  await locate("body", page.getByRole("form", { name: "发布新帖 · B" }).locator('textarea[name="body"]'));
  await press("正文详情");
  await press("正文候选 1");
  await press("保存映射");
  await page.locator('[data-revision="1"]').waitFor();
  await page.evaluate(() => {
    const group = document.querySelector("form[data-editor=B]");
    group.parentElement.prepend(group);
  });
  await press("重新扫描");
  await page.locator('[data-group="0"]').click();
  await page.locator('[data-match="body"][data-source="manual"]').waitFor();
  await locate("body", page.getByRole("form", { name: "发布新帖 · B" }).locator('textarea[name="body"]'));
  await page.locator('[data-group="1"]').click();
  await page.locator('[data-match="body"][data-source="auto"]').waitFor();
  assert.equal(await page.locator("[data-revision]").count(), 0);

  await open("draft");
  const body = page.locator('textarea[name="body"]');
  await body.evaluate((node) => {
    node.focus();
    node.setSelectionRange(1, 6);
  });
  const snapshot = () =>
    body.evaluate((node) => ({
      active: document.activeElement === node,
      selection: [node.selectionStart, node.selectionEnd],
      fields: Array.from(node.form.elements, (field) => [field.name, field.value]),
      attachment: node.form.querySelector("[data-attachment]")?.textContent,
      events: Object.fromEntries(
        Array.from(document.querySelectorAll("[data-count]"), (item) => [
          item.dataset.count,
          Number(item.querySelector("strong").textContent),
        ]),
      ),
    }));
  const before = await snapshot();
  assert.ok(before.active && before.attachment && (await body.inputValue()).length > 6);
  assert.deepEqual(before.selection, [1, 6]);
  assert.deepEqual(before.events, { click: 0, input: 0, upload: 0, autosave: 0, submit: 0 });
  await scan();
  await expectMatches();
  assert.deepEqual(await snapshot(), before, "扫描改变了旧稿页面");
  await locate("title", page.locator('input[name="title"]'));
  assert.deepEqual(await snapshot(), before, "定位改变了旧稿页面");
  await press("校准正文");
  await page.locator('[data-pick="body"]').waitFor();
  await page.keyboard.press("Backspace");
  await page.keyboard.type("not part of this draft");
  assert.deepEqual(await snapshot(), before, "开始校准时改变了旧稿页面");
  const box = await body.boundingBox();
  assert.ok(box);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator('[data-match="body"][data-source="manual"]').waitFor();
  assert.deepEqual(await snapshot(), before, "校准改变了旧稿页面");
  await press("保存映射");
  await page.locator('[data-revision="1"]').waitFor();
  assert.deepEqual(await snapshot(), before, "保存映射改变了旧稿页面");
  const stored = await page.evaluate(async () => {
    const result = await new Promise((resolve, reject) => {
      const open = indexedDB.open("post-mux-field-maps");
      open.onsuccess = () => {
        const db = open.result;
        const read = db.transaction("profiles").objectStore("profiles").getAll();
        read.onsuccess = () => {
          resolve(read.result);
          db.close();
        };
        read.onerror = () => reject(read.error);
      };
      open.onerror = () => reject(open.error);
    });
    return JSON.stringify(result);
  });
  assert.doesNotMatch(
    stored,
    /pier-lights|北岸观测站|码头灯光|下一步检查|雨天|lighting|data:image|lab\.html/,
  );
}
