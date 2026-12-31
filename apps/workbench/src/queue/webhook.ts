export type HookScenario = "success" | "reject" | "timeout" | "review";
export type HookResult = {
  state: "published" | "failed" | "unknown" | "under-review";
  receipt: string;
  message: string;
};
type Payload = { text: string; target: string; audience: "public" | "restricted"; assets: string[] };

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const timeout = 600;
const failed = (message: string): HookResult => ({ state: "failed", receipt: "", message });
const unknown = (message = "未收到可信回执，请按任务编号核对。"): HookResult => ({
  state: "unknown",
  receipt: "",
  message,
});

// The extension never opens a network connection. A read/write transaction serializes duplicate IDs.
async function extensionHook(id: string, scenario?: HookScenario): Promise<HookResult> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("post-mux-mock-webhook", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("receipts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  let delayed = false;
  try {
    const result = await new Promise<HookResult>((resolve, reject) => {
      const tx = db.transaction("receipts", scenario ? "readwrite" : "readonly");
      const store = tx.objectStore("receipts");
      const get = store.get(id);
      let outcome: HookResult | undefined;
      get.onsuccess = () => {
        outcome = get.result;
        if (!scenario || (outcome && outcome.state !== "failed")) return;
        delayed = scenario === "timeout";
        outcome =
          scenario === "reject"
            ? failed("模拟接口明确拒绝，未受理。")
            : scenario === "review"
              ? { state: "under-review", receipt: "review-" + id, message: "模拟接口已受理，等待审核。" }
              : { state: "published", receipt: "post-" + id, message: "模拟接口已确认发布。" };
        store.put(outcome, id);
      };
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(outcome ?? unknown("本机扩展没有这项任务的回执。"));
    });
    if (!delayed) return result;
  } finally {
    db.close();
  }
  await new Promise((resolve) => setTimeout(resolve, timeout));
  return unknown("模拟接口响应超时，请按任务编号核对。");
}

async function invoke(id: string, scenario?: HookScenario, body?: string): Promise<HookResult> {
  try {
    if (location.protocol === "chrome-extension:") return await extensionHook(id, scenario);
    if (location.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(location.hostname))
      return scenario ? failed("仅允许本机模拟服务或扩展。") : unknown();
    const path = "/__mock/webhook" + (scenario ? "" : "/" + id);
    const response = await fetch(new URL(path, location.origin), {
      mode: "same-origin",
      credentials: "omit",
      referrerPolicy: "origin",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(scenario === "timeout" ? timeout : 5000),
      ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body } : {}),
    });
    if (!response.ok) return unknown();
    const result: HookResult = await response.json();
    const { state, receipt, message } = result;
    if (typeof message !== "string") return unknown();
    if (
      (state === "published" && receipt === "post-" + id) ||
      (state === "under-review" && receipt === "review-" + id) ||
      ((state === "failed" || state === "unknown") && receipt === "")
    )
      return { state, receipt, message };
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError")
      return unknown("模拟接口响应超时，请按任务编号核对。");
  }
  return unknown();
}

export async function sendHook(id: string, scenario: HookScenario, payload: Payload): Promise<HookResult> {
  if (!payload || !Array.isArray(payload.assets)) return failed("缺少模拟任务或附件列表。");
  const { text, target, audience, assets } = payload;
  if (
    typeof id !== "string" ||
    !uuid.test(id) ||
    !["success", "review", "reject", "timeout"].includes(scenario) ||
    typeof text !== "string" ||
    !text.trim() ||
    typeof target !== "string" ||
    !target.trim() ||
    target.length > 512 ||
    !["public", "restricted"].includes(audience)
  )
    return failed("请检查模拟任务编号、目标、受众与正文。");
  if (
    assets.some(
      (name) =>
        typeof name !== "string" || name === "." || name === ".." || !/^[^/\\:\x00-\x1f]{1,255}$/u.test(name),
    )
  )
    return failed("附件只允许文件名，不能包含路径或文件内容。");
  const body = JSON.stringify({ id, scenario, payload: { text, target, audience, assets } });
  if (new TextEncoder().encode(body).length > 256 * 1024) return failed("模拟请求不能超过 256 KiB。");
  return invoke(id, scenario, body);
}

export async function lookupHook(id: string): Promise<HookResult> {
  if (typeof id !== "string" || !uuid.test(id)) return unknown("无效的任务编号。");
  return invoke(id);
}
