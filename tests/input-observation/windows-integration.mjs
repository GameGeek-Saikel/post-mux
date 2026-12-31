// 显式运行。仅在隔离 Edge 的随机回环文档中测试，会用样例替换系统剪贴板。
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fixture } from "./windows-fields.mjs";
import { prepareFill } from "../../scripts/windows-fill/policy.mjs";
import { builtins } from "../../packages/platforms/src/render.ts";

const helper = fileURLToPath(new URL("./windows-fields.ps1", import.meta.url));
const pages = new Map();
const server = createServer((req, res) => {
  const html = pages.get(req.url);
  res
    .writeHead(html ? 200 : 404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
    .end(html);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    channel: "msedge",
    headless: false,
    args: [
      "--force-renderer-accessibility",
      "--disable-background-networking",
      "--no-proxy-server",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    ],
  });
  const session = await browser.newBrowserCDPSession();
  const pid = (await session.send("SystemInfo.getProcessInfo")).processInfo.find(
    (p) => p.type === "browser",
  ).id;
  await session.detach();
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", (r) =>
    pages.has(new URL(r.request().url()).pathname) &&
    r
      .request()
      .url()
      .startsWith(origin + "/")
      ? r.continue()
      : r.abort(),
  );
  for (const platform of ["patreon", "afdian", "bilibili", "bilibili-article", "heybox", "x", "reddit", "discord"]) {
    if (process.argv[2] && !process.argv.slice(2).includes(platform)) continue;
    const rich = ["patreon", "afdian", "bilibili-article", "reddit"].includes(platform);
    const job = prepareFill({
      platform,
      url:
        platform === "discord"
          ? "https://discord.com/channels/12345678901234567/23456789012345678"
          : builtins.find((x) => x.id === platform).editorUrl,
      title: ["x", "discord"].includes(platform) ? "" : "本地测试标题",
      summary: platform === "patreon" ? "测试导语" : "",
      body: rich
        ? "## 试玩\n\n钥匙在**船舵**旁边。\n\n- 观察\n- 记录\n\n[链接](https://example.org/) 🎮"
        : platform === "heybox"
          ? "本机模拟短文 🎮\n\n1. 按 E\n2. 记录\n\n试玩 https://example.org/"
          : "本机模拟短文 🎮",
      format: rich ? "rich" : platform === "discord" ? "markdown" : "plain",
      confirmed: true,
    });
    const scenarios = ["draft", "duplicate", "blank"];
    if (platform === "discord" || platform === "patreon") scenarios.push("attachment");
    for (const scenario of scenarios) {
      try {
        const key = randomUUID();
        const url = origin + "/" + key;
        pages.set(
          "/" + key,
          fixture(platform, scenario)
            .replace("<title></title>", "<title>post-mux · 本地填写测试 " + key + "</title>")
            .replace(
              "<main>",
              "<main><h2>post-mux · 本地填写测试</h2><p>请让本窗口保持在前台，测试结束后会自动关闭。" +
                platform +
                " · " +
                scenario +
                "</p>",
            ),
        );
        await page.goto(url);
        await page.bringToFront();
        await page.waitForTimeout(350);
        const result = execFileSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-File",
            helper,
            "-BrowserProcess",
            String(pid),
            "-Url",
            url,
          ],
          {
            encoding: "utf8",
            windowsHide: true,
            timeout: 90000,
            input: JSON.stringify(job),
            stdio: ["pipe", "pipe", "inherit"],
          },
        ).trim();
        const fields = await page.evaluate(() => {
          const read = (id) => {
            const el = document.getElementById(id);
            return el?.value ?? el?.textContent ?? "";
          };
          return {
            title: read("title"),
            body: read("body"),
            paragraphs: Array.from(document.querySelectorAll("#body > p"), (p) => p.textContent).join("\n"),
            search: read("search"),
            submits: window.submits,
            rich: !!document.querySelector("#body strong"),
          };
        });
        console.log(platform, scenario, result);
        assert.equal(fields.submits, 0);
        assert.equal(fields.search, "");
        assert.equal(result, { draft: "occupied", attachment: "occupied", duplicate: "editor", blank: "filled" }[scenario]);
        assert.equal(fields.title, scenario === "blank" ? job.title : "");
        if (scenario === "blank") {
          if (platform === "bilibili") assert.equal(fields.body, "\u200b" + job.plain + " \n");
          else if (platform === "heybox") assert.equal(fields.paragraphs, job.plain);
          else assert.equal(fields.body.replace(/\s/g, ""), job.blocks.join("").replace(/\s/g, ""));
          assert.equal(fields.rich, rich);
        } else assert.equal(fields.body, scenario === "draft" ? "旧稿" : platform === "bilibili" ? "\u200b" : "");
      } catch (error) {
        process.exitCode = 1;
        console.error(platform, scenario, error.message.slice(0, 170));
        if (error.status) throw error;
      }
    }
  }
} finally {
  server.close();
  await browser?.close();
}
