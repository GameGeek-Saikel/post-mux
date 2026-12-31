import { useRef, useState } from "react";
import { AlertCircle, LoaderCircle, ShieldCheck } from "lucide-react";
import type { SaveState } from "./session.ts";
import { Dialog } from "./dialog.tsx";

const actions = [
  [
    "选择受限稿",
    "只切换本机稿件与素材，平台可见范围需单独设置。",
    "核对会员档位，别把专属链接放进公开预览。",
  ],
  [
    "复制或下载",
    "内容进入系统剪贴板，素材写入下载目录。设备可能保留历史或同步文件。",
    "使用可信设备，检查正文、图片和文件名中的个人信息。",
  ],
  [
    "打开目标",
    "浏览器会访问目标网站。自定义入口由添加者提供。",
    "检查域名。请勿将密码、Cookie、验证码、API 密钥或 Webhook 地址写入配置。",
  ],
  [
    "Windows 辅助填写",
    "本机服务接收稿件并临时保存勾选的文件，通过 Edge 编辑器粘贴文字、上传文件。网站可能自动保存，违规使用可能导致封号。",
    "先确认平台允许，核对 Edge 登录账号。填写期间不要切换窗口或操作键鼠。停止后请检查是否已有部分内容写入。",
  ],
  [
    "手动发布",
    "平台可能自动保存草稿，发帖后可能触发通知或转发。工作台无法撤回站外内容。",
    "遵守平台规则与适用法律，确认素材使用权、个人信息授权和接收范围。",
  ],
  [
    "导出或恢复",
    "工作区 JSON 未加密，含受限稿、链接、原图和手动记录。导入会替换工作区。",
    "先备份并妥善保管，分享单篇前检查 Markdown 内容。",
  ],
  [
    "换浏览器、清理数据或卸载",
    "网页、不同端口和扩展分别保存。模拟任务、回执、映射和扩展备忘不随工作区 JSON 迁移。",
    "在独立环境验证备份可恢复，另存仍需查阅的本机记录。",
  ],
];

const notice =
  "默认手动复制。Windows 辅助填写仅在你逐次确认后操作 Edge。请在目标平台核对账号、受众和附件后手动发布。";

export function Boundaries({ status }: { status: SaveState }) {
  const save = status === "saved" ? "已保存到本机" : status === "saving" ? "正在保存…" : "尚未保存";
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  return (
    <div className="boundaries">
      <button
        ref={trigger}
        className="icon-btn"
        aria-label="查看发布与数据边界"
        data-tip={save + " · 本地写稿，手动发布\n" + notice}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span role="status" className={"save-indicator " + status}>
          {status === "saved" ? (
            <ShieldCheck />
          ) : status === "saving" ? (
            <LoaderCircle className="spin" />
          ) : (
            <AlertCircle />
          )}
          <span className="sr-only">{save}</span>
        </span>
      </button>
      {open && (
        <Dialog title="发布与数据边界" close={close} wide>
          <p>
            <strong>本地写稿，发布由你确认</strong>
          </p>
          <p>{notice}</p>
          <div className="boundary-table">
            <div>
              <b>你正在做什么</b>
              <b>需要知道什么</b>
              <b>怎么保护你的资料</b>
            </div>
            {actions.map(([action, impact, check]) => (
              <div key={action}>
                <strong>{action}</strong>
                <span>{impact}</span>
                <span>{check}</span>
              </div>
            ))}
          </div>
          <p>本地预览是预计效果。复制成功只表示内容已写入剪贴板。请在平台核实结果后再标记已发布。</p>
          <p>
            队列按顺序逐项确认，UIA 会操作真实网页。高级演练仅本机模拟，会保存稿件和原图快照。网页版模拟 Webhook
            会把整稿、目标标识、受众和图片文件名发给本机服务。请使用虚构稿件。
          </p>
          <footer>
            <button className="primary" onClick={close}>
              知道了
            </button>
          </footer>
        </Dialog>
      )}
    </div>
  );
}
