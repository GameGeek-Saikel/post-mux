import { validateMedia } from "@post-mux/platforms/src/media.ts";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { fieldNames, guarded, type Field, type ScanGroup } from "@post-mux/core/src/fields.ts";
import { matchFields } from "@post-mux/core/src/match.ts";
import { readProfile, scopeKey, type Profile } from "../detection/profiles.ts";
import { registerFixture } from "../detection/mount.tsx";
import { scanPage } from "../detection/scan.ts";
import { Fixture, type Scene, type Layout, type Language } from "../lab-fixture.tsx";
import css from "../lab.css?inline";

export type WebScenario =
  "plain" | "rich" | "draft" | "upload-error" | "wrong-account" | "duplicate" | "readonly" | "mapped";
export type LabInput = {
  id: string;
  scenario: WebScenario;
  auto: boolean;
  account: string;
  destination: string;
  audience: "public" | "restricted";
  locale: "zh" | "en";
  title: string;
  body: string;
  tags: string;
  assets: { id: string; name: string; src: string }[];
  connection?: { mapKey: string; revision: number; lab: boolean; labView?: string };
  contentType: string;
};

type Result = {
  state: "published" | "awaiting-confirmation" | "blocked" | "unknown";
  receipt: string;
  message: string;
};
type View = { scene: Scene; layout: Layout; lang: Language };
type Session = { shadow: ShadowRoot; root: Root; abort: AbortController };
const sessions = new WeakMap<HTMLElement, Session>();
const owned = new WeakSet<ShadowRoot>();

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(reason);
}

export function disposeLab(host: HTMLElement): void {
  const session = sessions.get(host);
  if (!session) return;
  sessions.delete(host);
  session.abort.abort();
  session.root.unmount();
}

function mount(host: HTMLElement): Session {
  check(
    location.protocol === "chrome-extension:" ||
      ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname),
    "网页演练仅限本机工作台或扩展。",
  );
  check(host.isConnected && host.ownerDocument === document, "模拟页面已关闭。");
  check(!sessions.has(host) && !host.hasChildNodes(), "已有演练内容，已停止以保护旧稿。");
  check(!host.shadowRoot || owned.has(host.shadowRoot), "无法确认演练区的来源。");
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  check(!shadow.hasChildNodes(), "演练区不是空白页面。");
  owned.add(shadow);
  registerFixture(shadow);
  const abort = new AbortController();
  // 即使模拟提交处理器失效，也绝不让原生表单发起导航。
  shadow.addEventListener("submit", (e) => e.preventDefault(), { capture: true, signal: abort.signal });
  const session = { shadow, abort, root: createRoot(shadow) };
  sessions.set(host, session);
  return session;
}

function viewFor(input: LabInput): View {
  check(input.audience === "public" || input.audience === "restricted", "请核对模拟受众。");
  check(
    ["plain", "rich", "draft", "upload-error", "wrong-account", "duplicate", "readonly", "mapped"].includes(
      input.scenario,
    ),
    "无法识别该模拟场景。",
  );
  if (input.scenario === "mapped") {
    const binding = input.connection;
    check(binding?.lab && /^fields:v1:[a-f0-9]{64}$/.test(binding.mapKey), "只允许使用本机模拟页的映射。");
    const view = binding.labView ?? "plain/duplicate/" + input.locale;
    check(
      /^(plain|rich|delayed|multiple|draft|redesign)\/(duplicate|moved|removed)\/(zh|en)$/.test(view),
      "无法恢复模拟页面，请重新校准。",
    );
    const [scene, layout, lang] = view.split("/") as [Scene, Layout, Language];
    return { scene, layout, lang };
  }
  const scene =
    input.scenario === "duplicate"
      ? "redesign"
      : input.scenario === "rich" || input.scenario === "draft"
        ? input.scenario
        : "plain";
  return { scene, layout: "duplicate", lang: input.locale };
}

function ready({ shadow, abort }: Session) {
  if (shadow.querySelector("form")) return;
  return new Promise<void>((resolve, reject) => {
    function finish(ok: boolean) {
      window.clearTimeout(timer);
      observer.disconnect();
      abort.signal.removeEventListener("abort", cancel);
      if (ok) resolve();
      else reject(new Error("模拟编辑器未就绪，请重新演练。"));
    }
    const cancel = () => finish(false);
    const observer = new MutationObserver(() => {
      if (shadow.querySelector("form")) finish(true);
    });
    const timer = window.setTimeout(cancel, 4500);
    abort.signal.addEventListener("abort", cancel);
    observer.observe(shadow, { childList: true, subtree: true });
  });
}

async function mapping(groups: ScanGroup[], input: LabInput) {
  if (input.scenario !== "mapped") {
    check(groups.length === 1 && groups[0], "未找到唯一的模拟编辑器。");
    return { identity: groups[0].identity, profile: null };
  }
  const { mapKey, revision } = input.connection!;
  const type = input.contentType === "article" ? "文章" : input.contentType === "dynamic" ? "动态" : "帖子";
  const page = new URL("./lab.html", location.href);
  const keys = await Promise.all(groups.map((group) => scopeKey(group.identity, type, page)));
  const group = groups.find((_, index) => keys[index] === mapKey);
  check(group && !group.identity.startsWith("temporary."), "校准的模拟编辑器已变化，请重新选择。");
  const profile = await readProfile(mapKey);
  check(profile && profile.revision === revision, "映射版本已变化，请重新校准。");
  return { identity: group.identity, profile };
}

function preflight(
  shadow: ShadowRoot,
  group: ScanGroup,
  input: LabInput,
  profile: Profile | null,
  lang: Language,
) {
  const form = group.root;
  check(
    form instanceof HTMLFormElement && form.getRootNode() === shadow && form.isConnected,
    "编辑器已失效。",
  );
  check(!form.hasAttribute("action") && !form.hasAttribute("target"), "模拟表单地址发生变化。");
  check(
    !form.querySelector("[readonly], [disabled], [aria-readonly=true], [aria-disabled=true]"),
    "页面含只读或禁用的控件。",
  );
  check(!form.querySelector("[data-attachment]"), "检测到已有草稿或附件，原稿保持不变。");
  const matches = matchFields(group.candidates, profile?.bindings);
  check(!matches.some((match) => match.status === "stale"), "已校准控件发生变化，请重新核对。");
  function locate(field: Field, selector: string) {
    const match = matches.find((m) => m.field === field)!;
    const label = fieldNames[field];
    if (profile) {
      check(
        profile.bindings[field] &&
          (guarded(field) || !profile.confirmed || profile.confirmed.includes(field)),
        label + "未在已保存的映射中确认。",
      );
    }
    check(
      match.status === (guarded(field) ? "guarded" : "matched") && match.chosen,
      label + "未匹配、存在多个候选或需要重新校准。",
    );
    const node = group.nodes.get(match.chosen.candidate.key);
    const options = form.querySelectorAll(selector);
    check(node && form.contains(node) && node.matches(selector), label + "映射与模拟页不符。");
    check(
      options.length === 1 || (field === "category" && match.source === "manual"),
      label + "出现重复控件。",
    );
    return node;
  }
  const title = locate("title", 'input[name="title"]') as HTMLInputElement;
  const body = locate("body", 'textarea[name="body"], [contenteditable="true"][role="textbox"]');
  const tags = input.tags ? (locate("tags", 'input[name="tags"]') as HTMLInputElement) : null;
  const files = input.assets.length
    ? (locate("images", 'input[type="file"][name="images"]') as HTMLInputElement)
    : null;
  const hasCategory = form.querySelector('select[name="category"]');
  const category =
    hasCategory && profile?.bindings.category?.source !== "ignore"
      ? (locate("category", 'select[name="category"]') as HTMLSelectElement)
      : null;
  const audience = locate("audience", 'select[name="audience"]') as HTMLSelectElement;
  const submit = locate("submit", 'button[type="submit"]') as HTMLButtonElement;
  const value = input.audience === "public" ? "public" : "members";
  const visibility = lang === "zh" ? ["公开", "仅成员"] : ["Public", "Members only"];
  const option = [...audience.options].filter((o) => o.value === value);
  const caption = [...submit.childNodes]
    .filter((node) => node.nodeType === 3)
    .map((node) => node.nodeValue)
    .join("")
    .trim();
  check(
    audience.form === form &&
      option.length === 1 &&
      !option[0]?.disabled &&
      option[0]?.text === visibility[value === "public" ? 0 : 1],
    "受众选项与预期不符。",
  );
  check(
    submit.form === form &&
      !submit.hasAttribute("formaction") &&
      !submit.hasAttribute("formtarget") &&
      caption === (lang === "zh" ? "发布" : "Publish") &&
      submit.getAttribute("aria-label") === caption &&
      form.querySelectorAll('button[type="submit"],input[type="submit"]').length === 1,
    "无法独立验证发布按钮。",
  );
  return { form, title, body, tags, files, category, audience, submit, value };
}

type Controls = ReturnType<typeof preflight>;
function ensureBlank(form: HTMLFormElement) {
  for (const node of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    "input,textarea,select",
  )) {
    check(!node.value, "已有草稿或附件，未改动原稿。");
  }
  check(!form.querySelector("[contenteditable]")?.hasChildNodes(), "已有富文本草稿，未改动原稿。");
}

function prepareFiles(assets: LabInput["assets"]) {
  const data = new DataTransfer();
  for (const asset of assets) {
    const {mime, data: content} = validateMedia(asset.src);
    check(asset.name, "附件需要文件名。");
    const bytes = Uint8Array.from(atob(content), (c) => c.charCodeAt(0));
    data.items.add(new File([bytes], asset.name, { type: mime }));
  }
  return data.files;
}

function write(node: HTMLElement, value: string) {
  if (
    node instanceof HTMLInputElement ||
    node instanceof HTMLSelectElement ||
    node instanceof HTMLTextAreaElement
  )
    node.value = value;
  else node.textContent = value;
  node.dispatchEvent(new Event("input", { bubbles: true }));
  node.dispatchEvent(new Event("change", { bubbles: true }));
}

function verify(c: Controls, input: LabInput, files: FileList) {
  const body = c.body instanceof HTMLTextAreaElement ? c.body.value : c.body.textContent;
  check(
    c.title.value === input.title &&
      body === input.body.replace(/\r\n?/g, "\n") &&
      (!c.tags || c.tags.value === input.tags) &&
      (!c.category || c.category.value === "update") &&
      c.audience.value === c.value,
    "稿件或受众已改变，请人工核对。",
  );
  if (c.files) {
    const selected = c.files.files;
    check(
      c.form.querySelector('[data-upload="accepted"]') &&
        selected?.length === files.length &&
        [...files].every((file, i) => selected[i] === file),
      "模拟上传失败或图片顺序变化，已保留填写内容。",
    );
  }
}

export async function runLab(
  host: HTMLElement,
  input: LabInput,
  guard: (stage: "fill" | "submit") => Promise<void>,
  checkGrant: (stage: "fill" | "submit") => void,
  canConfirm: () => boolean,
  manualReceipt: (receipt: string) => void,
): Promise<Result> {
  let submitted = false;
  let checkingGuard = false;
  let receipt = "";
  let active: Controls | undefined;
  try {
    const view = viewFor(input);
    const account = input.account || "本地作者";
    const destination = input.destination || "模拟板块";
    const session = mount(host);
    const { shadow } = session;
    const rehearsal = {
      account: input.scenario === "wrong-account" ? account + "（其他账号）" : account,
      destination,
      readOnly: input.scenario === "readonly",
      failUpload: input.scenario === "upload-error",
      accept: (form: HTMLFormElement, button: HTMLElement | null) =>
        !receipt && (input.auto || canConfirm()) && active?.form === form && active.submit === button,
      receive: (id: string) => {
        receipt = id;
        if (!input.auto) manualReceipt(id);
      },
    };
    flushSync(() =>
      session.root.render(
        <>
          <style>{css}</style>
          <div data-annotations="false" data-lab-task={input.id}>
            <Fixture {...view} rehearsal={rehearsal} />
          </div>
        </>,
      ),
    );
    await ready(session);
    const { identity, profile } = await mapping(scanPage(shadow), input);
    async function inspect() {
      if (profile) {
        const saved = await readProfile(profile.key);
        check(saved?.revision === profile.revision, "映射已改变，请重新校准。");
      }
      check(sessions.get(host) === session && owned.has(shadow) && host.isConnected, "演练区已关闭。");
      check(
        shadow.querySelector("[data-lab-account]")?.textContent === account,
        "模拟账号不符，请核对账号。",
      );
      check(
        shadow.querySelector("[data-lab-destination]")?.textContent === destination,
        "模拟发布目的地不符。",
      );
      const group = scanPage(shadow).find((item) => item.identity === identity);
      check(group, "编辑器已变化，未继续操作。");
      return preflight(shadow, group, input, profile, view.lang);
    }

    const original = await inspect();
    ensureBlank(original.form);
    check(input.body.trim() && !/[\r\n]/.test(input.title + input.tags), "正文为空，或单行字段含换行。");
    check(input.assets.length || !rehearsal.failUpload, "模拟上传失败需要至少一张图片。");
    const files = prepareFiles(input.assets);
    checkingGuard = true;
    await guard("fill");
    checkingGuard = false;
    const controls = await inspect();
    check(controls.form === original.form, "编辑器已被替换。");
    ensureBlank(controls.form);
    const { title, body, tags, audience, category } = controls;
    checkGrant("fill");
    flushSync(() => {
      write(title, input.title);
      write(body, input.body.replace(/\r\n?/g, "\n"));
      if (tags) write(tags, input.tags);
      if (category) write(category, "update");
      write(audience, controls.value);
      if (controls.files) {
        controls.files.files = files;
        controls.files.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    verify(controls, input, files);
    if (!input.auto) {
      active = controls;
      return { state: "awaiting-confirmation", receipt: "", message: "模拟表单已填写，等待人工确认。" };
    }
    checkingGuard = true;
    await guard("submit");
    checkingGuard = false;
    const final = await inspect();
    check(
      final.form === controls.form && final.submit === controls.submit,
      "表单或发布按钮已变化，已暂停提交。",
    );
    verify(final, input, files);
    checkGrant("submit");
    active = final;
    submitted = true;
    flushSync(() => final.submit.click());
    active = undefined;
    check(
      receipt && shadow.querySelector("[data-lab-receipt]")?.textContent?.includes(receipt),
      "未取得本地模拟回执，请核对。",
    );
    return { state: "published", receipt, message: "已在本机模拟提交，未发送到外部平台。" };
  } catch (error) {
    if (checkingGuard) throw error;
    return {
      state: submitted ? "unknown" : "blocked",
      receipt: "",
      message: error instanceof Error ? error.message : "本地模拟页面异常，已停止。",
    };
  }
}
