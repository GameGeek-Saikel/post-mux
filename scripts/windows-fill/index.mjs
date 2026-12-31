import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareFill } from "./policy.mjs";

const route = "/api/windows-fill";
const limit = 256 * 1024;
const script = fileURLToPath(new URL("fill.ps1", import.meta.url));
const powershell = join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);
const unsupported = "请在 Windows 上使用本机工作台，并安装 Microsoft Edge 和 Windows PowerShell。";
const messages = {
  filled: "已填入并核对文字。请在 Edge 检查格式、账号、受众、附件及保存状态，再手动发布。",
  busy: "另有辅助填写正在进行。请先核对上一次的结果。",
  edge: unsupported,
  window: "无法确认本次新开的 Edge 标签页。请检查目标页面，改用手动复制。",
  page: "未能确认目标发布页。请检查登录状态、网址及弹窗，改用手动复制。",
  editor: "无法唯一确认标题和正文框，或输入模式不符。请在已打开的页面手动填写。",
  occupied: "编辑器可能已有内容，已停止以保护原稿。请在 Edge 核对。",
  focus: "焦点或剪贴板已变化，已停止。可能已填入部分内容，请先检查 Edge。",
  mismatch: "粘贴后的文字与平台稿不完全一致。请在 Edge 核对，勿重复粘贴。",
  "x-unavailable": "X 的撰写框已变化，无法核实粘贴结果。请先查看原窗口，不要重复填写。",
  "x-empty": "粘贴后未从 X 撰写框读到文字。请检查窗口焦点和浏览器弹窗。",
  "x-lines": "X 返回的换行与原稿不同。请检查分段和空行，勿重复粘贴。",
  "x-object": "X 将部分内容显示为内嵌对象，无法逐字核实。请检查表情和链接。",
  partial: "标题已写入或部分内容可能已粘贴。请在 Edge 核对并手动补齐。",
  special: "话题、标签或发布设置未能唯一匹配或读回，已停止。请在当前页面手动核对，不要重复填写。",
  media: "文字或部分文件可能已填入，未能核实全部素材。请核对当前标签页，勿重复上传。",
  timeout: "填写超时，已停止。平台可能已保存部分内容，请在 Edge 检查。",
  failed: "未能完成 Windows 辅助填写。请检查 PowerShell 和 Edge，并核对已打开的草稿。",
};

function localRequest(req) {
  const { remoteAddress, localPort } = req.socket;
  const { host, origin, "sec-fetch-site": site, "sec-fetch-dest": dest } = req.headers;
  if (!["127.0.0.1", "::ffff:127.0.0.1", "::1"].includes(remoteAddress)) return false;
  if (!["127.0.0.1:" + localPort, "localhost:" + localPort].includes(host)) return false;
  if (site !== "same-origin" || (dest && dest !== "empty")) return false;
  return origin === "http://" + host || (!origin && req.method === "GET");
}

export async function runWindowsFill(job, signal) {
  if (signal.aborted) return "failed";
  // 独立回环页只包含已校验的目的地，扩展不接触稿件或第三方页面。
  const path = "/post-mux-group/" + randomBytes(24).toString("hex");
  let used = false;
  const bridge = createServer((req, res) => {
    if (used || req.method !== "GET" || req.url !== path || req.headers.host !== "127.0.0.1:" + req.socket.localPort) {
      return res.writeHead(404).end();
    }
    used = true;
    const dest = new URL(job.url).href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    });
    res.end(`<!doctype html><title>Post Mux</title><meta http-equiv="refresh" content="1;url=${dest}">正在打开编辑器…`);
  });
  let temp;
  try {
    bridge.listen(0, "127.0.0.1");
    await once(bridge, "listening");
    const launch = "http://127.0.0.1:" + bridge.address().port + path;
    const { files = [], ...text } = job;
    const media = [];
    if (files.length) temp = await mkdtemp(join(tmpdir(), "post-mux-"));
    for (const file of files) {
      if (signal.aborted) return "failed";
      const path = join(temp, String(media.length + 1).padStart(2, "0") + "-" + file.name);
      await writeFile(path, Buffer.from(file.data, "base64"), { flag: "wx", mode: 0o600 });
      media.push({ kind: file.kind, path });
    }
    return await runNative({ ...text, launch, media }, signal);
  } finally {
    bridge.close();
    bridge.closeAllConnections();
    if (temp) await rm(temp, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 });
  }
}

function runNative(job, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve("failed");
    // 仅脚本路径是启动参数。稿件通过匿名管道传入，不写到命令行、环境变量或磁盘。
    const proc = spawn(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-File", script], {
      windowsHide: true,
      shell: false,
      stdio: ["pipe", "pipe", "ignore"],
    });
    let result = "",
      timedOut = false;
    const cancel = () => {
      proc.kill();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      cancel();
    }, 35_000 + job.media.length * 45_000 + Object.values(job.special ?? {}).flat().length * 6_000);
    signal.addEventListener("abort", cancel, { once: true });
    proc.stdout.on("data", (chunk) => {
      if (result.length < 128) result += chunk.toString("ascii");
    });
    proc.on("error", () => {
      result = "failed";
    });
    proc.stdin.on("error", () => {
      result = "failed";
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve(timedOut ? "timeout" : code === 0 ? result.trim() : "failed");
    });
    proc.stdin.end(JSON.stringify(job), "utf8");
  });
}

export function createWindowsFill({
  available = process.platform === "win32" && existsSync(powershell) && existsSync(script),
  run = runWindowsFill,
  now = Date.now,
} = {}) {
  const tokens = new Map();
  let busy = false;
  return async function handle(req, res) {
    if (!req.url.startsWith(route)) return false;
    function reply(status, data) {
      if (!res.destroyed) {
        res.writeHead(status, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Cross-Origin-Resource-Policy": "same-origin",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(JSON.stringify(data));
      }
      return true;
    }
    const reject = (code, message = "本机辅助填写请求无效。") => reply(code, { ok: false, message });
    if (req.url !== route || !localRequest(req)) return reject(403);
    if (!available)
      return req.method === "GET"
        ? reply(200, { available: false, message: unsupported })
        : reject(403, unsupported);
    for (const [id, permit] of tokens) if (permit.expires <= now()) tokens.delete(id);
    if (req.method === "GET") {
      if (tokens.size >= 32) tokens.delete(tokens.keys().next().value);
      const token = randomBytes(32).toString("hex");
      tokens.set(token, { host: req.headers.host, expires: now() + 300_000 });
      return reply(200, { available: true, protocol: 3, token });
    }
    if (req.method !== "POST") return reject(405);
    const token = req.headers["x-post-mux-token"];
    const permit = tokens.get(token);
    tokens.delete(token);
    if (!permit || permit.host !== req.headers.host)
      return reject(403, "本次确认已失效，请重新打开风险提示。");
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? ""))
      return reject(415);
    const withMedia = req.headers["x-post-mux-media"] === "1";
    const max = withMedia ? 46 * 1024 * 1024 : limit;
    // 对略超上限的请求读完后再返回，避免 Windows 在客户端收到 413 前重置连接。
    if (Number(req.headers["content-length"]) > max + limit) return reject(413, "稿件过大，请手动复制。");
    let input,
      size = 0;
    try {
      const chunks = [];
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > max + limit) {
          req.resume();
          return reject(413, "稿件过大，请手动复制。");
        }
        if (size <= max) chunks.push(chunk);
      }
      if (size > max) return reject(413, "稿件过大，请手动复制。");
      input = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(Buffer.concat(chunks)));
    } catch {
      return reject(400);
    }
    if (busy) return reject(409, messages.busy);
    if (res.destroyed || permit.expires <= now()) return reject(403);
    let job;
    try {
      job = prepareFill(input, withMedia);
    } catch (error) {
      return reject(400, error.message);
    }
    const control = new AbortController();
    const stop = () => control.abort();
    res.once("close", stop);
    busy = true;
    try {
      const result = await run(job, control.signal);
      const ok = result === "filled";
      const message = Object.hasOwn(messages, result) ? messages[result] : messages.failed;
      return reply(ok ? 200 : 422, { ok, message });
    } catch {
      return reject(500, messages.failed);
    } finally {
      res.off("close", stop);
      busy = false;
    }
  };
}
