import assert from "node:assert/strict";
import test from "node:test";
import discord from "../packages/platforms/src/editors/discord.ts";
import { formatText } from "../packages/platforms/src/format.ts";

test("Discord 单框消息默认复制 Markdown，估算包含格式符号和换行", () => {
  assert.deepEqual(discord.fields, ["message"]);
  assert.deepEqual(discord.modes, ["markdown", "plain"]);
  assert.equal(discord.count("**更新**\r\n🎉").label, "消息长度估算 9 / 2000");
  assert.equal(discord.font * discord.lineHeight, 22);
  assert.ok(discord.tools.includes("strike"));
  assert.equal(discord.placeholders.message, "给 #频道发消息");
});

test("Discord 预览保留下划线、次要文字和空行，复制时保留原始 Markdown", () => {
  const source = "__**更新**__\n-# 仅供 **测试**\n下一行\n\n\n#### 日志";
  const output = formatText(source, "markdown", true);
  assert.equal(output.text, source);
  assert.deepEqual(output.issues, []);
  assert.equal(
    output.html,
    "<p><u><strong>更新</strong></u><br><small>仅供 <strong>测试</strong></small><br>下一行</p><br><br><p>#### 日志</p>",
  );
  assert.equal(formatText(source, "plain", true).text, "更新\n仅供 测试\n下一行\n\n\n日志");
  const other = formatText("__更新__\n\n#### 日志", "markdown");
  assert.equal(other.html, "<p><strong>更新</strong></p><h4>日志</h4>");
});

test("Discord 不解析代码中的格式标记，拦截 HTML、危险链接和图片资源", () => {
  const sample = "`__普通代码__`\n\\-# 保留\n-# 字符 & < 2";
  const rendered = formatText(sample, "markdown", true);
  assert.match(rendered.html, /<code>__普通代码__<\/code><br>-# 保留/);
  assert.match(rendered.html, /<small>字符 &amp; &lt; 2<\/small>/);
  for (const bad of ["-# <img src=x onerror=alert(1)>", "__[链接](javascript:alert(1))__"]) {
    const blocked = formatText(bad, "markdown", true);
    assert.ok(blocked.issues.length);
    assert.doesNotMatch(blocked.html, /<img|javascript:/);
  }
  const safe = formatText("-# ![图](https://example.invalid/asset)", "markdown", true);
  assert.equal(safe.text, "-# [图](https://example.invalid/asset)");
});

test("Discord 区分普通账号、Nitro Basic 和 Nitro 的消息上限", () => {
  const full = "a".repeat(2000);
  assert.equal(discord.count(full).warning, undefined);
  assert.match(discord.count(full + "b").warning, /Nitro Basic/);
  assert.match(discord.count(full + full).warning, /Nitro Basic/);
  assert.match(discord.count(full + full + "c").warning, /4000/);
});
