import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Project, Release } from "./model.ts";

export const kinds = ["正式更新", "开发日志", "测试招募", "版本预告", "其他"];
export function Dialog({
  title,
  close,
  children,
  wide = false,
  focusInput = true,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  focusInput?: boolean;
}) {
  const element = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = element.current!;
    el.showModal();
    if (focusInput) el.querySelector<HTMLInputElement>("input")?.focus();
    return () => el.close();
  }, [focusInput]);
  return (
    <dialog
      ref={element}
      aria-label={title}
      className={wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button className="icon-btn" aria-label="关闭" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export type MetaMode = "project" | "release" | "edit" | "promote";
export function MetaDialog({
  mode,
  project,
  release,
  projects,
  close,
  submit,
}: {
  mode: MetaMode;
  project: Project;
  release: Release;
  projects: Project[];
  close: () => void;
  submit: (name: string, version: string, kind: string) => void;
}) {
  const [error, setError] = useState("");
  const editing = mode === "edit";
  const creating = mode === "project" || mode === "promote";
  const title = mode === "promote" ? "转为正式项目" : creating ? "新建项目" : editing ? "编辑项目信息" : "新建更新";
  return (
    <Dialog title={title} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const name = String(data.get("name")).trim();
          const version = String(data.get("version")).trim();
          if (!name || !version) return setError("名称和版本不能为空。");
          if (projects.some((p) => (creating || p.id !== project.id) && p.name === name))
            return setError("该项目名称已存在。");
          if (
            !creating &&
            project.releases.some((r) => (!editing || r.id !== release.id) && r.version === version)
          )
            return setError("该版本已存在，请使用其他版本号。");
          submit(name, version, String(data.get("kind")));
        }}
      >
        <label>
          项目名称
          <input
            name="name"
            readOnly={mode === "release"}
            required
            maxLength={64}
            defaultValue={creating ? "" : project.name}
            placeholder="输入项目名称"
          />
        </label>
        <label>
          {creating ? "初始版本" : "版本号"}
          <input
            name="version"
            required
            maxLength={48}
            defaultValue={editing ? release.version : creating ? "v1.0.0" : ""}
            placeholder="例如 v1.3.0"
          />
        </label>
        <label>
          更新类型
          <select className="kind-select" name="kind" defaultValue={editing || mode === "promote" ? release.kind : kinds[0]}>
            {Array.from(new Set([...kinds, release.kind])).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" className="secondary" onClick={close}>
            取消
          </button>
          <button className="primary">{mode === "promote" ? "转为项目" : editing ? "保存修改" : "创建"}</button>
        </footer>
      </form>
    </Dialog>
  );
}
