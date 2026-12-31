const endpoint = "/__mock/webhook";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const maxBytes = 256 * 1024;

function sameOrigin(req) {
  const { remoteAddress, localPort } = req.socket;
  const { host, origin, "sec-fetch-site": site } = req.headers;
  if (!["127.0.0.1", "::ffff:127.0.0.1", "::1"].includes(remoteAddress)) return false;
  if (!["127.0.0.1", "localhost", "[::1]"].some((name) => host === name + ":" + localPort)) return false;
  if (site && site !== "same-origin") return false;
  // Browsers may omit Origin on a same-origin GET.
  if (!origin) return req.method === "GET" && site === "same-origin";
  return origin === "http://" + host;
}

function valid(body) {
  if (!body || typeof body.id !== "string" || !uuid.test(body.id) || Object.keys(body).length !== 3)
    return false;
  if (!["success", "review", "reject", "timeout"].includes(body.scenario)) return false;
  const p = body.payload;
  return (
    p &&
    Object.keys(p).length === 4 &&
    typeof p.text === "string" &&
    p.text.trim() &&
    typeof p.target === "string" &&
    p.target.trim() &&
    p.target.length <= 512 &&
    ["public", "restricted"].includes(p.audience) &&
    Array.isArray(p.assets) &&
    p.assets.every(
      (file) =>
        typeof file === "string" && file !== "." && file !== ".." && /^[^/\\:\x00-\x1f]{1,255}$/u.test(file),
    )
  );
}

// Each local server owns a receipt ledger. Only the task ID and result survive a request.
export function createMockWebhook() {
  const ledger = new Map();
  return async function handle(req, res) {
    if (!req.url.startsWith(endpoint)) return false;
    const reply = (status, value) => {
      if (!res.destroyed) {
        res.writeHead(status, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Cross-Origin-Resource-Policy": "same-origin",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(JSON.stringify(value));
      }
      return true;
    };
    const reject = (status) =>
      reply(status, { state: "failed", receipt: "", message: "本机模拟接口拒绝了请求。" });
    if (!sameOrigin(req)) return reject(403);
    if (req.method === "GET" && req.url.startsWith(endpoint + "/")) {
      const id = req.url.slice(endpoint.length + 1);
      if (!uuid.test(id)) return reject(400);
      return reply(
        200,
        ledger.get(id) ?? { state: "unknown", receipt: "", message: "本机服务没有这项任务的回执。" },
      );
    }
    if (req.method !== "POST" || req.url !== endpoint) return reject(405);
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) return reject(415);
    if (Number(req.headers["content-length"]) > maxBytes) return reject(413);
    const chunks = [];
    let size = 0;
    let body;
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > maxBytes) {
          req.resume();
          return reject(413);
        }
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return reject(400);
    }
    if (!valid(body)) return reject(400);
    const { id, scenario } = body;
    const previous = ledger.get(id);
    if (previous && previous.state !== "failed") return reply(200, previous);
    const result =
      scenario === "reject"
        ? { state: "failed", receipt: "", message: "模拟接口明确拒绝，未受理。" }
        : scenario === "review"
          ? { state: "under-review", receipt: "review-" + id, message: "模拟接口已受理，等待审核。" }
          : { state: "published", receipt: "post-" + id, message: "模拟接口已确认发布。" };
    ledger.set(id, result);
    // A lost response must not undo the already accepted operation.
    if (scenario === "timeout") {
      const timer = setTimeout(() => reply(200, result), 1500);
      res.once("close", () => clearTimeout(timer));
      return true;
    }
    return reply(200, result);
  };
}
