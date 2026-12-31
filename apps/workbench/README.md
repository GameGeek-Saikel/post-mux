# 工作台

工作台在本机准备稿件，由作者到目标平台手动发布。草稿首页和「平台稿」都提供[发布与数据边界](../../docs/publishing-boundaries.md#首页提示文案)说明。本地网页工作台可按次确认 [Windows 辅助填写](../../docs/publishing-boundaries.md#windows-辅助填写)。扩展仅支持手动复制。

工作台有两个入口。`index.html` 加载编辑器、项目和图片管理，`lab.html` 提供六种模拟发帖场景。两者共享构建流程，模拟页不会查询工作台数据库。

工作台、模拟页和扩展弹窗共用 [Material Design 3 颜色角色](https://material-web.dev/theming/color/)，使用中性色并跟随系统切换明暗主题。公共颜色和字体在 [material.css](../extension/public/material.css) 中定义。内置平台的 Logo 随构建打包，运行时无需访问第三方网站。图标来源见[国内平台](src/platforms/brands/SOURCES-cn.md)和[国际平台](src/platforms/brands/SOURCES-global.md)。自定义平台使用通用图标。

鼠标悬停或用 Tab 键聚焦图标可查看提示。触屏上可点按说明图标，长按平台图标可检查账号、语言、受众和处理状态。在「平台稿」核对目标、语言和受众。X、Discord 和普通 QQ 群使用单框消息，其他内置目标按字段复制。[粘贴预览](../../docs/editor-fidelity.md)展示本地估算，见[实测范围](../../docs/editor-validation.md)。请在目标平台核对排版和附件，发布后再回来记录结果。

在仓库根目录运行 `npm run dev`。`model.ts` 负责校验和迁移，`storage.ts` 负责 IndexedDB 事务，`session.ts` 处理自动保存、重试及离开提醒。工作区 v2 首次修改平台配置、目标或平台稿时升级到 v3。单篇 Markdown 通过首行注释保存标题、摘要和标签。普通 Markdown 的首行一级标题可以导入。图片只存入完整 JSON。

`src/platforms/state.ts` 管理稿件覆盖、目标和手动记录。`src/detection/transfer.ts` 连接本机识别记录与工作台。平台配置 v1 和工作区备份 v3 分开导入，均不携带本机字段映射。参阅 [M2.3 使用与验收](../../docs/m2.3-validation.md)。

`src/queue/` 负责 M3 授权、串行执行、独立任务存储和回执核对。`lab-fixture.tsx` 由模拟页面和队列共用。`scripts/mock-webhook.mjs` 提供开发与构建服务的本机接口。参阅 [M3 使用与验收](../../docs/m3-validation.md)。

`src/detection/mount.tsx` 登记内置模拟页和队列创建的模拟表单。`src/detection/scan.ts` 只在已登记的范围内提取可见控件特征，`packages/core/src/match.ts` 负责评分和复用，`src/detection/panel.tsx` 管理校准与保存。参阅[本地演练](../../docs/m1-validation.md)、[识别测试](../../docs/m2-validation.md)与[开发计划](../../docs/roadmap.md)。
