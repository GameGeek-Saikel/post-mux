# 八个平台的发布方式与规则依据

**规则复核 · 2026-12-31** 八个平台提供九个内置目标，支持本地生成稿件、手动复制和记录结果。没有启用真实自动发送通道。公开发帖、群公告和私信分别核对权限，支持其中一种不能推定其他用途也被允许。

0.5.0 扩展已移除第三方网页识别和试填。旧版用户请按[升级说明](../apps/extension/README.md)重新加载扩展。查看[发布与数据边界](publishing-boundaries.md)。

## 在本地适配编辑器

在「平台稿」中，X、Discord 和普通 QQ 群可一次复制整条消息。哔哩哔哩、小黑盒、Reddit、Patreon 和爱发电按目标字段分别复制。Patreon 的公开预览和会员内容要切换受众后分别准备。手动复制时另行上传本地素材。

哔哩哔哩分为[发动态](https://t.bilibili.com/)和[写专栏](https://member.bilibili.com/platform/upload/text/new-edit)，分别保存平台稿和记录。爱发电使用文章页，短动态只能从站内弹窗打开。Patreon 和小黑盒可能在进入编辑器后自动创建草稿。页面跳转不携带稿件。

固定入口使用浏览器当前登录账号。Reddit 可填 r/社区名，Discord 可粘贴文字频道链接。普通 QQ 群可以先复制群号，在客户端搜索，再回工作台复制消息。群号和频道链接只作为本次更新的目的地保存。

[八个平台的编辑器](editor-fidelity.md#八个平台的设计起点)根据桌面端观察和公开说明模拟布局及排版。参阅[实测范围](editor-validation.md)。

## 平台专属字段

- B 站动态和专栏可在「关联话题」中选择一个候选词或填写话题全名。留空不操作。正文中的井号文本不会直接创建原生话题。
- 小黑盒最多指定两个社区和五个话题。权限设置、内容声明、转载权限和其他声明默认保持原状。只有明确选中的值会提交给辅助器。请在平台核对创作计划资格，不会代为申请。
- Patreon 从当前草稿继承标签。可在平台稿单独修改、清空或恢复。支持逗号、顿号和换行分隔，区分大小写。[Patreon 标签说明](https://support.patreon.com/hc/en-us/articles/211926423-Organize-posts-with-tags)规定每帖最多 50 个标签，每个最多 25 个字符。
- 爱发电文章只输出标题和正文，忽略草稿标签。方案、已有作品集和文字预览默认保持原状。指定档位时请填写含金额的完整名称。UIA 无法唯一匹配或读回时会停止，需在站内核对。仅实测过保持设置原状。
- Reddit 的 Flair 作为手动核对项，由作者按社区规则选择。X 保留正文话题。Discord 和 QQ 不自动添加群体提醒。

手动复制时可以逐个复制标签或搜索词。UIA 遇到已有内容、候选不唯一或设置回读不符时会停止。可能已有部分内容写入，请先核对当前页面。

## Windows 辅助填写范围

本地网页工作台在[逐次确认风险](publishing-boundaries.md#windows-辅助填写)后尝试填写 Edge 中的一个空白编辑器。下表区分测试证据与适配目标。能定位控件不代表已获平台许可。平台禁止自动化或你无法确认许可时，请手动复制。

| 平台 | 填写与核对 |
| --- | --- |
| Patreon、爱发电文章 | 标题和正文。Patreon 导语放在正文开头。原型测试用一篇中文文章核对了两站的标题、段落、列表、引用、强调和链接。Patreon 显示已保存，爱发电仅确认同一 Edge 配置重开后恢复。见[实测记录](editor-validation.md#patreon-和爱发电的真实草稿复测) |
| 哔哩哔哩动态 | 标题选填，最多 20 字。正文转成纯文本，话题和配图由作者在站内确认 |
| 哔哩哔哩专栏 | 标题建议 30 字以内，正文默认富文本。外链附完整网址，需核对链接、封面和投稿设置。见[两种稿件实测](editor-validation.md#b-站动态与专栏) |
| 小黑盒图文 | 标题最多 30 字。多行正文复制时附带普通段落，纯文本回退可能合并空行。手动核对图集、封面、社区、话题和游戏卡片。见[图文试填记录](editor-validation.md#小黑盒图文) |
| Reddit 社区帖 | 实验适配。需核对标题、正文、帖子类型与排版。社区和 flair 由作者在站内确认 |
| X 短帖、Discord 指定频道 | 实验适配单框消息。Discord 需先配置文字频道链接。核对实际频道、链接和提及对象，不自动发送 |
| 普通 QQ 群、自定义平台 | 手动复制。填写群号、导入配置或保存字段映射不会开启辅助填写 |

可从平台稿选择适配的本地素材。详见[逐站复测](special-formats.md#uia-适配后复测)。Reddit 优先使用原生表格。其他目标将表格排成带列名的条目，五列及以上的纯文字宽表和 X 上六行及以上的表格优先生成 PNG。含链接或超出画布限制的表格保留为文字。请手动核对文件位置、独立标签字段和受众设置。实验适配尚未完成同等范围的真实稿件验证。页面改版、控件不唯一或稿件已存在时，先核对页面，再手动完成余下操作。

## 真实发布前检查什么

| 平台与用途 | 在平台上人工检查 | 官方规则及本项目的判断 |
| --- | --- | --- |
| 哔哩哔哩动态 | 账号、旧稿、标题、换行和配图顺序 | [用户使用协议](https://www.bilibili.com/blackboard/protocal/licence.html)第 5.6（3）条限制未经事先明确书面许可用脚本获取平台服务、内容或数据。[文章投稿](https://openhome.bilibili.com/doc/4/b14b77b6-8889-8c8b-2e83-17c5a4c550fb)权限不能直接推及动态 |
| 小黑盒图文 | 旧草稿、关联游戏、图片和标签。输入可能触发自动保存 | [PC 版用户协议及隐私政策](https://api.xiaoheihe.cn/account/heybox_pc_privacy_introduce/?page_type=1)涵盖网页版，未确认第三方脚本有权代填或提交。隐私政策第 5.6.2 条说明投稿内容的收集范围 |
| X 短帖 | 语言、链接、重复内容及提及对象 | [自动化规则](https://help.x.com/en/rules-and-policies/x-automation)明确禁止非 API 方式的网站自动化。代用户自动操作还需要明确同意。自动私信另有接收意愿与退出要求 |
| Reddit 社区帖 | 社区、版规、帖子类型、flair 和自我推广限制 | [开发者政策](https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy)要求 Devvit 外的程序化用途获得明确批准，限制跨社区自动投递相同或高度近似的内容 |
| Patreon 会员帖 | 会员等级、公开预览、下载链接与附件 | [使用条款](https://www.patreon.com/policy/legal)限制技术滥用，[社区规范](https://www.patreon.com/policy/guidelines)禁止重复且未经请求的消息。未确认浏览器脚本发帖许可。[公开 API](https://docs.patreon.com/)列有帖子查询，未确认通用创建帖子权限 |
| 爱发电文章 | 赞助档位、附件与公开预览 | [使用协议](https://afdian.com/term)第 1.3.3 条约束账号使用，第 1.4.7 条限制垃圾私信和未经同意收集索引信息。未确认脚本代发许可。[订单和赞助者接口](https://guide.afdian.com/creator/developer)不能据此用于发动态 |
| Discord 频道公告 | 服务器、频道、身份和群体提醒 | [普通账号自动化规则](https://support.discord.com/hc/en-us/articles/115002192352-Automated-User-Accounts-Self-Bots)禁止在规定接口之外自动操作普通用户账号。频道 Webhook 的能力不延伸到个人私信 |
| 普通 QQ 群 | 当前账号、群名、提醒范围和附件 | [QQ 软件许可及服务协议](https://rule.tencent.com/rule/46a15f24-e42c-4cb6-a308-2347139b1201)第 8.2.2（6）条限制未经授权的插件、脚本及相关工具的制作和传播，保留法律法规允许或腾讯书面许可的例外。个人账号不继承机器人权限 |

“未确认”表示没有找到覆盖本项目用途的充分许可依据。不要据此宣称平台全面禁止某类工具，或擅自启用相关能力。

## 用户数据与平台隐私政策

平台隐私政策说明平台如何处理数据。用户同意平台处理投稿或消息，不能单独证明第三方应用取得了读取页面、收集数据或代发的权限。浏览器授权、用户同意、平台许可和适用法律分别核对。

- **公开内容和草稿**。检查[B 站隐私政策](https://www.bilibili.com/blackboard/privacy-pc.html)第 4.3 节、[小黑盒隐私政策](https://api.xiaoheihe.cn/account/heybox_pc_privacy_introduce/?page_type=1)及 [Reddit 隐私政策](https://www.reddit.com/policies/privacy-policy)。公开正文、评论、未公开草稿和私信可能涉及不同处理范围。
- **会员内容**。参阅 [Patreon 隐私政策](https://privacy.patreon.com/)和[爱发电隐私政策](https://afdian.com/privacy)。不把会员名单、支付资料或私信作为撰稿所需输入。
- **消息和群组**。参阅 [X 隐私政策](https://x.com/en/privacy)、[Discord 隐私政策](https://discord.com/privacy)和 [QQ 隐私保护指引](https://rule.tencent.com/rule/e82cbd02-f078-4550-bf03-5d5ae7ac0249)。准备公告无需读取聊天记录或联系人。

## 官方接口接入审查

以下渠道只供调研，不表示 post-mux 已经接入、获批或可以代用户发送。

| 候选渠道 | 必须先确认的事项 |
| --- | --- |
| [Discord 入站 Webhook](https://docs.discord.com/developers/resources/webhook) | 频道授权、密钥保管、禁用意外提醒、消息 ID 和撤销方式 |
| [QQ 机器人群聊接口](https://bot.q.qq.com/wiki/develop/api-v2/autogen/api/v2_groups_group_openid_messages.post.html) | 机器人身份、群授权、[主动和被动消息条件](https://bot.q.qq.com/wiki/develop/api-v2/server-inter/message/overview.html)、频率与[运营规范](https://bot.q.qq.com/wiki/business/) |
| [X 发帖 API](https://docs.x.com/x-api/posts/manage-tweets/introduction) | 开发者资格、费用、写入权限、具体自动操作的同意和退出方式 |
| [Reddit 投稿接口](https://www.reddit.com/dev/api/#POST_api_submit) | 项目实际用途的批准、社区规则、商业使用限制与重复内容检查 |

每次审查按应用、平台、账号类型、内容类型和目标分别记录以下信息。任何一项缺失、授权失效或规则变化未复核时，保持手动流程。

1. **许可依据**。记录官方条款链接、版本、复核日期、审批证明和适用范围。明确是否允许第三方发布、商业使用和所需数据处理。对地区、隐私、著作权或合同适用性有疑问时先进行专业审查。
2. **用户选择**。展示确切账号、接收范围、内容、素材、可能费用和不可撤回的影响。用户可拒绝或取消未执行的任务。任何关键项改变后重新确认。
3. **数据与资产**。限定所需权限，确定凭据存储、撤销和删除方式。不得把密钥写进稿件、配置、日志或备份。核对旧稿保护、受众隔离、防重复、超时查询和停用流程。
4. **验证与发布**。先在官方沙箱或本机模拟器验证。保留脱敏结果、负责人、版本和复核触发条件。真实测试和上线分别审批，不向真实账号自动发送测试内容。

## 为什么不沿用 MultiPost 的网页发布方式

[MultiPost 的公开实现](https://github.com/leaperone/MultiPost-Extension/blob/main/src/sync/common.ts)会打开页面并注入适配脚本。[服务条款](https://multipost.app/legal/terms)第 3.3 条要求使用者遵守第三方规则。技术实现、开源许可和用户风险提示都不能证明本项目已获得目标平台授权。post-mux 只借鉴稿件组织和任务管理思路，不调用第三方工具代为执行外站脚本。
