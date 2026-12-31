# ![post-mux](./docs/assets/banner-post-mux.svg)

<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

post-mux is a local workspace for preparing posts across platforms. Start with one release note, then prepare a short Bilibili update with screenshots, a members-only Patreon post with a download link, and an English announcement for Discord.

Edit Chinese and English drafts separately for public and restricted audiences. Review formatting, visibility, and attachments for each destination. **You publish or send each post yourself.**

## Start the workbench

Install Node.js 22.14.0 or later and npm 10 or later. Run these commands from the project root.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

Open the [local workbench](http://127.0.0.1:4386/). Press Ctrl+C to stop the server. On Windows, once dependencies are installed, you can double-click `start-post-mux.cmd` to build the app if needed and open it in your browser.

Try the sample project, Mistfall, or start a standalone article and turn it into a project later. The interface is in Chinese. The screenshot shows the English draft.

![Mistfall release notes in the English draft tab, with draft settings and two images on the right](./docs/assets/workbench-en.png)

## Prepare a release

1. **Write the draft.** Prepare text and assets for each language and audience. Switching languages leaves translation to you. Keep private links and files in the restricted draft.
2. **Choose destinations.** New projects start with no platforms selected. In 平台稿 (platform drafts), click **＋** to select multiple platforms or apply a saved preset. New versions in the same project inherit the platform list.
3. **Review the preview.** Choose the language and audience for each target. Warnings explain automatic format conversions. Resolve errors before proceeding. Topics, tags, and publishing options vary by platform. Unspecified publishing settings stay unchanged.
4. **Work through the queue.** In 发布队列 (publishing queue), select any or all destinations. Set a method for the selection and adjust individual rows as needed. Review the batch and confirm each step in order.

**Manual copy** is the default. Copy buttons in the editor copy individual fields. In the queue, 复制并打开 (copy and open) also opens the destination page. Open the QQ client yourself for group chats.

**Windows assisted fill (UIA)** requires the local web app, Edge, and PowerShell. Check the platform rules, signed-in account, and empty editor before authorizing a fill. The helper overwrites the clipboard and may upload files. Platforms may save drafts automatically. Avoid switching windows or using the mouse and keyboard during a fill. Review the content, visibility, and attachments on the platform afterward. See [publishing and data handling](./docs/publishing-boundaries.md).

## Platforms and media

The table covers local files. Remote assets remain links. See the [platform catalog](./docs/platforms.md) and [media, link, and table tests](./docs/special-formats.md) for details.

| Destination | Local files |
| --- | --- |
| Bilibili feed, HeyBox posts | Image gallery |
| Bilibili articles, Afdian articles | Inline images |
| X | Images and videos |
| Reddit | Images and videos in rich text mode. Add local files manually in Markdown mode |
| Patreon | Inline images, videos, and audio, plus PDF and TXT attachments |
| Discord | Images, videos, audio, PDF, and TXT as attachments |
| QQ groups and [custom platforms](./docs/custom-platforms.md) | Manual handling |

## Save and back up your work

Drafts live in the current browser profile. Export a JSON backup before switching browsers or profiles or clearing site data. **Backups are unencrypted and may contain restricted drafts and original files. Restoring a backup replaces the current workspace.** Use Markdown export for the text of the current language and audience only.

Use the sidebar’s **⋯** menu to archive projects and versions. You can restore archived items. Deletion is permanent and leaves posts on external platforms untouched.

The optional [browser extension](./apps/extension/README.md) can group tabs opened by assisted fill. Its workbench stores data separately from the local web app and supports manual copy only.

## Development and testing

Run `npm run dev` from the project root. Stop any running `npm start` server first because both use the same port.

| Command | Purpose |
| --- | --- |
| `npm run check` | Type-check, run unit tests, and build |
| `npm run test:e2e` | Exercise workbench workflows |
| `npm run test:platforms` | Check platform drafts |
| `npm run test:queue` | Check the publishing queue |
| `npm run test:windows-fill` | Check Windows assisted fill |

Use the [local test page](http://127.0.0.1:4386/lab.html) to rehearse without opening a live platform. Explore the [architecture](./docs/architecture.md), [custom platform example](./examples/custom-platform.json), and [roadmap](./docs/roadmap.md).

## License

[MIT](./LICENSE) · Copyright (c) 2026 Saikel-Orado-Liu aka GameGeek-Saikel

[Third-party dependencies](./package-lock.json) retain their respective licenses. See the icon credits for [Chinese platforms](./apps/workbench/src/platforms/brands/SOURCES-cn.md) and [global platforms](./apps/workbench/src/platforms/brands/SOURCES-global.md).
