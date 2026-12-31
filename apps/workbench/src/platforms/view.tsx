import { SpecialFields, sectionNames } from "./special.tsx";
import { AssetPreview } from "../asset-preview.tsx";
import { useState, useEffect, useRef, useMemo } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  CheckCheck,
  Copy,
  ChevronRight,
  ClipboardPaste,
  Download,
  FileText,
  FileUp,
  History,
  Images,
  Target,
  Info,
  Pencil,
  CircleX,
  TriangleAlert,
  Languages,
  Globe,
  Link2,
  ListPlus,
  Plus,
  RotateCcw,
  ScanLine,
  Settings2,
  SkipForward,
  SlidersHorizontal,
  LockKeyhole,
} from "lucide-react";
import { builtins, parseProfile, type PlatformProfile } from "@post-mux/platforms/src/render.ts";
import { current, type Workspace } from "../model.ts";
import { type SaveState } from "../session.ts";
import { Dialog } from "../dialog.tsx";
import { downloadText } from "../files.ts";
import { checkMapping, takeSetup } from "../detection/transfer.ts";
import { ConfigDialog, labels, types, type Config } from "./config.tsx";
import { TargetDialog, ConfirmDialog, HistoryDialog, states } from "./records.tsx";
import {
  compose,
  destinations,
  publishing,
  profiles,
  projectPlatforms,
  setProjectPlatforms,
  restrictedUrls,
  storeTarget,
  variant,
  withVariant,
  writeState,
  type Destination,
  type Entry,
  type Connection,
} from "./state.ts";
import { destinationLabel, destinationTitle, groupNumber, platformName } from "./destination.ts";
import { Presets } from "./presets.tsx";
import { Logo } from "./logo.tsx";
import "./platforms.css";
import type { Field } from "@post-mux/platforms/src/editors/types.ts";
import { PlatformEditor } from "./editor.tsx";
import { WindowsFillDialog, canOfferWindowsFill, offerMedia } from "./windows-fill.tsx";
import { IssueSummary, reviewTarget } from "./issues.tsx";
import { mediaKind, placement } from "@post-mux/platforms/src/media.ts";

type Props = {
  ws: Workspace;
  update: (fn: (prev: Workspace) => Workspace) => void;
  targetId: string;
  select: (id: string) => void;
  queue: (id: string) => void;
  notify: (msg: string) => void;
  setupToken: string;
  handled: () => void;
  status: SaveState;
};
type Modal = "presets" | "edit" | "new" | "history" | "confirm" | "archive" | "archived" | "fill" | null;

function actionLabel(profile: PlatformProfile, entry: string | undefined, lab: boolean) {
  if (lab) return "模拟页";
  if (profile.id === "discord") return entry ? "打开频道" : "设置频道";
  if (profile.id.startsWith("local.")) return entry ? new URL(entry).hostname : "";
  if (profile.id === "bilibili-article") return "写专栏";
  return profile.id === "bilibili" ? "发动态" : "写帖子";
}

function useMapping(connection: Connection | undefined) {
  const [checked, set] = useState<{ key: string; value: Awaited<ReturnType<typeof checkMapping>> }>();
  useEffect(() => {
    if (!connection) return;
    const key = connection.mapKey;
    let live = true;
    function load() {
      void checkMapping(key)
        .then((value) => {
          if (live) set({ key, value });
        })
        .catch(() => {
          if (live) set({ key, value: null });
        });
    }
    load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, [connection?.mapKey, connection?.revision]);
  return checked?.key === connection?.mapKey ? checked?.value : undefined;
}

export function Platforms({
  ws,
  update,
  targetId,
  select,
  queue,
  notify,
  setupToken,
  handled,
  status,
}: Props) {
  const state = publishing(ws);
  const { release } = current(ws);
  // 每次输入只重新解析发生变化的目标，切换更新或受限链接变更时清空缓存。
  const privateLinks = restrictedUrls(ws);
  const cache = useMemo(
    () =>
      new Map<
        string,
        {
          profile: PlatformProfile;
          target: Destination;
          composed: ReturnType<typeof compose>;
        }
      >(),
    [release, JSON.stringify([...privateLinks])],
  );
  const all = destinations(ws).map(({ profile, target }) => {
    const previous = cache.get(target.id);
    const isDefault = (t: Destination) =>
      !t.variants.length && !t.records.length && !t.account && !t.destination;
    const same =
      previous &&
      previous.profile === profile &&
      (previous.target === target ||
        (isDefault(previous.target) &&
          isDefault(target) &&
          previous.target.locale === target.locale &&
          previous.target.audience === target.audience));
    const composed = same ? previous.composed : compose(release, profile, target, privateLinks);
    if (!same) cache.set(target.id, { profile, target, composed });
    return { profile, target, ...composed, review: reviewTarget(profile, target, composed) };
  });
  const selected = all.find((row) => row.target.id === targetId) ?? all[0];
  const connection = state.connections.find((c) => c.lab && c.platformId === selected?.profile.id);
  const mapping = useMapping(connection);
  const [config, setConfig] = useState<Config | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const editorRef = useRef<{ reveal(line: number): void }>(null);
  const rowRef = useRef<HTMLButtonElement>(null);
  const done = all.filter((row) => row.status !== "pending").length;
  useEffect(() => {
    if (!setupToken || config || modal) return;
    let live = true;
    void takeSetup(setupToken)
      .then((setup) => {
        if (live) setConfig({ mode: "setup", setup });
      })
      .catch((e) => {
        if (live) notify(e instanceof Error ? e.message : "无法读取识别结果。");
      })
      .finally(() => {
        if (live) handled();
      });
    return () => {
      live = false;
    };
  }, [setupToken, !!config, !!modal]);
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
    rowRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected?.target.id]);
  useEffect(() => {
    setError("");
  }, [selected?.target.id, selected?.target.locale, selected?.target.audience]);
  function saveProfile(p: PlatformProfile, c?: Connection) {
    const old = state.custom.find((q) => q.id === p.id);
    const internal = builtins.some((q) => q.id === p.id);
    const detach = old && (p.editorUrl !== old.editorUrl || p.contentType !== old.contentType);
    const keep = state.connections.filter((item) => item.platformId !== p.id);
    const next = {
      ...state,
      custom: internal
        ? state.custom
        : old
          ? state.custom.map((q) => (q === old ? p : q))
          : [...state.custom, p],
      connections: c ? [...keep, c] : detach ? keep : state.connections,
    };
    update(prev => setProjectPlatforms(prev, [...projectPlatforms(prev), p.id], next));
    select(p.id);
    setConfig(null);
    setError("");
    notify(
      c ? "已关联本机字段映射，可核对平台稿。" : old ? "平台配置已更新。" : "平台已添加，默认为手动发布。",
    );
  }
  async function importFile(f: File) {
    setError("");
    try {
      if (f.size > 128 * 1024) throw Error("配置文件不能超过 128 KB。");
      const profile = parseProfile(JSON.parse((await f.text()).replace(/^\uFEFF/, "")));
      setConfig({ mode: "import", profile });
    } catch (e) {
      setError(
        "导入失败，" +
          (e instanceof SyntaxError
            ? "JSON 格式有误。"
            : e instanceof Error
              ? e.message
              : "无法读取平台配置。"),
      );
    }
  }
  function close() {
    setConfig(null);
    setModal(null);
  }
  function archive(id: string, hidden: boolean) {
    update((prev) =>
      writeState(prev, {
        ...state,
        archived: hidden ? [...state.archived, id] : state.archived.filter((x) => x !== id),
      }),
    );
    select(hidden ? all.find(r => r.profile.id !== id)?.target.id ?? "" : id);
    close();
  }
  const active = [...new Set(all.map(row => row.profile.id))];
  function apply(ids: string[]) {
    update(prev => setProjectPlatforms(prev, [
      ...ids, ...projectPlatforms(prev).filter(id => state.archived.includes(id)),
    ]));
    select(ids.find(id => !active.includes(id)) ?? (selected && ids.includes(selected.profile.id) ? selected.target.id : ids[0] ?? ""));
    close();
  }
  const rail = (
      <aside className="pm-rail" aria-label="发布目标">
        <div className="pm-list">
          {all.map((row) => {
            const { profile, target, status } = row;
            const { severity, tip } = row.review;
            const name = [platformName(profile.id, profile.name), target.account, target.destination]
              .filter(Boolean)
              .join(" · ");
            const detail = row.changed ? "已变更" : states[status];
            const info = [
              target.locale === "zh" ? "中文" : "English",
              target.audience === "public" ? "公开" : "受限",
              detail,
            ].join(" · ");
            return (
              <button
                key={target.id}
                ref={row === selected ? rowRef : null}
                data-target={target.id}
                data-active={row === selected}
                data-state={status}
                aria-pressed={row === selected}
                aria-label={name}
                data-level={severity}
                aria-description={[info, tip].filter(Boolean).join(" · ")}
                data-tip={[name, info, tip].filter(Boolean).join("\n")}
                onClick={() => select(target.id)}
              >
                <Logo id={profile.id} />
                {profile.id === "bilibili-article" && (
                  <FileText className="pm-article-mark" aria-hidden="true" />
                )}
                {(profile.id.startsWith("local.") || target.id !== profile.id) && (
                  <span className="pm-alias truncate">
                    {target.destination || target.account || profile.name}
                  </span>
                )}
                {severity && (
                  <span className="pm-issue-mark" aria-hidden="true">
                    {severity === "error" ? <CircleX /> : <TriangleAlert />}
                  </span>
                )}
                {(row.changed || status !== "pending" || target.audience === "restricted") && (
                  <span className="pm-badge">
                    {row.changed ? (
                      <Pencil />
                    ) : status === "published" ? (
                      <CheckCheck />
                    ) : status === "skipped" ? (
                      <SkipForward />
                    ) : (
                      <LockKeyhole />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="pm-buttons">
          {done > 0 && (
            <button
              type="button"
              className="pm-progress"
              data-help
              data-tip={"已处理 " + done + " 个目标，共 " + all.length + " 个"}
              aria-label="目标处理进度"
            >
              {done}/{all.length}
            </button>
          )}
          <button
            className="icon-btn"
            aria-label="导入配置"
            data-tip="导入平台配置"
            onClick={() => file.current?.click()}
          >
            <FileUp />
          </button>
          {!!state.archived.length && (
            <button className="icon-btn" aria-label="已归档平台" onClick={() => setModal("archived")}>
              <ArchiveRestore />
            </button>
          )}
          <button
            className="icon-btn"
            aria-label="添加平台"
            data-tip="添加平台或管理组合"
            onClick={() => {
              setError("");
              setModal("presets");
            }}
          >
            <Plus />
          </button>
        </div>
        <input
          type="file"
          hidden
          ref={file}
          aria-label="选择平台配置"
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (f) void importFile(f);
          }}
        />
      </aside>
  );
  const dialogs = <>
      {modal === "presets" && <Presets
        options={profiles(state).filter(p => !state.archived.includes(p.id))}
        active={active}
        presets={state.presets ?? []}
        apply={apply}
        save={presets => {
          update(prev => writeState(prev, { ...publishing(prev), presets }));
          notify("平台组合已更新");
        }}
        close={close}
        custom={() => { close(); setConfig({ mode: "add" }); }}
        importFile={() => { close(); file.current?.click(); }}
      />}
      {config && <ConfigDialog state={state} config={config} close={close} save={saveProfile} />}
      {modal === "archived" && (
        <Dialog title="已归档平台" close={close}>
          {state.custom
            .filter((p) => state.archived.includes(p.id))
            .map((p) => (
              <button key={p.id} className="pm-archived" onClick={() => archive(p.id, false)}>
                <span className="truncate">{p.name}</span>
                <span className="push">
                  <ArchiveRestore />
                  恢复
                </span>
              </button>
            ))}
        </Dialog>
      )}
  </>;
  if (!selected) return (
    <section className="pm-board" aria-label="平台稿与目标">
      {rail}
      <section className="pm-main pm-empty">
        <div aria-hidden="true">{["bilibili", "heybox", "patreon", "discord"].map(id => <Logo key={id} id={id} />)}</div>
        <h2>选择发布平台</h2>
        <p>添加后，本项目的所有更新都会沿用这份平台列表。</p>
        <button className="primary" onClick={() => setModal("presets")}><Plus />添加平台预设</button>
        {!!state.presets?.length && <div className="pm-preset-links">
          {state.presets.map(p => <button key={p.name} className="secondary"
            disabled={p.ids.some(id => state.archived.includes(id))}
            onClick={() => apply(p.ids)}>{p.name} · {p.ids.length}</button>)}
        </div>}
        {error && <p role="alert">{error}</p>}
      </section>
      {dialogs}
    </section>
  );
  const { profile, target, post, history, frame, changed, edition, draft } = selected;
  const inherited = variant(target);
  const mapped = mapping && mapping.revision === connection?.revision ? mapping.fields : [];
  const custom = profile.id.startsWith("local.");
  const excluded = inherited.excluded ?? [];
  const included = selected.selectedAssets;
  const { entry, invalid, fileError, blockFill } = selected.review;
  const problems = post.problems.length > 0 || !!fileError;
  const kinds: Record<string, string> = {
    bilibili: "动态",
    "bilibili-article": "专栏",
    heybox: "图文投稿",
    reddit: "社区帖",
    x: "短帖",
    patreon: "创作者帖子",
    afdian: "文章",
    discord: "频道公告",
    "qq-group": "群消息",
  };
  const description =
    kinds[profile.id] ??
    (Object.hasOwn(types, profile.contentType) ? types[profile.contentType] : profile.contentType);
  const needsChannel = profile.id === "discord" && !entry;
  const qq = profile.id === "qq-group";
  const group = qq ? groupNumber(target.destination) : "";
  const action = qq ? (group ? "复制群号" : "设置群号") : actionLabel(profile, entry, !!connection?.lab);
  const lab = !!connection?.lab;
  const destinationName = destinationTitle(profile.id);
  const hasDestination = custom || qq || ["reddit", "discord"].includes(profile.id);
  const offerFill = !lab && canOfferWindowsFill(profile.id);
  const openTarget = () => {
    if (needsChannel || (qq && !group)) return setModal("edit");
    if (group) {
      void navigator.clipboard?.writeText(group).then(
        () => notify("群号已复制，粘贴到 QQ 搜索栏即可定位。"),
        () => notify("复制失败，请在 QQ 搜索群号 " + group),
      );
      if (!navigator.clipboard) notify("请在 QQ 搜索群号 " + group);
      return;
    }
    if (lab) {
      if (status !== "saved") {
        notify("请等工作台保存完成再打开模拟页。");
        return;
      }
      const [scene = "plain", layout = "duplicate", lang = "zh"] = connection?.labView?.split("/") ?? [];
      const query = new URLSearchParams({
        target: target.id,
        scene,
        layout,
        lang,
        kind: profile.contentType,
      });
      location.assign("./lab.html?" + query.toString());
    } else if (entry && !invalid) window.open(entry, "_blank", "noopener,noreferrer");
    else notify(invalid ? "这是保留的示例域名，请先编辑平台入口。" : "请在客户端中打开目标。");
  };
  function write(next: Destination) {
    update((prev) => storeTarget(prev, next));
  }
  function change(key: Field, text?: string) {
    const overrides = { ...inherited.overrides };
    if (text === undefined) delete overrides[key];
    else overrides[key] = text;
    write(withVariant(target, { overrides }));
  }
  function record(outcome: Entry["state"], link = "") {
    if (outcome === "published" && problems) return;
    write({ ...target, records: [{ at: Date.now(), state: outcome, link, frame }, ...target.records] });
    setModal(null);
    notify(
      outcome === "published"
        ? "已记录手动发布结果。"
        : outcome === "skipped"
          ? "当前平台稿已跳过。"
          : "已恢复为待处理。",
    );
  }
  return (
    <section className="pm-board" aria-label="平台稿与目标">
      {rail}
      {dialogs}
      <section className="pm-main">
        <div className="pm-scroll" ref={scroll}>
          {error && (
            <div className="pm-alert" role="alert">
              {error}
              <button onClick={() => setError("")}>关闭</button>
            </div>
          )}
          <div className="pm-heading">
            <h1 className="truncate">{platformName(profile.id, profile.name)}</h1>
            <button
              className="icon-btn"
              type="button"
              aria-label="平台说明"
              data-help
              data-tip={description + " · " + post.hint}
            >
              <Info />
            </button>
            <span className="flex-spacer" />
            {sectionNames[profile.id] && (
              <button className="pm-settings-link" type="button" onClick={() => {
                const section = scroll.current?.querySelector<HTMLElement>(".pm-special");
                section?.focus({ preventScroll: true });
                section?.scrollIntoView({ block: "start" });
              }}>
                <SlidersHorizontal />{sectionNames[profile.id]}
              </button>
            )}
            <button
              className="icon-btn"
              onClick={() => queue(target.id)}
              aria-label="加入发布队列"
              data-tip="加入发布队列 · 逐项确认"
            >
              <ListPlus />
            </button>
            <button
              className="icon-btn"
              onClick={() => setModal("history")}
              aria-label="历史记录"
              data-tip={history.length ? "历史记录 · " + history.length : "历史记录"}
            >
              <History />
            </button>
          </div>
          <IssueSummary review={selected.review} key={target.id} locate={(line) => editorRef.current?.reveal(line)} />
          <div className="pm-grid">
            <PlatformEditor
              settings={<SpecialFields target={target} post={post} write={write} changeTags={value => change("tags", value)} notify={notify} />}
              ref={editorRef}
              key={JSON.stringify([
                target.id,
                target.locale,
                target.audience,
                target.account,
                target.destination,
              ])}
              profile={profile}
              target={target}
              post={post}
              draft={draft}
              version={release.version}
              assets={included}
              mapped={mapped}
              changed={changed}
              change={change}
              layout={(editor) => write(withVariant(target, { editor }))}
            />
            <aside className="pm-meta" aria-label="目标设置">
              <h3><Target aria-hidden="true" />目标设置</h3>
              <div className="pm-pair">
                <label className="pm-choice">
                  <span><Languages />稿件语言</span>
                  <select
                    aria-label="稿件语言"
                    value={target.locale}
                    onChange={(e) => write({ ...target, locale: e.target.value === "en" ? "en" : "zh" })}
                  >
                    <option value="zh">中文</option>
                    <option value="en">English</option>
                  </select>
                </label>
                <label className="pm-choice">
                  <span>{target.audience === "restricted" ? <LockKeyhole /> : <Globe />}目标受众</span>
                  <select
                    aria-label="目标受众"
                    value={target.audience}
                    onChange={(e) =>
                      write({ ...target, audience: e.target.value === "restricted" ? "restricted" : "public" })
                    }
                  >
                    <option value="public">公开</option>
                    <option value="restricted">受限</option>
                  </select>
                </label>
              </div>
              {target.audience === "restricted" && (
                <div className="pm-warning">
                  <LockKeyhole />
                  请在平台核对可见范围
                </div>
              )}
              {hasDestination && <div className="pm-account">
                <button
                  onClick={() => setModal("edit")}
                  aria-label={destinationName}
                  data-tip={[custom && target.account, target.destination].filter(Boolean).join(" · ") ||
                    (needsChannel ? "设置 Discord 频道链接" : "可选备注，不会切换登录账号")}
                >
                  {(!custom || !target.account) && !target.destination && !needsChannel ? (
                    <span className="truncate">{destinationName}（可选）</span>
                  ) : (
                    <span className="pm-target-values">
                      {custom && target.account && <span>账号<b className="truncate">{target.account}</b></span>}
                      {(target.destination || needsChannel) && (
                        <span>{destinationLabel(profile.id)}<b className="truncate">{target.destination || "待设置"}</b></span>
                      )}
                    </span>
                  )}
                  <ChevronRight className="push" />
                </button>
                <button className="icon-btn" onClick={() => setModal("new")} aria-label={custom ? "新增目的地" : "新增" + destinationName}>
                  <Plus />
                </button>
              </div>}
              <label className="pm-url">
                <Link2 />
                <input
                  value={inherited.releaseUrl}
                  aria-label="发布链接"
                  maxLength={2048}
                  placeholder="发布链接（可选）"
                  onChange={(e) => write(withVariant(target, { releaseUrl: e.target.value }))}
                />
                {inherited.releaseUrl.trim() &&
                  !problems &&
                  !post.combined.includes(inherited.releaseUrl.trim()) && (
                    <small>整稿未包含此链接。请检查正文覆盖或模板中的 {"{{releaseUrl}}"}。</small>
                  )}
              </label>
              {(!!edition.assets.length || !!selected.tables.length) && (
                <div className="pm-pictures">
                  <h3>
                    <Images aria-hidden="true" />素材与附件
                    <button
                      className="icon-btn"
                      type="button"
                      data-help
                      aria-label="配图说明"
                      data-tip="勾选本平台要填写的文件。取消勾选不会删除母稿素材。"
                    >
                      <Info />
                    </button>
                  </h3>
                  <div>
                    {[...edition.assets, ...selected.tables].map((a, i) => (
                      <a href={a.src} key={a.id} download={a.name} data-tip={"下载素材 · " + a.name}>
                        <AssetPreview asset={a} />
                        <span>{i + 1}</span>
                        <Download />
                      </a>
                    ))}
                  </div>
                  {offerMedia(profile.id) && <section className="pm-media-plan">
                    {edition.assets.map(a => <label key={a.id}>
                      <input type="checkbox" checked={!excluded.includes(a.id)}
                        onChange={e => write(withVariant(target, { excluded: e.target.checked
                          ? excluded.filter(id => id !== a.id) : [...excluded, a.id] }))} />
                      <span>{a.name}</span><small>{placement(profile.id, mediaKind(a.src)) || "不兼容"}</small>
                    </label>)}
                    {fileError && <p role="alert">错误 · {fileError}</p>}
                  </section>}
                </div>
              )}
              {connection && (
                <div className="pm-mapping" data-mapping={mapping?.revision}>
                  <strong>
                    <ScanLine />
                    本机映射 {mapping ? "v" + mapping.revision : ""}
                  </strong>
                  {mapping ? (
                    <>
                      <p>{mapping.fields.map((k) => labels[k]).join("、") || "暂无已确认字段"}</p>
                      {mapping.revision !== connection.revision ? (
                        <p className="pm-warning">映射已更新，请从识别页重新关联。</p>
                      ) : (
                        <small>上次识别的字段，仅供手动核对。</small>
                      )}
                    </>
                  ) : (
                    <p>{mapping === null ? "无法读取映射，请重新识别。" : "正在核对字段…"}</p>
                  )}
                </div>
              )}
              {custom && (
                <div className="pm-destination">
                  <button
                    className="icon-btn"
                    aria-label="编辑平台"
                    onClick={() => setConfig({ mode: "edit", profile })}
                  >
                    <Settings2 />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label="导出配置"
                    onClick={() =>
                      downloadText(JSON.stringify(parseProfile(profile), null, 2), profile.id + ".json")
                    }
                  >
                    <Download />
                  </button>
                  <button className="icon-btn" aria-label="归档平台" onClick={() => setModal("archive")}>
                    <Archive />
                  </button>
                </div>
              )}
            </aside>
          </div>
        </div>
        <footer className="pm-actions">
          {selected.status === "pending" ? (
            <button
              className="icon-btn"
              aria-label="跳过"
              data-tip="跳过当前目标"
              onClick={() => record("skipped")}
            >
              <SkipForward />
            </button>
          ) : (
            <button className="icon-btn" aria-label="恢复待处理" onClick={() => record("pending")}>
              <RotateCcw />
            </button>
          )}
          <span className="flex-spacer" />
          {offerFill && (
            <button
              className="icon-btn pm-fill-trigger"
              type="button"
              aria-label="Windows 辅助填写"
              aria-haspopup="dialog"
              data-tip={
                !entry || invalid
                  ? "请先设置有效的发布目的地"
                  : blockFill
                    ? "请先处理平台稿中的问题"
                    : "Windows 辅助填写 · 在 Edge 打开并粘贴，需确认风险"
              }
              disabled={!entry || blockFill}
              onClick={() => setModal("fill")}
            >
              <ClipboardPaste />
            </button>
          )}
          {(lab || entry || needsChannel || qq) && (
            <button
              className="secondary"
              onClick={openTarget}
              aria-label={qq ? action : "打开目标"}
              data-tip={
                qq
                  ? group
                    ? "复制 " + group + " 到 QQ 搜索栏，会替换剪贴板中的稿件"
                    : "填写群号，便于在 QQ 搜索群聊"
                  : lab
                    ? "打开本地模拟页"
                    : needsChannel
                      ? "填写目标文字频道链接"
                      : "打开 " +
                        entry +
                        (profile.id === "patreon"
                          ? " · 打开即可能生成空白草稿"
                          : " · 请核对账号，平台可能自动保存")
              }
              disabled={invalid}
            >
              {group ? <Copy /> : needsChannel || qq ? <Settings2 /> : <ArrowUpRight />}
              <span className="truncate">{action}</span>
            </button>
          )}
          {selected.status === "pending" && (
            <button
              className="primary"
              data-tip="仅记录手动发布结果"
              onClick={() => setModal("confirm")}
              disabled={problems}
            >
              <CheckCheck />
              标记已发布
            </button>
          )}
          {selected.status !== "pending" && (
            <span className={"pm-tag " + selected.status}>{states[selected.status]}</span>
          )}
        </footer>
      </section>
      {(modal === "edit" || modal === "new") && (
        <TargetDialog
          mode={modal}
          target={target}
          all={all.map((row) => row.target)}
          close={close}
          save={(t) => {
            write(t);
            select(t.id);
            close();
          }}
        />
      )}
      {modal === "confirm" && (
        <ConfirmDialog
          platformId={profile.id}
          frame={frame}
          close={close}
          save={(url) => record("published", url)}
        />
      )}
      {modal === "fill" && offerFill && entry && !blockFill && (
        <WindowsFillDialog
          assets={included}
          profile={profile}
          target={target}
          post={post}
          url={entry}
          close={close}
          notify={notify}
        />
      )}
      {modal === "history" && <HistoryDialog platformId={profile.id} entries={history} close={close} />}
      {modal === "archive" && (
        <Dialog title="归档平台" close={close}>
          <p>将从所有项目中隐藏「{profile.name}」和它的目的地。稿件与历史记录会保留，可从已归档平台恢复。</p>
          <footer>
            <button className="secondary" onClick={close}>
              取消
            </button>
            <button className="primary" onClick={() => archive(profile.id, true)}>
              确认归档
            </button>
          </footer>
        </Dialog>
      )}
    </section>
  );
}
