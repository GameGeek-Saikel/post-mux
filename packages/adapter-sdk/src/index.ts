import type { Route, Snapshot, SubmissionResult } from "@post-mux/core";

/** 用户导入的平台配置仅描述目标，发布授权由宿主单独管理。 */
export interface PlatformProfile {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly locale: string;
  readonly contentType: string;
  readonly editorUrl?: string;
  readonly templates?: {
    readonly title?: string;
    readonly body: string;
  };
}

export type AutomaticRoute = Extract<Route, { mode: "automatic" }>;

/** 宿主在提交前核对授权、快照、通道和适配器版本。 */
export interface ApprovedJob {
  readonly jobId: string;
  readonly grantId: string;
  readonly adapterVersion: string;
  readonly snapshot: Snapshot;
  readonly route: AutomaticRoute;
}

export interface FormAdapter {
  readonly version: string;
  fill(snapshot: Snapshot): Promise<
    { state: "awaiting-confirmation" } | { state: "blocked"; reason: string }
  >;
}

export interface PublishAdapter {
  readonly version: string;
  submit(job: ApprovedJob): Promise<SubmissionResult>;
}
