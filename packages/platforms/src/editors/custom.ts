import type { EditorSpec } from "./types.ts";

export default {
  client: "自定义网页",
  modes: ["markdown", "plain", "rich"],
  fields: ["title", "body", "tags"],
  placeholders: {
    title: "输入帖子标题",
    summary: "填写单独展示的摘要",
    body: "撰写正文…",
    tags: "按论坛要求分隔标签",
    message: "编辑要一次粘贴的完整消息…",
  },
  width: 720,
  font: 16,
  lineHeight: 1.75,
  accent: "currentColor",
  manual: "请按目标页面调整字段顺序和编辑模式。粘贴前核对域名、账号、板块和受众，图片需手动上传。",
  evidence: "通用布局，未核实该站点的字数限制和粘贴效果。请用虚构样稿核对格式。",
} satisfies EditorSpec;
