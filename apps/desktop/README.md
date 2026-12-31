# 桌面端预留目录

[Windows 辅助填写](../../docs/publishing-boundaries.md#windows-辅助填写)由本地网页工作台按次调用。它通过 Windows UI Automation 定位 Edge 控件，再用 SendInput 粘贴。无需安装独立桌面应用。浏览器扩展和模拟队列没有此能力。

如果需要长期管理本地素材、使用系统凭据库或在浏览器关闭后执行任务，再评估桌面宿主。优先复用工作台与共享类型。当前不安装桌面 SDK，也不单独创建 npm 包。
