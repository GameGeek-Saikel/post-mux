import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { extname, resolve } from "node:path";
import { spawn } from "node:child_process";
import { createMockWebhook } from "./mock-webhook.mjs";
import { createWindowsFill } from "./windows-fill/index.mjs";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpeg": "image/jpeg",
};

export function startServer(port = 4386) {
  const webhook = createMockWebhook();
  const fill = createWindowsFill();
  const server = createServer(async (req, res) => {
    if (await fill(req, res)) return;
    if (await webhook(req, res)) return;
    const path = req.url.split("?")[0];
    const file = path === "/" ? "/index.html" : path;
    if (
      !["GET", "HEAD"].includes(req.method) ||
      !/^\/(index\.html|lab\.html|logo\.svg|material\.css|hints\.js|assets\/[\w.-]+\.(css|js|svg|png|jpeg))$/.test(
        file,
      )
    ) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(resolve(root, file.slice(1)));
      const type = mime[extname(file)];
      res.writeHead(200, {
        "Content-Type": type + (type.startsWith("text/") ? "; charset=utf-8" : ""),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res
        .writeHead(404, { "Content-Type": "text/plain; charset=utf-8" })
        .end("先在项目根目录运行 npm run build");
    }
  });
  return server.listen(port, "127.0.0.1");
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const server = startServer();
  server.on("listening", () => {
    console.log("post-mux  http://127.0.0.1:4386/   •   Ctrl+C 停止");
    if (process.platform === "win32" && process.argv.includes("--open")) {
      spawn("explorer.exe", ["http://127.0.0.1:4386/"], { windowsHide: true, stdio: "ignore" }).on(
        "error",
        () => console.log("请在浏览器中打开上方地址。"),
      );
    }
  });
  server.on("error", (error) => {
    console.error(error.code === "EADDRINUSE" ? "端口 4386 已占用，请检查已运行的工作台。" : error);
    process.exitCode = 1;
  });
}
