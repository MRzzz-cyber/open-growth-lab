# KOL 评分参考：Dune 看板与公开方法论

> 整理于 2026-12-17。外部数据和产品可能随时变化，引用前请打开原链接核实。
> 这里只记录公开的看板与方法论；具体 KOL 的钱包地址、收益等，引用前同样需要遵守 [ETHICS.md](../ETHICS.md)。

## 一、Dune 上可参考的看板和查询

Dune 的页面由浏览器端渲染，并且有 Cloudflare 人机验证，无法自动抓取图表数据。下面的内容来自搜索引擎收录的标题和摘要，**图表本身需要在浏览器里打开查看**。

| 看板 / 查询 | 作者 | 内容（据收录摘要） | 对我们的价值 |
|---|---|---|---|
| [Fourmeme KOL PnL Leaderboard](https://dune.com/discover/content/relevant?q=tags%3Apnl&resource-type=dashboards) | @fourmeme | BSC 上 four.meme 平台的 KOL 钱包盈亏排行 | KOL **交易能力**的链上证据（他自己赚不赚钱） |
| [Solana KOL Wallets](https://dune.com/queries/4838225) | — | 一份 Solana KOL 钱包地址对照表（地址, 名称, X 账号） | KOL 钱包标签的公开来源，可用于链上收款记录的归属依据 |
| [Solana Wallet Performance Metrics](https://dune.com/queries/3823100) | — | 按钱包统计 Jupiter 交易的 PnL 等指标 | 钱包盈亏的 SQL 写法参考 |
| [Kaito AI Official Dashboard](https://dune.com/discover/content/relevant?q=tags%3Akaito&resource-type=dashboards) | @kaitoai | Kaito 官方看板，含 #Yaps 标签 | 注意力 / mindshare 维度的官方数据 |
| [Kaito Yaps Explorer](https://dune.com/0xaysweb3/kaito-yaps-explorer1) | @0xaysweb3 | Kaito 上活跃贡献者、质押与每日活跃质押者 | InfoFi 平台内的 KOL 活跃度 |
| [Boost.xyz Creator Custom Dashboard](https://dune.com/sealaunch/boost-creator-custom-dashboard) | @sealaunch | 创作者分层，例如“influencer：1 万以上粉丝、10 条以上发帖、2500 以上互动分” | **KOL 分层阈值**的现成写法 |
| [@ec_unoxx 的看板合集](https://dune.com/discover/content/relevant?q=author%3Aec_unoxx) | @ec_unoxx | 带 #KOL 标签；含 Solana 交易者盈亏区间分布、Jupiter 交易按类型分析 | 中文作者，交易者画像的 SQL 参考 |

## 二、公开的 KOL 评分方法论

| 产品 | 怎么打分 | 值得借鉴的做法 |
|---|---|---|
| [Mihenk](https://mihenkai.com/methodology.html) | 1–10 分，T1–T4 四档；由真实触达、受众质量、诚信度、智能粉丝、喊单结果组成（权重不公开） | 见下一节，最详细 |
| [Cookie3](https://docs.cookie3.com/cookie3-analytics/features/kol-intelligence/getting-started/performance-table/kol-metrics-explained) | KOL Score 综合触达、互动质量、受众真实性 | **Smart Followers / Smart Engagement**：只统计前 2.5 万影响力账号的关注和互动；**Total Time on Top**：项目相关帖在 KOL 时间线顶部停留的总时长 |
| [Ethos](https://help.ethos.network/help/how-are-credibility-scores-determined) | 社区评价驱动的信誉分；基础分来自 X 账号年龄和钱包质量 | **账号年龄惩罚**：新号前 90 天 −250，一年后清零，4 年以上 +5；评价按评价者自身信誉加权；邀请人与被邀请人分数绑定 180 天 |
| [Sorsa](https://sorsa.io/) / [TwitterScore](https://github.com/twitterscore/docs) | 按“谁关注了这个账号”打分 | 关注者质量比粉丝数更重要；[Smart Mentions](https://twitterscore.io/smart-mentions/) 统计高信号账号的提及 |
| [Kaito](https://kaito.ai/mindshare-arena/project-leaderboards) | Mindshare 与 Yaps：衡量话题注意力占比 | 话题层面的注意力份额，适合做“匹配度”的外部数据 |
| [Kolscan](https://kolscan.io/leaderboard) / [Solana Tracker](https://www.solanatracker.io/leaderboard) / [GateKept](https://gatekept.io/kols) | KOL 钱包的 PnL、ROI、胜率、成交量排行 | 链上交易表现，和喊单结果互相印证 |
| [AutoSignal](https://autosignal.ai/kols/tg-decuscalls) | KOL 信任分，有负面记录时封顶（据收录摘要，例如有刑事定罪记录时最高 15 分） | **硬性封顶**：严重负面记录直接限制分数上限，不参与加权平均 |

### Mihenk 的关键规则（摘自其方法论页面）

- **真实触达用中位数**：取近期帖子曝光的中位数，避免一条爆款拉高整体。
- **喊单结果**：识别 KOL 自己的喊单帖，在发帖后 5 分钟、1 小时、4 小时、24 小时分别记录价格；24 小时后**方向正确，或跑赢 BTC 2 个百分点以上**算成功。
- **已删除的帖子保留在记录里**，不因删帖消失。
- **沉寂账号**：60 天以上不发帖标记为 dormant，分数打八折，恢复发帖后立即复原。
- **交易员胜率按 Wilson 置信区间下限排名**，所以 3 胜 3 负不会排在 40 胜 50 负前面。
- **没给止损的单**，按逆向 10% 算止损。
- **杠杆反应**：发帖后 24 小时内，以币本位计的合约持仓量相对 BTC 的变化。
- **智能粉丝按语言社区统计**，中文、土耳其语等 KOL 不拿英文网络来衡量。

## 三、和我们的权重模型对比

| 维度 | 我们现在 | 外部做法 | 建议 |
|---|---|---|---|
| 影响力 | 粉丝 × 曝光率（实测优先），对数映射 | Mihenk 用曝光中位数，Cookie3 加上被提及、被引用的曝光 | ✅ 方向一致；可补充“被提及曝光” |
| 互动质量 | 中位互动率、回复/点赞比、互动集中度、软广比例 | Cookie3 只计“智能互动” | 🔜 加入 **Smart Followers / Smart Engagement** |
| 可信度 | 机器人粉、软广、未披露链上收款 | Ethos 账号年龄惩罚；AutoSignal 负面记录封顶；Mihenk 沉寂打折、删帖留档 | 🔜 加入 **账号年龄**、**沉寂打折**；已证实的未披露收款改为**分数封顶**而不是乘系数 |
| 垂直度 | 前两大话题占比 × 赛道价值 | Kaito mindshare | 可选：接入话题 mindshare |
| 匹配度 | brief 话题余弦相似度 + 语言 | Mihenk 智能粉丝按语言社区统计 | ✅ 已考虑语言；可把语言社区纳入智能粉丝 |
| **喊单表现**（新） | 没有 | Mihenk 的 24 小时 / 跑赢 BTC 规则；Kolscan 等平台的钱包 PnL | 🔜 新增第六个维度，只对交易员、喊单号类型启用；胜率用 **Wilson 下限** |
| 样本量 | 显示数据完整度 | 都会显示样本数 | 🔜 帖子 / 喊单少于阈值时标为“临时分” |

## 四、建议的落地顺序

1. **可信度改为硬封顶**：已证实的未披露收款，权重上限 40 分（C 级）。实现简单，与 AutoSignal 的思路一致。
2. **沉寂打折和账号年龄**：在 KOL 档案中增加 `last_post_at`、`account_created_at` 两个字段。
3. **喊单表现维度**：在 `posts.jsonl` 里标注喊单（币种、方向、时间），用公开价格数据计算 24 小时结果和相对 BTC 的表现；按 Wilson 下限汇总。
4. **智能粉丝**：需要一份公开的“高信号账号”名单作为种子，可以先从仓库里已收录、评级 A 以上的 KOL 开始。
5. **Dune 查询**：Fourmeme KOL PnL 和 Solana KOL Wallets 这两类查询可以 fork 出来，用作链上收款记录与交易表现的公开数据来源（需注明出处）。
