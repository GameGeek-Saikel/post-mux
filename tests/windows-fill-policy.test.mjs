import assert from "node:assert/strict";
import test from "node:test";
import { composeUrl } from "../apps/workbench/src/platforms/destination.ts";
import { editorFor } from "../packages/platforms/src/editors/index.ts";
import { builtins, renderPost } from "../packages/platforms/src/render.ts";
import { prepareFill } from "../scripts/windows-fill/policy.mjs";

const channel = "111111111111111111/222222222222222222";
const profile = (platform) => builtins.find((item) => item.id === platform);
const request = (platform, options = {}) => ({
  platform,
  url: composeUrl(profile(platform), platform === "discord" ? channel : ""),
  title: editorFor(platform).fields.includes("title") ? "标题" : "",
  body: "正文",
  summary: "",
  format: editorFor(platform).modes[0],
  confirmed: true,
  ...options,
});

test("内置网页稿的复制与填写内容一致，仅小黑盒多行纯文本附带普通段落", () => {
  const draft = { title: "夜间更新", summary: "", body: "**新功能**\n\n[详情](https://example.org)", tags: "" };
  for (const p of builtins.filter((p) => p.id !== "qq-group")) {
    const { modes, fields } = editorFor(p.id);
    for (const format of modes) {
      const post = renderPost(p, draft, "", "", {}, { format, fields });
      const main = post.parts.find((item) => ["message", "body"].includes(item.field));
      const title = post.parts.find((item) => item.field === "title")?.value ?? "";
      const body = format === "rich" ? main.value : main.output.text;
      const input = request(p.id, { format, body, title });
      const plain = format === "rich" ? main.output.plain : main.output.text;
      const html = format === "rich" ? main.output.html
        : p.id === "heybox" ? "<p>新功能</p><p></p><p>详情 https://example.org</p>" : "";
      const article = p.id === "bilibili-article" && !!html;
      const blocks = format === "rich" ? ["新功能", article ? "详情 https://example.org" : "详情"] : plain.split("\n").filter(Boolean);
      assert.deepEqual(prepareFill(input), {
        platform: p.id, url: input.url, title, plain, html, blocks, format,
        ...(html.includes("<a href=") ? {links:["https://example.org/"]} : {}),
        ...(article || (p.id === "reddit" && html) ? { articleText: blocks.join("\n") } : {}),
      });
    }
  }
  const url = composeUrl(profile("reddit"), "r/Example_42");
  assert.equal(prepareFill(request("reddit", { url })).url, url);
});

test("Reddit 富文本按行核对编号、项目符号和链接文字", () => {
  const body = "## 观察\n\n1. 按 E\n2. 乙\n\n- 3.14\n- 并列项\n\n[试玩](https://itch.io/) 🎮";
  const result = prepareFill(request("reddit", { body }));
  assert.equal(result.articleText, "观察\n1. 按 E\n2. 乙\n• 3.14\n• 并列项\n试玩 🎮");
});

test("专栏核对编号、嵌套列表、段落与外链，保留正文中的数字和句点", () => {
  const body = "## 观察\n\n3. 甲\n4. 乙\n   - 3.14\n   - 并列项\n5. 丙\n\n[试玩](https://itch.io/) 🎮";
  const result = prepareFill(request("bilibili-article", { body }));
  assert.equal(result.articleText, "观察\n3.\n甲\n4.\n乙\n3.14\n并列项\n5.\n丙\n试玩 https://itch.io/ 🎮");
  assert.deepEqual(result.blocks, ["观察", "甲", "乙", "3.14", "并列项", "丙", "试玩 https://itch.io/ 🎮"]);
  assert.throws(() => prepareFill({ ...request("bilibili-article"), articleText: "伪造结果" }), /格式/);
});

test("Windows 辅助填写拒绝自定义、QQ、既有帖子和伪造目标", () => {
  for (const [platform, url] of [
    ["local.forum", "https://example.org/submit"],
    ["qq-group", "https://t.bilibili.com/"],
    ["__proto__", ""],
    ["bilibili", "https://t.bilibili.com.evil.invalid/"],
    ["bilibili", "https://member.bilibili.com/platform/upload/text/new-edit"],
    ["bilibili-article", "https://t.bilibili.com/"],
    ["bilibili-article", "https://member.bilibili.com/platform/upload/text/new-article"],
    ["bilibili-article", "https://member.bilibili.com/platform/upload/text/new-edit?id=123"],
    ["bilibili-article", "https://member.bilibili.com/york/read-editor?"],
    ["heybox", "https://www.xiaoheihe.cn/creator/editor/draft/image_text#x"],
    ["heybox", "https://www.xiaoheihe.cn/creator/editor/draft/image_text/local_123?draft_session_id=abc"],
    ["patreon", "https://www.patreon.com/posts/123/edit"],
    ["patreon", "https://www.patreon.com/posts/new?redirect=elsewhere"],
    ["patreon", "https://www.patreon.com/posts/new\n"],
    ["patreon", "https://www.patreon.com/posts/new --profile-directory=Default"],
    ["afdian", "https://user@afdian.com/edit/article"],
    ["x", "https://www.reddit.com/submit"],
    ["reddit", "https://www.reddit.com/r/test/submit/?type=TEXT&next=foo"],
    ["reddit", "https://www.reddit.com/r/../submit/?type=TEXT"],
    ["reddit", "https://www.reddit.com/r/test%2fsubmit/?type=TEXT"],
    ["discord", "https://discord.com/channels/@me/222222222222222222"],
    ["discord", "https://discord.com/channels/" + channel + "?token=secret"],
    ["discord", "https://discord.com/channels/" + channel + "/333333333333333333"],
    ["discord", "https://discord.com/channels/" + channel + "\r\n"],
    ["discord", "https://discord.com/channels/111/222"],
    ["discord", ""],
  ]) {
    assert.throws(() => prepareFill({ ...request("patreon"), platform, url }), /平台或发布地址/);
  }
});

test("小黑盒只用平台稿生成空段落，不接受调用方指定的 HTML 或旧稿地址", () => {
  const body = "## <b>标题</b> & 🎮\r\n\r\n1. 位置\r\n2. 按 E\r\n";
  const job = prepareFill(request("heybox", { body }));
  assert.equal(job.plain, body.replaceAll("\r\n", "\n"));
  assert.equal(job.html, "<p>## &lt;b&gt;标题&lt;/b&gt; &amp; 🎮</p><p></p><p>1. 位置</p><p>2. 按 E</p><p></p>");
  assert.equal(prepareFill(request("heybox", { body: "单行" })).html, "");
  assert.throws(() => prepareFill(request("heybox", { body, html: "<b>外部输入</b>" })), /格式/);
  assert.throws(() => prepareFill(request("heybox", { body, format: "rich" })), /编辑格式/);
});

test("只允许完整且已明确确认的纯数据请求，禁止越权参数", () => {
  const input = request("patreon");
  const { summary, ...incomplete } = input;
  for (const bad of [
    null, [], incomplete, { ...input, html: "<img>" }, { ...input, keys: ["Enter"] },
    { ...input, confirmed: false }, { ...input, confirmed: "true" }, { ...input, title: 42 },
    { ...input, body: {} }, { ...input, get url() { throw Error("不应访问"); } },
    Object.assign(Object.create({ publish: true }), input),
  ]) {
    assert.throws(() => prepareFill(bad), /请求格式|确认/);
  }
});

test("校验平台字段、标题和消息上限，不截断内容", () => {
  const articleTitle = "玩家在第一扇门前停了三分钟，试玩时该记下什么？";
  assert.equal(prepareFill(request("bilibili-article", { title: articleTitle })).title, articleTitle);
  assert.throws(() => prepareFill(request("bilibili", { title: articleTitle })), /标题过长/);
  assert.throws(() => prepareFill(request("bilibili", { format: "rich" })), /编辑格式/);
  for (const [platform, limit] of [["bilibili", 20], ["heybox", 30], ["reddit", 300], ["patreon", 512]]) {
    const title = "字".repeat(limit);
    assert.equal(prepareFill(request(platform, { title })).title, title);
    assert.throws(() => prepareFill(request(platform, { title: title + "字" })), /标题过长/);
  }
  for (const platform of ["reddit", "heybox", "patreon"]) {
    assert.throws(() => prepareFill(request(platform, { title: " " })), /补充平台标题/);
  }
  for (const platform of ["bilibili", "afdian"]) {
    assert.equal(prepareFill(request(platform, { title: "" })).title, "");
  }
  for (const [platform, body] of [["discord", "a".repeat(2000)], ["x", "字".repeat(140)]]) {
    assert.throws(() => prepareFill(request(platform, { title: "错误" })), /消息框/);
    assert.equal(prepareFill(request(platform, { body })).plain, body);
    assert.throws(() => prepareFill(request(platform, { body: body + "1" })), /长度估算/);
  }
  assert.throws(() => prepareFill(request("x", { format: "rich" })), /编辑格式/);
  assert.throws(() => prepareFill(request("afdian", { summary: "导语" })), /导语/);
  assert.throws(() => prepareFill(request("patreon", { title: "甲\n乙" })), /单行/);
  assert.throws(() => prepareFill(request("patreon", { body: "x".repeat(50_001) })), /过长/);
});

test("富文本正文按可见文字分块，Patreon 导语保持字面值", () => {
  const summary = "A <b> & **原样**\r\n第二行";
  const body = "## 开始\r\n\r\n> 先**检查**格式\r\n\r\n1. 甲\r\n2. 乙\r\n\r\n[链接](https://example.org/log) 和 \"a\"、&lt; 🎮";
  const result = prepareFill(request("patreon", { body, summary }));
  assert.ok(result.html.startsWith("<p>A &lt;b&gt; &amp; **原样**<br>第二行</p><h2>开始</h2>"));
  assert.ok(result.plain.startsWith("A <b> & **原样**\n第二行\n\n开始"));
  assert.deepEqual(result.blocks, ["A <b> & **原样**", "第二行", "开始", "先检查格式", "甲", "乙", '链接 和 "a"、< 🎮']);
  const plain = prepareFill(request("patreon", { body: "**保留**", summary, format: "plain" }));
  assert.equal(plain.html, "");
  assert.equal(plain.plain, "A <b> & **原样**\n第二行\n\n**保留**");
});

test("校验转换前后正文，拒绝注入、提醒、凭据与空内容，反馈不透出原稿", () => {
  for (const options of [
    { body: " \n " }, { body: "![图](file:///image)" }, { body: "藏\u0000字" },
    { title: "token\n" }, { body: "\udfff" }, { body: "<b>不接受原始 HTML</b>" },
    { body: "[点击](javascript:alert(0))" }, { body: "[@eve](https://example.org/)ryone" },
    { title: "authorization: confidential" }, { summary: "＠全体成员" },
    { body: "<@123>" }, { body: "https://example.org/?token=confidential" },
  ]) {
    assert.throws(() => prepareFill(request("patreon", options)), (e) => !e.message.includes("confidential"));
  }
});

test("特殊字段按平台校验，不接收任意点击、跨平台选项和超限标签", () => {
  const valid = { visibility:"仅自己可见", topics:["音乐"], communities:["开发"], repost:"转载请注明作者及出处" };
  assert.deepEqual(prepareFill(request("heybox",{special: valid})).special,valid);
  for (const [id,special] of [
    ["heybox",{visibility:"全部可见"}],["heybox",{publish:"立即发布"}],
    ["bilibili",{topics:["测试","测试2"]}],["reddit",{tags:["a"]}],
    ["patreon",{tags:["重复","重复"]}],["patreon",{tags:["x".repeat(26)]}],
    ["patreon",{tags:["a\nb"]}],["discord",valid],["heybox",{communities:["1","2","3"]}],
  ]) assert.throws(() => prepareFill(request(id,{special})));
});

test("爱发电只接受明确的发布设置，不接受标签或发布动作", () => {
  const special = { plan: "￥9.99 及以上 - 测试", preview: "开启", album: "示例" };
  assert.deepEqual(prepareFill(request("afdian", { special })).special, special);
  for (const invalid of [{ tags: ["标签"] }, { plan: "发布" }, { preview: "确认" }, { album: "a\nb" }, { notice: "包含剧透" }])
    assert.throws(() => prepareFill(request("afdian", { special: invalid })));
});
