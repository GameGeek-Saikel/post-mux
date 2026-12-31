import test from "node:test";
import assert from "node:assert/strict";
import { manage, promote, temporaryArticle } from "../apps/workbench/src/library.ts";
import { current, createRelease, decodeWorkspace, exportWorkspace, parseWorkspace } from "../apps/workbench/src/model.ts";
import { setProjectPlatforms, destinations, storeTarget } from "../apps/workbench/src/platforms/state.ts";
const empty = { schemaVersion: 2, projects: [], projectId: "", releaseId: "", locale: "zh", audience: "public" };
const restore = ws => parseWorkspace(exportWorkspace(ws));

test("临时文章在刷新、转为项目后保留版本、受限稿和平台设置，删除后清理关联目标", () => {
  let ws = temporaryArticle(restore(empty));
  const id = ws.releaseId;
  current(ws).release.editions.restricted.drafts.en.body = "restricted";
  ws = setProjectPlatforms(ws, ["reddit"]);
  ws = storeTarget(ws, { ...destinations(ws)[0].target, destination: "r/demo" });
  ws = temporaryArticle(restore(ws));
  assert.equal(ws.projects.length, 1);
  ws = restore(promote(ws, "游戏", "v1", "开发日志"));
  assert.equal(ws.releaseId, id);
  assert.equal(current(ws).project.temporary, undefined);
  assert.equal(current(ws).release.editions.restricted.drafts.en.body, "restricted");
  assert.equal(destinations(ws)[0].target.destination, "r/demo");
  const archived = restore(manage(ws, current(ws), "archive"));
  assert.equal(archived.releaseId, "");
  assert.throws(() => current({ ...archived, releaseId: id }));
  ws = restore(manage(archived, current(ws), "restore"));
  assert.equal(destinations(ws)[0].target.destination, "r/demo");
  ws = restore(manage(ws, { project: current(ws).project }, "delete"));
  assert.deepEqual(ws.publishing.boards, []);
  assert.deepEqual(ws.projects, []);
  assert.equal(ws.projectId, "");
  assert.deepEqual(destinations(ws), []);
});

test("项目存档保留已存档的版本，删除最后一个版本后可重载", () => {
  let ws = promote(temporaryArticle(empty), "游戏", "v1", "开发日志");
  const { project, release } = current(ws);
  project.releases.push(createRelease("v2", "开发日志"));
  ws = manage(ws, { project, release }, "archive");
  assert.equal(current(ws).release.version, "v2");
  ws = restore(manage(ws, { project }, "archive"));
  assert.equal(ws.projectId, "");
  ws = restore(manage(ws, { project }, "restore"));
  assert.equal(current(ws).release.version, "v2");
  ws = manage(ws, current(ws), "delete");
  ws = restore(manage(ws, { project, release }, "delete"));
  assert.equal(ws.projects[0].releases.length, 0);
  assert.equal(ws.releaseId, "");
  assert.throws(() => decodeWorkspace({ ...ws, projectId: "" }));
});
