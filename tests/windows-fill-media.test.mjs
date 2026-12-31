import test from "node:test";
import assert from "node:assert/strict";
import { prepareFill } from "../scripts/windows-fill/policy.mjs";
import { builtins } from "../packages/platforms/src/render.ts";
import { formatPlatformText } from "../packages/platforms/src/format.ts";
import { mediaError,validateMedia } from "../packages/platforms/src/media.ts";

const table = "| 人 | 分数 |\n| --- | --- |\n| 甲 | 0 |\n| 乙 | |";
const body = "![图][a] · [详情][b]\n\n" + table + "\n\n[a]: https://example.org/a.png\n[b]: https://example.org/b";
const job = platform => ({
  platform, title: "测试", body, format: "rich", confirmed: true, summary: "",
  url: builtins.find(item => item.id === platform).editorUrl,
});
test("远程素材与引用保留地址，转换表格保留空单元格", () => {
  const post = prepareFill(job("patreon"));
  assert.deepEqual(post.links, ["https://example.org/a.png","https://example.org/b"]);
  assert.doesNotMatch(post.html, /<img|<td|<pre/);
  assert.deepEqual(post.blocks.slice(-2), ["人：甲 · 分数：0","人：乙 · 分数：—"]);
  const reddit = prepareFill(job("reddit"));
  assert.equal(reddit.tables, 1);
  assert.match(reddit.articleText, /人\n分数\n甲\n0/);
  const chat = formatPlatformText(body,"markdown","discord");
  assert.match(chat.text,/^\[图\]\(https:\/\/example.org\/a.png\)/);
  assert.doesNotMatch(chat.text, /\[b\]:|!\[|\| ---|\n$/);
  assert.equal(formatPlatformText(chat.text,"markdown","discord").text,chat.text);
});
test("显式确认文件传输，拒绝本机路径、伪造格式和平台不支持的组合", () => {
  const src = "data:text/plain;base64,dGVzdA==";
  const input = {...job("patreon"), media:[{name:"../a.exe",src}]};
  assert.throws(()=>prepareFill(input));
  assert.equal(prepareFill(input,true).files[0].name,"___a.txt");
  assert.throws(()=>prepareFill({...input,media:[{path:"C:/test.txt",src}]},true));
  assert.throws(()=>validateMedia("data:image/png;base64,dGVzdA=="));
  assert.throws(()=>validateMedia("file:///private"));
  assert.ok(mediaError("reddit",[src],"rich"));
  assert.equal(mediaError("discord",[src],"markdown"),"");
});

test("PDF、TXT 只交给已适配的附件入口，其他目标提示排除文件", () => {
  const media = [
    {name:"harbor.pdf", src:"data:application/pdf;base64,JVBERi0xLjQK"},
    {name:"harbor.txt", src:"data:text/plain;base64,VGVzdA=="},
  ];
  for (const {id} of builtins.filter(p => p.id !== "qq-group")) {
    for (const item of media) {
      const issue = mediaError(id,[item.src],"rich");
      if (id === "discord" || id === "patreon") assert.equal(issue,"");
      else assert.match(issue,/PDF、TXT/);
    }
  }
  const result = prepareFill({...job("patreon"),media},true);
  assert.deepEqual(result.files.map(f => [f.kind,f.name]),[["attachment","harbor.pdf"],["attachment","harbor.txt"]]);
});
