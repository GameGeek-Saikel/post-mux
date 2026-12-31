import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Clock3,
  Copy,
  FileCheck2,
  FlaskConical,
  Image as ImageIcon,
  ListChecks,
  Pause,
  Play,
  RotateCw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Workspace } from "../model.ts";
import type { SaveState } from "../session.ts";
import { Logo } from "../platforms/logo.tsx";
import { platformName } from "../platforms/destination.ts";
import { destinations, publishing } from "../platforms/state.ts";
import { Controller } from "./controller.ts";
import {
  active,
  checkSource,
  hookCases,
  propose,
  routes,
  scenarioName,
  states,
  webCases,
  type Job,
  type Plan,
  type Route,
} from "./jobs.ts";
import { QueueDialog, scope, stamp, identity, type Modal } from "./details.tsx";
import { MethodSwitch, type Method } from "./method.tsx";
import { canOfferWindowsFill } from "../platforms/windows-fill.tsx";
import { LiveBatch, prepareTarget, type Batch } from "./live.tsx";
import "./queue.css";

type Props = {
  visible: boolean;
  ws: Workspace;
  status: SaveState;
  readLatest: () => Workspace;
  pick: { id: string } | null;
  notify: (msg: string) => void;
  edit: (id: string) => void;
};
type Picks = Record<string, Plan>;
const manual: Plan = { route: "manual", scenario: "manual" };
const mixed: Picks = {
  bilibili: { route: "hook", scenario: "success" },
  heybox: { route: "hook", scenario: "reject" },
  x: { route: "hook", scenario: "timeout" },
  reddit: manual,
};
function choose(route: Route, mapped: boolean): Plan {
  if (route === "manual") return manual;
  return route === "hook" ? { route, scenario: "success" } : { route, scenario: mapped ? "mapped" : "plain" };
}

export function QueueArea({ visible, ws, status, readLatest, pick, notify, edit }: Props) {
  const [c] = useState(() => new Controller(readLatest));
  const view = useSyncExternalStore(c.subscribe, c.get);
  const [step, setStep] = useState<"plan" | "log" | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const [batch, setBatch] = useState<Batch | null>(null);
  const [results, setResults] = useState<Record<string, string>>({});
  const [advanced, setAdvanced] = useState(false);
  const [hold, setHold] = useState(false);
  const [filter, setFilter] = useState("all");
  const [modal, setModal] = useState<Modal | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const lab = useRef<HTMLDivElement>(null);
  const jobs = view.jobs;
  const log = step === "log" || (!step && jobs.length > 0);
  const pending = jobs.filter((j) => c.canRevoke(j));
  const paused = view.paused;
  const labJob = jobs.find((j) => j.id === view.labId);
  useLayoutEffect(() => {
    c.webVisible = visible && log;
  }, [c, visible, log]);
  const report = (e: unknown) => notify(e instanceof Error ? e.message : "无法完成，请重试。");
  useEffect(() => {
    if (!navigator.locks) return;
    void c.load();
    const close = () => c.close();
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [c]);
  useEffect(() => {
    void c.invalidate().catch(report);
    if (!jobs.some((j) => active(j) && j.snapshot.connection)) return;
    const timer = window.setInterval(() => void c.invalidate().catch(report), 800);
    return () => window.clearInterval(timer);
  }, [c, ws, jobs]);
  useEffect(() => {
    setPicks({});
    setStep(null);
    setAdvanced(false);
    setHold(false);
  }, [ws.projectId, ws.releaseId]);
  useEffect(() => {
    if (pick) {
      setPicks((old) => ({ ...old, [pick.id]: old[pick.id] ?? manual }));
      setStep("plan");
    }
  }, [pick]);
  useEffect(() => {
    if (visible) wrap.current?.scrollTo(0, 0);
  }, [visible, log]);
  useEffect(() => {
    if (batch && (!visible || batch.source !== ws)) {
      setBatch(null);
      notify("队列已停止，请核对已填写的内容。");
    }
  }, [batch, visible, ws]);
  useEffect(() => setResults({}), [ws]);
  const rows =
    visible && !log
      ? destinations(ws).map(({ target, profile }) => {
          const id = target.id;
          const mapped = publishing(ws).connections.some(
            (conn) => conn.platformId === profile.id && conn.lab,
          );
          const selected = Object.hasOwn(picks, id);
          const supportsUIA = !mapped && canOfferWindowsFill(profile.id);
          const plan = selected && (advanced || supportsUIA) ? picks[id]! : manual;
          const live = advanced ? null : prepareTarget(ws, { target, profile }, plan);
          return { id, mapped, selected, supportsUIA, live, proposal: live?.proposal ?? propose(ws, id, plan, jobs) };
        })
      : [];
  const items = rows.filter((r) => r.selected).map((r) => r.proposal);
  const blockedCount = items.filter(item => item.issues.length).length;
  const eligible = rows.filter(row => row.selected && row.supportsUIA);
  const manualOnly = items.length - eligible.length;
  const common = items.length > 0 && items.every(item => item.plan.route === "manual") ? "manual"
    : eligible.length > 0 && eligible.every(row => row.proposal.plan.route === "assist") ? "assist" : undefined;
  function applyMethod(method: Method) {
    setPicks(Object.fromEntries(rows.filter(row => row.selected).map(row => [
      row.id, method === "assist" && row.supportsUIA ? choose("assist", row.mapped) : manual,
    ])));
  }
  function select(id: string, plan?: Plan) {
    setPicks((old) => {
      const next = { ...old };
      if (plan) next[id] = plan;
      else delete next[id];
      return next;
    });
  }
  function openLab(id: string) {
    c.showLab(id);
    lab.current?.scrollIntoView({ block: "start" });
  }
  async function copy(job: Job) {
    try {
      checkSource(ws, job.snapshot, job.plan);
    } catch {
      notify("演练快照和当前稿件不一致或未通过检查，请返回平台稿核对。");
      return;
    }
    try {
      await navigator.clipboard.writeText(job.snapshot.frame.combined);
      notify("已复制整稿，请手动核对。");
    } catch {
      setModal({ type: "copy", job });
    }
  }
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    if (!groups.has(job.batchId)) groups.set(job.batchId, []);
    groups.get(job.batchId)!.push(job);
  }
  const matches = (j: Job) =>
    filter === "all" ||
    filter === j.state ||
    (filter === "action" &&
      ["unknown", "under-review", "failed", "blocked", "awaiting-confirmation"].includes(j.state));
  const unavailable = view.failure || (!navigator.locks ? "浏览器缺少独占锁支持，队列已停用。" : "");
  const stopped = !!unavailable || !view.loaded;
  const mayPause = view.running && !paused;
  return (
    <section ref={wrap} hidden={!visible} className="q-area" aria-label="发布队列">
      <div className="q-container">
        <div className="q-top">
          <h1>发布队列</h1>
          {advanced || log ? <button
            type="button"
            className="q-local"
            aria-label="仅本机模拟"
            data-tip="演练会在本机保存当前平台稿和原图的快照。请使用虚构稿件，模拟结果不计入手动发布记录。"
            data-help
          >
            <ShieldCheck />
            仅本机模拟
          </button> : <span className="q-local"><ShieldCheck />逐项确认</span>}
          {!log && (
            <button className="icon-btn push" aria-label="高级模拟" aria-pressed={advanced}
              data-tip={advanced ? "退出高级模拟，已选目标恢复为手动复制" : "高级模拟场景"}
              onClick={() => {
                if (advanced) applyMethod("manual");
                setAdvanced(!advanced);
              }}>
              <FlaskConical />
            </button>
          )}
          <button
            className={log ? "icon-btn push" : "icon-btn"}
            aria-label="载入混合示例"
            data-tip="载入混合示例，替换当前选择"
            disabled={stopped}
            onClick={() => {
              setAdvanced(true);
              setPicks(mixed);
              setHold(false);
              setStep("plan");
            }}
          >
            <ListChecks />
          </button>
        </div>
        {unavailable && (advanced || log) && (
          <p role="alert" className="q-error">
            {unavailable}
          </p>
        )}
        <div className="q-tabs">
          <button aria-pressed={!log} onClick={() => setStep("plan")}>
            选择目标
          </button>
          <button aria-pressed={log} onClick={() => setStep("log")}>
            模拟任务与回执 {jobs.length > 0 && <span>{jobs.length}</span>}
          </button>
          {(pending.length > 0 || paused || view.running) && (
            <span className="push">
              {paused ? "已暂停" : "运行中"} · {pending.length} 项未提交
            </span>
          )}
          {log && jobs.length > 0 && (
            <select
              className="push"
              aria-label="筛选任务"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">全部状态</option>
              <option value="action">需要处理</option>
              {Object.entries(states).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>
        {visible && !log && !rows.length && (
          <div className="pm-empty">
            <h2>还没有发布目标</h2>
            <p>先在平台稿中添加平台，再回来选择执行方式。</p>
            <button className="primary" onClick={() => edit("")}>前往平台稿<ArrowRight /></button>
          </div>
        )}
        {visible && !log && rows.length > 0 && (
          <>
            <div className="q-board" data-advanced={advanced}>
              <div className="q-bulk">
                <label className="q-flex">
                  <input type="checkbox" aria-label="全选目标" disabled={!rows.length}
                    checked={rows.length > 0 && items.length === rows.length}
                    ref={el => { if (el) el.indeterminate = items.length > 0 && items.length < rows.length; }}
                    onChange={e => setPicks(e.target.checked
                      ? Object.fromEntries(rows.map(row => [row.id, row.proposal.plan]))
                      : {})} />
                  全选
                </label>
                <span aria-live="polite">已选 {items.length} / {rows.length}</span>
                {!advanced && manualOnly > 0 && <span>{manualOnly} 项仅支持手动复制</span>}
                {advanced ? <strong className="push">高级模拟</strong> : (
                  <div className="q-flex push">
                    <span>批量设置</span>
                    <MethodSwitch label="批量设置执行方式" disabled={!items.length}
                      manualOnly={!!items.length && !eligible.length} value={common} change={applyMethod} />
                  </div>
                )}
              </div>
              <div className="q-grid q-head">
                <span>平台与目标</span>
                <span>平台稿</span>
                <span>执行方式</span>
                {advanced && <span>模拟场景</span>}
              </div>
              {rows.map(({ id, selected, mapped, supportsUIA, proposal }) => {
                const { plan, snapshot: s, issues, warning } = proposal;
                const f = s.frame;
                const name = platformName(s.platformId, f.name);
                const title = f.title || f.body || "去补充稿件";
                const info = scope(f) + " · " + s.assets.length + " 个文件";
                const destination = advanced ? identity(f) : [f.account, f.destination].filter(Boolean).join(" / ");
                return (
                  <div className="q-grid q-row" key={id} data-plan={id} data-selected={selected}>
                    <label className="q-flex">
                      <input
                        type="checkbox"
                        checked={selected}
                        aria-label={"选择" + name}
                        onChange={(e) => select(id, e.target.checked ? plan : undefined)}
                      />
                      <Logo id={s.platformId} />
                      <span className="q-text">
                        <b>{name}</b>
                        {!advanced && results[id] && <small>{results[id]} · 未发布</small>}
                        {(f.account || f.destination) && <small>{destination}</small>}
                      </span>
                    </label>
                    <button
                      className="q-edit"
                      onClick={() => edit(id)}
                      aria-label={title + " " + info}
                      data-tip={["编辑平台稿", destination, info].filter(Boolean).join(" · ")}
                    >
                      <span className="q-text">{title}</span>
                      {f.audience === "restricted" && <small>仅成员</small>}
                      {s.assets.length > 0 && (
                        <small>
                          <ImageIcon />
                          {s.assets.length}
                        </small>
                      )}
                    </button>
                    {!advanced ? (
                      supportsUIA ? (
                        <MethodSwitch label={name + "执行方式"} value={plan.route === "assist" ? "assist" : "manual"}
                          change={method => select(id, choose(method, mapped))} />
                      ) : <span className="q-manual"><Copy />仅手动复制</span>
                    ) : (
                      <>
                        <select
                          aria-label={"执行方式 " + id}
                          value={plan.route}
                          onChange={(e) => select(id, choose(e.target.value as Route, mapped))}
                        >
                          {Object.entries(routes).map(([key, name]) => (
                            <option value={key} key={key}>
                              {name}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={"模拟场景 " + id}
                          disabled={plan.route === "manual"}
                          aria-description={plan.route === "manual" ? "手动复制无需选择模拟场景" : undefined}
                          value={plan.scenario}
                          onChange={(e) => select(id, { ...plan, scenario: e.target.value } as Plan)}
                        >
                          {Object.entries(
                            plan.route === "hook"
                              ? hookCases
                              : plan.route === "manual"
                                ? { manual: "—" }
                                : webCases,
                          ).map(([key, name]) => (
                            <option value={key} key={key} disabled={key === "mapped" && !mapped}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                    {selected && !!(issues.length || warning) && (
                      <div className={issues.length ? "q-error" : "q-warn"}>
                        <span>{issues.join(" ")} {warning}</span>
                        {!!issues.length && !advanced && (
                          <button onClick={() => edit(id)}>去校准<ArrowRight /></button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="q-bar">
              <strong>
                已选 {items.length} / {rows.length}
              </strong>
              {items.length > 0 && (
                <button
                  className="icon-btn"
                  aria-label="清空选择"
                  data-tip="清空选择"
                  onClick={() => setPicks({})}
                >
                  <X />
                </button>
              )}
              <div className="flex-spacer" />
              {!advanced && blockedCount > 0 && <span className="q-blocked">{blockedCount} 项待校准</span>}
              {advanced && <div className="q-run">
                <select
                  aria-label="运行方式"
                  disabled={paused}
                  value={hold || paused ? "hold" : "now"}
                  onChange={(e) => setHold(e.target.value === "hold")}
                >
                  <option value="now">确认后运行</option>
                  <option value="hold">暂存并暂停队列</option>
                </select>
                <ChevronDown />
              </div>}
              <button
                className="primary"
                disabled={
                  (advanced && stopped) || !items.length || status !== "saved" || blockedCount > 0
                }
                onClick={() => {
                  if (advanced) setModal({ type: "authorize", items, hold: hold || paused });
                  else if (ws === readLatest()) setBatch({ source: ws, items: rows.flatMap(row =>
                    row.selected && row.live ? [row.live] : []) });
                  else notify("稿件已变化，请重新核对。");
                }}
              >
                核对批次
                <ArrowRight />
              </button>
            </div>
          </>
        )}
        {visible && log && (
          <>
            {(paused || pending.length > 0 || view.running) && (
              <div className="q-controls">
                <span>
                  {paused ? "队列已暂停，继续后依次执行所有排队任务。" : "暂停在当前任务结束后生效。"}
                </span>
                {pending.length > 0 && (
                  <button
                    className="secondary"
                    onClick={() => void c.revoke(pending.map((j) => j.id)).catch(report)}
                  >
                    撤销未提交
                  </button>
                )}
                {mayPause ? (
                  <button className="secondary" onClick={() => c.pause()}>
                    <Pause />
                    暂停队列
                  </button>
                ) : (
                  <button className="primary" disabled={stopped} onClick={() => c.run()}>
                    <Play />
                    继续运行
                  </button>
                )}
              </div>
            )}
            {!jobs.length && (
              <div className="q-empty">
                <ListChecks />
                <h2>还没有任务</h2>
                <button className="secondary" onClick={() => setStep("plan")}>
                  选择发布目标
                </button>
              </div>
            )}
            {jobs.length > 0 && !jobs.some(matches) && (
              <div className="q-empty">
                <p>没有符合条件的任务。</p>
                <button className="secondary" onClick={() => setFilter("all")}>
                  查看全部
                </button>
              </div>
            )}
            {Array.from(groups, ([id, list]) => {
              const shown = list.filter(matches);
              if (!shown.length) return null;
              const cancellable = list.filter((j) => c.canRevoke(j));
              const first = list[0]!;
              return (
                <section className="q-batch" key={id}>
                  <div className="q-flex q-heading">
                    <h2>
                      {first.snapshot.projectName} · {first.snapshot.frame.version}
                    </h2>
                    <span>批次 {id.slice(0, 8)}</span>
                    <span>{stamp(first.created)}</span>
                    <span className="push">
                      已发布 {list.filter((j) => j.state === "published").length} / {list.length}
                    </span>
                    {cancellable.length > 0 && (
                      <button
                        className="q-link"
                        onClick={() => void c.revoke(cancellable.map((j) => j.id)).catch(report)}
                      >
                        撤销本批未提交项
                      </button>
                    )}
                  </div>
                  <div className="q-board">
                    {shown.map((j) => {
                      const { state, plan, snapshot: s } = j;
                      const unsure = state === "under-review" || state === "unknown";
                      const manual = state === "awaiting-confirmation";
                      const Icon =
                        state === "published"
                          ? CheckCircle2
                          : state === "failed" || state === "blocked" || unsure
                            ? CircleAlert
                            : Clock3;
                      return (
                        <article
                          className="q-job"
                          data-job={j.id}
                          data-target={s.targetId}
                          data-state={state}
                          key={j.id}
                        >
                          <div className="q-flex">
                            <Logo id={s.platformId} />
                            <div className="q-text">
                              <b>{platformName(s.platformId, s.frame.name)}</b>
                              {(s.frame.account || s.frame.destination || s.frame.audience === "restricted") && (
                                <small>
                                  {s.frame.audience === "restricted" && "仅成员 · "}
                                  {identity(s.frame)}
                                </small>
                              )}
                            </div>
                          </div>
                          <div className="q-result">
                            <div className="q-flex">
                              <span className="q-badge">
                                <Icon />
                                {states[state]}
                              </span>
                              <small>
                                {routes[plan.route]}
                                {plan.route !== "manual" && " · " + scenarioName(plan)}
                              </small>
                            </div>
                            <p>{j.message}</p>
                          </div>
                          <div className="q-actions">
                            {c.canRevoke(j) && (
                              <button onClick={() => void c.revoke([j.id]).catch(report)}>撤销授权</button>
                            )}
                            {c.hasLab(j.id) && (
                              <button
                                disabled={view.running && j.id !== view.labId}
                                onClick={() => openLab(j.id)}
                              >
                                查看表单
                              </button>
                            )}
                            {manual && (
                              <>
                                {s.platformId === "patreon" ? (
                                  <button onClick={() => edit(s.targetId)}>到平台稿分栏复制</button>
                                ) : (
                                  <button
                                    className="icon-btn"
                                    aria-label="复制整稿"
                                    data-tip="复制整稿"
                                    onClick={() => void copy(j)}
                                  >
                                    <Copy />
                                  </button>
                                )}
                                {!j.receipt && (
                                  <button onClick={() => void c.resolve(j.id, "skipped").catch(report)}>
                                    跳过
                                  </button>
                                )}
                              </>
                            )}
                            {unsure && plan.route === "hook" && (
                              <button className="q-link" onClick={() => void c.verify(j.id).catch(report)}>
                                核对结果
                              </button>
                            )}
                            {(manual || unsure) && (
                              <button onClick={() => setModal({ type: "manual", job: j })}>
                                {manual ? "确认手动发布" : "人工核对"}
                              </button>
                            )}
                            {state === "failed" && plan.route === "hook" && (
                              <button
                                className="icon-btn"
                                aria-label="重试"
                                data-tip="重试"
                                onClick={() => setModal({ type: "retry", job: j })}
                              >
                                <RotateCw />
                              </button>
                            )}
                            <button
                              className="icon-btn"
                              aria-label="查看回执"
                              data-tip={"查看回执 · " + scope(s.frame) + " · " + identity(s.frame)}
                              onClick={() => setModal({ type: "receipt", job: j })}
                            >
                              <FileCheck2 />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </>
        )}
        <div ref={lab} className="q-lab" hidden={!labJob || !log || (!view.running && !matches(labJob))}>
          <div className="q-flex q-heading">
            <h2>
              {labJob && platformName(labJob.snapshot.platformId, labJob.snapshot.frame.name)} · 本机表单
            </h2>
            <button className="push q-link" onClick={() => wrap.current?.scrollTo(0, 0)}>
              返回队列
            </button>
          </div>
          <div
            ref={(node) => {
              c.labRoot = node;
            }}
          />
        </div>
      </div>
      {batch && visible && ws === batch.source && (
        <LiveBatch batch={batch} close={() => setBatch(null)} notify={notify}
          done={(id, result) => {
            select(id);
            setResults(old => ({ ...old, [id]: result }));
          }} />
      )}
      {modal && visible && (
        <QueueDialog
          controller={c}
          modal={modal}
          close={() => setModal(null)}
          done={() => {
            setPicks({});
            setFilter("all");
            setStep("log");
            setHold(false);
            setModal(null);
          }}
        />
      )}
    </section>
  );
}
