import { useCallback, useEffect, useRef, useState } from "react";
import type { Workspace } from "./model.ts";
import { saveWorkspace } from "./storage.ts";

export type SaveState = "saving" | "saved" | "error";
export function useSession(initial: Workspace, needsSave: boolean) {
  const [ws, setState] = useState(initial);
  const [status, setStatus] = useState<SaveState>(needsSave ? "saving" : "saved");
  const [failure, setFailure] = useState("");
  const latest = useRef(initial);
  const dirty = useRef(needsSave);
  const running = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!dirty.current || running.current) return;
    running.current = true;
    setStatus("saving");
    try {
      while (dirty.current) {
        const snapshot = latest.current;
        await saveWorkspace(snapshot);
        dirty.current = snapshot !== latest.current;
      }
      setStatus("saved");
      setFailure("");
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "浏览器存储不可用");
      setStatus("error");
    } finally {
      running.current = false;
    }
  }, []);
  const update = useCallback(
    (transform: (prev: Workspace) => Workspace) => {
      latest.current = transform(latest.current);
      setState(latest.current);
      dirty.current = true;
      setStatus("saving");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 280);
    },
    [flush],
  );
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      void flush();
      e.preventDefault();
      e.returnValue = true;
    };
    const visibility = () => {
      if (document.hidden) void flush();
    };
    const hotkey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void flush();
      }
    };
    void flush();
    window.addEventListener("beforeunload", leave);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("keydown", hotkey);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("keydown", hotkey);
    };
  }, [flush]);
  return { ws, update, flush, status, failure, readLatest: () => latest.current };
}
