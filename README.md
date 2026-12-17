<img src="web/brand/logo.svg" width="64" height="64" alt="Open Growth Lab logo">

# Open Growth Lab

[![site](https://img.shields.io/badge/site-open--growth--lab.trade-191919)](https://open-growth-lab.trade)
[![ci](https://github.com/MRzzz-cyber/open-growth-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/MRzzz-cyber/open-growth-lab/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

> 开源的 Web3 社区增长工具箱：**KOL 识别 / 评分 / 报价** + **增长活动手册** + **实验与评测**。
> An open-source toolkit for Web3 growth: score and price crypto KOLs from their real posts, plus growth playbooks, experiments and reviews.

做社区 GTM 的人每天都在重复回答同一批问题：

- 这个 KOL 的受众真的是我们要的人吗？是不是买的粉？
- 一条推文该报多少钱？对方开价是贵了还是便宜了？
- 交易赛、任务平台、积分空投，哪种活动适合我们这个阶段？

这些知识大多散落在私聊、表格和个人经验里。这个仓库想把它们**结构化、开源、可验证**。

## 在线使用

### **[open-growth-lab.trade](https://open-growth-lab.trade)**

**输入一个 X 账号，按回车**，几秒内得到：

- **KOL 权重**：0–100 分，S/A/B/C/D 评级，并拆成五个维度
- **合作结论**：合作、可以谈（附还价目标）、只给返佣，或跳过
- **报价**：单条帖子、thread、Space 等各种形式，以及上线打包、长期大使等合作方式的价格区间
- **依据**：最近 10 条原创帖子的曝光、互动率和话题，每条都能点开原文核对

试一下：[测评 @VitalikButerin](https://open-growth-lab.trade/#/evaluate?h=vitalikbuterin)

| 页面 | 内容 |
|---|---|
| 权重评估 | 输入账号自动识别；也可以手动填写数据，或者粘贴推文 |
| 公共榜单 | 所有人识别过的 KOL，按权重排序；首页也会展示。只公开算出的分数和报价，不保存帖子原文 |
| KOL 库 | 按关键词、平台、语言、类型、评级搜索，按权重排序 |
| 历史记录 | 自动保存查过的 KOL（最多 100 个，只存在你的浏览器里）；重新打开时用保存的数据计算，不计次；支持搜索、排序、导出 CSV |
| 报价参考 | 各平台、各粉丝量级的价格区间，以及合作方式 × KOL 类型矩阵 |
| 方法说明 | 权重公式、评级和额度规则 |

### 额度

X 官方 API 按量计费（已于 2026-02 取消免费档），查一次约 $0.06（1 个账号 + 10 条帖子）。

| 方式 | 次数 | 费用 |
|---|---|---|
| 免费 | 每人每天 5 次新查询，全站每天有总上限 | 本站承担 |
| 缓存 | 12 小时内查过的账号，不限次数 | 不计次 |
| 自带密钥 | 不限次数。密钥只存在你的浏览器里，随请求转发给 X，不记录不存储 | 你自己的 X API 账户 |
| 手动填写 / KOL 库 | 不限次数 | 不调用 X |

评分全部在浏览器本地计算。识别时只读取公开的资料和帖子，不读取回复、私信或受保护的账号。

## KOL 权重

| 维度 | 占比 | 怎么算 |
|---|---|---|
| 影响力 | 25% | 有效触达 = 粉丝 × 曝光率（实测优先），按对数换算 |
| 互动质量 | 30% | 互动率、曝光/粉丝比、回复/点赞比、互动集中度、软广比例；**基准随账号大小调整**，大号不会因为比例天然偏低被误判为“买粉” |
| 垂直度 | 15% | 前两大话题的占比 × 赛道价值 |
| 可信度 | 15% | 疑似机器人粉丝、软广过多、未披露的链上收款 |
| 匹配度 | 15% | 与活动需求的话题相似度 + 语言匹配（填写了活动需求才计算） |

缺数据的维度会被剔除，剩余维度按比例重新分配权重，并显示“数据完整度”。配置在 [`config/weight.json`](config/weight.json)。

**KOL 类型**共 11 种，包括交易员、Meme 喊单、研究型、开发者、教程·撸毛、NFT·创作者、资讯号、大众号、泛内容、**项目方成员**和**项目方大使**。工具开发者另有加成。模型结合帖子和简介识别类型。

### 身份识别

只按粉丝和曝光定价，会严重低估项目方的 DevRel、创始人、核心成员：他们粉丝少、帖子多是短转引，价值却在身份背书、开发者关系和生态资源。所以识别时会读简介里**本人公开写明**的职位和 @项目：

| 身份 | 怎么识别 | 结果 |
|---|---|---|
| **项目方成员** | DevRel、Founder、CEO、Head of、Core Member、生态负责人等 + @项目，粉丝 15 万以下 | 单独的类型，**按身份而不是粉丝定价**：单条 $300 起，长期大使 $1,500–4,000 / 月；首选长期大使、Workshop / AMA 嘉宾；不按曝光 ROI 还价；提示“需所属项目方许可，竞品合作可能受限” |
| 大号的项目方核心人物 | 同上，粉丝 15 万以上 | 保留原类型，提示“通常不接付费推广，需走官方渠道” |
| **项目方大使** | 简介写明 Ambassador、Amb 或大使及 @项目 | 首选长期大使，月费参考 $500–1,500 起，默认按 3 个月估算。签约前核实身份及排他条款。单帖另计 |

例：[@chuhanVcrypto](https://open-growth-lab.trade/#/evaluate?h=chuhanvcrypto)（Injective APAC DevRel，812 粉）以前被判为“资讯号、单条 $40–60”，现在是“项目方成员 · @injective DevRel，长期大使 $1.5k–4k / 月”。

身份下限是判断值，还没有成交数据校准；规则和局限见 [报价依据 · 第 10 节](docs/PRICING_METHODOLOGY.md#10-身份识别与项目方成员v042026-12-17)，下限也列在 [报价参考表](docs/RATE_CARD.md#身份报价下限)。

**话题**（17 个，中英文关键词）：DeFi、L1/L2、ZK、量子 / 后量子、AI、Meme、交易、空投、NFT、RWA、DePIN、SocialFi、安全、开发工具、钱包、宏观监管、研究。

## 报价怎么算

```
单项报价 = 计费粉丝 / 1000 × 平台·形式基准价 × 赛道系数 × 互动系数 × 语言系数 × (1 − 疑似机器人比例)
           计费粉丝：2.5 万以下按实际粉丝；超过部分按 2.5 万 × (粉丝 / 2.5 万)^0.75 计
合作报价 = Σ(单项报价 × 数量) × 打包系数
```

- **对照公开市场数据校准**：小号报价对齐 [Oznaka 2026 调研](https://oznaka.ai/research/influencer-pricing)（1,051 位加密创作者），大号对齐 [Transformer](https://transformer.gg/blog/sponsored-post-rates-by-follower-count) 的 X 报价曲线。

  | 粉丝 | 单条帖子（中性账号） | 市场参考 |
  |---|---|---|
  | 3 千 | $40–60 | $35–50 |
  | 10 万 | $566–1,414 | $805 |
  | 100 万 | $3.2k–8.0k | $6,700 |
  | 500 万 | $10.6k–26.6k | $16,750 |

- **赛道系数**：比如“量子 / 后量子”和 ZK 是 1.35，Meme 是 0.8。同等体量下，前者的报价约是后者的 1.7 倍。
- **打包折扣**：上线打包 ×0.85，和 Oznaka 的数据一致（4 条打包中位便宜 17%）。

每个参数的取值、依据和校准状态见 **[docs/PRICING_METHODOLOGY.md](docs/PRICING_METHODOLOGY.md)**。哪些参数有数据支撑、哪些还是占位值，都标得很清楚。

### 结论规则

| 结论 | 条件 |
|---|---|
| ✅ 合作 | 符合需求，中位价在预算内，ROI 估算 ≥ 0 |
| 🟡 可以谈，需压价 | 超预算或 ROI < 0。给出还价目标（预算、盈亏平衡价、报价下限中的最小值）和更便宜的替代合作方式 |
| 🟠 只给返佣 | 质量分偏低、没有互动数据，或被公开调查指称收钱未披露 |
| ⛔ 跳过 | 类型被排除、低于门槛、话题不匹配、质量分 < 35，或有已证实的未披露收款 |

ROI 估算：曝光 → 点击 → 激活 → × 用户终身价值（LTV）。**转化参数都是假设**，在“活动需求”里填上自己产品的 LTV 和激活率，结果才有意义。

## 仓库结构

| 模块 | 目录 | 内容 |
|---|---|---|
| **kolkit** | [`kolkit/`](kolkit) [`config/`](config) | Python 命令行工具：画像、质量分、权重、报价、匹配、结论报告 |
| **网页** | [`web/`](web) | 纯静态页面；`kolkit.js` 是 Python 逻辑的 JS 移植版，CI 逐项比对两边结果 |
| **数据接口** | [`worker/`](worker/src/index.mjs) | Cloudflare Worker：读取 X 数据，负责缓存、免费额度和防刷 |
| **域名转发** | [`site-worker/`](site-worker/src/index.mjs) | 在自定义域名上转发 GitHub Pages 的内容 |
| **KOL 库** | [`data/kols/`](data/kols) | 社区维护的 KOL 档案（只收公开信息和匿名成交价；目前是虚构示例） |
| **增长手册** | [`playbooks/`](playbooks) | KOL 投放、AMA/Space、交易赛、邀请裂变、任务平台、积分空投、UGC、大使计划、反女巫 |
| **实验与评测** | [`experiments/`](experiments) [`reviews/`](reviews) | 有假设、有数据的增长实验；单次 KOL 合作和活动的复盘模板 |
| **调研** | [`research/`](research) | 外部评分方法与 Dune 看板、链上收款追踪方法 |
| **参考表** | [`docs/`](docs) | [报价参考表](docs/RATE_CARD.md)、[报价依据](docs/PRICING_METHODOLOGY.md)、[KOL 索引表](docs/kol_index.csv)（GitHub 上可直接搜索） |
| **设计** | [`taste/`](taste/marcuszheng/index.html) | 网页的视觉规则和组件画布 |

## 命令行

只需要 Python ≥ 3.10，不依赖第三方库。

```bash
# 一页决策报告：该不该合作？用哪种合作方式？报多少？ROI？合同条款？
python -m kolkit analyze --kol data/kols/_example-defi-researcher.json \
                         --brief examples/briefs/l2-mainnet-launch.json --out report.md

# 按活动需求批量匹配 KOL，每个都带结论
python -m kolkit match --brief examples/briefs/l2-mainnet-launch.json
```

```
 #  score  topic   qual    verdict          top pick (USD)  id / archetype
 1   80.9  0.721   82.0  negotiate  launch 3240-6280 x      example-defi-researcher / researcher
      ! 模型中位价 $4760 超出单 KOL 预算 $2500
      ! 替代方案：改为单次投放（oneshot），中位价 $2840
 2   77.2   0.56   88.0  negotiate  launch 870-2070 x       example-zk-builder / builder
 3   63.8  0.373   68.0         go  launch 860-2070 x       example-zh-airdrop-educator / educator
```

```bash
python -m kolkit profile --posts examples/posts/example-defi-researcher.jsonl --followers 85000  # 帖子 → 画像
python -m kolkit price --kol data/kols/_example-defi-researcher.json --collab ambassador          # 合作报价
python -m kolkit search "空投 中文" --max-price 1000                                             # 关键词搜索
python -m kolkit export                                                                         # 重新生成参考表
python -m kolkit build-web --out _site && python -m http.server -d _site 8000                   # 本地预览网页
```

命令行**不内置爬虫**，输入的是 `posts.jsonl`，每行一条：`{"text": "...", "likes": 0, "replies": 0, "reposts": 0, "quotes": 0, "views": 0}`。报告示例见 [examples/reports/](examples/reports)。

## 自己部署

1. **网页**：fork 后启用 GitHub Pages（Source 选 GitHub Actions），推送到 `main` 即自动构建和部署。
2. **X 数据接口**（可选）：
   ```bash
   npx wrangler deploy --config worker/wrangler.jsonc        # 先修改 routes 和 ALLOWED_ORIGINS
   npx wrangler secret put X_BEARER_TOKEN --config worker/wrangler.jsonc
   ```
   然后把接口地址填到仓库的 Actions 变量 `OGL_FETCH_ENDPOINT`。**务必在 X 开发者后台设置每月消费上限。**
3. **自定义域名**（可选）：`npx wrangler deploy --config site-worker/wrangler.jsonc`。
4. **本地测试不花钱**：`node worker/mock-server.mjs` 会启动一个模拟的 X 接口。

CI 会运行 Python 单元测试、JS/Python 一致性测试（180+ 项）和两个 Worker 的测试，并检查参考表是否与配置同步。

## 数据与伦理

- 只使用公开信息；报价数据匿名化；KOL 本人可以要求更正或下架；评测对事不对人。详见 [ETHICS.md](ETHICS.md)。
- 链上收款记录必须附公开来源，并如实标注“指称”或“已证实”，见 [research/onchain-kol-payments.md](research/onchain-kol-payments.md)。
- 质量分和风险提示只是尽调参考，不能作为公开指控的依据。

## 参考与致谢

**框架**
- [kol-pricing](https://github.com/Antoniaiaiaiaia/kol-pricing)，作者 [@antoniayly](https://x.com/antoniayly)：本项目的 KOL 漏斗模型、合作方式矩阵、结论层、ROI 估算和合同条款都参考了它的思路，代码重新实现。

**报价数据**
- [Oznaka：Crypto Influencer & KOL Pricing 2026](https://oznaka.ai/research/influencer-pricing)：1,051 位加密创作者的单条帖子要价、打包折扣和议价空间
- [Transformer：Influencer rates by follower count](https://transformer.gg/blog/sponsored-post-rates-by-follower-count)：X 报价曲线、每千次曝光价格、触达率
- [X API 计费](https://apiforagents.dev/guides/x-twitter-api-pricing)（按量付费，2026-11 核对）

**评分方法**（详见 [research/kol-scoring-references.md](research/kol-scoring-references.md)）
- [Mihenk](https://mihenkai.com/methodology.html)：中位曝光作为真实触达、喊单结果追踪、沉寂账号打折
- [Cookie3](https://docs.cookie3.com/cookie3-analytics/features/kol-intelligence/getting-started/performance-table/kol-metrics-explained)：Smart Followers / Smart Engagement
- [Ethos](https://help.ethos.network/help/how-are-credibility-scores-determined)：账号年龄与社区信誉
- [Kaito](https://kaito.ai/mindshare-arena/project-leaderboards)：话题注意力 / mindshare
- Dune 看板：[Fourmeme KOL PnL](https://dune.com/discover/content/relevant?q=tags%3Apnl&resource-type=dashboards)、[Solana KOL Wallets](https://dune.com/queries/4838225)、[Kaito Yaps Explorer](https://dune.com/0xaysweb3/kaito-yaps-explorer1)、[Boost.xyz Creator Dashboard](https://dune.com/sealaunch/boost-creator-custom-dashboard)
- 链上收款追踪的思路来自链上分析团队对“一批 KOL 反复收到同一来源付款”的公开调查

**设计与工具**
- [extract-taste](https://github.com/ibelick/skills/tree/main/skills/extract-taste)（ibelick/skills，MIT）：视觉规则的提取方法和画布运行时，许可见 [taste/marcuszheng/THIRD_PARTY_LICENSE.txt](taste/marcuszheng/THIRD_PARTY_LICENSE.txt)
- Logo：深色圆角方块里三根递增的柱子，只有最高一根用荧光黄 `#ffeb6b`，意思是“增长，并标出重点”。文件在 [web/brand/](web/brand)：`logo.svg`、`logo-mono.svg`（单色）、`favicon.svg`（16px 加粗版）、`icon-512.png`、`apple-touch-icon.png`、`og.png`（社交分享图 1200×630）
- 字体 [Inter](https://rsms.me/inter/)（SIL OFL 1.1，自托管拉丁字符子集，见 [web/fonts/OFL.txt](web/fonts/OFL.txt)）
- 托管：GitHub Pages + Cloudflare Workers

## 贡献与规划

- 加 KOL、补成交价、改关键词、写 playbook、提实验、写评测 → [CONTRIBUTING.md](CONTRIBUTING.md)
- 规划 → [ROADMAP.md](ROADMAP.md)
- 最有价值的贡献是**匿名的真实成交价**：每一条都能让报价更准，见 [EXP-0002](experiments/EXP-0002-pricing-model-calibration.md)

## License

MIT
