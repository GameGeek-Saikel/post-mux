import { useState } from "react";
import { Archive, ArchiveRestore, FilePenLine, Folder, MoreHorizontal, MountainSnow, Plus, Trash2 } from "lucide-react";
import { Dialog } from "./dialog.tsx";
import type { Workspace } from "./model.ts";
import type { Item, Operation } from "./library.ts";

export function ProjectTree({ ws, select, create, article, promote, change, reading }: {
  ws: Workspace;
  select: (id: string, version: string) => void;
  create: (mode: "project" | "release") => void;
  article: () => void;
  promote: () => void;
  change: (item: Item, op: Operation) => void;
  reading: boolean;
}) {
  const [menu, setMenu] = useState<Item | "archives" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const close = () => { setMenu(null); setConfirm(false); };
  const item = menu && menu !== "archives" ? menu : null;
  const name = item?.release ? item.project.name + " / " + item.release.version : item?.project.name;
  const kind = item?.project.temporary ? "临时文章" : item?.release ? "版本" : "项目";
  const archived = !!(item?.release ?? item?.project)?.archived;
  const archives: Item[] = ws.projects.flatMap<Item>(project => project.archived ? [{ project }] :
    project.releases.filter(r => r.archived).map(release => ({ project, release })));
  const run = (target: Item, op: Operation) => { close(); change(target, op); };
  const more = (target: Item, label: string) => (
    <button className="icon-btn tree-more" aria-label={"管理" + label} data-tip={"管理" + label}
      onClick={() => setMenu(target)}><MoreHorizontal /></button>
  );
  return <>
    <div className="projects-head">
      项目
      <button className="icon-btn push" aria-label="存档管理" data-tip="存档管理" onClick={() => setMenu("archives")}><Archive /></button>
      <button className="icon-btn" aria-label="新建项目" data-tip="新建项目" onClick={() => create("project")}><Plus /></button>
    </div>
    <div className="tree">
      {!ws.projects.some(p => p.temporary) && <button className="quick-article" onClick={article}><FilePenLine />临时文章</button>}
      {ws.projects.filter(p => !p.archived).map(project => {
        const active = project.id === ws.projectId;
        const versions = project.releases.filter(r => !r.archived);
        return <div className="project" key={project.id}>
          <div className="tree-row">
            <button className="project-btn" aria-current={active ? "true" : undefined}
              onClick={() => select(project.id, active ? ws.releaseId : versions[0]?.id ?? "")}>
              <span className="project-icon">{project.temporary ? <FilePenLine /> : project.name === "雾岛纪行" ? <MountainSnow /> : <Folder />}</span>
              <span className="truncate">{project.name}</span>
            </button>
            {more({ project }, (project.temporary ? "" : "项目 ") + project.name)}
          </div>
          {active && !project.temporary && <div className="versions">
            {versions.map(release => <div className="tree-row" key={release.id}>
              <button data-tip={release.version + " · " + release.kind} aria-current={release.id === ws.releaseId ? "true" : undefined}
                onClick={() => select(project.id, release.id)}><span className="truncate">{release.version}</span></button>
              {more({ project, release }, "版本 " + release.version)}
            </div>)}
            <button className="tree-add" onClick={() => create("release")}><Plus />添加版本</button>
          </div>}
        </div>;
      })}
    </div>
    {menu === "archives" && <Dialog title="存档管理" close={close}>
      {!archives.length && <p>还没有存档的项目或版本。</p>}
      {archives.map(target => {
        const label = target.project.name + (target.release ? " / " + target.release.version : "");
        return <div className="tree-row archive-row" key={JSON.stringify([target.project.id, target.release?.id])}>
          <span>{label}<small>{target.release ? "版本" : "项目 · " + target.project.releases.length + " 个版本"}</small></span>
          <button className="secondary" aria-label={"恢复 " + label} onClick={() => run(target, "restore")}><ArchiveRestore />恢复</button>
          {more(target, "存档 " + label)}
        </div>;
      })}
    </Dialog>}
    {item && <Dialog title={confirm ? "确认删除" + kind : "管理" + kind} close={close}>
      <p className="library-name">{name}</p>
      {confirm ? <>
        <p>将永久删除{kind === "项目" ? "此项目及全部 " + item.project.releases.length + " 个版本（含存档）" : "此" + kind}的所有语言稿、受限稿、素材、平台稿和发布记录。此操作无法撤销。</p>
        <p>已有的队列快照和外部平台内容会保留。</p>
        <footer>
          <button className="secondary" onClick={close}>取消</button>
          <button className="primary tree-danger" disabled={reading} onClick={() => run(item, "delete")}>确认删除</button>
        </footer>
      </> : <div className="library-options">
        {item.project.temporary
          ? <button onClick={() => { close(); select(item.project.id, item.project.releases[0]!.id); promote(); }}><Folder />转为正式项目</button>
          : <button disabled={reading} onClick={() => run(item, archived ? "restore" : "archive")}>
              {archived ? <ArchiveRestore /> : <Archive />}{archived ? "恢复" : "存档"}{kind}
            </button>}
        <button className="tree-delete" disabled={reading} onClick={() => setConfirm(true)}>
          <Trash2 />{item.project.temporary ? "丢弃临时文章" : "删除" + kind}
        </button>
      </div>}
    </Dialog>}
  </>;
}
