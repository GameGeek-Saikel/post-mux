import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import {
  createProject,
  createRelease,
  current,
  exportMarkdown,
  parseMarkdown,
  parseWorkspace,
} from "../apps/workbench/src/model.ts";
import { loadWorkspace, saveWorkspace } from "../apps/workbench/src/storage.ts";

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const image = (id) => ({ id, name: id + ".png", src: png });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

function workspace() {
  const projects = ["模组", "游戏"].map((name) => createProject(name, "1.0", "正式版"));
  for (const project of projects) project.releases.push(createRelease("1.1", "测试版"));
  return {
    schemaVersion: 2,
    projects,
    locale: "zh",
    audience: "public",
    projectId: projects[0].id,
    releaseId: projects[0].releases[0].id,
  };
}

// 绕过应用层创建旧版或损坏的记录，并检查迁移后的原始内容。
function rawRecord(seed) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("post-mux", seed ? 1 : 2);
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => open.result.createObjectStore("workspace");
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("workspace", "readwrite");
      const store = tx.objectStore("workspace");
      if (seed) store.put(seed, "current");
      const read = store.get("current");
      tx.oncomplete = () => resolve(read.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

test("项目、版本、语言、受众互不覆盖，JSON 和 IndexedDB 保留完整选择与图序", async () => {
  assert.equal(await loadWorkspace(), null);
  const ws = workspace();
  for (const project of ws.projects) {
    ws.projectId = project.id;
    for (const release of project.releases) {
      ws.releaseId = release.id;
      for (const audience of ["public", "restricted"]) {
        ws.audience = audience;
        ws.locale = "zh";
        assert.equal(current(ws).draft.body, "");
        assert.deepEqual(current(ws).edition.assets, []);
        current(ws).draft.body = project.name + release.version + audience;
        current(ws).edition.assets.push(image("b"), image("a"));
        ws.locale = "en";
        assert.equal(current(ws).draft.body, "");
      }
    }
  }
  current(ws).draft.body = "Private update";
  const backup = parseWorkspace(JSON.stringify(ws));
  assert.deepEqual(backup, ws);
  const saving = saveWorkspace(ws);
  current(ws).draft.body = "编辑中的新内容";
  await saving;
  const restored = await loadWorkspace();
  assert.deepEqual(restored, backup);
  assert.equal(current(restored).draft.body, "Private update");
  assert.deepEqual(
    current(restored).edition.assets.map((a) => a.id),
    ["b", "a"],
  );
  restored.locale = "zh";
  restored.audience = "public";
  assert.equal(current(restored).draft.body, "游戏1.1public");
});

test("v1 文件和旧版数据库的公开稿迁入 v2，数据库只迁移一次", async () => {
  const ws = workspace();
  current(ws).draft.body = "旧稿";
  current(ws).edition.assets.push(image("old"));
  const v1 = structuredClone(ws);
  v1.schemaVersion = 1;
  delete v1.audience;
  for (const { releases } of v1.projects) {
    for (const release of releases) {
      Object.assign(release, release.editions.public);
      delete release.editions;
    }
  }
  assert.deepEqual(parseWorkspace(JSON.stringify(v1)), ws);
  await rawRecord(v1);
  assert.deepEqual(await loadWorkspace(), ws);
  assert.deepEqual(await rawRecord(), ws);
  assert.deepEqual(await loadWorkspace(), ws);
});

test("拒绝错误 ID、未知字段、越权配置和伪装的远程或可执行图片", () => {
  for (const mutate of [
    (ws) => {
      ws.schemaVersion = 3;
    },
    (ws) => {
      ws.projects = [];
    },
    (ws) => {
      ws.projectId = " ";
    },
    (ws) => {
      ws.releaseId = ws.projects[1].releases[0].id;
    },
    (ws) => {
      ws.projects.push(ws.projects[0]);
    },
    (ws) => {
      ws.projects[1].releases[1].id = "";
    },
    (ws) => {
      ws.locale = "de";
    },
    (ws) => {
      ws.audience = "everyone";
    },
    (ws) => {
      current(ws).draft.grantId = "send";
    },
    (ws) => {
      current(ws).draft.body = { script: "unsafe" };
    },
    (ws) => {
      Object.defineProperty(ws, "__proto__", { enumerable: true, value: {} });
    },
    (ws) => {
      current(ws).edition.assets = [image("x"), image("x")];
    },
    ...[
      "https://example.invalid/image.png",
      "javascript:alert(1)",
      "data:image/svg+xml;base64,PHN2Zy8+",
      "data:image/png;base64,PHN2Zy8+",
      "data:image/png;base64,####",
    ].map((src) => (ws) => {
      current(ws).edition.assets = [{ ...image("x"), src }];
    }),
  ]) {
    const ws = workspace();
    mutate(ws);
    assert.throws(() => parseWorkspace(JSON.stringify(ws)));
  }
});

test("保存失败后最后有效的数据库记录和待导出稿件均保持原样", async () => {
  const ws = workspace();
  await saveWorkspace(ws);
  const previous = structuredClone(ws);
  current(ws).draft.body = "未保存的内容";
  current(ws).edition.assets.push({ ...image("x"), src: "https://example.invalid/x" });
  await assert.rejects(saveWorkspace(ws));
  assert.deepEqual(await loadWorkspace(), previous);
  assert.equal(parseMarkdown(exportMarkdown(ws)).body, "未保存的内容");
});

test("IndexedDB 写入已排队但事务中止时，保存报告失败并回滚", async (t) => {
  const ws = workspace();
  await saveWorkspace(ws);
  const previous = structuredClone(ws);
  const put = IDBObjectStore.prototype.put;
  t.mock.method(IDBObjectStore.prototype, "put", function (...args) {
    const pending = put.apply(this, args);
    this.transaction.abort();
    return pending;
  });
  current(ws).draft.body = "保留在编辑器内";
  await assert.rejects(saveWorkspace(ws));
  assert.deepEqual(await loadWorkspace(), previous);
  assert.equal(current(ws).draft.body, "保留在编辑器内");
});

test("允许恰好 10 MB 的图片载荷，替换为超限内容后重新校验", async () => {
  const bytes = Buffer.alloc(10 * 1024 * 1024);
  Buffer.from("iVBORw0KGgo=", "base64").copy(bytes);
  const ws = workspace();
  const asset = { ...image("big"), src: "data:image/png;base64," + bytes.toString("base64") };
  current(ws).edition.assets.push(asset);
  await saveWorkspace(ws);
  assert.ok(current(await loadWorkspace()).edition.assets[0].src === asset.src);
  asset.src = asset.src.slice(0, -2) + "AA";
  await assert.rejects(saveWorkspace(ws), /10 MB/);
});

test("数据库旧记录损坏时，加载和直接覆盖均失败", async () => {
  const damaged = { schemaVersion: 1, projects: [] };
  await rawRecord(damaged);
  await assert.rejects(loadWorkspace());
  await assert.rejects(saveWorkspace(workspace()));
  assert.deepEqual(await rawRecord(), damaged);
});

test("Markdown 只导出当前语言、受众和文本，保留换行、特殊字符和空稿", () => {
  const ws = workspace();
  assert.deepEqual(parseMarkdown(exportMarkdown(ws)), current(ws).draft);
  current(ws).release.editions.restricted.drafts.zh.body = "私密内容";
  current(ws).edition.drafts.en.title = "Another language";
  current(ws).edition.assets.push(image("hidden"));
  Object.assign(current(ws).draft, {
    title: "行一\n行二 --> <!--",
    summary: '"摘要" 😀',
    tags: "a, b",
    body: "\n# 正文\r\n\n",
  });
  const md = exportMarkdown(ws);
  assert.doesNotMatch(md, /私密内容|Another language|data:image|hidden\.png/);
  assert.deepEqual(parseMarkdown(md), current(ws).draft);
  assert.throws(() => parseMarkdown("<!-- post-mux:v2 {} -->\n\n内容"));
});

test("普通 Markdown 识别首行一级标题，保留无标题原文", () => {
  assert.deepEqual(parseMarkdown("\uFEFF# 新标题\r\n\r\n## 章节"), {
    title: "新标题",
    body: "## 章节",
    summary: "",
    tags: "",
  });
  assert.equal(parseMarkdown("正文\n# 第二行").body, "正文\n# 第二行");
});
