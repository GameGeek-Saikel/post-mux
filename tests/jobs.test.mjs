import assert from "node:assert/strict";
import test from "node:test";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { createProject, current } from "../apps/workbench/src/model.ts";
import { destinations, publishing, storeTarget, writeState } from "../apps/workbench/src/platforms/state.ts";
import {
  checkSource,
  createBatch,
  propose,
  retryJob,
  states,
  transition,
} from "../apps/workbench/src/queue/jobs.ts";
import { journal } from "../apps/workbench/src/queue/journal.ts";

const hook = { route: "hook", scenario: "reject" };
const web = { route: "auto", scenario: "plain" };
const manual = { route: "manual", scenario: "manual" };
const mapped = { route: "assist", scenario: "mapped" };
const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function workspace() {
  const project = createProject("海港", "1.0", "正式版");
  delete project.platformIds; // 旧版项目默认启用全部平台。
  const release = project.releases[0];
  for (const audience of ["public", "restricted"]) {
    const edition = release.editions[audience];
    for (const locale of ["zh", "en"]) {
      edition.drafts[locale] = {
        title: "标题",
        summary: "摘要",
        body: audience + "-" + locale,
        tags: "更新",
      };
    }
    edition.assets = ["a", "b"].map((id) => ({ id, name: id + ".png", src: png }));
  }
  return {
    schemaVersion: 2,
    projects: [project],
    projectId: project.id,
    releaseId: release.id,
    locale: "zh",
    audience: "public",
  };
}
const target = (ws) => destinations(ws).find((item) => item.target.id === "bilibili").target;
const proposal = (ws, plan = hook, jobs = []) => propose(ws, "bilibili", plan, jobs);
const firstJob = (ws, plan = hook) => createBatch([proposal(ws, plan)], [], ws)[0];

test("同一账号的 B 站动态与专栏分别核对，未决任务只阻止相同目标", () => {
  const ws = workspace();
  const article = propose(ws, "bilibili-article", manual, []);
  const [dynamicJob, articleJob] = createBatch([proposal(ws, manual), article], [], ws);
  assert.equal(dynamicJob.snapshot.frame.contentType, "dynamic");
  assert.equal(articleJob.snapshot.frame.contentType, "article");
  assert.deepEqual(propose(ws, "bilibili-article", manual, [dynamicJob]).issues, []);
  assert.deepEqual(proposal(ws, manual, [articleJob]).issues, []);
  assert.match(propose(ws, "bilibili-article", manual, [articleJob]).issues.join(""), /未决/);
});

test("批次仅冻结选中的平台稿、通道和附件，切换工作台项目不会替换已授权内容", () => {
  const ws = workspace();
  const proposals = [proposal(ws), propose(ws, "reddit", manual, [])];
  const jobs = createBatch(proposals, [], ws);
  const [a, b] = jobs;
  assert.equal(a.batchId, b.batchId);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(
    jobs.map((j) => [j.position, j.state, j.attempt]),
    [
      [0, "queued", 1],
      [1, "queued", 1],
    ],
  );
  assert.equal(a.snapshot.frame.body, "public-zh");
  assert.equal(b.snapshot.frame.body, "public-en");
  assert.ok(!JSON.stringify(jobs).includes("restricted-"));
  const other = createProject("第二项目", "2.0", "测试版");
  ws.projects.push(other);
  ws.projectId = other.id;
  ws.releaseId = other.releases[0].id;
  assert.doesNotThrow(() => checkSource(ws, a.snapshot, a.plan));
  proposals[0].snapshot.assets.reverse();
  proposals[0].snapshot.frame.title = "改写预览";
  assert.equal(a.snapshot.frame.title, "标题");
  assert.deepEqual(
    a.snapshot.assets.map((file) => file.id),
    ["a", "b"],
  );
});

test("核对批次和执行前都拒绝已变化的内容、附件、账号、语言或受众", () => {
  const ws = workspace();
  const approved = proposal(ws);
  const job = firstJob(ws);
  const changes = [
    (w) => {
      current(w).draft.body = "修订稿";
    },
    (w) => {
      current(w).edition.assets.reverse();
    },
    (w) => {
      current(w).edition.assets[0].src = "data:image/gif;base64,R0lGODlh";
    },
    (w) => {
      current(w).edition.assets[0].name = "新文件名.png";
    },
    (w) => {
      current(w).release.version = "2.0";
    },
  ];
  const changed = changes.map((edit) => {
    const copy = structuredClone(ws);
    edit(copy);
    return copy;
  });
  for (const patch of [
    { account: "另一账号" },
    { destination: "测试区" },
    { locale: "en" },
    { audience: "restricted" },
  ]) {
    changed.push(storeTarget(ws, { ...target(ws), ...patch }));
  }
  for (const next of changed) {
    assert.throws(() => createBatch([approved], [], next), /授权失效|变化/);
    assert.throws(() => checkSource(next, job.snapshot, job.plan), /授权失效|变化/);
  }
  current(ws).edition.drafts.en.body = "不同语言的改动";
  assert.doesNotThrow(() => checkSource(ws, job.snapshot, job.plan));
  current(ws).edition.assets[0].src = "data:image/gif;base64,R0lGODlh";
  assert.throws(() => createBatch([approved], [], ws), /附件/);
});

test("只有本机模拟页映射可用于关联填写，映射版本变更不影响独立接口任务", () => {
  const ws = workspace();
  const connection = {
    platformId: "bilibili",
    mapKey: "fields:v1:" + "a".repeat(64),
    revision: 1,
    lab: true,
  };
  const linked = (patch) => writeState(ws, { ...publishing(ws), connections: [{ ...connection, ...patch }] });
  assert.throws(() => firstJob(ws, mapped), /映射/);
  assert.throws(() => firstJob(linked({ lab: false }), mapped), /映射/);
  const original = linked({});
  const job = firstJob(original, mapped);
  const api = firstJob(original);
  const updated = linked({ revision: 2 });
  assert.throws(() => checkSource(updated, job.snapshot, job.plan), /映射/);
  assert.doesNotThrow(() => checkSource(updated, api.snapshot, api.plan));
  const preview = proposal(original, mapped);
  original.publishing.connections[0].revision++;
  assert.throws(() => createBatch([preview], [], original), /映射/);
});

test("空批次、同一批次重复选择和跨通道绕过未决任务均被拦截", () => {
  const ws = workspace();
  const a = proposal(ws, hook);
  const b = proposal(ws, web);
  assert.throws(() => createBatch([], [], ws));
  assert.throws(() => createBatch([a, b], [], ws), /重复/);
  const existing = firstJob(ws);
  for (const state of [
    "queued",
    "filling",
    "submitting",
    "awaiting-confirmation",
    "unknown",
    "under-review",
  ]) {
    const jobs = [transition(existing, state, "未决")];
    assert.ok(
      proposal(ws, manual, jobs).issues.some((reason) => /未决/.test(reason)),
      state,
    );
    assert.throws(() => createBatch([b], jobs, ws), /未决/);
    assert.deepEqual(propose(ws, "heybox", hook, jobs).issues, []);
  }
  const alias = { ...target(ws), id: "target." + crypto.randomUUID() };
  const same = storeTarget(ws, alias);
  assert.ok(propose(same, alias.id, web, [existing]).issues.length);
  const other = storeTarget(ws, { ...alias, destination: "另一个频道" });
  assert.deepEqual(propose(other, alias.id, web, [existing]).issues, []);
});

test("历史回执和手动发布记录都阻止相同稿件重发，修订后提示旧记录与差异", () => {
  const ws = workspace();
  const old = transition(firstJob(ws), "published", "成功", "post-123");
  assert.throws(() => createBatch([proposal(ws, web)], [old], ws), /重复/);
  const link = "https://forum.example.invalid/123";
  const record = { at: Date.now(), state: "published", link, frame: old.snapshot.frame };
  const recorded = storeTarget(ws, { ...target(ws), records: [record] });
  assert.throws(() => firstJob(recorded), /重复/);
  assert.ok(proposal(recorded).warning.includes(link));
  current(ws).draft.body = "已修订";
  const revised = proposal(ws, manual, [old]);
  assert.deepEqual(revised.issues, []);
  assert.match(revised.warning, /post-123/);
  assert.match(revised.warning, /正文/);
});

test("只重试明确失败的接口任务，保留幂等键、批次、原稿与尝试历史", () => {
  const ws = workspace();
  const original = firstJob(ws);
  for (const state of Object.keys(states).filter((s) => s !== "failed")) {
    const item = transition(original, state, "不可直接重试");
    assert.throws(() => retryJob(ws, item, [item]), /重试/);
  }
  for (const plan of [manual, web]) {
    const item = transition(firstJob(ws, plan), "failed", "其他通道");
    assert.throws(() => retryJob(ws, item, [item]), /重试/);
  }
  const failed = transition(original, "failed", "明确拒绝");
  const retried = retryJob(ws, failed, [failed]);
  assert.equal(retried.id, failed.id);
  assert.equal(retried.batchId, failed.batchId);
  assert.equal(retried.attempt, 2);
  assert.equal(retried.state, "queued");
  assert.equal(retried.plan.scenario, "success");
  assert.deepEqual(retried.snapshot, failed.snapshot);
  assert.deepEqual(retried.events.slice(0, -1), failed.events);
  assert.throws(() => retryJob(ws, failed, [failed, firstJob(ws, web)]), /未决/);
  current(ws).draft.body = "修改后不得按旧授权重试";
  assert.throws(() => retryJob(ws, failed, [failed]), /变化|失效/);
});

test("重开队列将提交中转为待核对，将排队与填写中转为阻止，恢复结果仅落盘一次", async (t) => {
  globalThis.indexedDB = new IDBFactory();
  t.after(() => {
    delete globalThis.indexedDB;
  });
  const ws = workspace();
  const db = journal();
  assert.deepEqual(await db.load(), []);
  const before = [
    "submitting",
    "queued",
    "filling",
    "failed",
    "awaiting-confirmation",
    "under-review",
    "published",
    "cancelled",
  ];
  const jobs = before.map((state, position) =>
    transition({ ...firstJob(ws), created: 100, position }, state, "上一会话"),
  );
  await db.write([...jobs].reverse());
  const writes = t.mock.method(IDBObjectStore.prototype, "put");
  const restored = await journal().load();
  assert.deepEqual(
    restored.map((j) => j.state),
    ["unknown", "blocked", "blocked", ...before.slice(3)],
  );
  assert.deepEqual(
    restored.map((j) => j.id),
    jobs.map((j) => j.id),
  );
  assert.deepEqual(restored.slice(3), jobs.slice(3));
  assert.equal(writes.mock.callCount(), 3);
  assert.deepEqual(await journal().load(), restored);
  assert.equal(writes.mock.callCount(), 3);
});

test("批量写入中途失败，事务回滚且之前的回执保持不变", async (t) => {
  globalThis.indexedDB = new IDBFactory();
  t.after(() => {
    delete globalThis.indexedDB;
  });
  const db = journal();
  const job = transition(firstJob(workspace()), "failed", "上一次结果");
  await db.write([job]);
  const malformed = { ...job, id: crypto.randomUUID(), invalid: () => {} };
  await assert.rejects(db.write([transition(job, "published", "测试"), malformed]));
  assert.deepEqual(await db.load(), [job]);
});
