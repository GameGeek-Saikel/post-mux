import assert from "node:assert/strict";
import test from "node:test";
import editor from "../packages/platforms/src/editors/heybox.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";

const profile = builtins.find(({ id }) => id === "heybox");

test("小黑盒使用新建图文入口，避免复用真实草稿和会话地址", () => {
  assert.equal(profile.editorUrl, "https://www.xiaoheihe.cn/creator/editor/draft/image_text");
  assert.equal(editor.titleMaxLength, 30);
  assert.deepEqual(editor.modes, ["plain"]);
  assert.equal(editor.labels.tags, "关联话题");
});

test("小黑盒图文分别准备标题、正文与备选标签，纯文本保留分段和链接", () => {
  const draft = {
    title: "夜游更新",
    summary: "未选用的摘要",
    body: "**夜游**已开放。\n\n[查看日志](https://example.org/log)",
    tags: "夜景,灯光",
  };
  const post = renderPost(profile, draft, "1.0", "", {});
  assert.deepEqual(
    editor.fields.map((key) => post[key]),
    ["夜游更新", "夜游已开放。\n\n查看日志 https://example.org/log", "夜景、灯光"],
  );
});

test("图文框中直接粘贴的 Markdown 标记保持原样，段落之间保留空行", () => {
  const draft = { title: "图文", body: "母稿", summary: "", tags: "更新" };
  const body = "# 测试\n\n- 条目一\n- **条目二** 🎮";
  const post = renderPost(profile, draft, "", "", { body });
  const part = post.parts.find(({ field }) => field === "body");
  assert.equal(part.output.text, body);
  assert.equal(part.output.html, "");
  assert.equal(draft.body, "母稿");
});
