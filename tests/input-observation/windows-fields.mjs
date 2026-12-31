// 正文使用浏览器原生粘贴。B 站与小黑盒模拟框另加实测的占位字符与聚焦样式。
const controls = {
  patreon: {
    title: '<textarea id="title" class="uMiVsa_titleTextArea" placeholder="标题"></textarea>',
    body: 'role="textbox" aria-label="帖子内容文本输入框" class="ProseMirror remirror-editor"',
  },
  afdian: {
    title: '<input id="title" class="gl-input tit-input fwb" placeholder="标题（选填，所有人可见）">',
    body: 'class="fr-element fr-view"',
  },
  bilibili: {
    title: '<input id="title" class="bili-dyn-publishing__title__input" placeholder="好的标题更容易获得支持，选填20字">',
    body: 'class="bili-rich-textarea__inner empty"',
  },
  "bilibili-article": {
    title: '<textarea id="title" class="title-input__inner" placeholder="请输入标题（建议30字以内）"></textarea>',
    body: 'role="textbox" class="tiptap ProseMirror eva3-editor"',
  },
  heybox: {
    title: '<div id="title" contenteditable="true" class="ProseMirror hb-editor"></div>',
    body: 'class="ProseMirror hb-editor"',
  },
  reddit: {
    title: '<textarea id="title" aria-label="标题" class="text-title-3 resize-none"></textarea>',
    body: 'role="textbox" aria-label="帖子正文字段" class="outline-none relative resize-y overflow-y-auto"',
  },
  x: {
    body: 'role="textbox" aria-label="Post text" class="notranslate public-DraftEditor-content"',
  },
  discord: {
    body: 'role="textbox" aria-label="给 #channel 发消息" class="markup_ku1OHH editor_SHcSVi slateTextArea_q99V_-"',
  },
};

export function fixture(platform, scenario = "blank") {
  if (!Object.hasOwn(controls, platform)) throw new Error("Unknown test platform");
  if (!["blank", "draft", "duplicate", "attachment"].includes(scenario)) throw new Error("Unknown test scenario");
  const { title = "", body } = controls[platform];
  const empty = platform === "bilibili"
    ? "\u200b<br>"
    : platform === "bilibili-article" || platform === "heybox"
      ? '<br class="ProseMirror-trailingBreak">'
      : "";
  const editor = (id) =>
    `<div id="${id}" contenteditable="true" ${body}>${scenario === "draft" ? "旧稿" : empty}</div>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title></title>
  <style>
    main { max-width: 720px; margin: 12px auto; display: grid; gap: 10px }
    input, textarea, [contenteditable] {
      box-sizing: border-box; width: 100%; height: 32px; border: 1px solid #777;
      font: 16px/22px sans-serif; padding: 4px; overflow: auto;
    }
    [id^="body"] { height: 201px }
    .bili-rich-textarea__inner { white-space: pre-wrap }
    .eva3-editor ul { list-style: none }
  </style>
</head>
<body>
  <main>
    <input id="search" type="search" aria-label="搜索" placeholder="搜索">
    ${title}
    ${editor("body")}
    ${scenario === "attachment" ? (platform === "patreon"
      ? '<a class="fixture_fileNameContainer" href="#old">old.pdf</a>'
      : '<ul><li class="upload_fixture"><button type="button">移除附件</button></li></ul>') : ""}
    ${platform === "bilibili-article" ? "<span>0/100000</span>" : ""}
    ${scenario === "duplicate" ? editor("body-duplicate") : ""}
    <button id="submit" type="button">发布</button>
  </main>
  <script>
    window.submits = 0;
    const field = document.getElementById("body");
    if (field.classList.contains("bili-rich-textarea__inner")) {
      field.addEventListener("focus", () => {
        if (field.textContent === "\\u200b") window.getSelection().selectAllChildren(field);
      });
      field.addEventListener("input", () => {
        const text = field.textContent;
        field.replaceChildren("\\u200b" + text + " \\n");
        field.classList.remove("empty");
      }, { once: true });
    }
    if (field.classList.contains("hb-editor")) {
      const title = document.getElementById("title");
      if (!title.textContent) title.innerHTML = '<br class="ProseMirror-trailingBreak">';
      title.addEventListener("focus", () => title.classList.add("ProseMirror-focused"));
      title.addEventListener("blur", () => title.classList.remove("ProseMirror-focused"));
      field.addEventListener("input", () => {
        // 与小黑盒一致，空段落用独立 br 标记。
        for (const p of field.querySelectorAll("p")) {
          if (!p.textContent) p.innerHTML = '<br class="ProseMirror-trailingBreak">';
        }
      });
    }
    if (field.classList.contains("eva3-editor") || field.classList.contains("hb-editor")) {
      field.addEventListener("focus", () => field.classList.add("ProseMirror-focused"));
      field.addEventListener("blur", () => field.classList.remove("ProseMirror-focused"));
    }
    document.getElementById("submit").addEventListener("click", () => window.submits++);
  </script>
</body>
</html>`;
}
