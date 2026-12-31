import afdian from "./afdian.ts";
import bilibili from "./bilibili.ts";
import bilibiliArticle from "./bilibili-article.ts";
import custom from "./custom.ts";
import discord from "./discord.ts";
import heybox from "./heybox.ts";
import patreon from "./patreon.ts";
import qq from "./qq-group.ts";
import reddit from "./reddit.ts";
import x from "./x.ts";
import type { EditorSpec, Field, Format } from "./types.ts";

const editors: Record<string, EditorSpec> = {
  afdian,
  bilibili,
  "bilibili-article": bilibiliArticle,
  discord,
  heybox,
  patreon,
  "qq-group": qq,
  reddit,
  x,
};

export type Preferences = { format: Format; fields: readonly Field[] };

export function editorFor(id: string): EditorSpec {
  return editors[id] ?? custom;
}

export function validLayout(id: string, layout: Preferences) {
  const spec = editorFor(id);
  if (!spec.modes.includes(layout.format) || !Array.isArray(layout.fields)) return false;
  const fields = layout.fields;
  if (spec !== custom) return JSON.stringify(fields) === JSON.stringify(spec.fields);
  if (fields.length === 1) return fields[0] === "message";
  return (
    fields.includes("title") &&
    fields.includes("body") &&
    new Set(fields).size === fields.length &&
    fields.every((key) => ["title", "summary", "body", "tags"].includes(key))
  );
}
