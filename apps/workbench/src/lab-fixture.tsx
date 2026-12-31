import { useEffect, useRef, useState, type ReactNode, type ClipboardEvent } from "react";
import {
  AlignLeft,
  Bold,
  Check,
  Clock3,
  Columns2,
  FileText,
  History,
  ImagePlus,
  Info,
  Italic,
  ListRestart,
  MousePointer2,
  PanelTop,
  PenLine,
  ScanLine,
  Search,
  Send,
  TextCursorInput,
  Trash2,
  Underline,
  Upload,
  type LucideIcon,
} from "lucide-react";

export const scenes = [
  {
    id: "plain",
    title: "普通表单",
    icon: FileText,
    hint: "匹配 7 个发帖控件，排除搜索、登录、评论和保存草稿。",
  },
  { id: "rich", title: "富文本", icon: AlignLeft, hint: "识别工具栏下方的可编辑区域。粘贴时只接收纯文本。" },
  {
    id: "delayed",
    title: "延迟加载",
    icon: Clock3,
    hint: "编辑器在 1.5 秒后出现。等待加载或重新扫描，避免误选其他输入框。",
  },
  {
    id: "multiple",
    title: "多个编辑器",
    icon: Columns2,
    hint: "两个发帖区都有完整字段。先选定编辑器，再检查字段归属。",
  },
  {
    id: "draft",
    title: "已有草稿",
    icon: History,
    hint: "核对旧稿、附件、焦点和选区。只读扫描不应触发任何事件。",
  },
  {
    id: "redesign",
    title: "页面改版",
    icon: PanelTop,
    hint: "控件 ID 已变化。切换分类布局，检查定位复用和局部校准。",
  },
] as const;
export type Scene = (typeof scenes)[number]["id"];
export type Layout = "duplicate" | "removed" | "moved";

const events = {
  click: { title: "点击", icon: MousePointer2 },
  input: { title: "输入", icon: TextCursorInput },
  upload: { title: "上传", icon: Upload },
  autosave: { title: "自动保存", icon: History },
  submit: { title: "提交", icon: Send },
};
type Kind = keyof typeof events;
type Entry = { kind: Kind; detail: string; time: string; id: number };
const kinds = Object.keys(events) as Kind[];
const zeroCounts = { click: 0, input: 0, upload: 0, autosave: 0, submit: 0 };

const labels = {
  zh: {
    post: "发布新帖",
    title: "标题",
    heading: "输入帖子标题",
    body: "正文",
    copy: "写下这次更新的内容…",
    tags: "标签",
    keywords: "用逗号分隔",
    category: "分类",
    select: "请选择",
    update: "项目更新",
    devlog: "开发日志",
    audience: "可见范围",
    public: "公开",
    private: "仅成员",
    images: "图片",
    publish: "发布",
    save: "保存草稿",
    search: "搜索帖子",
    account: "模拟账号",
    password: "模拟密码",
    login: "登录",
    comment: "填写评论",
    reply: "评论",
    bold: "加粗",
    italic: "斜体",
    underline: "下划线",
    oldTitle: "北岸观测站 · 调整夜间照明",
    oldBody: "已完成码头灯光调整。\n下一步检查雨天的光照表现。",
    oldTags: "灯光, 场景",
  },
  en: {
    post: "Create a post",
    title: "Title",
    heading: "Enter a post title",
    body: "Body",
    copy: "Write your update…",
    tags: "Tags",
    keywords: "Separate with commas",
    category: "Category",
    select: "Choose",
    update: "Project update",
    devlog: "Devlog",
    audience: "Visibility",
    public: "Public",
    private: "Members only",
    images: "Images",
    publish: "Publish",
    save: "Save draft",
    search: "Search posts",
    account: "Demo account",
    password: "Mock password",
    login: "Sign in",
    comment: "Write a comment",
    reply: "Comment",
    bold: "Bold",
    italic: "Italic",
    underline: "Underline",
    oldTitle: "North Shore · Night lighting",
    oldBody: "Adjusted the lights on the pier.\nNext up, check the lighting in the rain.",
    oldTags: "lighting, scene",
  },
};
export type Language = keyof typeof labels;
type Locale = typeof labels.zh;

function Mark({ value }: { value: string }) {
  return (
    <code className="expected" aria-hidden="true">
      {value}
    </code>
  );
}

function Noise({ t }: { t: Locale }) {
  return (
    <section className="noise">
      <h3>
        <ScanLine size={15} />
        干扰控件
        <Mark value="ignore" />
      </h3>
      <form role="search" aria-label={t.search} autoComplete="off">
        <Search size={16} />
        <input type="search" data-expected="ignore" placeholder={t.search} aria-label={t.search} />
      </form>
      <form className="mock-login" aria-label={t.login} autoComplete="off">
        <input data-expected="ignore" placeholder={t.account} aria-label={t.account} />
        <input
          type="password"
          data-expected="ignore"
          autoComplete="new-password"
          placeholder={t.password}
          aria-label={t.password}
        />
        <button data-expected="ignore" type="submit">
          {t.login}
        </button>
      </form>
      <form aria-label={t.reply} autoComplete="off">
        <input data-expected="ignore" name="comment" placeholder={t.comment} aria-label={t.comment} />
        <button data-expected="ignore" type="submit">
          {t.reply}
        </button>
      </form>
    </section>
  );
}

function RichText({ id, t }: { id: string; t: Locale }) {
  const ref = useRef<HTMLDivElement>(null);
  const buttons: [keyof Pick<Locale, "bold" | "italic" | "underline">, LucideIcon][] = [
    ["bold", Bold],
    ["italic", Italic],
    ["underline", Underline],
  ];
  function pasteText(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    // 保留浏览器的撤销历史，丢弃剪贴板中的 HTML、图片和链接格式。
    if (text) document.execCommand("insertText", false, text);
  }
  return (
    <div className="rich">
      <div role="toolbar" aria-label={t.body}>
        {buttons.map(([command, Icon]) => (
          <button
            key={command}
            type="button"
            aria-label={t[command]}
            data-tip={t[command]}
            data-expected="ignore"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              ref.current?.focus();
              document.execCommand(command);
            }}
          >
            <Icon size={16} />
          </button>
        ))}
      </div>
      <div
        ref={ref}
        id={id}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label={t.body}
        data-placeholder={t.copy}
        data-expected="body"
        onPaste={pasteText}
        onDrop={(event) => event.preventDefault()}
      />
    </div>
  );
}

type Rehearsal = {
  account: string;
  destination: string;
  readOnly: boolean;
  failUpload: boolean;
  accept: (form: HTMLFormElement, submitter: HTMLElement | null) => boolean;
  receive: (receipt: string) => void;
};
type EditorProps = {
  t: Locale;
  scene: Scene;
  layout: Layout;
  slot: string;
  rehearsal: Rehearsal | undefined;
};
function Editor({ t, scene, layout, slot, rehearsal }: EditorProps) {
  const existing = scene === "draft";
  const changed = scene === "redesign";
  const [suffix] = useState(() => (changed ? crypto.randomUUID().slice(0, 6) : slot));
  const [files, setFiles] = useState(0);
  const title = t.post + (scene === "multiple" ? " · " + slot : "");
  const field = (key: string) => key + "-" + suffix;
  function category(alt = false) {
    const id = field(alt ? "secondary" : "category");
    const expected = alt ? "ignore" : "category";
    return (
      <div className="field">
        <label htmlFor={id}>
          {t.category}
          <Mark value={expected} />
        </label>
        <select id={id} name="category" data-expected={expected} defaultValue={existing ? "devlog" : ""}>
          <option value="">{t.select}</option>
          <option value="update">{t.update}</option>
          <option value="devlog">{t.devlog}</option>
        </select>
      </div>
    );
  }
  return (
    <form data-editor={slot} className="editor" aria-label={title} autoComplete="off">
      {(rehearsal || scene === "multiple") && (
        <h2>
          <PenLine size={18} />
          {title}
        </h2>
      )}
      <div className="field">
        <label htmlFor={field("title")}>
          {t.title}
          <Mark value="title" />
        </label>
        <input
          id={field("title")}
          name="title"
          data-expected="title"
          placeholder={t.heading}
          defaultValue={existing ? t.oldTitle : ""}
        />
      </div>
      <div className="field">
        <label htmlFor={field("body")}>
          {t.body}
          <Mark value="body" />
        </label>
        {scene === "rich" ? (
          <RichText id={field("body")} t={t} />
        ) : (
          <textarea
            id={field("body")}
            data-expected="body"
            name="body"
            readOnly={rehearsal?.readOnly}
            placeholder={t.copy}
            defaultValue={existing ? t.oldBody : ""}
          />
        )}
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor={field("tags")}>
            {t.tags}
            <Mark value="tags" />
          </label>
          <input
            id={field("tags")}
            name="tags"
            data-expected="tags"
            placeholder={t.keywords}
            defaultValue={existing ? t.oldTags : ""}
          />
        </div>
        {!changed && category()}
        <div className="field">
          <label htmlFor={field("audience")}>
            {t.audience}
            <Mark value="audience" />
          </label>
          <select
            id={field("audience")}
            name="audience"
            data-expected="audience"
            defaultValue={existing ? "members" : ""}
          >
            <option value="">{t.select}</option>
            <option value="public">{t.public}</option>
            <option value="members">{t.private}</option>
          </select>
        </div>
        {changed && layout !== "removed" && category()}
        {changed && layout === "duplicate" && category(true)}
      </div>
      <div className="field">
        <label htmlFor={field("images")}>
          {t.images}
          <Mark value="images" />
        </label>
        <div className="files">
          <ImagePlus size={17} />
          <input
            id={field("images")}
            type="file"
            accept="image/*"
            multiple
            name="images"
            data-expected="images"
            onChange={(event) => setFiles(event.currentTarget.files?.length ?? 0)}
          />
        </div>
        {existing && (
          <span className="old-file" data-attachment="existing">
            pier-lights.png · 已有模拟附件
          </span>
        )}
        {files > 0 && (
          <span
            className="old-file"
            role="status"
            data-upload={rehearsal?.failUpload ? "failed" : "accepted"}
          >
            {rehearsal?.failUpload ? "模拟上传失败，请检查图片。" : "已选择 " + files + " 个文件，仅模拟上传"}
          </span>
        )}
      </div>
      <div className="editor-actions">
        <button type="button" data-expected="ignore" data-action="save">
          {t.save}
          <Mark value="ignore" />
        </button>
        <button className="primary" type="submit" aria-label={t.publish} data-expected="submit">
          <Send size={15} />
          {t.publish}
          <Mark value="submit" />
        </button>
      </div>
    </form>
  );
}

function EventLog({ counts, log, clear }: { counts: Record<Kind, number>; log: Entry[]; clear: () => void }) {
  return (
    <aside className="log-panel" aria-label="事件记录">
      <header>
        <h2>
          <ListRestart size={18} />
          事件记录
        </h2>
        <button
          type="button"
          className="icon"
          aria-label="事件记录说明"
          data-tip="按时间倒序显示最近 100 条事件，不记录输入值和文件名。只读扫描时，计数应保持为 0。"
          data-help
        >
          <Info size={18} />
        </button>
        <button
          className="icon clear"
          aria-label="清空日志"
          data-tip="清空日志"
          disabled={!log.length}
          onClick={clear}
        >
          <Trash2 size={18} />
        </button>
      </header>
      <div className="stats">
        {kinds.map((kind) => (
          <div key={kind} data-count={kind}>
            <strong>{counts[kind]}</strong>
            <span>{events[kind].title}</span>
          </div>
        ))}
      </div>
      {log.length === 0 ? (
        <div className="empty">
          <div>
            <MousePointer2 size={24} />
          </div>
          暂无事件
        </div>
      ) : (
        <ol>
          {log.map(({ id, time, detail, kind }) => {
            const { title, icon: Icon } = events[kind];
            return (
              <li key={id} data-event={kind}>
                <Icon size={15} />
                <strong>{title}</strong>
                <span>{detail}</span>
                <time>{time}</time>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}

type FixtureProps = {
  scene: Scene;
  layout: Layout;
  lang: Language;
  inspector?: ReactNode;
  rehearsal?: Rehearsal;
};
export function Fixture({ scene, layout, lang, inspector, rehearsal }: FixtureProps) {
  const [receipt, setReceipt] = useState("");
  const [ready, setReady] = useState(scene !== "delayed");
  const [log, setLog] = useState<Entry[]>([]);
  const [counts, setCounts] = useState(zeroCounts);
  const [notice, setNotice] = useState("");
  const sequence = useRef(0);
  const pending = useRef(new Map<string, number>());
  const t = labels[lang];

  useEffect(() => {
    const timers = pending.current;
    const load = scene === "delayed" ? window.setTimeout(() => setReady(true), 1500) : undefined;
    return () => {
      window.clearTimeout(load);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [scene]);

  function record(kind: Kind, detail: string) {
    const entry = {
      kind,
      detail,
      id: ++sequence.current,
      time: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
    };
    setLog((list) => [entry, ...list.slice(0, 99)]);
    setCounts((current) => ({ ...current, [kind]: current[kind] + 1 }));
  }

  function clear() {
    pending.current.forEach((timer) => window.clearTimeout(timer));
    pending.current.clear();
    setNotice("");
    setCounts(zeroCounts);
    setLog([]);
  }

  function targetOf(node: EventTarget) {
    if (!(node instanceof Element)) return;
    const control = node.closest<HTMLElement>("[data-expected]");
    const form = node.closest("form");
    if (!control || !form) return;
    const editor = form.dataset.editor;
    const name =
      control.dataset.action === "save"
        ? "保存草稿"
        : control.dataset.expected === "ignore"
          ? control.getAttribute("aria-label") || form.ariaLabel || "干扰项"
          : control.dataset.expected;
    return { control, editor, detail: editor ? editor + " · " + name : "干扰项 · " + name };
  }

  function handleChange(node: EventTarget) {
    const target = targetOf(node);
    if (!target) return;
    const { control, editor, detail } = target;
    if (control instanceof HTMLInputElement && control.type === "file") {
      const size = control.files?.length;
      if (!size) return;
      record("upload", detail + " × " + size);
    } else {
      record("input", detail);
    }
    if (!editor) return;
    setNotice("");
    window.clearTimeout(pending.current.get(editor));
    pending.current.set(
      editor,
      window.setTimeout(() => {
        record("autosave", editor + " · 本地模拟");
        pending.current.delete(editor);
      }, 700),
    );
  }

  return (
    <div className="fixture" data-rehearsal={rehearsal ? "local" : undefined}>
      <div
        className="mock"
        lang={lang === "zh" ? "zh-CN" : "en"}
        onClickCapture={(event) => {
          const target = targetOf(event.target);
          if (!target) return;
          record("click", target.detail);
          if (target.control.dataset.action === "save") {
            setNotice("已模拟保存草稿，刷新后清除。");
          }
        }}
        onInputCapture={(event) => {
          const el = event.target;
          if (el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type === "file"))
            return;
          handleChange(el);
        }}
        onChangeCapture={(event) => {
          const el = event.target;
          if (el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type === "file"))
            handleChange(el);
        }}
        onSubmitCapture={(event) => {
          event.preventDefault();
          const form = event.target;
          if (!(form instanceof HTMLFormElement)) return;
          const editor = form.dataset.editor;
          if (rehearsal) {
            if (receipt || !rehearsal.accept(form, (event.nativeEvent as SubmitEvent).submitter)) return;
            const id = "lab-" + crypto.randomUUID();
            setReceipt(id);
            rehearsal.receive(id);
          }
          record("submit", editor ? editor + " · 模拟发帖" : "干扰项 · " + form.ariaLabel);
          if (editor) {
            window.clearTimeout(pending.current.get(editor));
            pending.current.delete(editor);
          }
          setNotice(editor ? "已模拟提交，未向任何平台发送。" : "已拦截模拟操作，未发送任何数据。");
        }}
      >
        {rehearsal && (
          <div className="simulation">
            <span>
              模拟账号 <strong data-lab-account>{rehearsal.account}</strong>
            </span>
            <span>
              模拟目的地 <strong data-lab-destination>{rehearsal.destination}</strong>
            </span>
          </div>
        )}
        {ready ? (
          <div className={scene === "multiple" ? "editors pair" : "editors"}>
            {(scene === "multiple" ? ["A", "B"] : ["A"]).map((slot) => (
              <Editor key={slot} scene={scene} layout={layout} slot={slot} t={t} rehearsal={rehearsal} />
            ))}
          </div>
        ) : (
          <div className="waiting" role="status">
            <Clock3 size={20} />
            正在加载编辑器…
          </div>
        )}
        {notice && (
          <p className="notice" lang="zh-CN" role="status">
            <Check size={16} />
            {notice}
          </p>
        )}
        {receipt && (
          <p className="notice" data-lab-receipt={receipt}>
            本地回执 {receipt}
          </p>
        )}
        {!rehearsal && <Noise t={t} />}
      </div>
      <div className={inspector ? "scan-tools inspecting" : "scan-tools"}>
        {inspector}
        <EventLog counts={counts} log={log} clear={clear} />
      </div>
    </div>
  );
}
