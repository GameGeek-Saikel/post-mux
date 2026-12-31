/** 同一平台的账号、频道和内容类型分别记录。 */
export interface Target {
  readonly platformId: string;
  readonly accountId: string;
  readonly destinationId: string;
  readonly contentType: string;
}

/** 快照仅包含当前目标获准使用的内容。 */
export interface Snapshot {
  readonly revisionId: string;
  readonly target: Target;
  readonly locale: string;
  readonly audience:
    | { readonly kind: "public" }
    | { readonly kind: "restricted"; readonly scopeId: string };
  readonly title?: string;
  readonly body: string;
  readonly tags: readonly string[];
  readonly assetIds: readonly string[];
}

export type Route =
  | { readonly mode: "manual"; readonly channel: "clipboard" }
  | { readonly mode: "assist"; readonly channel: "web" }
  | { readonly mode: "automatic"; readonly channel: "web" | "api" | "webhook" };

/** 平台受理投稿后可能仍需审核。 */
export type SubmissionResult =
  | { state: "under-review"; submissionId: string }
  | { state: "published"; evidence: { kind: "remote"; postId: string; url?: string } }
  | { state: "blocked" | "failed" | "unknown"; reason: string };

export type Outcome =
  | SubmissionResult
  | { state: "awaiting-confirmation" }
  | { state: "published"; evidence: { kind: "manual"; confirmedAt: string; url?: string } };
