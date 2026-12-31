import { builtins } from "@post-mux/platforms/src/render.ts";
import { demoArt } from "./demo-art.ts";
import { createProject, createRelease, type Workspace } from "./model.ts";

export function sampleWorkspace(): Workspace {
  const island = createProject("雾岛纪行", "v1.2.0", "正式更新");
  island.platformIds = builtins.map(p => p.id);
  const head = island.releases[0]!;
  const edition = head.editions.public;
  edition.drafts.zh = {
    title: "雾岛纪行 v1.2.0 更新日志",
    summary: "新区域「回声峡谷」开放，带上相机，去寻找藏在瀑布后的秘密。",
    tags: "游戏更新,独立游戏,像素风",
    body: [
      "各位旅行者，欢迎回到雾岛！",
      "",
      "这次更新，我们把地图往东扩展了一点。沿着溪流穿过松林，你会在两座山峰之间发现一条从未走过的小径。",
      "",
      "## 新增内容",
      "",
      "- 开放全新区域「回声峡谷」，新增 3 处探索点",
      "- 新增拍照模式，在旅途中记录喜欢的风景",
      "- 海边灯塔现在会在黄昏时亮起",
      "",
      "## 优化与修复",
      "",
      "- 优化大雾天气下的画面表现",
      "- 修复从渡口返回时偶尔无法交互的问题",
      "",
      "感谢每一位参与测试的旅行者。我们在灯塔见！",
    ].join("\n"),
  };
  edition.drafts.en = {
    title: "Mistfall v1.2.0 · Patch notes",
    summary: "Echo Gorge is open. Pack your camera and look behind the waterfall.",
    tags: "Update,Indie game,Pixel art",
    body: "Welcome back, travelers!\n\nFollow the stream east through the pines to find a new path between two peaks.\n\n## What's new\n\n- Explore three new landmarks in Echo Gorge.\n- Take pictures on the trail with Photo Mode.\n- Watch the coastal lighthouse come alive at dusk.\n\n## Fixes\n\n- Improved visibility in heavy fog.\n- Fixed an interaction issue on the way back from the ferry.\n\nThanks for testing. See you at the lighthouse!",
  };
  edition.assets = demoArt().map((src, i) => ({
    id: crypto.randomUUID(),
    name: i === 0 ? "回声峡谷.png" : "暮色灯塔.png",
    src,
  }));
  const previous = createRelease("v1.1.0", "开发日志");
  previous.editions.public.drafts.zh.title = "灯塔的第一束光";
  previous.editions.public.drafts.zh.body = "我们在岛的西侧建了一座灯塔。下次更新，会有一条小径通往海边。";
  island.releases.push(previous);
  return {
    schemaVersion: 2,
    projects: [island],
    projectId: island.id,
    releaseId: head.id,
    locale: "zh",
    audience: "public",
  };
}
