import assert from "node:assert/strict";
import { test } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import example from "../examples/custom-platform.json" with { type: "json" };
import { builtins, parseProfile } from "../packages/platforms/src/render.ts";
import { readProfile, saveProfile, scopeKey } from "../apps/workbench/src/detection/profiles.ts";
import { download } from "../apps/workbench/src/files.ts";
import {
  createProject,
  createRelease,
  current,
  decodeWorkspace,
  exportWorkspace,
  parseWorkspace,
} from "../apps/workbench/src/model.ts";
import {
  compose,
  destinations,
  publishing,
  storeTarget,
  setProjectPlatforms,
  variant,
  withVariant,
  writeState,
} from "../apps/workbench/src/platforms/state.ts";
import { loadWorkspace, saveWorkspace } from "../apps/workbench/src/storage.ts";

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const releaseUrl = "https://forum.example.invalid/releases/1";
const permalink = "https://forum.example.invalid/posts/42";

function workspace() {
  const project = createProject("海港", "1.0", "正式版");
  delete project.platformIds; // 旧版项目默认启用全部平台。
  const next = createRelease("1.1", "开发日志");
  next.editions.public.drafts.zh.body = "下一版";
  project.releases.push(next);
  const release = project.releases[0];
  for (const audience of ["public", "restricted"]) {
    const edition = release.editions[audience];
    for (const locale of ["zh", "en"]) {
      edition.drafts[locale] = {
        title: audience + "-" + locale,
        summary: "简介",
        body: audience + " · " + locale,
        tags: "海港",
      };
    }
    edition.assets = [2, 1].map((i) => ({ id: audience + i, name: i + ".png", src: png }));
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

function withForum(ws) {
  return writeState(ws, { ...publishing(ws), custom: [parseProfile(example)] });
}

function view(ws, id = "bilibili") {
  const { profile, target } = destinations(ws).find((row) => row.target.id === id);
  return { target, ...compose(current(ws).release, profile, target) };
}

function recorded() {
  const ws = withForum(workspace());
  const target = withVariant(
    {
      ...view(ws, example.id).target,
      account: "本人",
      destination: "更新公告",
    },
    { releaseUrl, overrides: { title: "论坛专用标题", tags: "" } },
  );
  const { frame, post } = compose(current(ws).release, example, target);
  assert.deepEqual(post.problems, []);
  const entry = { at: 1_800_000_000_000, state: "published", link: permalink, frame };
  return storeTarget(ws, { ...target, records: [entry] });
}

test("v2 工作区按需生成所有内置目标，保存自定义论坛后升级为 v3", () => {
  const old = parseWorkspace(JSON.stringify(workspace()));
  assert.equal(destinations(old).length, builtins.length);
  assert.equal(old.schemaVersion, 2);
  assert.ok(!Object.hasOwn(old, "publishing"));
  assert.equal(view(old, "x").target.locale, "en");
  const ws = withForum(old);
  assert.equal(ws.schemaVersion, 3);
  assert.equal(destinations(ws).length, builtins.length + 1);
  assert.equal(view(ws, example.id).post.title, "[1.0] public-zh");
  assert.equal(destinations(old).length, builtins.length);
});

test("旧版 B 站动态保留独立稿和历史，新增专栏继承母稿，重开后互不覆盖", () => {
  let ws = workspace();
  const dynamic = withVariant(view(ws).target, {
    overrides: { title: "动态标题", body: "仅限动态", tags: "#动态话题#" },
  });
  ws = storeTarget(ws, dynamic);
  const frame = { ...view(ws).frame, name: "哔哩哔哩", contentType: "dynamic" };
  const record = { at: 1_800_000_000_000, state: "published", link: permalink, frame };
  ws = storeTarget(ws, { ...dynamic, records: [record] });
  const backup = exportWorkspace(ws);
  assert.doesNotMatch(backup, /bilibili-article/);
  ws = parseWorkspace(backup);
  assert.equal(view(ws).status, "published");
  const article = view(ws, "bilibili-article");
  assert.equal(article.target.locale, "zh");
  assert.equal(article.post.title, current(ws).draft.title);
  assert.equal(article.post.body, current(ws).draft.body);
  assert.deepEqual(article.history, []);
  assert.equal(article.status, "pending");

  const overrides = { title: "专栏标题", body: "这是**专栏**正文。" };
  ws = storeTarget(ws, withVariant(article.target, { overrides }));
  ws = parseWorkspace(exportWorkspace(ws));
  assert.deepEqual(view(ws).target, { ...dynamic, records: [record] });
  assert.equal(view(ws).status, "published");
  const restored = view(ws, "bilibili-article");
  assert.deepEqual(variant(restored.target).overrides, overrides);
  assert.equal(restored.post.format, "rich");
  assert.doesNotMatch(restored.post.combined, /动态/);
  assert.deepEqual(restored.history, []);
});

test("不同版本、受众、语言和同平台的其他目的地相互隔离", () => {
  let ws = withForum(workspace());
  const original = view(ws).target;
  const alternate = { ...original, id: "target." + crypto.randomUUID(), destination: "另一账号" };
  ws = storeTarget(ws, alternate);
  const restricted = withVariant(
    { ...original, audience: "restricted" },
    {
      releaseUrl: "https://example.invalid/early",
      overrides: { title: "内测标题", body: "独享" },
    },
  );
  ws = storeTarget(ws, restricted);
  assert.equal(view(ws).post.body, "独享");
  assert.equal(view(ws).frame.assets[0].id, "restricted2");
  const english = { ...restricted, locale: "en" };
  ws = storeTarget(ws, english);
  assert.equal(view(ws).post.body, "restricted · en");
  assert.equal(view(ws).frame.releaseUrl, "");
  ws = storeTarget(ws, { ...english, audience: "public" });
  assert.equal(view(ws).post.body, "public · en");
  assert.equal(view(ws).frame.assets[0].id, "public2");
  assert.doesNotMatch(view(ws).post.combined, /独享|内测|early/);
  assert.equal(view(ws, alternate.id).post.body, "public · zh");
  assert.equal(view(ws, "heybox").post.title, "public-zh");
  const next = { ...ws, releaseId: ws.projects[0].releases[1].id };
  assert.equal(destinations(next).length, builtins.length + 1);
  assert.equal(view(next).post.body, "下一版");
  assert.deepEqual(view(next).target.variants, []);
  const back = storeTarget(ws, { ...view(ws).target, locale: "zh", audience: "restricted" });
  assert.equal(view(back).post.title, "内测标题");
  assert.equal(view(back).frame.releaseUrl, "https://example.invalid/early");
});

test("空串是明确覆盖，移除对应字段后单独恢复母稿继承", () => {
  let ws = workspace();
  const target = withVariant(view(ws).target, { overrides: { title: "独立标题", body: "", tags: "" } });
  ws = storeTarget(ws, target);
  current(ws).draft.body = "新的母稿";
  assert.equal(view(ws).post.body, "");
  assert.ok(view(ws).post.problems.length);
  const { body, ...overrides } = variant(view(ws).target).overrides;
  ws = storeTarget(ws, withVariant(target, { overrides }));
  assert.equal(view(ws).post.body, "新的母稿");
  assert.equal(view(ws).post.title, "独立标题");
  assert.equal(view(ws).post.tags, "");
  assert.deepEqual(view(ws).post.problems, []);
});

test("改稿和调整图序后重新待确认，旧帖链接、文本及图序保持发布时的值", () => {
  const ws = recorded();
  const initial = view(ws, example.id);
  assert.equal(initial.status, "published");
  const snapshot = structuredClone(initial.history[0]);
  current(ws).draft.body = "新正文";
  current(ws).edition.assets.reverse();
  const updated = view(ws, example.id);
  assert.equal(updated.status, "pending");
  assert.equal(updated.changed, true);
  assert.ok(updated.post.combined.includes("新正文"));
  assert.deepEqual(updated.history[0], snapshot);
  assert.equal(updated.history[0].link, permalink);
  assert.deepEqual(
    updated.history[0].frame.assets.map((a) => a.id),
    ["public2", "public1"],
  );
  assert.deepEqual(
    updated.frame.assets.map((a) => a.id),
    ["public1", "public2"],
  );
  const other = storeTarget(ws, { ...updated.target, audience: "restricted" });
  assert.deepEqual(view(other, example.id).history, []);
  assert.equal(view(other, example.id).status, "pending");
});

test("v3 本地重开保留映射与发布记录，JSON 文件只携带可移植数据", async (t) => {
  globalThis.indexedDB = new IDBFactory();
  globalThis.location = new URL("http://127.0.0.1/lab.html");
  t.after(() => {
    delete globalThis.location;
    delete globalThis.indexedDB;
  });
  const key = await scopeKey("fixture", "帖子");
  const profile = await saveProfile(key, { tags: { source: "ignore" } }, 0);
  const old = recorded();
  const connection = { platformId: example.id, mapKey: key, revision: profile.revision, lab: true };
  const ws = writeState(old, { ...publishing(old), connections: [connection] });
  await saveWorkspace(ws);
  const local = await loadWorkspace();
  assert.deepEqual(local, ws);
  const saved = publishing(local).connections[0];
  assert.deepEqual(await readProfile(saved.mapKey), profile);
  assert.equal(view(local, example.id).status, "published");

  // 拦截浏览器下载接口，以校验实际生成的文件内容。
  let blob;
  let clicked = false;
  const anchor = {
    click() {
      clicked = true;
    },
  };
  globalThis.document = { createElement: () => anchor };
  globalThis.window = { setTimeout: (callback) => callback() };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  t.mock.method(URL, "createObjectURL", (data) => {
    blob = data;
    return "blob:test";
  });
  t.mock.method(URL, "revokeObjectURL", () => {});
  download(local, "json");
  assert.ok(clicked);
  assert.match(anchor.download, /\.json$/);
  const text = await blob.text();
  assert.equal(text, exportWorkspace(local));
  assert.ok(!text.includes(key));
  assert.ok(!Object.hasOwn(JSON.parse(text).publishing, "connections"));
  const imported = parseWorkspace(text);
  assert.deepEqual(imported, old);
  assert.equal(view(imported, example.id).status, "published");
  assert.equal(view(imported, example.id).history[0].link, permalink);
  assert.deepEqual(await loadWorkspace(), ws);
});

test("拒绝从备份注入本机映射、伪造授权、未知字段与无效历史链接", () => {
  const connection = {
    platformId: example.id,
    mapKey: "fields:v1:" + "b".repeat(64),
    revision: 1,
    lab: true,
  };
  for (const mutate of [
    (p) => {
      p.connections = [connection];
    },
    (p) => {
      p.custom[0].authorized = true;
    },
    (p) => {
      p.custom[0].templates.script = "invalid";
    },
    (p) => {
      p.boards[0].releaseId = "missing";
    },
    (p, target) => {
      target.grantId = "send";
    },
    (p, target) => {
      target.platformId = "unknown";
    },
    (p, target) => {
      target.variants[0].overrides.secret = "private";
    },
    (p, target) => {
      target.variants.push(target.variants[0]);
    },
    (p, target) => {
      target.records[0].frame.autoPublish = true;
    },
    (p, target) => {
      target.records[0].link = "javascript:alert(1)";
    },
    (p, target) => {
      target.records[0].state = "pending";
    },
    (p, target) => {
      target.records[0].state = "sent";
    },
  ]) {
    const data = JSON.parse(exportWorkspace(recorded()));
    mutate(data.publishing, data.publishing.boards[0].targets[0]);
    assert.throws(() => parseWorkspace(JSON.stringify(data)));
  }
  const local = recorded();
  local.publishing.connections = [{ ...connection, revision: 0 }];
  assert.throws(() => decodeWorkspace(local));
});

test("原生设置按受众隔离，旧稿默认保持平台原状，变更后需重新核对", () => {
  let ws = workspace();
  const {target, post} = view(ws, "heybox");
  assert.deepEqual(post.special, {});
  const settings = { visibility: "仅自己可见", notice: "包含AI辅助创作", topics: "独立游戏、游戏", communities: "开发" };
  const first = withVariant(target, {settings});
  ws = storeTarget(ws, first);
  const selected = view(ws, "heybox");
  assert.deepEqual(selected.post.special.topics, ["独立游戏", "游戏"]);
  assert.equal(selected.post.special.authorship, undefined);
  ws = storeTarget(ws, {...first, records:[{at:1,state:"published",link:"",frame:selected.frame}]});
  ws = parseWorkspace(exportWorkspace(ws));
  assert.equal(view(ws,"heybox").status, "published");
  ws = storeTarget(ws, withVariant(view(ws,"heybox").target,{settings:{}}));
  assert.equal(view(ws,"heybox").status, "pending");
  ws = storeTarget(ws, {...first, audience:"restricted"});
  assert.deepEqual(view(ws,"heybox").post.special, {});
  ws = storeTarget(ws, withVariant(view(ws,"heybox").target, {settings:{visibility:"所有人可见"}}));
  assert.match(view(ws,"heybox").post.problems.join(" "), /受限稿/);
});

test("Patreon 标签按原大小写独立分隔，多个候选不会自动绑定为 B 站话题", () => {
  let ws = workspace();
  const target = view(ws, "patreon").target;
  ws = storeTarget(ws, withVariant(target, {overrides:{tags:"Studio Notes，测试、Studio Notes,studio notes"}}));
  const {post} = view(ws,"patreon");
  assert.deepEqual(post.special.tags,["Studio Notes","测试","studio notes"]);
  assert.ok(!post.combined.includes("Studio Notes"));
  assert.deepEqual(view(ws).post.special,{});
  ws = storeTarget(ws,withVariant(view(ws).target,{settings:{topic:"独立游戏、测试"}}));
  assert.match(view(ws).post.problems.join(" "), /话题/);
});

test("新项目从零开始，平台跨更新共享，组合可备份，隐藏后保留历史", () => {
  let ws = recorded();
  const original = ws.projectId;
  const project = createProject("新项目", "1", "开发日志");
  project.releases.push(createRelease("2", "开发日志"));
  ws = { ...ws, projects: [...ws.projects, project], projectId: project.id, releaseId: project.releases[0].id };
  assert.deepEqual(destinations(ws), []);
  const ids = ["bilibili", example.id];
  ws = setProjectPlatforms(ws, ids, { ...publishing(ws), presets: [{ name: "常用", ids }] });
  ws.releaseId = project.releases[1].id;
  const restored = parseWorkspace(exportWorkspace(ws));
  assert.deepEqual(destinations(restored).map(r => r.profile.id), ids);
  assert.deepEqual(restored.publishing.presets, [{ name: "常用", ids }]);
  assert.equal(destinations(restored)[1].target.records.length, 0);
  ws = { ...restored, projectId: original, releaseId: restored.projects[0].releases[0].id };
  ws = setProjectPlatforms(ws, []);
  assert.deepEqual(destinations(ws), []);
  assert.equal(view(setProjectPlatforms(ws, ids), example.id).target.records.length, 1);
  const broken = structuredClone(ws);
  broken.publishing.presets[0].ids.push("unknown");
  assert.throws(() => decodeWorkspace(broken));
  ws.projects[0].platformIds = ["x", "x"];
  assert.throws(() => decodeWorkspace(ws));
});
