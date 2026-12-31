# 本地模拟页的手动粘贴、Windows UIA、SendInput 和扩展写入对照

2026-12-31 · Windows 10.0.26300 · Microsoft Edge 159.0.4402.78 · Node.js 26.13.1

**两组粘贴的按键间隔有差异，三个控件的编辑结果一致。** 最新一轮手动 Ctrl+V 和 UIA 聚焦加 SendInput 共六次，均正确写入、模拟保存一次，并能撤销和重做。富文本此前单独使用 UIA SetValue 写入时，模拟保存次数为零。

## 计时、选区与撤销复测

本轮在同一版本的 Edge 中重新采样。手动组由测试页聚焦后由用户按 Ctrl+V，另一组沿用已有的 UIA 聚焦和 SendInput 测试。每组每个控件各一次，共六次。首次手动记录和上轮松键补测均未保存时间戳，无法追溯当时的间隔。本次与上轮手动补测及三轮快捷键测试各自的共有字段逐一比对，结果一致。最初的手动日志仍少一次松键。

### 网页事件与响应时间

按键统计采用浏览器的 [Event.timeStamp](https://developer.mozilla.org/en-US/docs/Web/API/Event/timeStamp)。页面只保留粗略区间，浏览器可能降低时间精度。两次按下之间、两次松开之间、首次按下到全部松开这三项的分组结果相同。手动组三次均在 100 毫秒及以上，UIA 加 SendInput 组三次均在 1 毫秒至不足 100 毫秒。未采集硬件时间或可回放的节奏。结果仅适用于本次样本，无法据此判定输入来源或平台风险。

下表单位为毫秒。每格按**手动 / UIA 聚焦加 SendInput**排列。两个从 `input` 开始的指标并行计时。

| 控件 | paste 到 input | input 到下一帧回调 | input 到模拟保存计数更新 |
| --- | ---: | ---: | ---: |
| 单行标题 | 11.9 / 19.8 | 4.9 / 9.1 | 704.4 / 703.6 |
| 多行正文 | 3.2 / 3.2 | 1.9 / 3.5 | 712.0 / 707.5 |
| 富文本正文 | 1.2 / 1.3 | 2.5 / 3.2 | 710.6 / 707.9 |

响应时间使用 `performance.now()` 在本页监听器内测量，从校验短句后的 `paste` 回调计到首个 `input`。下一帧取 `requestAnimationFrame` 回调时间，实际显示时刻未知。保存时间包括模拟页的 700 毫秒防抖、调度和计数器更新。单次结果不足以判断哪种方式更快。

### 两组共同的编辑结果

| 检查 | 六次实测结果 |
| --- | --- |
| 焦点、可见性、选区 | 粘贴时页面可见，目标控件有焦点。粘贴前光标在 0，收到 `input` 时移至 10，下一帧回调仍在 10，没有选中文字。 |
| 选区变化 | 每次记录 2 个 [selectionchange](https://developer.mozilla.org/en-US/docs/Web/API/Document/selectionchange_event)，计数从聚焦阶段开始。控件没有点击或滚动事件，没有按键重复或输入法组合输入。 |
| 剪贴板 | 每次 [paste](https://developer.mozilla.org/en-US/docs/Web/API/Element/paste_event) 都有纯文本，无 HTML 或文件。事件可冒泡、跨越组件边界且可取消。只有富文本取消了默认处理。 |
| 编辑事件 | 两个普通控件的 `beforeinput` 可取消。三个控件的 `input` 均不可取消。收到的 [InputEvent](https://developer.mozilla.org/en-US/docs/Web/API/InputEvent) 均可冒泡，`composed` 为真，数据与样例一致，目标范围为空，未附带 `dataTransfer`。 |
| 内容与保存 | 每次写入 10 个字符，触发 1 次输入和 1 次模拟保存。富文本没有新增格式标签。同表单其他控件的值未变，上传和提交计数为零。 |
| 撤销和重做 | 先冻结粘贴结果，再用本页[编辑命令](https://developer.mozilla.org/en-US/docs/Web/API/Document/execCommand)分别执行一次撤销和重做。六次均回到空内容，再恢复完整短句。依次收到 `historyUndo` 和 `historyRedo`，每步各增加 1 次模拟保存，单独计数。 |

两组结果逐字段比较，除测试方式标记和时间指标外，所有采集项一致。没有测试真人用鼠标定位、手动撤销或系统输入法。

### 富文本格式与旧稿的独立测试

以下五个用例用内存中的 `DataTransfer` 和 `ClipboardEvent` 直接测试[模拟页粘贴处理器](../apps/workbench/src/lab-fixture.tsx#L192)。不读写系统剪贴板，不纳入真人样本。测试使用固定的虚构旧稿。

| 内容 | 控件结果 | input 次数 | 模拟保存次数 |
| --- | --- | ---: | ---: |
| 纯文本与内容不同的加粗 HTML | 只保留纯文本 | 1 | 1 |
| 两行中文和表情 | 保留换行和表情 | 3 | 1 |
| 已选中旧稿中间一个字 | 只替换所选文字，两侧保留 | 1 | 1 |
| 只有 HTML | 原文不变 | 0 | 0 |
| 只有 PNG 文件 | 原文不变 | 0 | 0 |

三个改变内容的用例均能一次撤销恢复原文，再一次重做恢复粘贴结果。表中计数只覆盖粘贴阶段。换行用例说明一次粘贴可以产生多次 `input`，检查保存时需要同时核对最终内容和保存计数。

## 前几轮实测结果

三个控件分别在全新页面中填写同一条纯文本 `PostMux-42`。手动 Ctrl+V 每个控件初测和补测各一次，UIA SetValue 和旧扩展各复测两轮，UIA 聚焦加 SendInput 每个控件三轮。所有有效写入均得到相同文本，没有提交。下表只列编辑事件，键盘差异单独列出。

| 控件 | 方式 | 页面收到的编辑事件，按时间排序 | input 事件的 isTrusted | 模拟自动保存 |
| --- | --- | --- | --- | --- |
| 单行标题 | 手动 Ctrl+V | paste → beforeinput → input → change | true | 1 |
| 单行标题 | UIA 聚焦 + SendInput | paste → beforeinput → input → change | true | 1 |
| 单行标题 | UIA SetValue | input → change | true | 1 |
| 单行标题 | 旧扩展 | input | false | 1 |
| 多行正文 | 手动 Ctrl+V | paste → beforeinput → input → change | true | 1 |
| 多行正文 | UIA 聚焦 + SendInput | paste → beforeinput → input → change | true | 1 |
| 多行正文 | UIA SetValue | input → change | true | 1 |
| 多行正文 | 旧扩展 | 原版没有 textarea 写入路径，跳过 | — | — |
| 富文本正文 | 手动 Ctrl+V | paste 被页面取消默认行为 → input | true | 1 |
| 富文本正文 | UIA 聚焦 + SendInput | paste 被页面取消默认行为 → input | true | 1 |
| 富文本正文 | UIA SetValue | 未收到上述编辑事件，观察到 DOM 子节点变化 | — | 0 |
| 富文本正文 | 旧扩展 | input | true | 1 |

### 手动粘贴与 UIA 聚焦后按 Ctrl+V 的复测

首次手动测试在每个控件上都只记录到一次 `keyup`。这次松开的是 V，当时 Ctrl 仍处于按下状态。旧脚本在确认粘贴后等待约 240 毫秒便主动移开焦点，且只在输入框接收事件。后续松键可能落到其他元素。原始记录不含第二次松键的时间与目标，无法追溯当时发生了什么。

复测时，页面与控件同时观察本次 Ctrl+V。脚本先等待两个键都释放，最多三秒，再移开焦点。遇到超时会将记录标为不完整。三组新手动记录中，V 与 Ctrl 的松键都发生在输入框内。

| 本机实测 | V 键 code | 每个控件的 keyup | 富文本模拟保存 |
| --- | --- | --- | --- |
| 首次手动粘贴 | KeyV | 1，只有 V | 1 |
| 原版 SendInput | 空 | 2 | 1 |
| 仅调整采样的 SendInput | 空 | 2 | 1 |
| 补测手动粘贴 | KeyV | 2，先 V 后 Ctrl | 1 |
| 修正测试键位后的 SendInput | KeyV | 2，先 V 后 Ctrl | 1 |

[`KeyboardEvent.code`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code) 表示物理按键位置。原测试的按键记录只给了逻辑键值，未给出物理位置信息。因此 Edge 能识别粘贴命令，网页观察到的键位字段却为空。测试探针补全对应的键位信息后，按下与松开 V 时都记录到 `KeyV`。页面保留浏览器产生的原始事件。

修正后在三个控件上各运行三轮。九次均正确写入，每次一次 `paste`、一次 `input`、一次模拟自动保存，上传和提交均为零。逐项比对新手动记录，控件事件序列、所采集的事件属性、页面组合键顺序、DOM 变更类型和应用计数都一致。与首次手动记录对比，仍多一条 Ctrl 松键。这几轮未测量按键间隔，也没有测试真实平台。

### 单行标题和多行正文

- 手动粘贴和 UIA 聚焦后按 Ctrl+V 均出现 `ClipboardEvent`。随后 `beforeinput` 与 `input` 都是 `InputEvent`，`inputType` 为 `insertFromPaste`。收到 `change` 时控件已失去焦点。
- UIA SetValue 写入出现普通 `Event` 类型的 `input`，没有 `inputType` 属性。收到 `change` 时控件仍有焦点。
- 旧扩展的标题写入使用原生值设置器，随后自行派发 `InputEvent`，`inputType` 为 `insertText`。
- 普通输入框的值属性发生变化时，本次监听子节点与字符数据的 MutationObserver 均无记录。

### 富文本正文

- 模拟页的[粘贴处理器](../apps/workbench/src/lab-fixture.tsx#L192)拦截粘贴，取出纯文本，交给浏览器编辑命令处理。因此手动粘贴与旧扩展的最后一个 `input` 都是 `InputEvent`，`inputType` 都是 `insertText`，`isTrusted` 都是 `true`。两者均观察到 `childList` 与 `characterData` 变化。手动粘贴与 UIA 聚焦后按 Ctrl+V 都记录到了前面的键盘和粘贴事件。旧扩展没有这两类事件。
- UIA 的 `ValuePattern` 读到了[聚焦时显示的 CSS 占位文字](../apps/workbench/src/lab.css#L389)，此时页面的 `textContent` 为空。测试先确认空白 DOM，再比对已知占位提示。写入后观察到 `childList` 变化，未收到 `input`。模拟页[依赖输入事件启动的保存计时器](../apps/workbench/src/lab-fixture.tsx#L514)没有启动。
- 这里的自动保存只表示模拟页记录一次事件，无法据此推断服务器已持久化。实际控件可能自有状态、过滤规则和保存逻辑。

### 如何解读

[MDN 对 isTrusted 的说明](https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted)区分浏览器产生的事件与脚本自行派发的事件。浏览器也可能响应程序调用产生可信事件。[W3C 输入事件规范](https://www.w3.org/TR/input-events-2/#event-order-when-using-insertfrompaste)描述了粘贴的事件顺序。网页可见的编辑事件不提供调用进程名或通用的 UIA 身份标记。

上述系统输入测试仅比较初始为空的三个控件和一行纯文本，浏览器启用了可访问性树。没有测试图片、富文本剪贴板、多字段连续写入、包含旧稿的控件或任何真实发布站点。

## 复测

在 Windows 项目根目录执行以下命令。每个命令使用独立的 Edge 临时配置。手动对照页会在点击按钮后覆盖剪贴板，请先保留需要的内容，然后按提示逐个粘贴。

```powershell
npm run build
node tests/input-observation/run.mjs uia
node tests/input-observation/run.mjs legacy
node tests/input-observation/run.mjs manual --audit
node tests/input-observation/run.mjs uia-paste --audit
node tests/input-observation/rich-paste.mjs
```

[观测脚本](../tests/input-observation/run.mjs)仅访问临时回环端口的 `lab.html` 和本机构建资源。带 `--audit` 时，[补充观测](../tests/input-observation/audit.mjs)分别写入 `.local/input-observation/manual-audit.json` 与 `.local/input-observation/uia-paste-audit.json`，重复运行会更新同名文件。[富文本独立测试](../tests/input-observation/rich-paste.mjs)只输出各用例结果。省略 `--audit` 时，手动和快捷键复测分别写入 `.local/input-observation/manual-release.json` 与 `.local/input-observation/uia-paste-release.json`，保留首次记录。日志仅包含事件元数据和控件检查结果。快捷键测试等待两键松开，其余模式在写入后等待约 240 毫秒。所有模式失焦后都再等约 850 毫秒，覆盖模拟页 700 毫秒的保存延时。

- [UIA 探针](../tests/input-observation/set-lab-value.ps1)限定到测试浏览器进程与随机命名的唯一空白控件。直接赋值模式调用 [ValuePattern.SetValue](https://learn.microsoft.com/en-us/dotnet/api/system.windows.automation.valuepattern.setvalue)。不提供按键回退。
- 快捷键模式要求剪贴板仍为手动测试短句 PostMux-42。UIA 单独负责定位和聚焦，检查目标窗口在前台、空控件确有焦点、剪贴板序号未变，再调用 [Windows SendInput](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput) 发送一次 Ctrl+V。测试期间请勿切换窗口或操作键盘。该模式不写剪贴板。
- 临时 Manifest V3 扩展在隔离环境运行。测试从仓库内的 `tests/input-observation/legacy-writer.js` 读取旧版标题与富文本写入函数，使用 B 站空白编辑区分支，替换为本机控件和统一的固定短句。未恢复第三方网页扫描、实际站点权限或发布能力。

## 移植同一个对照实验

保留相同的本地控件、样例和网页观测器。只替换操作系统一侧的写入适配器和手动快捷键。以下路径已查阅官方文档，未在对应系统实测。

| 系统 | 控件访问和写入 | 手动对照 |
| --- | --- | --- |
| macOS | 用户[授权辅助功能](https://support.apple.com/zh-cn/guide/mac-help/mh43185/mac)后，用 Swift 的 ApplicationServices 调用 [AXUIElementCreateApplication](https://developer.apple.com/documentation/applicationservices/1459374-axuielementcreateapplication) 限定到测试浏览器进程。取得焦点控件，核对测试标记，通过 [AXUIElementIsAttributeSettable](https://developer.apple.com/documentation/applicationservices/1459972-axuielementisattributesettable) 检查 AXValue，再用 [AXUIElementSetAttributeValue](https://developer.apple.com/documentation/applicationservices/1460434-axuielementsetattributevalue) 写入。 | 在 Safari 和 Chromium 中分别按 ⌘V，键盘记录检查 metaKey |
| Linux | 通过 AT-SPI2 找到测试浏览器内唯一匹配的可访问控件，查询 [EditableText](https://gnome.pages.gitlab.gnome.org/at-spi2-core/libatspi/method.Accessible.get_editable_text_iface.html)。可分别测 [set_text_contents](https://gnome.pages.gitlab.gnome.org/at-spi2-core/libatspi/method.EditableText.set_text_contents.html) 整段替换和 [paste_text](https://gnome.pages.gitlab.gnome.org/at-spi2-core/libatspi/method.EditableText.paste_text.html) 从系统剪贴板插入。 | 在浏览器中按 Ctrl+V，分别记录 Wayland、XWayland 或 X11 环境 |

若控件未暴露可写属性或相应接口，记录为不支持。接口返回、实际 DOM、应用状态与保存行为应分别核对。
