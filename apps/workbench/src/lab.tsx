import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { registerFixture } from "./detection/mount.tsx";
import { Detector } from "./detection/panel.tsx";
import { ArrowLeft, RotateCcw, ScanLine, ShieldCheck, Tags } from "lucide-react";
import { Fixture, scenes, type Scene, type Layout, type Language } from "./lab-fixture.tsx";
import "./lab.css";

const params = new URLSearchParams(location.search);

type InspectorProps = { close: () => void; dirty: { current: boolean } };
function Inspector({ close, dirty }: InspectorProps) {
  const [shadow, setShadow] = useState<ShadowRoot | null>(null);
  const attach = (host: HTMLDivElement | null) => {
    if (host && !host.shadowRoot) setShadow(host.attachShadow({ mode: "open" }));
  };
  return (
    <div ref={attach} className="inspector">
      {shadow && createPortal(<Detector close={close} labDirty={dirty} />, shadow)}
    </div>
  );
}

function Lab() {
  const [scanning, setScanning] = useState(false);
  const [scene, setScene] = useState<Scene>(
    scenes.find((item) => item.id === params.get("scene"))?.id ?? "plain",
  );
  const [lang, setLang] = useState<Language>(params.get("lang") === "en" ? "en" : "zh");
  const [layout, setLayout] = useState<Layout>(() => {
    const saved = params.get("layout");
    return saved === "moved" || saved === "removed" ? saved : "duplicate";
  });
  const [marked, setMarked] = useState(false);
  const [run, setRun] = useState(0);
  const dirty = useRef(false);
  function canReset() {
    return !dirty.current || window.confirm("切换后会放弃未保存的校准。继续吗？");
  }
  function switchView(key: "scene" | "lang" | "layout", value: string) {
    const url = new URL(location.href);
    url.searchParams.set(key, value);
    history.replaceState(null, "", url);
  }
  function changeLanguage(next: Language) {
    if (next === lang || !canReset()) return;
    switchView("lang", next);
    setLang(next);
  }

  return (
    <>
      <div className="topbar">
        <div className="wrap">
          <a
            className="back icon"
            aria-label="返回工作台"
            data-tip="返回工作台"
            href={
              params.has("target")
                ? "./index.html#platforms=" + encodeURIComponent(params.get("target")!)
                : "./index.html"
            }
          >
            <ArrowLeft size={20} />
          </a>
          <a className="brand" href="./index.html" aria-label="post-mux">
            <img src="./logo.svg" width="28" height="28" alt="" />
            <span>post-mux</span>
          </a>
          <div className="tools">
            <div className="language" role="group" aria-label="表单语言">
              <button aria-pressed={lang === "zh"} onClick={() => changeLanguage("zh")}>
                中文
              </button>
              <button aria-pressed={lang === "en"} onClick={() => changeLanguage("en")}>
                English
              </button>
            </div>
            <button
              className="icon"
              role="switch"
              aria-label="预期标注"
              aria-checked={marked}
              data-tip={marked ? "隐藏字段的预期标注" : "显示字段的预期标注"}
              onClick={() => setMarked(!marked)}
            >
              <Tags size={20} />
            </button>
            <button
              className="icon"
              aria-label="重置场景"
              data-tip="重置场景"
              onClick={() => {
                if (canReset()) setRun((n) => n + 1);
              }}
            >
              <RotateCcw size={20} />
            </button>
          </div>
        </div>
      </div>
      <main className="wrap" data-annotations={marked}>
        <div className="intro">
          <h1>模拟发帖页</h1>
          <button
            type="button"
            className="icon"
            aria-label="模拟范围"
            data-tip="仅在本页模拟，不读取工作台草稿，不上传文件或发送帖子。"
            data-help
          >
            <ShieldCheck size={20} />
          </button>
          {!scanning && (
            <button
              className="primary"
              aria-label="添加当前平台"
              data-tip="识别本页的模拟发帖字段，检查后保存映射"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setScanning(true)}
            >
              <ScanLine size={18} />
              添加当前平台
            </button>
          )}
        </div>
        <nav aria-label="测试场景">
          {scenes.map(({ id, icon: Icon, title, hint }) => (
            <button
              key={id}
              data-scene={id}
              data-tip={hint}
              data-help={scene === id ? true : undefined}
              aria-pressed={scene === id}
              onClick={() => {
                if (id === scene || !canReset()) return;
                switchView("scene", id);
                setScene(id);
              }}
            >
              <Icon size={17} />
              {title}
            </button>
          ))}
        </nav>
        {scene === "redesign" && (
          <div className="layout">
            <select
              aria-label="改版类型"
              value={layout}
              onChange={(event) => {
                if (!canReset()) return;
                switchView("layout", event.target.value);
                setLayout(event.target.value as Layout);
              }}
            >
              <option value="duplicate">重复分类控件</option>
              <option value="removed">移除分类控件</option>
              <option value="moved">调整顺序和 ID</option>
            </select>
          </div>
        )}
        <Fixture
          key={[scene, layout, run].join("-")}
          scene={scene}
          lang={lang}
          layout={layout}
          inspector={scanning && <Inspector key={lang} close={() => setScanning(false)} dirty={dirty} />}
        />
      </main>
    </>
  );
}

registerFixture(document);
createRoot(document.getElementById("root")!).render(<Lab />);
