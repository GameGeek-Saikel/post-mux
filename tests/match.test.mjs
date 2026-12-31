import assert from "node:assert/strict";
import test from "node:test";
import { fields } from "../packages/core/src/fields.ts";
import { matchFields } from "../packages/core/src/match.ts";

function control(key, kind, label, options = {}) {
  const { signature = key, context = "", count = 1, ...signals } = options;
  return {
    key,
    kind,
    label,
    name: "",
    hint: "",
    accept: "",
    order: 0,
    fingerprint: { kind, signature, context, count },
    ...signals,
  };
}
const bind = (c, source = "manual") => ({ source, fingerprint: c.fingerprint });
const results = (candidates, bindings) =>
  Object.fromEntries(matchFields(candidates, bindings).map((m) => [m.field, m]));

test("中英文语义匹配，识别富文本与图片，排除保存草稿", () => {
  for (const lang of ["zh", "en"]) {
    const zh = lang === "zh";
    const controls = [
      control("a", "text", zh ? "标题" : "Title"),
      control("b", zh ? "textarea" : "rich", zh ? "正文" : "Body", { order: 1 }),
      control("c", "text", zh ? "标签" : "Tags", { order: 2 }),
      control("d", "file", zh ? "配图" : "Images", { order: 3, accept: "image/*" }),
      control("e", "select", zh ? "文章分类" : "Category", { order: 4 }),
      control("f", "select", zh ? "可见范围" : "Visibility", { order: 5 }),
      control("g", "button", zh ? "保存草稿" : "Save draft", { name: "submit", order: 6 }),
      control("h", "button", zh ? "发布" : "Publish", { order: 7 }),
    ];
    const matches = matchFields(controls);
    assert.deepEqual(
      matches.map((m) => m.field),
      fields,
    );
    assert.deepEqual(
      matches.map((m) => m.chosen?.candidate.key),
      ["a", "b", "c", "d", "e", "f", "h"],
    );
    assert.deepEqual(
      matches.map((m) => m.status),
      ["matched", "matched", "matched", "matched", "matched", "guarded", "guarded"],
    );
    assert.equal(matches.at(-1).choices.length, 1);
    for (const { choices, reason } of matches) {
      assert.ok(reason);
      assert.ok(
        choices.every(
          (r, i) =>
            r.reasons.length && r.score >= 0 && r.score <= 100 && (!i || choices[i - 1].score >= r.score),
        ),
      );
    }
  }
});

test("结合工具栏、字段名、提示及文件格式，在兼容范围内保留低分候选", () => {
  const result = results([
    control("a", "text", "", { name: "articleTitle", hint: "帖子标题" }),
    control("b", "rich", "", { order: 1, hint: "toolbar" }),
    control("c", "file", "", { accept: ".PNG, .jpg" }),
    control("d", "file", "图片", { accept: "application/pdf" }),
    control("e", "button", "发布预览", { name: "submit" }),
  ]);
  assert.equal(result.title.chosen.candidate.key, "a");
  assert.ok(result.body.chosen.reasons.some((s) => s.includes("工具栏")));
  assert.deepEqual(
    result.images.choices.map((r) => r.candidate.key),
    ["c"],
  );
  assert.equal(result.tags.status, "missing");
  assert.equal(result.tags.choices[0].candidate.key, "a");
  assert.equal(result.submit.status, "missing");
  assert.ok(matchFields([]).every((m) => m.status === "missing" && !m.chosen && !m.choices.length));
});

test("60 分进入待校准，85 分且领先 10 分可匹配，更接近时不擅自选定", () => {
  const first = control("other", "text", "");
  const top = control("a", "text", "Title", { order: 1 });
  const second = control("b", "textarea", "Title", { order: 2 });
  const { title, tags } = results([first, top, second, control("c", "text", "", { hint: "Tags" })]);
  assert.equal(tags.choices[0].score, 60);
  assert.equal(tags.status, "review");
  assert.deepEqual(
    title.choices.slice(0, 2).map((r) => r.score),
    [85, 75],
  );
  assert.equal(title.status, "matched");
  const close = results([first, top, { ...second, name: "title" }]).title;
  assert.equal(close.status, "review");
  assert.equal(close.chosen, null);
});

test("一个控件对应两个用途时交给作者，不能覆盖人工选择", () => {
  const mixed = control("a", "text", "标题 / 标签");
  const ambiguous = results([mixed]);
  for (const m of [ambiguous.title, ambiguous.tags]) {
    assert.equal(m.status, "review");
    assert.equal(m.chosen, null);
  }
  const chosen = results([mixed], { tags: bind(mixed) });
  assert.equal(chosen.tags.source, "manual");
  assert.equal(chosen.tags.status, "matched");
  assert.equal(chosen.title.chosen, null);
  const duplicate = results([mixed], { tags: bind(mixed), title: bind(mixed) });
  assert.equal(duplicate.title.status, "review");
  assert.equal(duplicate.tags.status, "review");
});

test("只能忽略可选项，人工校准不能把可见范围当作分类或把草稿按钮当作发布", () => {
  const visibility = control("a", "select", "谁可以看");
  const draft = control("b", "button", "保存草稿");
  const result = results([visibility, draft, control("c", "text", "标题")], {
    category: bind(visibility),
    submit: bind(draft),
    audience: { source: "ignore" },
    tags: { source: "ignore" },
    title: { source: "ignore" },
  });
  assert.equal(result.category.status, "stale");
  assert.equal(result.submit.status, "missing");
  assert.equal(result.audience.status, "guarded");
  assert.equal(result.audience.source, "auto");
  assert.equal(result.tags.status, "ignored");
  assert.equal(result.title.status, "matched");
});

test("人工记录可选低分候选，ID 和邻居变化后仍按唯一签名复用", () => {
  const original = control("old", "text", "", { context: "before" });
  const moved = control("new", "text", "", { signature: "old", context: "after", order: 1 });
  const rivals = [control("a", "text", "Title"), moved];
  assert.equal(results(rivals).title.chosen.candidate.key, "a");
  const result = results(rivals, { title: bind(original) }).title;
  assert.equal(result.chosen.candidate.key, "new");
  assert.equal(result.source, "manual");
});

test("重复分类仅该项待校准，数量不变且上下文唯一时才可复用", () => {
  const item = (key, context, count = 2) =>
    control(key, "select", "分类", { name: "category", signature: "cat", count, context });
  const a = item("a", "left");
  const b = item("b", "right");
  const other = [control("title", "text", "标题"), control("scope", "select", "可见范围")];
  const raw = matchFields([a, b, ...other]);
  assert.deepEqual(
    raw.filter((m) => m.status === "review").map((m) => m.field),
    ["category"],
  );
  const binding = { category: bind(b) };
  const refreshed = results([item("new-b", "right"), item("new-a", "left"), ...other], binding);
  assert.equal(refreshed.category.chosen.candidate.key, "new-b");
  for (const candidates of [[], [a], [item("a", "right", 1)], [item("a", "right"), b]]) {
    const next = results([...candidates, ...other], binding);
    assert.equal(next.category.status, "stale");
    assert.equal(next.category.chosen, null);
    assert.equal(next.title.status, "matched");
    assert.equal(next.audience.status, "guarded");
  }
});

test("已保存的自动和人工匹配在复制、换型和丢失后均失效，自动项不能改投其他控件", () => {
  const original = control("one", "select", "分类");
  const copy = (key) => control(key, "select", "分类", { signature: "one", count: 2, context: key });
  for (const source of ["manual", "auto"]) {
    const binding = { category: bind(original, source) };
    for (const group of [[copy("a"), copy("b")], [control("one", "text", "分类")], []]) {
      const result = results(group, binding).category;
      assert.equal(result.status, "stale");
      assert.equal(result.source, source);
      assert.equal(result.chosen, null);
    }
  }
  const stronger = control("alt", "select", "分类", { name: "category", hint: "分类" });
  const result = results([original, stronger], { category: bind(original, "auto") });
  assert.equal(result.category.status, "stale");
});
