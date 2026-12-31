import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Eye,
  LoaderCircle,
  LocateFixed,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  ShieldCheck,
  Undo2,
  X,
} from "lucide-react";
import {
  fieldNames,
  guarded,
  optional,
  type Bindings,
  type Field,
  type Match,
  type Ranked,
  type ScanGroup,
} from "@post-mux/core/src/fields.ts";
import { matchFields } from "@post-mux/core/src/match.ts";
import { scanPage } from "./scan.ts";
import {
  contentTypes,
  equivalent,
  readProfile,
  saveProfile,
  scopeKey,
  type Profile,
  type ContentType,
} from "./profiles.ts";
import { Overlay, type Target } from "./overlay.tsx";
import { openSetup } from "./transfer.ts";
import style from "./panel.css?inline";

const statusText = {
  matched: "已匹配",
  review: "待校准",
  missing: "未找到",
  guarded: "待核验",
  ignored: "已忽略",
  stale: "已失效",
};
const kindText = {
  text: "单行输入框",
  textarea: "多行输入框",
  rich: "富文本编辑器",
  file: "文件选择",
  select: "下拉选择",
  button: "按钮",
};
function describe(choice: Ranked) {
  const c = choice.candidate;
  return (c.label || c.hint || c.name || kindText[c.kind]).slice(0, 32);
}
function snapshot(matches: Match[], overrides: Bindings) {
  const result: Bindings = {};
  for (const m of matches) {
    const prior = overrides[m.field];
    if (prior?.source === "ignore" || m.status === "stale" || m.status === "review") {
      if (prior) result[m.field] = prior;
    } else if (m.chosen && m.source !== "ignore") {
      result[m.field] = { source: m.source, fingerprint: m.chosen.candidate.fingerprint };
    }
  }
  return result;
}

type Props = { close: () => void; labDirty: { current: boolean } };
export function Detector({ close, labDirty }: Props) {
  const [cycle, setCycle] = useState(0);
  const [groups, setGroups] = useState<ScanGroup[] | null>(null);
  const [index, setIndex] = useState(-1);
  const [type, setType] = useState<ContentType>(() => {
    const kind = new URL(location.href).searchParams.get("kind");
    return kind === "article" ? "文章" : kind === "dynamic" ? "动态" : "帖子";
  });
  const [warning, setWarning] = useState("");
  const [reset, setReset] = useState<(() => void) | null>(null);
  const dirty = labDirty;
  const group = groups?.[index];
  function confirm(action: () => void) {
    if (!dirty.current) action();
    else setReset(() => action);
  }
  function redo() {
    setGroups(null);
    setWarning("");
    setIndex(-1);
    setCycle((n) => n + 1);
  }
  useEffect(() => {
    let id: number | undefined;
    let attempts = 0;
    function detect() {
      try {
        const available = scanPage(document);
        if (!available.length && attempts++ < 16) {
          id = window.setTimeout(detect, 200);
          return;
        }
        setGroups(available);
        if (available.length === 1) setIndex(0);
      } catch {
        setWarning("无法读取模拟表单，请重新打开模拟页。");
        setGroups([]);
      }
    }
    detect();
    return () => window.clearTimeout(id);
  }, [cycle]);
  return (
    <>
      <style>{style}</style>
      <section
        className="detector"
        data-detector=""
        aria-label="自动识别与手动校准"
        onMouseDown={(e) => {
          if ((e.target as Element).closest("button")) e.preventDefault();
        }}
      >
        <div className="panel-head">
          <ScanLine className="teal" size={19} />
          <h2>字段识别</h2>
          <button
            type="button"
            className="icon"
            aria-label="只读识别说明"
            data-tip="只读扫描本机模拟表单。仅保存字段特征，不读取或发送稿件。"
            data-help
          >
            <Eye size={18} />
          </button>
          <div className="space" />
          <button className="icon" aria-label="重新扫描" data-tip="重新扫描" onClick={() => confirm(redo)}>
            <RefreshCw size={15} />
          </button>
          <button className="icon" aria-label="关闭识别" data-tip="关闭识别" onClick={() => confirm(close)}>
            <X size={17} />
          </button>
        </div>
        <div className="identity">
          <span>内容类型</span>
          <div className="space" />
          {contentTypes.map((item) => (
            <button
              key={item}
              aria-pressed={type === item}
              onClick={() => {
                if (type !== item) confirm(() => setType(item));
              }}
            >
              {item}
            </button>
          ))}
        </div>
        {reset && (
          <div className="confirm">
            <span>放弃本次未保存的校准？</span>
            <button onClick={() => setReset(null)}>继续编辑</button>
            <button
              onClick={() => {
                dirty.current = false;
                reset();
                setReset(null);
              }}
            >
              放弃更改
            </button>
          </div>
        )}
        {groups === null ? (
          <p className="note">
            <LoaderCircle size={16} className="spin" />
            正在查找编辑器…
          </p>
        ) : !groups.length ? (
          <p className="note">
            <CircleAlert size={17} />
            {warning || "未找到可用编辑器。请打开编辑区后重新扫描，或手动配置平台。"}
          </p>
        ) : (
          groups.length > 1 && (
            <div className="group-list">
              <strong>选择编辑器</strong>
              {groups.map((g, i) => (
                <button
                  aria-pressed={i === index}
                  key={i}
                  data-group={i}
                  onClick={() => {
                    if (i !== index) confirm(() => setIndex(i));
                  }}
                >
                  {g.title}
                </button>
              ))}
            </div>
          )
        )}
        {group && <Resolver key={cycle + "-" + index + "-" + type} group={group} type={type} dirty={dirty} />}
        {!!document.querySelector("iframe") && <p className="note">仅扫描主页面，嵌入区域未读取。</p>}
      </section>
    </>
  );
}

function Resolver({
  group,
  type,
  dirty,
}: {
  group: ScanGroup;
  type: ContentType;
  dirty: { current: boolean };
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [bindings, setBindings] = useState<Bindings>({});
  const [history, setHistory] = useState<Bindings[]>([]);
  const [row, setRow] = useState<Field | null>(null);
  const [pick, setPick] = useState<Field | null>(null);
  const [focus, setFocus] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [more, setMore] = useState<Field | null>(null);
  const temporary = group.identity.startsWith("temporary.");
  const [outdated, setOutdated] = useState(false);
  const initialPath = useRef(location.href);
  const matches = useMemo(() => matchFields(group.candidates, bindings), [group, bindings]);
  const needsReview = matches.filter(
    (m) => m.status === "review" || m.status === "stale" || m.status === "missing",
  );
  const edited = !!profile && !equivalent(bindings, profile.bindings);
  useEffect(() => {
    dirty.current = edited;
    return () => {
      dirty.current = false;
    };
  }, [dirty, edited]);
  useEffect(() => {
    let disposed = false;
    async function restore() {
      try {
        const key = await scopeKey(group.identity, type);
        const saved = await readProfile(key);
        if (disposed) return;
        const data = saved ?? ({ key, revision: 0, rules: 1, bindings: {} } as Profile);
        setProfile(data);
        setBindings(data.bindings);
      } catch {
        if (!disposed) setError("本地映射不可用，未覆盖已有配置。请检查存储权限并重新扫描。");
      }
    }
    void restore();
    return () => {
      disposed = true;
    };
  }, [group, type]);
  const active = matches.find((m) => m.field === pick);
  const picking = active ? { field: active.field, options: active.choices } : null;
  const stale = () => {
    setPick(null);
    setFocus(null);
    setOutdated(true);
    setFeedback("");
  };
  function stillValid() {
    if (initialPath.current !== location.href || !group.root.isConnected) return false;
    const live = scanPage(document).find((g) => g.root === group.root && g.identity === group.identity);
    return (
      !!live &&
      live.candidates.length === group.candidates.length &&
      live.candidates.every((c, i) => {
        const prev = group.candidates[i]!;
        return (
          live.nodes.get(c.key) === group.nodes.get(prev.key) &&
          c.fingerprint.signature === prev.fingerprint.signature
        );
      })
    );
  }
  function locate(field: Field, choice: Ranked, scroll = true) {
    const key = choice.candidate.key;
    const node = group.nodes.get(key);
    if (!node?.isConnected) {
      stale();
      return;
    }
    setFocus({ field, key });
    if (scroll) node.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function modify(next: Bindings) {
    setHistory((prev) => [...prev.slice(-29), bindings]);
    setBindings(next);
    setError("");
    setFeedback("");
    setPick(null);
    setFocus(null);
  }
  function choose(field: Field, choice: Ranked) {
    if (guarded(field) || !stillValid()) {
      stale();
      return;
    }
    const next: Bindings = {
      ...bindings,
      [field]: { source: "manual", fingerprint: choice.candidate.fingerprint },
    };
    const resolved = matchFields(group.candidates, next).find((m) => m.field === field);
    if (resolved?.chosen?.candidate.key !== choice.candidate.key) {
      setPick(null);
      setError("该控件无法唯一定位或与另一人工绑定冲突，请换一项。");
      return;
    }
    modify(next);
    setRow(null);
    locate(field, choice, false);
    setFeedback(fieldNames[field] + "已校准，保存后可复用");
  }
  function calibrate(match: Match) {
    if (!stillValid()) {
      stale();
      return;
    }
    setError("");
    setFeedback("");
    setFocus(null);
    setRow(match.field);
    const best = match.chosen ?? match.choices[0];
    if (!best) return;
    if (
      document.querySelector(":modal") ||
      (CSS.supports("selector(:popover-open)") && document.querySelector(":popover-open"))
    ) {
      setFeedback("页面正在显示弹层，请在展开的候选列表中选择。");
      return;
    }
    const node = group.nodes.get(best.candidate.key);
    if (node) node.scrollIntoView({ block: "nearest", inline: "nearest" });
    setPick(match.field);
  }
  const confirmed = matches.filter((m) => m.status === "matched").map((m) => m.field);
  const needSave =
    !!profile?.revision &&
    (JSON.stringify(profile.confirmed) !== JSON.stringify(confirmed) ||
      !equivalent(snapshot(matches, bindings), profile.bindings));
  async function connect() {
    if (!profile?.revision || edited || needSave || opening) return;
    if (!stillValid()) return stale();
    setOpening(true);
    setError("");
    try {
      const language = group.root.closest("[lang]")?.getAttribute("lang") ?? "";
      await openSetup(profile, type, language, confirmed);
      setFeedback("已在工作台打开，请核对平台信息。");
    } catch {
      setError("未能打开工作台，请检查扩展或浏览器存储后重试。");
    } finally {
      setOpening(false);
    }
  }
  async function save() {
    if (!profile || busy) return;
    if (!stillValid()) {
      stale();
      return;
    }
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const saved = await saveProfile(profile.key, snapshot(matches, bindings), profile.revision, confirmed);
      setBindings(saved.bindings);
      setProfile(saved);
      setHistory([]);
      setRow(null);
      setFocus(null);
      setFeedback((needsReview.length ? "已保存可用项" : "映射已保存") + " · v" + saved.revision);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败，请重试。");
    } finally {
      setBusy(false);
    }
  }
  const counts = matches.filter((m) => m.status === "matched").length;
  const checked = matches.filter((m) => m.status === "guarded").length;
  if (!profile && !error)
    return (
      <p className="note">
        <LoaderCircle size={16} className="spin" />
        正在核对本机映射…
      </p>
    );
  return (
    <>
      <div className="summary">
        <span>
          <Check size={14} />
          {counts} 已匹配
        </span>
        {needsReview.length > 0 && <span className="amber">{needsReview.length} 待处理</span>}
        <span>{checked} 待核验</span>
        <div className="space" />
        {profile?.revision ? (
          <span className="version" data-revision={profile.revision}>
            本机 v{profile.revision}
            {edited ? " *" : ""}
          </span>
        ) : null}
      </div>
      <div className="matches">
        {matches.map((m) => {
          const open = m.field === row;
          const name = fieldNames[m.field];
          const label = m.source === "manual" && m.status === "matched" ? "已校准" : statusText[m.status];
          const selected = m.chosen;
          const confident = m.choices.filter((item) => item.score >= 60 || item === selected);
          const visible = more === m.field || !confident.length ? m.choices : confident;
          return (
            <div
              key={m.field}
              data-match={m.field}
              data-source={m.source}
              data-status={m.status}
              className={"match" + (open ? " open" : "")}
            >
              <div className="row">
                <button
                  className="row-name"
                  aria-label={name + "详情"}
                  aria-expanded={open}
                  onClick={() => {
                    setRow(open ? null : m.field);
                    setPick(null);
                    setFocus(null);
                  }}
                >
                  {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  {name}
                </button>
                <span className="state" data-tip={m.reason}>
                  {label}
                </span>
                <span className="score" data-tip="规则评分，不代表准确率">
                  {selected?.score ?? (m.status === "review" ? m.choices[0]?.score : "—")}
                </span>
                <button
                  className="icon locate"
                  data-tip={"定位" + name}
                  aria-label={"定位" + name}
                  disabled={!selected || outdated}
                  onClick={() => {
                    if (selected) {
                      if (focus?.key === selected.candidate.key) setFocus(null);
                      else locate(m.field, selected);
                    }
                  }}
                >
                  <LocateFixed size={16} />
                </button>
                {!guarded(m.field) ? (
                  <button
                    className="calibrate"
                    aria-label={"校准" + name}
                    disabled={!profile || outdated || busy || !m.choices.length}
                    onClick={() => calibrate(m)}
                  >
                    校准
                  </button>
                ) : (
                  <span className="guard" data-tip="关键控件仅供定位">
                    <ShieldCheck size={15} />
                  </span>
                )}
              </div>
              {open && (
                <div className="detail">
                  <p>
                    {m.reason}
                    {selected && " · " + describe(selected)}
                  </p>
                  {guarded(m.field) ? (
                    <>
                      <p>关键控件仅供定位，无法在这里填写或提交。</p>
                      {m.status === "stale" && (
                        <div className="options">
                          <button
                            disabled={busy}
                            onClick={() => {
                              const next = { ...bindings };
                              delete next[m.field];
                              modify(next);
                            }}
                          >
                            重新核对定位
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="choices">
                        {visible.map((item, i) => (
                          <div key={item.candidate.key} className="candidate">
                            <button
                              disabled={!profile || outdated || busy}
                              aria-label={name + "候选 " + (i + 1)}
                              onClick={() => choose(m.field, item)}
                              onMouseEnter={() => locate(m.field, item, false)}
                              data-tip={item.reasons.join("、")}
                            >
                              <span>
                                {i + 1}. {describe(item)}
                              </span>
                              <small>{item.score} 分</small>
                              {selected?.candidate.key === item.candidate.key && <Check size={14} />}
                            </button>
                            <button
                              className="icon"
                              data-tip="在页面定位"
                              aria-label={"定位" + name + "候选 " + (i + 1)}
                              onClick={() => locate(m.field, item)}
                            >
                              <LocateFixed size={15} />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="options">
                        {confident.length > 0 && confident.length < m.choices.length && (
                          <button onClick={() => setMore(more === m.field ? null : m.field)}>
                            {more === m.field ? "隐藏低分项" : "其他候选"}
                          </button>
                        )}
                        {optional(m.field) && m.source !== "ignore" && (
                          <button
                            disabled={!profile || busy}
                            onClick={() => {
                              modify({ ...bindings, [m.field]: { source: "ignore" } });
                              setRow(null);
                            }}
                          >
                            忽略此项
                          </button>
                        )}
                        {bindings[m.field] && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              const next = { ...bindings };
                              delete next[m.field];
                              modify(next);
                            }}
                          >
                            恢复自动匹配
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="panel-foot">
        <p role="status" className={error || outdated || temporary ? "amber" : ""}>
          {temporary
            ? "编辑器缺少独立标识，仅本次预览，不保存。"
            : outdated
              ? "页面已变化，请重新扫描。"
              : error ||
                feedback ||
                (edited
                  ? "校准尚未保存"
                  : needSave
                    ? "请先保存本次识别结果，再用于平台稿。"
                    : needsReview.length
                      ? "展开字段查看原因，或点校准选择控件。"
                      : null)}
        </p>
        <div className="actions">
          <button
            className="icon"
            aria-label="撤销"
            data-tip="撤销上次校准"
            disabled={!history.length || busy}
            onClick={() => {
              setBindings(history.at(-1)!);
              setHistory(history.slice(0, -1));
              setFocus(null);
              setError("");
              setFeedback("");
              setPick(null);
            }}
          >
            <Undo2 size={18} />
          </button>
          <button
            className="icon"
            aria-label="还原"
            data-tip="还原全部未保存的校准"
            disabled={!edited || busy || !profile}
            onClick={() => {
              if (profile) {
                setBindings(profile.bindings);
                setHistory([]);
                setRow(null);
                setPick(null);
                setFeedback("");
                setFocus(null);
                setError("");
              }
            }}
          >
            <RotateCcw size={18} />
          </button>
          <div className="space" />
          {!!profile?.revision && !temporary && (
            <button
              className="connect"
              disabled={busy || outdated || edited || needSave || opening || !!pick}
              data-tip={needSave || edited ? "请先保存当前映射" : "在工作台预览模板"}
              onClick={(event) => {
                if (event.nativeEvent.isTrusted) void connect();
              }}
            >
              用于平台稿
            </button>
          )}
          <button
            className="save"
            disabled={temporary || !profile || busy || opening || outdated || !!pick}
            onClick={save}
          >
            <Save size={15} />
            {busy ? "保存中…" : "保存映射"}
          </button>
        </div>
      </div>
      <Overlay
        group={group}
        picking={picking}
        focus={focus}
        finish={(item) => {
          if (item && pick) choose(pick, item);
          else {
            setPick(null);
            setFocus(null);
            setRow(null);
          }
        }}
      />
    </>
  );
}
