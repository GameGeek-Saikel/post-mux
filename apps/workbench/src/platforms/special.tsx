import { Check, Copy, RotateCcw, SlidersHorizontal } from "lucide-react";
import { afdianOptions, declarations, specialRows, suggestions, splitTags, type Setting, type Settings } from "@post-mux/platforms/src/special.ts";
import { variant, withVariant, type Destination, type compose } from "./state.ts";

type Post = ReturnType<typeof compose>["post"];

export function SpecialCopy({ post, notify, inline = false }: { post: Post; inline?: boolean; notify: (message: string) => void }) {
  const rows = specialRows(post.special).filter(row => !inline || ["话题", "标签", "社区"].includes(row.label));
  if (post.settings.flair) rows.push({ label: "Flair（手选）", values: [post.settings.flair] });
  if (!rows.length || post.problems.length) return null;
  return <div className="pm-special-copy">
    {rows.map(({ label, values }) => <div key={label}>
      <span>{label}</span>
      {values.map(value => (
        <button type="button" key={value} aria-label={"复制" + label + " " + value} onClick={async () => {
          try { await navigator.clipboard.writeText(value); notify("已复制" + label); }
          catch { notify("复制失败，请手动选择文本。"); }
        }}><Copy />{value}</button>
      ))}
    </div>)}
  </div>;
}

export const sectionNames: Record<string, string> = {
  bilibili: "关联话题",
  "bilibili-article": "关联话题",
  heybox: "关联与发布设置",
  afdian: "发布设置",
  patreon: "帖子标签",
  reddit: "社区标记",
};

export function SpecialFields({ target, post, write, changeTags, notify }: {
  target: Destination; post: Post; write: (target: Destination) => void;
  changeTags: (tags?: string) => void; notify: (message: string) => void;
}) {
  const id = target.platformId;
  const bili = id === "bilibili" || id === "bilibili-article";
  const box = id === "heybox";
  const afdian = id === "afdian";
  if (!sectionNames[id]) return null;
  const settings = post.settings;
  function update(key: Setting, value?: string) {
    const next: Settings = { ...settings };
    if (value === undefined || (value === "" && key !== "plan")) delete next[key];
    else next[key] = value;
    write(withVariant(target, { settings: next }));
  }
  if (afdian) {
    const custom = settings.plan !== undefined && !afdianOptions.plan.slice(1).some(name => name === settings.plan);
    return <section tabIndex={-1} className="pm-special pm-af-settings">
      <h3><SlidersHorizontal aria-hidden="true" />{sectionNames[id]}</h3>
      <label className="pm-choice">
        <span>选择方案</span>
        <select aria-label="选择方案" value={custom ? "tier" : settings.plan ?? ""}
          onChange={e => update("plan", e.target.value === "tier" ? "" : e.target.value || undefined)}>
          <option value="">保持平台原状</option>
          {afdianOptions.plan.slice(1).map(name => <option key={name}>{name}</option>)}
          <option value="tier">指定赞助档位</option>
        </select>
      </label>
      {custom && <label>档位全名
        <input value={settings.plan} placeholder="￥金额 及以上 - 档位名"
          onChange={e => update("plan", e.target.value)} />
      </label>}
      <label>加入作品集
        <input value={settings.album ?? ""} placeholder="已有作品集全名，留空不变"
          onChange={e => update("album", e.target.value)} />
      </label>
      <label className="pm-choice">
        <span>文字预览</span>
        <select aria-label="文字预览" value={settings.preview ?? ""} onChange={e => update("preview", e.target.value)}>
          <option value="">保持平台原状</option>
          {afdianOptions.preview.slice(1).map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <small>标题和封面所有人可见。仅同步已指定的设置，档位和作品集须与站内名称完全一致。</small>
    </section>;
  }
  const candidates = [...new Set(suggestions(post.tags))];
  const key = bili ? "topic" : "topics";
  const selected = suggestions(settings[key] ?? "");
  return (
    <section tabIndex={-1} className="pm-special">
      <h3><SlidersHorizontal aria-hidden="true" />{sectionNames[id]}</h3>
      {bili || box ? <>
        <div className="pm-associations">
          {box && <label>关联社区 · 最多 2 个
            <input value={settings.communities ?? ""} placeholder="社区名称，用逗号分隔"
              onChange={e => update("communities", e.target.value)} />
          </label>}
          <label>{bili ? "原生话题 · 1 个" : "关联话题 · 最多 5 个"}
            <input value={settings[key] ?? ""} placeholder="输入平台话题全名"
              onChange={e => update(key, e.target.value)} />
          </label>
        </div>
        {candidates.length > 0 && <div className="pm-candidates">
          <span>草稿话题</span>
          {candidates.map(t => <button key={t} type="button" aria-pressed={selected.includes(t)}
            onClick={() => update(key, selected.includes(t) ? selected.filter(v => v !== t).join("、") :
              bili ? t : [...selected, t].join("、"))}>{selected.includes(t) && <Check aria-hidden="true" />}{t}</button>)}
        </div>}
        {!box && <small>留空不关联，辅助填写仅选择唯一同名项。</small>}
      </> : id === "patreon" ? <>
        <label>标签 · {splitTags(post.tags).length} / 50
          <textarea aria-label="Patreon 标签" rows={3} value={post.tags} onChange={e => changeTags(e.target.value)} />
        </label>
        <small>用逗号或换行分隔，每个最多 25 个字符。保留空格和大小写。</small>
        {variant(target).overrides.tags !== undefined &&
          <button onClick={() => changeTags()}><RotateCcw />恢复草稿标签</button>}
      </> : <>
        <label>帖子 Flair
          <input value={settings.flair ?? ""} onChange={e => update("flair", e.target.value)} placeholder="填写要手选的标记" />
        </label>
        <small>各社区选项不同，请在 Reddit 手动选择。</small>
      </>}
      {box && <>
        <div className="pm-declarations">
          {(Object.keys(declarations) as (keyof typeof declarations)[]).map(field => {
            const [label, ...options] = declarations[field];
            return <label className="pm-choice" key={field}>
              <span>{label}</span>
              <select aria-label={label} value={settings[field] ?? ""} onChange={e => update(field, e.target.value)}>
                <option value="">保持平台原状</option>
                {options.map(option => <option key={option}>{option}</option>)}
              </select>
            </label>;
          })}
        </div>
        <small>只同步已选项。社区和话题须与站内名称完全一致，创作计划请在小黑盒确认。</small>
      </>}
      <SpecialCopy post={post} notify={notify} inline />
    </section>
  );
}
