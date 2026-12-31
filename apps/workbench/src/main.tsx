import { createRoot } from "react-dom/client";
import { loadWorkspace } from "./storage.ts";
import { sampleWorkspace } from "./demo.ts";
import { Workbench } from "./workbench.tsx";
import "./style.css";

const root = createRoot(document.getElementById("root")!);

function stop(title: string, detail: string) {
  root.render(
    <main className="blocked">
      <img src="./logo.svg" width="42" alt="post-mux" />
      <h1>{title}</h1>
      <p>{detail}</p>
      <button className="primary" onClick={() => location.reload()}>
        重试
      </button>
      <a href="./lab.html">打开模拟发帖页</a>
    </main>,
  );
}

async function open() {
  try {
    const data = await loadWorkspace();
    root.render(<Workbench initial={data ?? sampleWorkspace()} needsSave={data === null} />);
  } catch (err) {
    stop(
      "无法读取本地工作区",
      (err instanceof Error ? err.message : "请检查浏览器存储设置。") + " 原有数据未被覆盖。",
    );
  }
}

// 同一来源只保留一个可写工作台，避免两个窗口把整份草稿互相覆盖。
if (navigator.locks) {
  void navigator.locks.request("post-mux-workspace", { ifAvailable: true }, async (lock) => {
    if (!lock) {
      stop("工作台已在另一个标签页打开", "请在原标签页继续编辑，或关闭它后在这里重试。");
      return;
    }
    const closing = new Promise<void>((resolve) =>
      window.addEventListener("pagehide", () => resolve(), { once: true }),
    );
    await open();
    await closing;
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
} else void open();
