import type { ApprovedJob, FormAdapter, PlatformProfile, PublishAdapter } from "@post-mux/adapter-sdk";
import type { Outcome, Route } from "@post-mux/core";

const web: ApprovedJob["route"] = { mode: "automatic", channel: "web" };
const clipboard: Route = { mode: "manual", channel: "clipboard" };
const receipt: Outcome = { state: "published", evidence: { kind: "remote", postId: "sample" } };
const manual: Outcome = { state: "published", evidence: { kind: "manual", confirmedAt: "2026-12-30T00:00:00Z" } };

// @ts-expect-error 手动操作不能作为自动任务执行。
const invalidRoute: ApprovedJob["route"] = clipboard;
// @ts-expect-error 填写完成不能充当发布回执。
const invalidFill: Awaited<ReturnType<FormAdapter["fill"]>> = receipt;
// @ts-expect-error 自动适配器不能代替作者进行人工确认。
const invalidSubmit: Awaited<ReturnType<PublishAdapter["submit"]>> = manual;
// @ts-expect-error 已确认的发送通道不能原地修改。
web.channel = "webhook";
// @ts-expect-error 已发布状态需要平台回执或人工确认。
const noReceipt: Outcome = { state: "published" };
// @ts-expect-error 导入平台配置不能授予发送权限。
type InvalidPermission = PlatformProfile["grantId"];
