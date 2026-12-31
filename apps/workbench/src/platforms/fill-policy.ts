type FillPolicy = {
  title: string;
  reason: string;
  clause: string;
  url: string;
  fragment: string;
};

const bilibili = {
  title: "请先确认已获得书面许可",
  reason: "B 站限制未经事先明确书面许可，使用脚本等自动程序获取平台服务、内容或数据。辅助填写会读取网页控件并操作编辑器，可能涉及该限制。",
  clause: "《哔哩哔哩弹幕网用户使用协议》第 5.6（3）条",
  url: "https://www.bilibili.com/blackboard/protocal/licence.html",
  fragment: "任何自动程序、脚本、软件",
};

export const fillPolicies: Record<string, FillPolicy> = {
  bilibili,
  "bilibili-article": bilibili,
  heybox: {
    title: "请核对当前账号",
    reason: "小黑盒要求你对账号下的操作负责。该条未明确规定能否使用工具填写草稿。",
    clause: "《小黑盒用户协议》第一部分第 1 条",
    url: "https://api.xiaoheihe.cn/account/heybox_pc_privacy_introduce/?page_type=1",
    fragment: "您使用该账号进行的任何活动",
  },
  x: {
    title: "X 禁止非 API 自动化",
    reason: "本次会直接操作 X 网页，属于非 API 自动化。即使不自动发布，也有账号被永久停用的风险。请改用手动复制。",
    clause: "X《自动化规则》第一节 · 禁止事项",
    url: "https://help.x.com/en/rules-and-policies/x-automation",
    fragment: "Use non-API-based forms of automation",
  },
  reddit: {
    title: "请确认已获得 Reddit 批准",
    reason: "Reddit 要求在 Devvit 之外进行的程序化操作获得明确批准。本次将通过 Edge 操作编辑器，未获批准请手动复制。",
    clause: "Reddit Responsible Builder Policy · Approved programmatic activity",
    url: "https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy",
    fragment: "Programmatic activity outside of Devvit",
  },
  patreon: {
    title: "请留意技术滥用限制",
    reason: "Patreon 禁止技术滥用，违规可能导致账号被停用。该条未明确将辅助填写草稿列为违规行为。",
    clause: "Patreon《使用条款》· Abusive conduct",
    url: "https://www.patreon.com/policy/legal",
    fragment: "Abusive conduct",
  },
  afdian: {
    title: "仅限本人使用账号",
    reason: "爱发电禁止将账号转借他人。请核对登录账号并由本人操作。该条未明确限制本人使用工具填写草稿。",
    clause: "《爱发电使用协议与条款》第 1.3.3 条",
    url: "https://afdian.com/term",
    fragment: "注册账号仅限你本人使用",
  },
  discord: {
    title: "Discord 禁止普通账号自动化",
    reason: "本次会在官方机器人接口之外操作普通账号，可能导致账号被停用。请手动将消息复制到频道。",
    clause: "Discord 普通账号自动化规则 · Self-Bots",
    url: "https://support.discord.com/hc/en-us/articles/115002192352-Automated-User-Accounts-Self-Bots",
    fragment: "Automating normal user accounts",
  },
};
