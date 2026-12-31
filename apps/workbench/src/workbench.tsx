import { AssetPreview } from "./asset-preview.tsx";
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  FilePenLine,
  ChevronRight,
  CircleHelp,
  ClipboardPenLine,
  Download,
  FileDown,
  FileJson,
  FlaskConical,
  Folder,
  Globe2,
  ImagePlus,
  Import,
  ListChecks,
  LockKeyhole,
  Menu,
  PanelRight,
  PanelsTopLeft,
  Pencil,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Boundaries } from "./boundaries.tsx";
import { ProjectTree } from "./project-tree.tsx";
import { manage, promote, temporaryArticle } from "./library.ts";
import { Editor } from "./editor.tsx";
import { restrictedUrls, includesRestricted } from "./platforms/state.ts";
import { Platforms } from "./platforms/view.tsx";
import { QueueArea } from "./queue/view.tsx";
import { listenForSetup } from "./detection/transfer.ts";
import { Dialog, MetaDialog, kinds, type MetaMode } from "./dialog.tsx";
import { download, readAsset } from "./files.ts";
import { useSession } from "./session.ts";
import {
  createProject,
  createRelease,
  current,
  parseMarkdown,
  parseWorkspace,
  type Workspace,
  type Release,
  type Draft,
  type Edition,
  type Asset,
} from "./model.ts";

type Pending = { file: string } & ({ ws: Workspace } | { draft: Draft });
type Modal = MetaMode | "help" | "import" | "asset" | null;

function changeRelease(ws: Workspace, patch: Partial<Release>): Workspace {
  return {
    ...ws,
    projects: ws.projects.map((p) =>
      p.id !== ws.projectId
        ? p
        : {
            ...p,
            releases: p.releases.map((r) =>
              r.id !== ws.releaseId ? r : { ...r, ...patch, updatedAt: Date.now() },
            ),
          },
    ),
  };
}
function Tags({ value, change }: { value: string; change: (tags: string) => void }) {
  const [input, setInput] = useState("");
  const tags = value
    .split(/[,，\n]/)
    .map((t) => t.trim())
    .filter(Boolean);
  function commit(text: string) {
    const extra = text
      .split(/[,，\n]/)
      .map((t) => t.trim().replace(/^#/, ""))
      .filter(Boolean);
    if (extra.length) change(Array.from(new Set([...tags, ...extra])).join(","));
    setInput("");
  }
  return (
    <div className="tags">
      {tags.map((tag, i) => (
        <span key={i}>
          {tag}
          <button
            data-tip={"移除标签 " + tag}
            aria-label={"移除标签 " + tag}
            onClick={() => change(tags.filter((_, j) => j !== i).join(","))}
          >
            <X />
          </button>
        </span>
      ))}
      <input
        aria-label="添加标签"
        data-tip="添加标签，按回车确认"
        placeholder="+"
        value={input}
        onBlur={(e) => commit(e.target.value)}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (!e.nativeEvent.isComposing && ["Enter", ",", "，"].includes(e.key)) {
            e.preventDefault();
            commit(input);
          }
          if (e.key === "Backspace" && !input) change(tags.slice(0, -1).join(","));
        }}
      />
    </div>
  );
}

export function Workbench({ initial, needsSave }: { initial: Workspace; needsSave: boolean }) {
  const { ws, update, status, flush, failure, readLatest } = useSession(initial, needsSave);
  const [blank] = useState(() => createProject("", "", kinds[0]!));
  const hasArticle = !!ws.releaseId;
  const project = ws.projects.find(p => p.id === ws.projectId) ?? blank;
  const release = project.releases.find(r => r.id === ws.releaseId) ?? blank.releases[0]!;
  const edition = release.editions[ws.audience];
  const draft = edition.drafts[ws.locale];
  const [modal, setModal] = useState<Modal>(null);
  const [panel, setPanel] = useState<"nav" | "side" | null>(null);
  const drawerClose = useRef<HTMLButtonElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement | null>(null);
  const [menu, setMenu] = useState(false);
  const [previewImage, setPreviewImage] = useState<Asset | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [focus, setFocus] = useState(false);
  const [platforms, setPlatforms] = useState(() => /^#(?:platforms|setup)(?:=|$)/.test(location.hash));
  const [targetId, setTargetId] = useState(() =>
    location.hash.startsWith("#platforms=") ? location.hash.slice(11) : "",
  );
  const [setupToken, setSetupToken] = useState("");
  const [queue, setQueue] = useState(() => location.hash === "#queue");
  const [pick, setPick] = useState<{ id: string } | null>(null);
  function openQueue(id = "") {
    setPanel(null);
    setFocus(false);
    setPlatforms(false);
    setQueue(true);
    setPick(id ? { id } : null);
    history.replaceState(null, "", location.pathname + location.search + "#queue");
  }
  useEffect(() => listenForSetup(), []);
  function navigate(show: boolean, id = targetId) {
    setQueue(false);
    setPanel(null);
    setFocus(false);
    setPlatforms(show);
    setTargetId(id);
    history.replaceState(
      null,
      "",
      location.pathname + location.search + (show ? "#platforms" + (id ? "=" + id : "") : ""),
    );
  }
  useEffect(() => {
    function listen() {
      if (!location.hash.startsWith("#setup=")) return;
      setSetupToken(location.hash.slice(7));
      setQueue(false);
      history.replaceState(null, "", location.pathname + location.search + "#platforms");
      setPanel(null);
      setFocus(false);
      setPlatforms(true);
    }
    listen();
    window.addEventListener("hashchange", listen);
    return () => window.removeEventListener("hashchange", listen);
  }, []);
  function openDrawer(which: "nav" | "side", trigger: HTMLButtonElement) {
    drawerTrigger.current = trigger;
    setMenu(false);
    setPanel(which);
  }
  useEffect(() => {
    if (!panel) return;
    const desktop = window.matchMedia(panel === "nav" ? "(min-width: 951px)" : "(min-width: 741px)");
    const dismiss = () => setPanel(null);
    desktop.addEventListener("change", dismiss);
    drawerClose.current?.focus();
    return () => {
      desktop.removeEventListener("change", dismiss);
      drawerTrigger.current?.focus({ preventScroll: true });
    };
  }, [panel]);
  const [message, setMessage] = useState("");
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const downloadMenu = useRef<HTMLDivElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const backup = useRef<HTMLInputElement>(null);
  const notify = (text: string) => setMessage(text);
  const close = () => {
    setModal(null);
    setPending(null);
    setPreviewImage(null);
  };
  const tagKey = [ws.projectId, ws.releaseId, ws.audience, ws.locale].join("/");
  const otherLocale = ws.locale === "zh" ? "en" : "zh";
  const hidden = ws.audience === "restricted";
  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => setMessage(""), 4200);
    return () => window.clearTimeout(id);
  }, [message]);
  useEffect(() => {
    const hide = (e: PointerEvent) => {
      if (!downloadMenu.current?.contains(e.target as Node)) setMenu(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        setMenu(false);
        setPanel(null);
      }
    };
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  function patchEdition(transform: (edition: Edition) => Edition) {
    update((prev) => {
      const data = current(prev);
      return changeRelease(prev, {
        editions: { ...data.release.editions, [prev.audience]: transform(data.edition) },
      });
    });
  }
  function editDraft(patch: Partial<Draft>) {
    patchEdition((ed) => ({
      ...ed,
      drafts: { ...ed.drafts, [ws.locale]: { ...ed.drafts[ws.locale], ...patch } },
    }));
  }
  function select(projectId: string, releaseId: string) {
    update((prev) => ({ ...prev, projectId, releaseId }));
    setPanel(null);
  }
  function article() {
    update(temporaryArticle);
    navigate(false, "");
  }
  function meta(name: string, version: string, kind: string) {
    if (modal === "promote") {
      update(prev => promote(prev, name, version, kind));
    } else if (modal === "project") {
      const created = createProject(name, version, kind);
      update((prev) => ({
        ...prev,
        projects: [created, ...prev.projects],
        projectId: created.id,
        releaseId: created.releases[0]!.id,
        locale: "zh",
        audience: "public",
      }));
    } else if (modal === "release") {
      const created = createRelease(version, kind);
      update((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === project.id ? { ...p, releases: [created, ...p.releases] } : p,
        ),
        releaseId: created.id,
        locale: "zh",
        audience: "public",
      }));
    } else {
      update((prev) =>
        changeRelease(
          { ...prev, projects: prev.projects.map((p) => (p.id === project.id ? { ...p, name } : p)) },
          { version, kind },
        ),
      );
    }
    setPanel(null);
    close();
  }
  async function addFiles(files: File[]) {
    if (!files.length || reading) return;
    setReading(true);
    try {
      const assets = await Promise.all(files.map(readAsset));
      // 文件读取期间即使切换了语言或受众，也只更新原目标。
      update((prev) => {
        const target = { ...prev, projectId: ws.projectId, releaseId: ws.releaseId, audience: ws.audience };
        const data = current(target);
        const result = changeRelease(target, {
          editions: {
            ...data.release.editions,
            [target.audience]: {
              ...data.edition,
              assets: [...data.edition.assets, ...assets],
            },
          },
        });
        return { ...prev, projects: result.projects };
      });
      notify("已添加 " + files.length + " 个素材");
    } catch (e) {
      notify(e instanceof Error ? e.message : "素材读取失败。");
    } finally {
      setReading(false);
    }
  }
  function move(index: number, step: number) {
    patchEdition((ed) => {
      const list = ed.assets.slice();
      const item = list.splice(index, 1)[0]!;
      list.splice(index + step, 0, item);
      return { ...ed, assets: list };
    });
  }
  async function importFile(file: File) {
    setReading(true);
    try {
      const text = await file.text();
      if (/\.json$/i.test(file.name)) setPending({ file: file.name, ws: parseWorkspace(text) });
      else if (/\.(md|markdown)$/i.test(file.name)) {
        if (!ws.releaseId && ws.projects.some(p => p.temporary)) throw new Error("已有临时文章，请打开它后再确认是否替换。");
        setPending({ file: file.name, draft: parseMarkdown(text) });
      }
      else throw new Error("请选择 .json 或 .md 文件。");
      setModal("import");
    } catch (e) {
      notify(
        e instanceof SyntaxError
          ? "JSON 文件格式错误，原稿未改变。"
          : e instanceof Error
            ? e.message
            : "导入失败。",
      );
    } finally {
      setReading(false);
    }
  }
  function allowText(text: string) {
    if (ws.audience === "public" && includesRestricted(text, restrictedUrls(ws))) {
      notify("公开稿含本次更新的受限发布链接，请先核对。");
      return false;
    }
    return true;
  }
  const closeDrawer = panel && (
    <button
      ref={drawerClose}
      type="button"
      className="icon-btn push"
      aria-label={panel === "nav" ? "关闭导航" : "关闭稿件设置"}
      onClick={() => setPanel(null)}
    >
      <X />
    </button>
  );
  function doExport(format: "json" | "md") {
    if (format === "md" && !allowText(Object.values(draft).join("\n"))) return;
    download(ws, format);
    setMenu(false);
  }
  return (
    <div className={"shell" + (focus ? " focus" : "") + (panel ? " reveal-" + panel : "")}>
      {panel && (
        <button tabIndex={-1} aria-label="收起面板" className="scrim" onClick={() => setPanel(null)} />
      )}
      <nav id="navigation" className="sidebar" aria-label="工作台导航">
        <div className="brand">
          <img src="./logo.svg" width="33" alt="" />
          post-mux
          {panel === "nav" && closeDrawer}
        </div>
        <button
          className={"nav-item" + (!platforms && !queue ? " active" : "")}
          aria-current={!platforms && !queue ? "page" : undefined}
          aria-label="草稿工作台"
          onClick={() => navigate(false)}
        >
          <ClipboardPenLine />
          草稿
        </button>
        <button
          className={"nav-item" + (platforms ? " active" : "")}
          aria-current={platforms ? "page" : undefined}
          onClick={() => navigate(true)}
        >
          <PanelsTopLeft />
          平台稿
        </button>
        <button
          className={"nav-item" + (queue ? " active" : "")}
          aria-current={queue ? "page" : undefined}
          onClick={() => openQueue()}
        >
          <ListChecks />
          发布队列
        </button>
        <div className="nav-rule" />
        <ProjectTree ws={ws} reading={reading} select={select} create={setModal} article={article}
          promote={() => setModal("promote")}
          change={(item, op) => {
            const next = manage(readLatest(), item, op);
            update(() => next);
            if (!next.releaseId) navigate(false, "");
            setPanel(null);
            notify(op === "restore" ? "已恢复" : op === "archive" ? "已存档，可在存档管理中恢复" : "已删除");
          }} />
        <div className="sidebar-foot">
          <button
            className="icon-btn"
            aria-label="导入文件"
            data-tip="导入 Markdown 或工作区备份"
            disabled={reading}
            onClick={() => backup.current?.click()}
          >
            <Import />
          </button>
          <a className="icon-btn" aria-label="模拟发帖页" data-tip="模拟发帖页" href="./lab.html">
            <FlaskConical />
          </a>
          <button
            className="icon-btn"
            aria-label="使用帮助"
            data-tip="使用帮助 · post-mux 0.5.0"
            onClick={() => setModal("help")}
          >
            <CircleHelp />
          </button>
        </div>
      </nav>
      <main inert={panel === "nav"}>
        <header className="topbar" inert={panel === "side"}>
          <button
            className="icon-btn nav-toggle"
            aria-label="打开导航"
            aria-controls="navigation"
            aria-expanded={panel === "nav"}
            onClick={(e) => openDrawer("nav", e.currentTarget)}
          >
            <Menu />
          </button>
          <div className="crumb">
            <Folder />
            <span className="truncate">{project.name || "工作台"}</span>
            {hasArticle && !project.temporary && <>
              <ChevronRight />
            <b className="truncate">{release.version}</b>
            <button
              className="icon-btn"
              aria-label="编辑项目信息"
              data-tip="编辑项目信息"
              onClick={() => setModal("edit")}
            >
              <Pencil />
            </button>
            </>}
          </div>
          <div className="flex-spacer" />
          <Boundaries status={status} />
          <div className="export" ref={downloadMenu}>
            <button
              className="icon-btn"
              aria-label="导出"
              data-tip="导出稿件或工作区"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Download />
            </button>
            {menu && (
              <div className="pop">
                <button disabled={!hasArticle} onClick={() => doExport("md")}>
                  <FileDown />
                  <span>
                    当前稿件 · Markdown<small>仅当前语言与受众，不含本地素材</small>
                  </span>
                </button>
                <button onClick={() => doExport("json")}>
                  <FileJson />
                  <span>
                    工作区备份 · JSON<small>全部项目，含受限稿和素材</small>
                  </span>
                </button>
              </div>
            )}
          </div>
          {project.temporary ? (
            <button className="primary" onClick={() => setModal("promote")}>转为项目</button>
          ) : ws.projectId && <button
            className="primary create-release"
            aria-label="新建更新"
            data-tip="新建更新"
            onClick={() => setModal("release")}
          >
            <Plus />
            <span>新建更新</span>
          </button>}
          {hasArticle && !platforms && !queue && (
            <button
              className="icon-btn side-toggle"
              aria-label="稿件设置"
              aria-controls="draft-settings"
              aria-expanded={panel === "side"}
              onClick={(e) => openDrawer("side", e.currentTarget)}
            >
              <PanelRight />
            </button>
          )}
        </header>
        {status === "error" && (
          <div className="failure" role="alert" inert={panel === "side"}>
            <AlertCircle />
            本机保存失败，内容保留在当前页。<span>{failure}</span>
            <button onClick={() => void flush()}>重试保存</button>
            <button onClick={() => doExport("json")}>导出备份</button>
          </div>
        )}
        <QueueArea
          visible={queue && hasArticle}
          ws={ws}
          status={status}
          readLatest={readLatest}
          pick={pick}
          notify={notify}
          edit={(id) => navigate(true, id)}
        />
        {!hasArticle ? (
          <section className="pm-main pm-empty">
            <FilePenLine />
            <h2>{ws.projectId ? "这个项目还没有可用版本" : "从一篇文章开始"}</h2>
            <p>临时文章会自动保存到本机，支持平台稿和发布队列，随时可以转为项目。</p>
            <div className="library-start">
              <button className="primary" onClick={article}>{ws.projects.some(p => p.temporary) ? "打开临时文章" : "写临时文章"}</button>
              <button className="secondary" onClick={() => setModal(ws.projectId ? "release" : "project")}>
                <Plus />{ws.projectId ? "新建版本" : "创建项目"}
              </button>
            </div>
          </section>
        ) : queue ? null : platforms ? (
          <Platforms
            key={JSON.stringify([ws.projectId, ws.releaseId])}
            ws={ws}
            update={update}
            targetId={targetId}
            select={(id) => navigate(true, id)}
            queue={openQueue}
            setupToken={setupToken}
            handled={() => setSetupToken("")}
            notify={notify}
            status={status}
          />
        ) : (
          <div className="workspace">
            <Editor
              key={tagKey}
              inert={panel === "side"}
              allowCopy={allowText}
              draft={draft}
              locale={ws.locale}
              missing={!edition.drafts[otherLocale].body.trim()}
              onLocale={(locale) => update((prev) => ({ ...prev, locale }))}
              onChange={editDraft}
              focus={focus}
              onFocus={setFocus}
              notify={notify}
            />
            <aside id="draft-settings" className="settings" aria-label="稿件设置">
              <h2>
                <SlidersHorizontal />
                稿件设置
                {panel === "side" && closeDrawer}
              </h2>
              <div className="field">
                <label className="kind-label" htmlFor="kind">更新类型</label>
                <select
                  className="kind-select"
                  id="kind"
                  aria-label="更新类型"
                  value={release.kind}
                  onChange={(e) => update((prev) => changeRelease(prev, { kind: e.target.value }))}
                >
                  {Array.from(new Set([...kinds, release.kind])).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <div className="segments" role="group" aria-label="受众范围">
                  <button
                    data-tip="公开稿"
                    aria-pressed={!hidden}
                    onClick={() => update((prev) => ({ ...prev, audience: "public" }))}
                  >
                    <Globe2 />
                    公开
                  </button>
                  <button
                    data-tip="受限稿和素材独立保存"
                    aria-pressed={hidden}
                    onClick={() => update((prev) => ({ ...prev, audience: "restricted" }))}
                  >
                    <LockKeyhole />
                    受限
                  </button>
                </div>
              </div>
              <div className="field">
                <Tags
                  key={tagKey + (pending ? "pending" : "")}
                  value={draft.tags}
                  change={(tags) => editDraft({ tags })}
                />
              </div>
              <div className="asset-head">
                <h2>素材与附件</h2>
                <button
                  className="icon-btn"
                  aria-label="添加"
                  data-tip="添加图片、视频、音频、PDF 或 TXT · 同受众中英文稿共用"
                  disabled={reading}
                  onClick={() => upload.current?.click()}
                >
                  <Plus />
                </button>
              </div>
              <div
                className={"asset-list" + (dragging ? " over" : "")}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void addFiles(Array.from(e.dataTransfer.files));
                }}
              >
                {edition.assets.map((image, i) => (
                  <div className="asset" key={image.id}>
                    <button
                      className="picture"
                      aria-label={"预览 " + image.name}
                      data-tip={image.name + " · 点击预览"}
                      onClick={() => {
                        setPreviewImage(image);
                        setModal("asset");
                      }}
                    >
                      <AssetPreview asset={image} />
                      <span>{String(i + 1).padStart(2, "0")}</span>
                    </button>
                    <div className="caption">
                      <button
                        disabled={i === 0}
                        aria-label={"上移 " + image.name}
                        data-tip="上移"
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        disabled={i === edition.assets.length - 1}
                        aria-label={"下移 " + image.name}
                        data-tip="下移"
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown />
                      </button>
                      <button
                        aria-label={"移除 " + image.name}
                        data-tip="移出当前稿件"
                        onClick={() =>
                          patchEdition((ed) => ({
                            ...ed,
                            assets: ed.assets.filter((a) => a.id !== image.id),
                          }))
                        }
                      >
                        <X />
                      </button>
                    </div>
                  </div>
                ))}
                {edition.assets.length === 0 && (
                  <button
                    className="empty-assets"
                    data-tip="图片每张 10 MB 以内，音视频、PDF、TXT 每个 32 MB 以内"
                    disabled={reading}
                    onClick={() => upload.current?.click()}
                  >
                    <ImagePlus />
                    选择或拖入素材
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>
      <input
        hidden
        ref={upload}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/quicktime,audio/mpeg,audio/wav,application/pdf,text/plain"
        aria-label="选择素材"
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <input
        hidden
        ref={backup}
        type="file"
        accept=".json,.md,.markdown"
        aria-label="选择导入文件"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importFile(f);
          e.target.value = "";
        }}
      />
      {(modal === "promote" || modal === "edit" || modal === "project" || modal === "release") && (
        <MetaDialog
          mode={modal}
          projects={ws.projects}
          project={project}
          release={release}
          close={close}
          submit={meta}
        />
      )}
      {modal === "asset" && previewImage && (
        <Dialog title={previewImage.name} close={close} wide>
          <AssetPreview asset={previewImage} large />
          <footer>
            <a
              className="secondary"
              href={previewImage.src}
              download={previewImage.src.startsWith("data:image/") ? "post-mux-" + (edition.assets.indexOf(previewImage)+1) + "." + previewImage.src.slice(11, previewImage.src.indexOf(";")) : previewImage.name}
            >
              <Download />
              {previewImage.src.startsWith("data:image/") ? "下载原图" : "下载文件"}
            </a>
          </footer>
        </Dialog>
      )}
      {modal === "import" && pending && (
        <Dialog title="确认导入" close={close}>
          <p className="filename">{pending.file}</p>
          {"ws" in pending ? (
            <p>
              备份含 {pending.ws.projects.filter(p => !p.temporary).length} 个项目{pending.ws.projects.some(p => p.temporary) ? "和一篇临时文章" : ""}。恢复将替换所有稿件、素材、自定义平台、目标和手动记录，包括受限内容。需重新关联本机映射。
            </p>
          ) : !hasArticle ? (
            <p>将用此文件创建临时文章，保存到本机。</p>
          ) : (
            <p>
              导入将替换「{project.name} / {release.version}」的{hidden ? "受限" : "公开"}
              {ws.locale === "zh" ? "中文" : "英文"}稿。保留素材和其他语言稿。
            </p>
          )}
          <button className="muted-action" onClick={() => doExport("json")}>
            <Download />
            先备份当前工作区
          </button>
          <footer>
            <button className="secondary" onClick={close}>
              取消
            </button>
            <button
              className="primary"
              onClick={() => {
                if ("ws" in pending) update(() => pending.ws);
                else if (!hasArticle) {
                  update(prev => {
                    const next = temporaryArticle(prev);
                    const { edition, release } = current(next);
                    return changeRelease(next, { editions: { ...release.editions, public: { ...edition, drafts: { ...edition.drafts, zh: pending.draft } } } });
                  });
                  navigate(false, "");
                } else editDraft(pending.draft);
                close();
                notify("已导入，正在保存到本机");
              }}
            >
              {"draft" in pending && !hasArticle ? "创建临时文章" : "确认替换"}
            </button>
          </footer>
        </Dialog>
      )}
      {modal === "help" && (
        <Dialog title="使用帮助" close={close}>
          <p>首次打开时，「雾岛纪行」提供虚构的双语示例和两张图片。选择项目列表旁的 + 可创建自己的项目。</p>
          <p>项目或版本名称旁的更多菜单可存档或删除，项目栏的存档图标可恢复。临时文章保存在本机，转为正式项目时保留稿件和平台配置。</p>
          <p>中文和英文独立编辑。切换公开或受限后，正文和素材也会切换。标签按回车添加，素材用箭头排序。</p>
          <p>
            在「平台稿」选择受众和编辑模式，检查预计粘贴效果。单框复制消息，多栏依次复制。请在平台核对实际账号、受众和附件后手动发布。复制、打开目标和模拟回执都不会标记已发布。在模拟页保存映射后，点「用于平台稿」预览模板或更新关联。
          </p>
          <p>
            编辑后自动保存，Ctrl + S 立即保存。Markdown 导出当前语言稿，JSON
            备份包含所有受众的内容和素材，请妥善保管。模拟队列、授权和回执不随备份导出。
          </p>
          <p>
            发布队列逐项确认，UIA 会操作真实网页，不会发布或发送。高级演练仅本机模拟，会保存所选平台稿和原图快照。请用虚构稿件演练。刷新后未提交的授权失效。超时请先核对结果。
          </p>
          <p>
            数据仅存于当前浏览器和地址。网页与扩展分别保存，切换前请导出备份。模拟发帖页只记录本地测试动作。
          </p>
          <footer>
            <button className="primary" onClick={close}>
              知道了
            </button>
          </footer>
        </Dialog>
      )}
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
    </div>
  );
}
