export type Format = "plain" | "markdown" | "rich";
export type Field = "title" | "summary" | "body" | "tags" | "message";
export type Tool =
  "bold" | "italic" | "strike" | "heading" | "bullet" | "ordered" | "quote" | "code" | "link" | "rule";
export type EditorSpec = {
  titleRows?: number;
  titleMaxLength?: number;
  tools?: readonly Tool[];
  counter?: boolean;
  client: string;
  modes: readonly Format[];
  fields: readonly Field[];
  labels?: Partial<Record<Field, string>>;
  placeholders: Partial<Record<Field, string>>;
  width: number;
  font: number;
  lineHeight: number;
  accent: string;
  manual: string;
  evidence: string;
  source?: string;
  count?: (text: string) => { label: string; warning?: string; used?: number };
};
