import type { Workspace } from "../model.ts";
import { checkMapping } from "../detection/transfer.ts";
import {
  active,
  adapter,
  checkSource,
  createBatch,
  retryJob,
  transition,
  web,
  type Job,
  type Proposal,
  type State,
} from "./jobs.ts";
import { journal, type Journal } from "./journal.ts";
import { lookupHook, sendHook } from "./webhook.ts";
import { runLab, disposeLab } from "./lab-adapter.tsx";

type View = {
  jobs: Job[];
  loaded: boolean;
  running: boolean;
  paused: boolean;
  failure: string;
  labId: string;
};
type Grant = { batchId: string; attempt: number; plan: Job["plan"]; snapshot: Job["snapshot"] };
const detail = (reason: unknown) => (reason instanceof Error ? reason.message : "演练未完成。");
const wait = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));

/** 只有当前工作台持有可执行的会话授权，历史记录本身没有执行能力。 */
export class Controller {
  private view: View = { jobs: [], loaded: false, running: false, paused: false, failure: "", labId: "" };
  private listeners = new Set<() => void>();
  private grants = new Map<string, Grant>();
  private hosts = new Map<string, HTMLElement>();
  private tail = Promise.resolve();
  private starting = false;
  private stopped = false;
  private busy = new Set<string>();
  private checking = false;
  labRoot: HTMLElement | null = null;
  webVisible = false;
  constructor(
    private source: () => Workspace,
    private repository: Journal = journal(),
  ) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  get = () => this.view;
  private show(patch: Partial<View>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((fn) => fn());
  }
  private fail() {
    this.grants.clear();
    this.show({
      failure: "本机队列读写失败，已停止执行。请检查存储空间后刷新，再核对提交中的任务。",
      paused: true,
    });
  }
  async load() {
    if (this.view.loaded) return;
    try {
      this.show({ jobs: await this.repository.load(), loaded: true });
    } catch {
      this.fail();
    }
  }
  close() {
    this.stopped = true;
    this.grants.clear();
    for (const host of this.hosts.values()) disposeLab(host);
    this.hosts.clear();
  }
  private getJob(id: string) {
    const job = this.view.jobs.find((j) => j.id === id);
    if (!job) throw Error("找不到任务。");
    return job;
  }
  // 按顺序提交状态变更，事务未落盘时不能向适配器放行。
  private commit(make: () => Job[]): Promise<void> {
    const next = this.tail.then(async () => {
      if (this.view.failure || this.stopped || !this.view.loaded) throw Error("队列当前不可用。");
      const rows = make();
      if (!rows.length) return;
      try {
        await this.repository.write(rows);
      } catch (error) {
        this.fail();
        throw error;
      }
      const replacements = new Map(rows.map((j) => [j.id, j]));
      const added = rows.filter((j) => !this.view.jobs.some((old) => old.id === j.id));
      this.show({ jobs: [...added, ...this.view.jobs.map((j) => replacements.get(j.id) ?? j)] });
    });
    this.tail = next.catch(() => {});
    return next;
  }
  private grant(job: Job) {
    this.grants.set(job.id, {
      batchId: job.batchId,
      attempt: job.attempt,
      plan: job.plan,
      snapshot: job.snapshot,
    });
  }
  canRevoke(job: Job) {
    return active(job) || (job.state === "submitting" && this.grants.has(job.id));
  }
  async authorize(items: Proposal[], hold: boolean) {
    if (this.starting) throw Error("正在创建批次，请勿重复确认。");
    this.starting = true;
    try {
      let batch: Job[] = [];
      await this.commit(() => {
        batch = createBatch(items, this.view.jobs, this.source());
        return batch;
      });
      for (const j of batch) this.grant(j);
      if (hold) this.pause();
      else if (!this.view.paused) this.run();
    } finally {
      this.starting = false;
    }
  }
  async retry(id: string) {
    if (this.busy.has(id)) return;
    this.busy.add(id);
    try {
      await this.commit(() => [retryJob(this.source(), this.getJob(id), this.view.jobs)]);
      this.grant(this.getJob(id));
      if (!this.view.paused) this.run();
    } finally {
      this.busy.delete(id);
    }
  }
  private checkNow(job: Job) {
    const grant = this.grants.get(job.id);
    if (
      this.stopped ||
      !grant ||
      grant.batchId !== job.batchId ||
      grant.attempt !== job.attempt ||
      grant.plan !== job.plan ||
      grant.snapshot !== job.snapshot ||
      job.adapter !== adapter(job.plan)
    )
      throw Error("本次目标授权已撤销或失效。");
    checkSource(this.source(), job.snapshot, job.plan);
  }
  private async check(job: Job) {
    this.checkNow(job);
    const map = job.snapshot.connection;
    if (map) {
      const saved = await checkMapping(map.mapKey);
      if (!saved || !map.lab || saved.revision !== map.revision)
        throw Error("映射版本已失效，请重新关联并核对。");
    }
    this.checkNow(job);
  }
  async invalidate() {
    if (this.checking || this.view.failure || this.stopped) return;
    this.checking = true;
    try {
      for (const job of this.view.jobs.filter(active)) {
        if (!this.grants.has(job.id)) continue;
        try {
          await this.check(job);
        } catch (reason) {
          if (!this.grants.has(job.id) || !active(this.getJob(job.id))) continue;
          this.grants.delete(job.id);
          await this.commit(() => {
            const current = this.getJob(job.id);
            return active(current) ? [transition(current, "blocked", detail(reason))] : [];
          });
        }
      }
    } finally {
      this.checking = false;
    }
  }
  async revoke(ids: string[]) {
    const picked = new Set(ids.filter((id) => this.canRevoke(this.getJob(id))));
    for (const id of picked) this.grants.delete(id);
    await this.commit(() =>
      this.view.jobs
        .filter((j) => picked.has(j.id) && (active(j) || j.state === "submitting"))
        .map((j) => transition(j, "cancelled", "已撤销此目标授权，未提交。")),
    );
  }
  pause() {
    this.show({ paused: true });
  }
  run() {
    if (this.view.failure || this.stopped) return;
    this.show({ paused: false });
    if (!this.view.running) void this.pump().catch(() => this.fail());
  }
  private async pump() {
    this.show({ running: true });
    try {
      while (!this.stopped && !this.view.paused && !this.view.failure) {
        const job = [...this.view.jobs]
          .filter((j) => j.state === "queued" && this.grants.has(j.id))
          .sort((a, b) => a.created - b.created || a.position - b.position)[0];
        if (!job) break;
        await wait(240);
        if (this.view.paused || this.stopped) break;
        if (!this.grants.has(job.id)) continue;
        if (web(job.plan) && !this.webVisible) {
          this.pause();
          break;
        }
        await this.execute(job);
      }
    } finally {
      this.show({ running: false });
    }
  }
  showLab(id: string) {
    for (const [key, host] of this.hosts) host.hidden = key !== id;
    this.show({ labId: id });
  }
  hasLab(id: string) {
    return this.hosts.has(id);
  }
  private mount(id: string) {
    if (!this.labRoot?.isConnected) throw Error("未找到本机演练区。");
    const host = document.createElement("div");
    host.dataset.labJob = id;
    this.labRoot.append(host);
    this.hosts.set(id, host);
    this.showLab(id);
    return host;
  }
  private async execute(job: Job) {
    const { id, plan, snapshot: s } = job;
    let dispatched = false;
    // 与实际发送保持在同一同步调用栈，复查之后不再等待异步操作。
    const dispatch = () => {
      this.checkNow(job);
      dispatched = true;
      this.grants.delete(id);
      this.show({});
    };
    const guard = async (stage: "fill" | "submit") => {
      if (stage === "submit" && plan.route !== "auto" && plan.route !== "hook")
        throw Error("此模式没有提交权限。");
      await this.check(job);
      const state = stage === "fill" ? "filling" : "submitting";
      await this.commit(() => {
        const live = this.getJob(id);
        this.checkNow(live);
        if (!active(live)) throw Error("任务已停止。");
        return [
          transition(
            live,
            state,
            state === "filling" ? "正在核对并填写本地表单。" : "已通过复查，提交状态已记录。",
          ),
        ];
      });
      await this.check(job);
    };
    try {
      await this.check(job);
      let result: { state: State; message: string; receipt: string };
      if (plan.route === "manual") {
        result = { state: "awaiting-confirmation", message: "请手动复制并核对结果。", receipt: "" };
      } else if (plan.route === "hook") {
        await guard("submit");
        dispatch();
        result = await sendHook(id, plan.scenario, {
          text: s.frame.combined,
          target: s.targetId,
          audience: s.frame.audience,
          assets: s.assets.map((a) => a.name),
        });
      } else {
        const host = this.mount(id);
        result = await runLab(
          host,
          {
            id,
            scenario: plan.scenario,
            auto: plan.route === "auto",
            account: s.frame.account,
            destination: s.frame.destination,
            audience: s.frame.audience,
            locale: s.frame.locale,
            title: s.frame.title,
            body: s.frame.body,
            tags: s.frame.tags,
            assets: s.assets,
            ...(s.connection ? { connection: s.connection } : {}),
            contentType: s.frame.contentType,
          },
          guard,
          (stage) => (stage === "submit" ? dispatch() : this.checkNow(job)),
          () => this.getJob(id).state === "awaiting-confirmation" && !this.stopped && !this.view.failure,
          (receipt) => this.recordManual(id, receipt),
        );
      }
      if (result.state === "published" && (!dispatched || !result.receipt))
        throw Error("缺少有效的提交回执。");
      await this.commit(() => {
        const live = this.getJob(id);
        if (!active(live) && live.state !== "submitting") return [];
        if (!dispatched) this.checkNow(live);
        return [transition(live, result.state, result.message, result.receipt)];
      });
    } catch (error) {
      if (this.stopped || this.view.failure) return;
      await this.commit(() => {
        const live = this.getJob(id);
        return active(live) || live.state === "submitting"
          ? [
              transition(
                live,
                dispatched ? "unknown" : "blocked",
                dispatched ? "提交后未收到有效结果，请先核对。" : detail(error),
              ),
            ]
          : [];
      });
    } finally {
      this.grants.delete(id);
    }
  }
  private recordManual(id: string, receipt: string) {
    void this.commit(() => {
      const job = this.getJob(id);
      if (job.state !== "awaiting-confirmation" || job.plan.route !== "assist" || job.receipt) return [];
      return [transition(job, job.state, "已收到手动操作的模拟回执，请核对后确认。", receipt)];
    }).catch(() => {
      if (!this.stopped) this.fail();
    });
  }
  async resolve(id: string, state: "published" | "skipped", link = "") {
    await this.commit(() => {
      const job = this.getJob(id);
      const manual = job.state === "awaiting-confirmation";
      if (job.receipt && manual && state === "skipped") throw Error("已取得模拟回执，请核对后确认。");
      if (!manual && job.state !== "unknown" && job.state !== "under-review") throw Error("该任务已处理。");
      if (!manual && (state === "skipped" || !link)) throw Error("请提供已核对的发布链接。");
      return [
        transition(
          job,
          state,
          state === "published" ? "作者已手动确认模拟结果。" : "作者已跳过手动操作。",
          link || job.receipt || (state === "published" ? "manual-" + id : ""),
        ),
      ];
    });
  }
  async verify(id: string) {
    const old = this.getJob(id);
    if (!["unknown", "under-review"].includes(old.state) || old.plan.route !== "hook" || this.busy.has(id))
      return;
    this.busy.add(id);
    try {
      const r = await lookupHook(id);
      await this.commit(() => {
        const job = this.getJob(id);
        if (job !== old) return [];
        if (r.state === "unknown") return [transition(job, job.state, r.message)];
        return [transition(job, r.state, r.message, r.receipt)];
      });
    } finally {
      this.busy.delete(id);
    }
  }
}
