import { useState } from "react";
import { ScanLine, FileText, Link2 } from "lucide-react";
import { parseProfile, renderPost, type PlatformProfile } from "@post-mux/platforms/src/render.ts";
import { Dialog } from "../dialog.tsx";
import { type Setup } from "../detection/transfer.ts";
import { type Publishing, type Connection, profiles } from "./state.ts";

export const types: Record<string, string> = {
  post: "帖子",
  topic: "主题帖",
  dynamic: "动态",
  article: "图文",
  message: "消息",
  submission: "社区帖",
};
export const labels: Record<string, string> = {
  title: "标题",
  body: "正文",
  tags: "标签",
  images: "图片",
  category: "分类",
  summary: "摘要",
};
export type Config =
  { mode: "add" } | { mode: "import" | "edit"; profile: PlatformProfile } | { mode: "setup"; setup: Setup };
type Props = {
  state: Publishing;
  config: Config;
  close: () => void;
  save: (profile: PlatformProfile, connection?: Connection) => void;
};
function suggestion({
  name,
  locale,
  editorUrl,
  contentType,
}: Pick<Setup, "name" | "locale" | "editorUrl" | "contentType">): PlatformProfile {
  return {
    schemaVersion: 1,
    id: "local." + crypto.randomUUID(),
    name,
    locale,
    contentType,
    ...(editorUrl ? { editorUrl } : {}),
    templates: { title: "{{title}}", body: "{{body}}" },
  };
}
const example = {
  zh: {
    title: "灯塔的第一束光",
    body: "新增两座灯塔，修复雨天的照明问题。",
    summary: "灯塔更新",
    tags: "开发日志",
  },
  en: {
    title: "First light",
    body: "Two new lighthouses and a fix for lighting in the rain.",
    summary: "Lighting update",
    tags: "Devlog",
  },
};
export function ConfigDialog({ state, config, close, save }: Props) {
  const incoming = config.mode === "setup" ? config.setup : null;
  const editing = config.mode === "edit";
  const [initial] = useState(() =>
    "profile" in config
      ? config.profile
      : suggestion(incoming ?? { name: "", locale: "zh-CN", editorUrl: "", contentType: "post" }),
  );
  const collision = config.mode === "import" && state.custom.some((p) => p.id === initial.id);
  const [id] = useState(() => (collision ? "local." + crypto.randomUUID() : initial.id));
  const available = profiles(state).filter((p) => {
    if (!incoming?.mapKey || state.archived.includes(p.id)) return false;
    const expected = ["article", "dynamic"].includes(p.contentType) ? p.contentType : "post";
    if (expected !== incoming.contentType) return false;
    return incoming.lab && p.id.startsWith("local.") && !p.editorUrl;
  });
  const [associate, setAssociate] = useState(
    () =>
      available.find((p) =>
        state.connections.some((c) => c.platformId === p.id && c.mapKey === incoming?.mapKey),
      )?.id ?? "",
  );
  const existing = available.find((p) => p.id === associate);
  const [name, setName] = useState(initial.name + (collision ? "（副本）" : ""));
  const [url, setUrl] = useState(initial.editorUrl ?? "");
  const [locale, setLocale] = useState(initial.locale);
  const [kind, setKind] = useState(initial.contentType);
  const [title, setTitle] = useState(initial.templates?.title ?? "");
  const [body, setBody] = useState(initial.templates?.body ?? "");
  const [error, setError] = useState("");
  const [manualKind, setManualKind] = useState(!Object.hasOwn(types, initial.contentType));
  const lang = (existing?.locale ?? locale).startsWith("en") ? "en" : "zh";
  const build = (): PlatformProfile =>
    existing ??
    parseProfile({
      schemaVersion: 1,
      id,
      name,
      locale,
      contentType: kind,
      ...(url.trim() ? { editorUrl: url.trim() } : {}),
      ...(title || body ? { templates: { ...(title ? { title } : {}), body: body || "{{body}}" } } : {}),
    });
  let preview = "",
    previewError = "";
  try {
    const p = build();
    const sample = renderPost(p, example[lang], "1.2.0", "https://release.example.invalid/v1", {});
    preview = sample.combined;
    previewError = sample.problems.join(" ");
  } catch (e) {
    previewError = e instanceof Error ? e.message : "请核对配置。";
  }
  function submit() {
    try {
      const profile = build();
      if (!existing && state.custom.some((p) => p.id !== profile.id && p.name === profile.name))
        throw Error("已有同名自定义平台，请换个名称。");
      if (incoming?.mapKey) {
        if (!existing && (url.trim() !== incoming.editorUrl || kind !== incoming.contentType))
          throw Error("识别后不能更换入口或内容类型。可改用手动添加。");
        save(profile, {
          platformId: profile.id,
          lab: incoming.lab,
          mapKey: incoming.mapKey,
          revision: incoming.revision,
          ...(incoming.labView ? { labView: incoming.labView } : {}),
        });
      } else save(profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "请核对配置。");
    }
  }
  return (
    <Dialog title={editing ? "编辑平台" : "添加平台"} wide close={close}>
      <form
        className="pm-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {incoming?.mapKey && (
          <div className="pm-map-info">
            <ScanLine />
            本机映射 v{incoming.revision} ·{" "}
            {incoming.fields.map((k) => labels[k]).join("、") || "暂无匹配字段"}
            {!!available.length && (
              <select aria-label="关联方式" value={associate} onChange={(e) => setAssociate(e.target.value)}>
                <option value="">新建自定义平台</option>
                {available.map((p) => (
                  <option key={p.id} value={p.id}>
                    关联到 {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {collision && <p className="pm-alert">ID 已存在。保存时将另存为新平台，保留原配置及历史记录。</p>}
        <div className="pm-config">
          <section>
            {existing ? (
              <>
                <h3>{existing.name}</h3>
                <p>仅更新平台与本机字段映射的关联，保留原模板和所有稿件。</p>
              </>
            ) : (
              <>
                <label>
                  平台名称
                  <input
                    required
                    aria-label="平台名称"
                    maxLength={80}
                    placeholder="例如 模组论坛"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <div className="pm-pair">
                  <label>
                    默认语言
                    <select aria-label="默认语言" value={locale} onChange={(e) => setLocale(e.target.value)}>
                      {[...new Set(["zh-CN", "en", initial.locale])].map((l) => (
                        <option key={l} value={l}>
                          {l === "zh-CN" ? "中文" : l === "en" ? "English" : l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    内容类型
                    <select
                      aria-label="内容类型"
                      disabled={!!incoming?.mapKey}
                      value={manualKind ? "other" : kind}
                      onChange={(e) => {
                        const other = e.target.value === "other";
                        setManualKind(other);
                        setKind(other ? "" : e.target.value);
                      }}
                    >
                      {Object.entries(types).map(([id, label]) => (
                        <option value={id} key={id}>
                          {label}
                        </option>
                      ))}
                      <option value="other">其他</option>
                    </select>
                  </label>
                </div>
                {manualKind && (
                  <label>
                    自定义内容类型
                    <input required value={kind} maxLength={48} onChange={(e) => setKind(e.target.value)} />
                  </label>
                )}
                <label>
                  发帖入口
                  <input
                    aria-label="发帖入口"
                    type="url"
                    readOnly={!!incoming?.mapKey}
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder={incoming?.lab ? "本地模拟发帖页" : "可选，请填写 HTTPS 地址"}
                  />
                </label>
                <label>
                  标题模板
                  <input
                    aria-label="标题模板"
                    value={title}
                    maxLength={300}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="留空沿用母稿标题"
                  />
                </label>
                <label>
                  正文模板
                  <textarea
                    aria-label="正文模板"
                    rows={4}
                    maxLength={10000}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="留空沿用母稿正文"
                  />
                </label>
                <small>
                  支持 {"{{title}}、{{body}}、{{version}}、{{releaseUrl}}"}。配置可导出，请勿填写私密内容。
                </small>
              </>
            )}
          </section>
          <aside>
            <h3>
              <FileText />
              模板预览
            </h3>
            <small>使用虚构的 v1.2.0 更新及示例链接</small>
            <div className="pm-sample">{preview || previewError}</div>
            <p>
              <Link2 /> {existing?.editorUrl || url || (incoming?.lab ? "本地模拟页" : "仅手动复制")}
            </p>
            {editing && (
              <p>模板修改会应用到所有项目中仍在继承的字段。更换入口或内容类型会解除已有的本机映射关联。</p>
            )}
            {config.mode === "import" && (
              <p>已读取 v1 配置。请核对域名和模板。保存不会打开页面或授予发送权限。</p>
            )}
          </aside>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" className="secondary" onClick={close}>
            取消
          </button>
          <button className="primary">{existing ? "关联映射" : "保存平台"}</button>
        </footer>
      </form>
    </Dialog>
  );
}
