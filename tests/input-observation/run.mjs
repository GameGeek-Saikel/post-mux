// 独立的 Windows 集成测试。测试入口与临时扩展权限不会打入产品包。
import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile, rm, rmdir } from "node:fs/promises";
import { tmpdir, release } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../../scripts/serve.mjs";
import { auditPaste, checkHistory, auditFailures } from "./audit.mjs";

const mode = process.argv[2];
if (!["uia", "uia-paste", "legacy", "manual"].includes(mode))
  throw Error("Choose uia, uia-paste, legacy or manual.");
const chordTest = mode === "manual" || mode === "uia-paste";
const audit = process.argv.includes("--audit");
if (audit && !chordTest) throw Error("The paste audit requires manual or uia-paste.");
const useUIA = mode === "uia" || mode === "uia-paste";
const sample = "PostMux-42";
const exe = fileURLToPath(new URL("./set-lab-value.ps1", import.meta.url));
const server = startServer(0);
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const temp = await mkdtemp(join(tmpdir(), "postmux-lab-"));
const cases = [
  ["title", "plain", "title", "单行标题"],
  ["textarea", "plain", "body", "多行正文"],
  ["rich", "rich", "body", "富文本正文"],
];
const output = { mode, os: release(), results: [] };

// 只抽取旧版写入函数。外站识别、权限与试填入口保持关闭。
async function extension() {
  const writer = await readFile(new URL("./legacy-writer.js", import.meta.url), "utf8");
  const activate = function (origin, sample) {
    if (location.origin !== origin || location.pathname !== "/lab.html") return;
    document.addEventListener(
      "postmux-lab-write",
      () => {
        const target = document.querySelector("[data-editor=A] [data-probe]");
        if (!target || !(target instanceof HTMLInputElement || target.isContentEditable)) return;
        const validate = () => {
          if (!target.isConnected || value(target) !== "") throw Error("Not empty");
        };
        validate();
        insert(target, sample, "bilibili", validate);
        document.documentElement.dataset.legacy = "done";
      },
      { once: true },
    );
    document.documentElement.dataset.legacy = "ready";
  };
  await writeFile(
    join(temp, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "post-mux loopback fixture only",
      version: "1.0",
      content_scripts: [
        {
          matches: ["http://127.0.0.1/lab.html*"],
          js: ["writer.js"],
          world: "ISOLATED",
          run_at: "document_idle",
        },
      ],
    }),
  );
  await writeFile(
    join(temp, "writer.js"),
    writer +
      "\n(" +
      activate.toString() +
      ")(" +
      JSON.stringify(origin) +
      "," +
      JSON.stringify(sample) +
      ");",
  );
}

// 只记录事件元数据。对照时校验剪贴板短句，不保存键值、正文或剪贴板内容。
function observe(el, { name, sample, inspectChord }) {
  document.title = name;
  el.setAttribute("aria-label", name);
  el.dataset.probe = "";
  const events = [];
  const mutations = new Set();
  const keyTrace = [];
  const held = new Set();
  const pressed = new Set();
  const released = new Set();
  let pasted = false;
  if (inspectChord) {
    // 只观察本页测试框发起的 Ctrl+V。焦点转移后只追踪这次组合键尚未释放的部分。
    const track = (event) => {
      const part = event.key === "Control" ? "ctrl" : event.key.toLowerCase() === "v" ? "v" : null;
      if (!part || !event.isTrusted) return;
      if (event.type === "keydown") {
        if (event.target !== el || event.repeat || (part === "v" && !event.ctrlKey) || pasted) return;
        pressed.add(part);
        held.add(part);
      } else {
        if (!held.delete(part)) return;
        released.add(part);
      }
      keyTrace.push({
        event: event.type,
        part,
        onField: event.target === el,
        ctrlHeld: event.ctrlKey,
        codeEmpty: !event.code,
        codeIsKeyV: event.code === "KeyV",
      });
    };
    document.addEventListener("keydown", track, true);
    document.addEventListener("keyup", track, true);
    el.addEventListener(
      "paste",
      (event) => {
        if (event.isTrusted && event.clipboardData?.getData("text/plain") === sample) {
          pasted = true;
          keyTrace.push({ event: "paste" });
        }
      },
      true,
    );
    el.addEventListener("blur", () => keyTrace.push({ event: "blur", held: [...held] }));
  }
  new MutationObserver((records) => records.forEach((record) => mutations.add(record.type))).observe(el, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  const value = () => (el.isContentEditable ? el.textContent : el.value);
  if (value() !== "") throw Error("An empty field is required.");
  for (const type of [
    "focus",
    "keydown",
    "paste",
    "beforeinput",
    "input",
    "change",
    "keyup",
    "blur",
    "compositionstart",
    "compositionend",
  ]) {
    el.addEventListener(
      type,
      (event) => {
        const entry = { event: type, kind: event.constructor.name, trusted: event.isTrusted };
        if (type === "change") entry.focused = document.activeElement === el;
        if (event instanceof InputEvent) {
          entry.inputType = event.inputType;
          entry.hasData = event.data != null;
        }
        if (event instanceof ClipboardEvent && event.clipboardData?.getData("text/plain") !== sample) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if (event instanceof ClipboardEvent)
          entry.hasPlain = event.clipboardData?.types.includes("text/plain");
        if (event instanceof KeyboardEvent) {
          entry.ctrlV = event.ctrlKey && event.code === "KeyV";
          // 只记录本次固定快捷键的匹配结果。保留旧版 ctrlV 字段，便于和真人记录对照。
          if (inspectChord) {
            entry.ctrlHeld = event.ctrlKey;
            entry.codeIsKeyV = event.code === "KeyV";
            entry.emptyCode = event.code === "";
            entry.keyIsV = event.key.toLowerCase() === "v";
          }
        }
        events.push(entry);
        if (event.cancelable)
          setTimeout(() => {
            if (event.defaultPrevented) entry.cancelled = true;
          }, 0);
      },
      true,
    );
  }
  window.observation = () => {
    const count = (key) => Number(document.querySelector('[data-count="' + key + '"] strong')?.textContent);
    return {
      events,
      ...(inspectChord
        ? { keyTrace, chordReleased: pasted && pressed.size === 2 && released.size === 2 && !held.size }
        : {}),
      mutations: [...mutations],
      matched: value() === sample,
      empty: value() === "",
      inputs: count("input"),
      autosaves: count("autosave"),
      uploads: count("upload"),
      submitted: count("submit"),
    };
  };
}

function manualPrompt(el, { step, label, sample }) {
  document.title = "post-mux · 本地 Ctrl+V 对照";
  const banner = document.createElement("aside");
  banner.id = "pm-hand-test";
  banner.style.cssText =
    "position:fixed;z-index:10000;top:12px;left:50%;transform:translateX(-50%);width:min(640px,92vw);background:#1e222b;color:white;padding:16px 20px;font:16px/1.6 system-ui;border-radius:16px;box-shadow:0 8px 40px #0006";
  const title = document.createElement("strong");
  title.textContent = "post-mux   ·   " + step + " / 3   ·   " + label;
  const message = document.createElement("div");
  const ready = () => {
    el.scrollIntoView({ block: "center" });
    el.style.outline = "4px solid #4183ff";
    el.focus({ preventScroll: true });
    message.textContent = "请在蓝框里按一次 Ctrl + V。看到下一步后再按。";
  };
  banner.append(title, message);
  document.body.append(banner);
  if (step === 1) {
    const btn = document.createElement("button");
    btn.textContent = "复制测试短句并开始";
    btn.style.cssText =
      "display:block;padding:8px 14px;border-radius:30px;background:#fff;color:#111;font-size:16px;margin-top:8px;cursor:pointer";
    message.textContent = "仅本机测试。按钮会将 " + sample + " 写入剪贴板。";
    btn.onclick = async () => {
      await navigator.clipboard.writeText(sample);
      btn.remove();
      ready();
    };
    banner.append(btn);
  } else ready();
  el.addEventListener("paste", (e) => {
    if (e.defaultPrevented) message.textContent = "请使用测试短句 " + sample + "，按 Ctrl + V。";
  });
  el.addEventListener(
    "input",
    () => {
      message.textContent = window.observation().matched
        ? "已收到，正在核对页面事件…"
        : "请仅粘贴测试短句 " + sample;
    },
    { once: true },
  );
}

let context;
try {
  if (mode === "legacy") await extension();
  context = await chromium.launchPersistentContext("", {
    channel: "msedge",
    headless: false,
    viewport: null,
    ignoreDefaultArgs: mode === "legacy" ? ["--disable-extensions"] : [],
    args: [
      "--disable-background-networking",
      "--no-proxy-server",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      "--force-renderer-accessibility",
      "--window-size=1100,840",
      ...(mode === "legacy" ? ["--disable-extensions-except=" + temp, "--load-extension=" + temp] : []),
    ],
    serviceWorkers: "block",
  });
  await context.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(origin + "/") && r.request().method() === "GET"
      ? r.continue()
      : r.abort(),
  );
  const page = context.pages()[0];
  page.setDefaultTimeout(5500);
  const browser = context.browser();
  output.browser = browser.version();
  let browserPid;
  if (useUIA) {
    const session = await browser.newBrowserCDPSession();
    browserPid = (await session.send("SystemInfo.getProcessInfo")).processInfo.find(
      (p) => p.type === "browser",
    ).id;
    await session.detach();
  }
  for (const [i, [field, scene, key, label]] of cases.entries()) {
    if (mode === "legacy" && field === "textarea") {
      output.results.push({ field, status: "unsupported-in-legacy" });
      continue;
    }
    const name = "postmux-lab-" + randomUUID().replaceAll("-", "");
    await page.goto(origin + "/lab.html?scene=" + scene);
    const target = page.locator('[data-editor=A] [data-expected="' + key + '"]');
    await target.waitFor();
    await target.evaluate(observe, { name, sample, inspectChord: chordTest });
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    if (audit) await target.evaluate(auditPaste, sample);
    const placeholder = (await target.getAttribute("data-placeholder")) ?? "";
    let status = mode;
    if (mode === "manual") {
      await target.evaluate(manualPrompt, { step: i + 1, label, sample });
      console.log("WAITING_FOR_PERSON", field);
      await page.waitForFunction(
        () =>
          window.observation().matched &&
          window.observation().events.some((e) => e.event === "paste" && e.trusted) &&
          window.observation().events.some((e) => e.event === "keydown" && e.ctrlHeld && e.keyIsV),
        null,
        { timeout: 240000 },
      );
    } else {
      if (mode === "uia-paste") {
        if (await target.evaluate((el) => document.activeElement === el))
          throw Error("Unexpected initial focus");
      } else await target.focus();
      if (useUIA) {
        await page.waitForTimeout(420);
        status = execFileSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-File",
            exe,
            "-BrowserProcess",
            String(browserPid),
            "-LabName",
            name,
            "-Hint",
            placeholder || "no-placeholder",
            ...(mode === "uia-paste" ? ["-Paste"] : []),
          ],
          { encoding: "utf8", timeout: 12000, windowsHide: true },
        ).trim();
      } else {
        await page.waitForFunction(() => document.documentElement.dataset.legacy === "ready");
        await page.evaluate(() => document.dispatchEvent(new Event("postmux-lab-write")));
        await page.waitForFunction(() => document.documentElement.dataset.legacy === "done");
      }
    }
    if (chordTest) {
      // 即使超时也保留原始观测，不补发、不丢弃任何按键事件。
      await page
        .waitForFunction(() => window.observation().chordReleased, null, { timeout: 3000 })
        .catch((error) => {
          if (error.name !== "TimeoutError") throw error;
        });
    } else await page.waitForTimeout(240);
    if (audit)
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(true))));
    await target.evaluate((el) => el.blur());
    await page.waitForTimeout(850);
    const result = { field, status, ...(await page.evaluate(() => window.observation())) };
    if (audit) {
      result.audit = await page.evaluate(() => window.finishAudit());
      result.history = await target.evaluate(checkHistory, sample);
      const failures = auditFailures(result, sample.length);
      if (failures.length) {
        console.error(field, failures);
        process.exitCode = 1;
      }
    }
    console.log(JSON.stringify(result));
    output.results.push(result);
    if (result.submitted !== 0 || result.uploads !== 0) throw Error("Unexpected submission or upload");
    if (!result.matched || (chordTest && !result.chordReleased)) process.exitCode = 1;
    if (mode === "uia-paste") {
      if (status !== "uia-focus-sendinput" || !result.events.some((e) => e.event === "paste"))
        throw Error("Native paste did not reach the lab field.");
      if (result.inputs !== 1 || result.autosaves !== 1) process.exitCode = 1;
    }
    if (mode === "manual" && i === 2) {
      await page.evaluate(
        () => (document.querySelector("#pm-hand-test").textContent = "三个控件都已完成，窗口即将自动关闭。"),
      );
      await page.waitForTimeout(1600);
    }
  }
} finally {
  await mkdir(".local/input-observation", { recursive: true });
  const file = mode + (audit ? "-audit" : chordTest ? "-release" : "") + ".json";
  await writeFile(".local/input-observation/" + file, JSON.stringify(output, null, 2) + "\n");
  await context?.close();
  server.close();
  for (const file of ["writer.js", "manifest.json"]) await rm(join(temp, file), { force: true });
  await rmdir(temp);
}
