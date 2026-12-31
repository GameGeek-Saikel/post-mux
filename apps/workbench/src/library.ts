import { createProject, type Workspace, type Project, type Release } from "./model.ts";

export type Item = { project: Project; release?: Release };
export type Operation = "archive" | "restore" | "delete";

export function temporaryArticle(ws: Workspace): Workspace {
  const saved = ws.projects.find(p => p.temporary);
  const article = saved ?? { ...createProject("临时文章", "单篇", "其他"), temporary: true };
  return {
    ...ws, projects: saved ? ws.projects : [article, ...ws.projects],
    projectId: article.id, releaseId: article.releases[0]!.id, locale: "zh", audience: "public",
  };
}

export function promote(ws: Workspace, name: string, version: string, kind: string): Workspace {
  return { ...ws, projects: ws.projects.map(p => {
    if (!p.temporary || p.id !== ws.projectId) return p;
    const { temporary, ...project } = p;
    return { ...project, name, releases: p.releases.map(r => ({ ...r, version, kind })) };
  }) };
}

function mark<T extends { id: string; archived?: boolean }>(list: T[], id: string, op: Operation): T[] {
  if (op === "delete") return list.filter(item => item.id !== id);
  return list.map(item => {
    if (item.id !== id) return item;
    const copy = { ...item };
    if (op === "archive") copy.archived = true;
    else delete copy.archived;
    return copy;
  });
}

export function manage(ws: Workspace, { project, release }: Item, op: Operation): Workspace {
  const id = project.id;
  const projects = release
    ? ws.projects.map(p => p.id === id ? { ...p, releases: mark(p.releases, release.id, op) } : p)
    : mark(ws.projects, id, op);
  const next = { ...ws, projects };
  if (op === "delete" && ws.publishing) {
    next.publishing = { ...ws.publishing, boards: ws.publishing.boards.filter(b =>
      b.projectId !== id || (release && b.releaseId !== release.id)) };
  }
  const preferred = op === "restore" ? id : ws.projectId;
  const active = projects.find(p => p.id === preferred && !p.archived) ?? projects.find(p => !p.archived);
  const version = op === "restore" ? release?.id : ws.releaseId;
  const selected = active?.releases.find(r => r.id === version && !r.archived) ?? active?.releases.find(r => !r.archived);
  next.projectId = active?.id ?? "";
  next.releaseId = selected?.id ?? "";
  if (next.projectId !== ws.projectId || next.releaseId !== ws.releaseId) {
    next.audience = "public";
    next.locale = "zh";
  }
  return next;
}
