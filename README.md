# ![post-mux](./docs/assets/banner-post-mux.svg)

<p align="center">
  <strong>简体中文</strong> · <a href="./README.en.md">English</a>
</p>

post-mux 是一个本地写稿工作台。写一次版本更新，就能为不同平台分别准备稿件。比如在哔哩哔哩动态里放更新摘要和配图，在 Patreon 会员稿里补充下载链接，再给 Discord 频道准备一条英文通知。

中文和英文、公开稿和受限稿分别编辑。你可以逐个平台检查排版、受众和附件，最后在各平台**亲自发布或发送**。

## 启动工作台

需要 Node.js 22.14.0 或更高版本和 npm 10 或更高版本。在项目根目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run build
npm start
```

打开 [本地工作台](http://127.0.0.1:4386/)。按 Ctrl+C 停止服务。Windows 用户安装依赖后也可以双击 `start-post-mux.cmd`，脚本会在缺少构建产物时构建并打开工作台。

首次打开可以用示例项目「雾岛纪行」试写，也可以直接新建临时文章，之后再转为项目。

![工作台里的「雾岛纪行」中文更新稿，右侧显示稿件设置和两张配图](./docs/assets/workbench-zh-CN.png)

## 从草稿到发布

1. **写草稿。** 按语言和受众准备正文与素材。切换语言不会自动翻译。把专属链接和附件留在受限稿里。
2. **选平台。** 新项目从零个平台开始。在「平台稿」点击 **＋**，多选平台或套用已保存的组合。同一项目的新版本会沿用平台列表。
3. **核对格式。** 为每个平台选择稿件语言和受众，检查预览。警告会说明格式如何转换，错误需要手动修正。话题、标签和发布设置按平台提供，未指定的发布设置保持平台原状。
4. **逐项处理。** 在「发布队列」全选或勾选目标，统一设置执行方式，也可以逐项调整。核对批次后，按顺序确认每一项。

默认使用**手动复制**。平台稿里的复制按钮只复制对应字段。队列里的「复制并打开」会同时打开目标网页。普通 QQ 群需要手动打开客户端。

**Windows 辅助填写（UIA）** 需要本地网页工作台、Edge 和 PowerShell。授权前请核对平台规则、登录账号和空白编辑器。填写会覆盖剪贴板，可能上传附件，平台也可能自动保存草稿。填写期间请勿切换窗口或操作键鼠。完成后请在平台复核内容、权限和附件。详见[发布与数据边界](./docs/publishing-boundaries.md)。

## 平台与素材

下表列出内置目标的本地素材处理方式。远程素材保留链接。具体限制见[平台清单](./docs/platforms.md)和[媒体、链接与表格实测](./docs/special-formats.md)。

| 目标 | 素材处理方式 |
| --- | --- |
| 哔哩哔哩动态、小黑盒图文 | 配图 |
| 哔哩哔哩专栏、爱发电文章 | 正文内嵌图片 |
| X | 图片、视频 |
| Reddit | 富文本模式支持图片、视频。Markdown 模式需手动处理本地素材 |
| Patreon | 正文内嵌图片、视频、音频，支持 PDF 和 TXT 附件 |
| Discord | 图片、视频、音频、PDF 和 TXT 作为附件 |
| 普通 QQ 群、[自定义平台](./docs/custom-platforms.md) | 手动处理 |

## 保存与备份

工作台把稿件保存在当前浏览器的本地数据库中。换浏览器、切换用户配置或清除站点数据前，请先导出 JSON 备份。**备份未经加密，可能包含受限稿和原始素材。恢复时会替换当前工作区。** Markdown 导出只适合保存当前语言和受众的文稿。

项目和版本可以从侧栏的「⋯」菜单存档，之后可恢复。删除无法撤销，也不会删除已发布到外部平台的内容。

[浏览器扩展](./apps/extension/README.md)可将辅助填写打开的标签页归入同一组。扩展工作台和本地网页分别保存数据，扩展内仅支持手动复制。

## 开发与验证

在项目根目录运行 `npm run dev` 启动开发服务器。它与 `npm start` 共用端口，请先停止正在运行的服务。

| 命令 | 用途 |
| --- | --- |
| `npm run check` | 类型检查、单元测试和构建 |
| `npm run test:e2e` | 验证工作台流程 |
| `npm run test:platforms` | 验证平台稿 |
| `npm run test:queue` | 验证发布队列 |
| `npm run test:windows-fill` | 验证 Windows 辅助填写 |

使用[本机演练页](http://127.0.0.1:4386/lab.html)可以在不打开真实平台的情况下测试流程。继续阅读[项目架构](./docs/architecture.md)、[自定义平台示例](./examples/custom-platform.json)和[路线图](./docs/roadmap.md)。

## 许可证

[MIT](./LICENSE) · Copyright (c) 2026 Saikel-Orado-Liu aka GameGeek-Saikel

[第三方依赖](./package-lock.json)各自遵循其许可证。平台图标来源见[国内平台](./apps/workbench/src/platforms/brands/SOURCES-cn.md)和[海外平台](./apps/workbench/src/platforms/brands/SOURCES-global.md)。
