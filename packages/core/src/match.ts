import {
  fields,
  fieldNames,
  guarded,
  optional,
  type Binding,
  type Bindings,
  type Candidate,
  type Field,
  type Fingerprint,
  type Kind,
  type Match,
  type Ranked,
} from "./fields.ts";

const terms: Record<Field, RegExp> = {
  title: /标题|题目|主题|\b(?:title|subject|headline)\b/,
  body: /正文|内容|文案|写点什么|\b(?:body|content|message|write your update)\b/,
  tags: /标签|话题|关键词|关键字|逗号分隔|\b(?:tags?|hashtags?|keywords?|separate with commas)\b/,
  images: /图片|图像|配图|照片|封面|\b(?:images?|photos?|pictures?|cover)\b/,
  category: /分类|类别|板块|分区|关联游戏|\b(?:categor(?:y|ies)|section|forum|board|flair|game)\b/,
  audience: /可见|受众|谁可以看|权限|隐私|\b(?:audience|visibility|privacy|access)\b/,
  submit: /发布|发帖|发表|投稿|发送|提交|\b(?:publish|post|submit|send)\b/,
};

// 缺少权重表示控件类型不兼容。低分的兼容候选仍可供作者选择。
const weights: Record<Field, Partial<Record<Kind, number>>> = {
  title: { text: 25, textarea: 15, rich: 15 },
  body: { textarea: 25, rich: 25, text: 15 },
  tags: { text: 25, textarea: 15, select: 15 },
  images: { file: 25 },
  category: { select: 25, text: 15 },
  audience: { select: 25, button: 20 },
  submit: { button: 25 },
};
const controls: Record<Kind, string> = {
  text: "单行输入框",
  textarea: "多行输入框",
  rich: "富文本区域",
  select: "选择菜单",
  file: "文件控件",
  button: "操作按钮",
};
const nonSubmit = /草稿|保存|预览|取消|删除|撤销|\b(?:draft|save|preview|cancel|delete|undo)\b/;
const acceptsImage = /^(?:image\/[^,]+|\.(?:png|jpe?g|gif|webp|avif|bmp|heic))$/i;

function tokens(value: string) {
  return value
    .normalize("NFKC")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .toLowerCase();
}

function rank(field: Field, candidate: Candidate, firstText: number, last: number): Ranked | null {
  const { kind, order } = candidate;
  const base = weights[field][kind];
  if (!base) return null;
  const label = tokens(candidate.label);
  const name = tokens(candidate.name);
  const hint = tokens(candidate.hint);
  const signals = [label, name, hint].join(" ");
  if (field !== "audience" && terms.audience.test(signals)) return null;
  if (field === "submit" && nonSubmit.test(signals)) return null;

  const pattern = terms[field];
  const reasons: string[] = [];
  let score = base;
  function add(points: number, reason: string) {
    score += points;
    reasons.push(reason);
  }
  const labeled = pattern.test(label);
  if (labeled) add(60, "控件文案指向" + fieldNames[field]);
  if (pattern.test(name)) add(labeled ? 7 : 45, "字段名与用途相符");
  if (pattern.test(hint)) add(labeled ? 3 : 35, "输入提示与用途相符");
  if (field === "images" && candidate.accept.trim()) {
    const types = candidate.accept.split(",").map((s) => s.trim());
    if (types.some((t) => acceptsImage.test(t))) add(60, "允许选择图片");
    else if (!types.includes("*/*")) return null;
  }
  if (field === "body" && kind !== "text" && /\btoolbar\b/.test(hint)) add(60, "邻近格式工具栏");
  if (field === "title" && order === firstText) add(4, "首个文本控件");
  if (field === "body" && order > firstText) add(4, "位于首个文本控件之后");
  if (field === "submit" && order === last) add(4, "位于表单末尾");
  reasons.push(controls[kind]);
  return { candidate, score: Math.min(100, score), reasons };
}

function relocate(choices: Ranked[], saved: Fingerprint) {
  const same = choices.filter(
    ({ candidate: c }) => c.kind === saved.kind && c.fingerprint.signature === saved.signature,
  );
  if (
    !saved.signature ||
    same.length !== saved.count ||
    same.some(({ candidate: c }) => c.fingerprint.count !== saved.count)
  )
    return;
  if (saved.count === 1 && !saved.signature.endsWith(".-")) return same[0];
  // 不能靠顺序从多个相同控件中猜一个。相邻结构也必须能唯一定位。
  const nearby = same.filter((c) => saved.context && c.candidate.fingerprint.context === saved.context);
  if (nearby.length === 1) return nearby[0];
}

function decide(field: Field, choices: Ranked[], binding?: Binding): Match {
  const result = (
    status: Match["status"],
    reason: string,
    chosen: Ranked | null = null,
    source: Match["source"] = "auto",
  ): Match => ({ field, status, source, chosen, choices, reason });
  if (binding?.source === "ignore" && optional(field)) {
    return result("ignored", "已忽略可选字段", null, "ignore");
  }
  const [best, next] = choices;
  if (binding?.source === "auto" || (binding?.source === "manual" && !guarded(field))) {
    const previous = relocate(choices, binding.fingerprint);
    if (!previous) return result("stale", "原控件已变化或无法唯一定位", null, binding.source);
    if (binding.source === "manual") return result("matched", "沿用人工校准", previous, "manual");
    if (previous !== best || previous.score < 60) return result("stale", "原自动匹配已失效");
  }
  if (!best || best.score < 60) return result("missing", "未找到足够可信的控件");
  if (guarded(field)) return result("guarded", "仅供定位，仍需独立核验", best);
  if (next && best.score - next.score < 10) return result("review", "前两名相差不足 10 分");
  if (best.score < 85) return result("review", "匹配依据不足，请确认用途");
  return result("matched", best.reasons.slice(0, 2).join("，"), best);
}

/** 在单个编辑器内评分。只引用传入的候选，不读取页面或修改已保存的映射。 */
export function matchFields(candidates: Candidate[], bindings: Bindings = {}): Match[] {
  let firstText = Infinity;
  let last = -1;
  for (const c of candidates) {
    if (weights.body[c.kind]) firstText = Math.min(firstText, c.order);
    last = Math.max(last, c.order);
  }
  const results = fields.map((field) => {
    const choices = candidates
      .map((c) => rank(field, c, firstText, last))
      .filter((r): r is Ranked => r !== null)
      .sort((a, b) => b.score - a.score || a.candidate.order - b.candidate.order);
    return decide(field, choices, bindings[field]);
  });
  // 自动候选不得挤占已校准的字段。多个互斥用途都由人工指定时也要消除冲突。
  const claims = new Map<string, Match[]>();
  for (const match of results) {
    const target = match.chosen ?? (match.status === "review" ? match.choices[0] : null);
    if (!target) continue;
    const key = target.candidate.key;
    const owners = claims.get(key) ?? [];
    owners.push(match);
    claims.set(key, owners);
  }
  for (const owners of claims.values()) {
    if (owners.length < 2) continue;
    const manual = owners.filter((m) => m.source === "manual");
    for (const m of owners) {
      if (guarded(m.field) || (manual.length === 1 && manual[0] === m)) continue;
      m.status = "review";
      m.chosen = null;
      m.reason = "同一控件对应多个字段，请校准";
    }
  }
  return results;
}
