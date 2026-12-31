export const fields = ["title", "body", "tags", "images", "category", "audience", "submit"] as const;
export type Field = (typeof fields)[number];
export const fieldNames: Record<Field, string> = {
  title: "标题",
  body: "正文",
  tags: "标签",
  images: "图片",
  category: "分类",
  audience: "可见范围",
  submit: "发布",
};
export type Kind = "text" | "textarea" | "rich" | "file" | "select" | "button";
export function guarded(field: Field) {
  return field === "audience" || field === "submit";
}
export function optional(field: Field) {
  return field === "tags" || field === "category" || field === "images";
}

// Identifiers below contain structural signals only. Raw labels and node handles never enter storage.
export type Fingerprint = { kind: Kind; signature: string; context: string; count: number };
export type Candidate = {
  key: string;
  kind: Kind;
  label: string;
  name: string;
  hint: string;
  accept: string;
  order: number;
  fingerprint: Fingerprint;
};
export type Binding = { source: "manual" | "auto"; fingerprint: Fingerprint } | { source: "ignore" };
export type Bindings = Partial<Record<Field, Binding>>;
export type Ranked = { candidate: Candidate; score: number; reasons: string[] };
export type Match = {
  field: Field;
  status: "matched" | "review" | "missing" | "guarded" | "ignored" | "stale";
  source: "manual" | "auto" | "ignore";
  chosen: Ranked | null;
  choices: Ranked[];
  reason: string;
};
export type ScanGroup = {
  root: HTMLElement;
  title: string;
  identity: string;
  candidates: Candidate[];
  nodes: Map<string, HTMLElement>;
};
