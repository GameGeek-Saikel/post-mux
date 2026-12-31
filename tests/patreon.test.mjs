import assert from "node:assert/strict";
import test from "node:test";
import { createRelease } from "../apps/workbench/src/model.ts";
import { compose, initialTarget, withVariant } from "../apps/workbench/src/platforms/state.ts";
import editor from "../packages/platforms/src/editors/patreon.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";

const profile = builtins.find(({ id }) => id === "patreon");

test("Patreon 保留超长标题原稿，正文单独生成富文本和纯文本回退", () => {
  const draft = {
    title: "长".repeat(513),
    summary: "独立导语",
    body: "第一行\n第二行\n\n> **引用**\n\n1. [日志](https://example.org/log)\n2. ~~已修复~~",
    tags: "",
  };
  const { parts } = renderPost(profile, draft, "", "", {});
  const [title, intro, body] = parts;
  assert.equal(editor.titleMaxLength, 512);
  assert.equal(title.output.text, draft.title);
  assert.equal(intro.output.text, draft.summary);
  assert.equal(intro.output.html, "");
  assert.match(body.output.html, /<p>第一行<br>第二行<\/p>/);
  assert.match(body.output.html, /<blockquote><p><strong>引用<\/strong><\/p><\/blockquote>/);
  assert.match(body.output.html, /<ol>.*<a href="https:\/\/example.org\/log">日志<\/a>.*<s>已修复<\/s>/);
  assert.match(body.output.plain, /1\. 日志 https:\/\/example.org\/log\n2\. 已修复/);
  assert.doesNotMatch(body.output.html + body.output.plain, /长长|独立导语/);
});

test("Patreon 分开提供标题、导语和正文，公开稿不带会员导语、下载链接或图片", () => {
  const release = createRelease("1.0", "开发日志");
  Object.assign(release.editions.public.drafts.en, {
    title: "New chapter",
    summary: "Public teaser",
    body: "**Watch** the trailer.",
  });
  release.editions.restricted.assets.push({ id: "member", name: "member.png", src: "" });
  const member = withVariant(
    { ...initialTarget(profile), audience: "restricted" },
    { overrides: { title: "Full chapter", summary: "For members", body: "[File](https://example.org/member)" } },
  );
  const selected = (target) => {
    const { post, frame } = compose(release, profile, target);
    return { fields: editor.fields.map((key) => post[key]), assets: frame.assets.map((a) => a.id) };
  };
  assert.deepEqual(editor.modes, ["rich", "plain"]);
  assert.deepEqual(selected(member), {
    fields: ["Full chapter", "For members", "[File](https://example.org/member)"],
    assets: ["member"],
  });
  assert.deepEqual(selected({ ...member, audience: "public" }), {
    fields: ["New chapter", "Public teaser", "**Watch** the trailer."],
    assets: [],
  });
  assert.deepEqual(selected({ ...member, locale: "zh" }).fields, ["", "", ""]);
  const { post } = compose(release, profile, { ...member, audience: "public" });
  for (const { output } of post.parts) {
    assert.doesNotMatch(output.text + output.html + output.plain, /Full chapter|For members|example.org\/member/);
  }
});
