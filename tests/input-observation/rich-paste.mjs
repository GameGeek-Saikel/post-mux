// 只测试本地富文本控件的格式处理。内存中的 ClipboardEvent 不经过系统剪贴板。
import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { startServer } from "../../scripts/serve.mjs";

const cases = [
  { name: "mixed", text: "纯文本", html: "<b>其他内容</b>" },
  { name: "lines", text: "第一行\n第二行🌿" },
  { name: "selection", text: "替换", draft: "前旧后" },
  { name: "html", html: "<i>仅 HTML</i>", draft: "前旧后" },
  { name: "image", image: true, draft: "前旧后" },
];
const server = startServer(0);
let browser;
try {
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--disable-background-networking", "--no-proxy-server"],
  });
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(origin + "/") && r.request().method() === "GET"
      ? r.continue()
      : r.abort(),
  );
  page.setDefaultTimeout(5000);
  for (const spec of cases) {
    await page.goto(origin + "/lab.html?scene=rich");
    const body = page.locator('[data-editor="A"] [data-expected="body"][contenteditable=true]');
    const result = await body.evaluate(async (el, { text, html, image, draft }) => {
      const data = new DataTransfer();
      if (text) data.setData("text/plain", text);
      if (html) data.setData("text/html", html);
      if (image) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        data.items.add(new File([png], "test.png", { type: "image/png" }));
      }
      el.focus();
      if (draft) {
        el.textContent = draft;
        document.getSelection().setBaseAndExtent(el.firstChild, 1, el.firstChild, 2);
      }
      const edits = [];
      el.addEventListener("input", (e) => edits.push(e.inputType));
      const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      return { cancelled: event.defaultPrevented, files: event.clipboardData.files.length, edits };
    }, spec);
    assert.equal(result.cancelled, true, spec.name);
    assert.equal(result.files, spec.image ? 1 : 0, spec.name);
    // 观察窗口覆盖模拟页的 700 毫秒防抖，包括预期没有保存的情形。
    await page.waitForTimeout(900);
    const expected = spec.draft ? (spec.text ? spec.draft.replace("旧", spec.text) : spec.draft) : spec.text;
    assert.equal(await body.innerText(), expected, spec.name);
    assert.equal(await body.locator("b,i,img,a").count(), 0, spec.name);
    const counts = await page
      .locator("[data-count]")
      .evaluateAll((nodes) =>
        Object.fromEntries(
          nodes.map((n) => [n.dataset.count, Number(n.querySelector("strong").textContent)]),
        ),
      );
    const changes = spec.text ? 1 : 0;
    console.log(spec.name, result.edits, counts);
    if (spec.text) assert.ok(result.edits.length > 0, spec.name);
    else assert.deepEqual(result.edits, [], spec.name);
    assert.deepEqual(
      counts,
      { click: 0, input: result.edits.length, upload: 0, autosave: changes, submit: 0 },
      spec.name,
    );
    if (spec.text) {
      const restored = await body.evaluate((el) => {
        el.focus();
        const undo = document.execCommand("undo");
        const initial = el.innerText;
        const redo = document.execCommand("redo");
        return { undo, initial, redo, final: el.innerText };
      });
      assert.deepEqual(
        restored,
        { undo: true, initial: spec.draft ?? "", redo: true, final: expected },
        spec.name,
      );
    }
  }
} finally {
  server.close();
  await browser?.close();
}
