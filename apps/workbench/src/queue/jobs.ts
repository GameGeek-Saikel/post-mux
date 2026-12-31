import { current, type Asset, type Workspace } from "../model.ts";
import { compose, destinations, publishing, restrictedUrls, type Connection, type Entry } from "../platforms/state.ts";
import type { HookScenario } from "./webhook.ts";
import type { WebScenario } from "./lab-adapter.tsx";

export const routes = { manual: "手动复制", assist: "UIA 辅助填写演练", auto: "网页自动提交", hook: "模拟 Webhook" };
export const webCases: Record<WebScenario, string> = {
  plain: "普通表单",
  rich: "富文本",
  mapped: "已关联的模拟页",
  draft: "已有草稿",
  "upload-error": "上传失败",
  "wrong-account": "错误账号",
  duplicate: "重复控件",
  readonly: "只读控件",
};
export const hookCases: Record<HookScenario, string> = {
  success: "成功",
  reject: "拒绝",
  timeout: "超时",
  review: "审核中",
};
export const states = {
  queued: "排队中",
  filling: "填写中",
  submitting: "提交中",
  "awaiting-confirmation": "待手动确认",
  published: "已发布",
  failed: "明确失败",
  unknown: "待核对",
  "under-review": "审核中",
  blocked: "已阻止",
  cancelled: "已撤销",
  skipped: "已跳过",
};
export type Route = keyof typeof routes;
export type Plan =
  | { route: "manual"; scenario: "manual" }
  | { route: "hook"; scenario: HookScenario }
  | { route: "assist" | "auto"; scenario: WebScenario };
export type State = keyof typeof states;
export type Frozen = {
  projectId: string;
  projectName: string;
  releaseId: string;
  kind: string;
  platformId: string;
  targetId: string;
  frame: Entry["frame"];
  assets: Asset[];
  profile: string;
  connection: Connection | null;
};
export type Proposal = { snapshot: Frozen; plan: Plan; issues: string[]; warning: string };
export type Job = {
  id: string;
  batchId: string;
  position: number;
  created: number;
  updated: number;
  attempt: number;
  state: State;
  message: string;
  receipt: string;
  plan: Plan;
  snapshot: Frozen;
  adapter: string;
  events: { at: number; state: State; message: string; receipt: string }[];
};
export const web = (p: Plan) => p.route === "assist" || p.route === "auto";
export const scenarioName = (p: Plan) =>
  p.route === "manual" ? "人工核对" : p.route === "hook" ? hookCases[p.scenario] : webCases[p.scenario];
export const adapter = (p: Plan) =>
  p.route === "hook" ? "local-webhook/1" : web(p) ? "m1-lab/1" : "manual/1";
export const active = (job: Job) => job.state === "queued" || job.state === "filling";
export const unresolved = (job: Job) =>
  active(job) || ["submitting", "unknown", "under-review", "awaiting-confirmation"].includes(job.state);

export function matchesTarget(a: Frozen, b: Frozen) {
  return (
    a.projectId === b.projectId &&
    a.releaseId === b.releaseId &&
    a.platformId === b.platformId &&
    (a.targetId === b.targetId ||
      (a.frame.account === b.frame.account && a.frame.destination === b.frame.destination))
  );
}
function sameAssets(a: Asset[], b: Asset[]) {
  return (
    a.length === b.length &&
    a.every((v, i) => v.id === b[i]?.id && v.src === b[i]?.src && v.name === b[i]?.name)
  );
}
function changes(a: Entry["frame"], b: Entry["frame"]) {
  const labels: Record<keyof Entry["frame"], string> = {
    name: "平台",
    version: "版本",
    contentType: "类型",
    account: "账号",
    destination: "目的地",
    locale: "语言",
    audience: "受众",
    title: "标题",
    body: "正文",
    tags: "标签",
    settings: "发布设置",
    summary: "摘要",
    combined: "整稿",
    releaseUrl: "发布链接",
    assets: "附件",
  };
  return (Object.keys(labels) as (keyof typeof labels)[])
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map((k) => labels[k]);
}
export function propose(ws: Workspace, targetId: string, plan: Plan, jobs: Job[], except = ""): Proposal {
  const { project, release } = current(ws);
  const selected = destinations(ws).find((item) => item.target.id === targetId);
  if (!selected) throw Error("目标已移除或归档。");
  const { profile, target } = selected;
  const { post, frame, selectedAssets, history } = compose(release, profile, target, restrictedUrls(ws));
  const mapped = web(plan) && plan.scenario === "mapped";
  const connection = mapped
    ? (publishing(ws).connections.find((c) => c.platformId === profile.id) ?? null)
    : null;
  const snapshot: Frozen = {
    projectId: ws.projectId,
    projectName: project.name,
    releaseId: ws.releaseId,
    kind: release.kind,
    platformId: profile.id,
    targetId,
    frame,
    assets: selectedAssets.map((a) => ({ ...a })),
    profile: JSON.stringify(profile),
    connection: connection ? { ...connection } : null,
  };
  const issues = [...post.problems];
  if (mapped && !connection?.lab) issues.push("请先关联本机模拟页的已保存映射。");
  if (plan.scenario === "upload-error" && !selectedAssets.length)
    issues.push("上传失败场景需要至少一张图片。");
  const prior = jobs.filter((j) => j.id !== except && matchesTarget(j.snapshot, snapshot));
  if (prior.some(unresolved)) issues.push("已有未决任务，请先处理原任务或核对结果。");
  const published = prior.filter((j) => j.state === "published");
  const manual = history.filter((r) => r.state === "published");
  const old = published[0]?.snapshot.frame ?? manual[0]?.frame;
  const duplicate =
    published.some(
      (j) => !changes(j.snapshot.frame, frame).length && sameAssets(j.snapshot.assets, selectedAssets),
    ) || manual.some((r) => !changes(r.frame, frame).length);
  if (duplicate) issues.push("同一版本的此稿已有发布记录，已拦截重复提交。");
  const diff = old ? changes(old, frame) : [];
  const evidence = published[0]?.receipt || manual[0]?.link || "人工记录";
  const warning = old
    ? "已有记录 " +
      evidence +
      "。" +
      (duplicate ? "请查看原回执。" : "本次变更涉及" + (diff.join("、") || "附件内容") + "。")
    : "";
  return { snapshot, plan, issues, warning };
}

/** 只复查这个目标，不因作者切换了工作台项目而改用其他稿件。 */
export function checkSource(ws: Workspace, s: Frozen, plan: Plan) {
  const view = { ...ws, projectId: s.projectId, releaseId: s.releaseId };
  const currentPlan = propose(view, s.targetId, plan, []);
  const now = currentPlan.snapshot;
  if (currentPlan.issues.length) throw Error(currentPlan.issues.join(" "));
  if (JSON.stringify(now.connection) !== JSON.stringify(s.connection))
    throw Error("本机映射已更改，请重新核对。");
  if (!sameAssets(s.assets, now.assets)) throw Error("附件内容或顺序已变化，授权失效。");
  if (
    s.profile !== now.profile ||
    s.projectName !== now.projectName ||
    s.kind !== now.kind ||
    changes(now.frame, s.frame).length
  )
    throw Error("稿件、账号、受众或目标已变化，授权失效。");
}

export function transition(job: Job, state: State, message: string, receipt = job.receipt): Job {
  const at = Date.now();
  return {
    ...job,
    state,
    message,
    updated: at,
    receipt,
    events: [...job.events, { at, state, message, receipt }],
  };
}
export function createBatch(proposals: Proposal[], jobs: Job[], ws: Workspace) {
  if (!proposals.length) throw Error("请至少选择一个目标。");
  const batchId = crypto.randomUUID(),
    created = Date.now();
  return proposals.map(({ snapshot, plan, issues }, position) => {
    if (issues.length) throw Error(issues.join(" "));
    if (proposals.slice(0, position).some((p) => matchesTarget(p.snapshot, snapshot)))
      throw Error("同一批次不能重复选择同一目标。");
    checkSource(ws, snapshot, plan);
    const fresh = propose(
      { ...ws, projectId: snapshot.projectId, releaseId: snapshot.releaseId },
      snapshot.targetId,
      plan,
      jobs,
    );
    if (fresh.issues.length) throw Error(fresh.issues.join(" "));
    const job: Job = {
      id: crypto.randomUUID(),
      batchId,
      position,
      created,
      updated: created,
      attempt: 1,
      state: "queued",
      message: "",
      receipt: "",
      plan: { ...plan },
      snapshot: structuredClone(snapshot),
      adapter: adapter(plan),
      events: [],
    };
    return transition(job, "queued", "已确认本次目标、通道和稿件，等待执行。");
  });
}
export function recover(job: Job): Job {
  if (job.state === "submitting") return transition(job, "unknown", "提交期间工作台关闭，请先核对结果。");
  if (active(job)) return transition(job, "blocked", "上次会话已结束，未提交任务需重新授权。");
  return job;
}
export function retryJob(ws: Workspace, job: Job, jobs: Job[]): Job {
  if (job.state !== "failed" || job.plan.route !== "hook") throw Error("只能重试明确拒绝的模拟接口任务。");
  checkSource(ws, job.snapshot, job.plan);
  const check = propose(
    { ...ws, projectId: job.snapshot.projectId, releaseId: job.snapshot.releaseId },
    job.snapshot.targetId,
    job.plan,
    jobs,
    job.id,
  );
  if (check.issues.length) throw Error(check.issues.join(" "));
  if (
    jobs.some(
      (j) =>
        j.id !== job.id &&
        matchesTarget(j.snapshot, job.snapshot) &&
        j.created > job.created &&
        j.state === "published",
    )
  )
    throw Error("已有更新的发布记录，请返回队列核对。");
  return transition(
    { ...job, plan: { route: "hook", scenario: "success" }, attempt: job.attempt + 1 },
    "queued",
    "已重新授权，模拟修正后沿用原任务 ID 重试。",
    "",
  );
}
