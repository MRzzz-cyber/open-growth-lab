# KOL 报价参考表（Rate Card）

> 自动生成：`python -m kolkit export`。请勿手改，改 `config/pricing.json`。
> 版本 0.2.0 — Mostly placeholders, partly checked against public 2026 market data (see docs/PRICING_METHODOLOGY.md). Unit: USD per 1,000 followers/subscribers, [low, high]. Calibrate with anonymised deal data (CONTRIBUTING.md#报价数据).

**基准价**：赛道 / 互动 / 语言系数均取 1.0，即“中性”账号。实际报价 = 基准 × 下方系数。

## x

| 形式 | Nano <10k | Micro 10k–50k | Mid 50k–200k | Macro 200k–1M | Mega >1M |
|---|---|---|---|---|---|
| post | $40–$100 | $200–$500 | $566–$1.4k | $1.7k–$4.4k | $4.3k–$10.8k |
| thread | $75–$175 | $375–$875 | $1.1k–$2.5k | $3.3k–$7.6k | $8.1k–$18.9k |
| quote_repost | $40–$60 | $100–$250 | $283–$707 | $874–$2.2k | $2.2k–$5.4k |
| space_host | $100–$225 | $500–$1.1k | $1.4k–$3.2k | $4.4k–$9.8k | $10.8k–$24.3k |
| pinned_7d | $100–$250 | $500–$1.2k | $1.4k–$3.5k | $4.4k–$10.9k | $10.8k–$26.9k |

## telegram

| 形式 | Nano <10k | Micro 10k–50k | Mid 50k–200k | Macro 200k–1M | Mega >1M |
|---|---|---|---|---|---|
| post | $30–$75 | $150–$375 | $424–$1.1k | $1.3k–$3.3k | $3.2k–$8.1k |
| pinned_24h | $50–$125 | $250–$625 | $707–$1.8k | $2.2k–$5.5k | $5.4k–$13.5k |
| ama | $60–$150 | $300–$750 | $849–$2.1k | $2.6k–$6.6k | $6.5k–$16.2k |

## youtube

| 形式 | Nano <10k | Micro 10k–50k | Mid 50k–200k | Macro 200k–1M | Mega >1M |
|---|---|---|---|---|---|
| integration | $100–$150 | $100–$150 | $106–$424 | $328–$1.3k | $808–$3.2k |
| dedicated_video | $100–$150 | $100–$375 | $212–$1.1k | $655–$3.3k | $1.6k–$8.1k |
| short | $100–$150 | $100–$150 | $100–$150 | $109–$437 | $269–$1.1k |

## binance_square

| 形式 | Nano <10k | Micro 10k–50k | Mid 50k–200k | Macro 200k–1M | Mega >1M |
|---|---|---|---|---|---|
| post | $30–$60 | $100–$300 | $283–$849 | $874–$2.6k | $2.2k–$6.5k |
| article | $40–$100 | $200–$500 | $566–$1.4k | $1.7k–$4.4k | $4.3k–$10.8k |

## discord

| 形式 | Nano <10k | Micro 10k–50k | Mid 50k–200k | Macro 200k–1M | Mega >1M |
|---|---|---|---|---|---|
| announcement | $40–$75 | $125–$375 | $354–$1.1k | $1.1k–$3.3k | $2.7k–$8.1k |
| ama | $50–$125 | $250–$625 | $707–$1.8k | $2.2k–$5.5k | $5.4k–$13.5k |

## 合作方式 × KOL 类型

✅ 推荐 · 🟡 视情况 · ⛔ 不推荐。**加粗**为该类型的默认首选。

| KOL 类型 | 单次投放 `oneshot` | 上线打包 `launch` | 活动参与 `activity` | 长期大使 `ambassador` | 返佣合作 `affiliate` |
|---|---|---|---|---|---|
| 项目方大使 / Ambassador | 🟡 | ✅ | ✅ | **✅** | ⛔ |
| 交易员 / Trader | ✅ | ✅ | **✅** | ✅ | ✅ |
| Meme 喊单 / Degen | 🟡 | 🟡 | 🟡 | ⛔ | **✅** |
| 研究型 / Researcher | **✅** | ✅ | 🟡 | ✅ | 🟡 |
| 开发者 / Builder | 🟡 | ✅ | ✅ | **✅** | ✅ |
| 教程·撸毛 / Educator | ✅ | ✅ | **✅** | ✅ | ✅ |
| NFT·创作者 / Creator | **✅** | ✅ | 🟡 | ✅ | 🟡 |
| 资讯号 / News | **✅** | 🟡 | ⛔ | ⛔ | ⛔ |
| 大众号 / Mass-reach | **✅** | ✅ | ⛔ | ⛔ | ⛔ |
| 泛内容 / Generalist | **✅** | 🟡 | 🟡 | 🟡 | 🟡 |
| 项目方成员 / Insider | 🟡 | ✅ | ✅ | **✅** | ⛔ |

| 合作方式 | 周期 | 交付物 | 打包系数 | 说明 |
|---|---|---|---|---|
| 单次投放 `oneshot` | 1 条内容，保留 ≥ 30 天 | 1×primary | ×1.0 |  |
| 上线打包 `launch` | 7–14 天，3 条内容 | 1×primary + 2×post | ×0.85 |  |
| 活动参与 `activity` | 2–6 周，本人参与 + 4–5 条进度内容 | 1×primary + 4×post | ×0.8 |  |
| 长期大使 `ambassador` | 3–6 个月，按月结算 | 3×primary + 3×quote_repost / 月 × 3 月 | ×0.7 |  |
| 返佣合作 `affiliate` | 持续，按效果分成 | 1×post | ×0.65 | 分成 20–30% |

合作报价 = Σ(单项交付价 × 数量) × 打包系数（× 月数），单项交付价随粉丝量和各项系数变化，不是固定档位。`primary` 表示该类型的主力形式（研究型/开发者/教程为 thread，其他为 post）。工具开发者额外 ×1.2。

## 身份报价下限

项目方成员和项目方大使分别设置报价下限。项目方大使仅对长期大使方案设置月费下限，单帖仍按内容估价。表中金额是模型假设，待成交价校准。

| 类型 | 单项下限 | 单次投放 | 上线打包 | 活动参与 | 长期大使 | 返佣合作 |
|---|---|---|---|---|---|---|
| 项目方大使 / Ambassador | — | — | — | — | $500–$1.5k / 月 | — |
| 项目方成员 / Insider | $300 | $300–$800 | $800–$2.0k | $600–$1.5k | $1.5k–$4.0k / 月 | — |

## 赛道系数

| 赛道 | 系数 |
|---|---|
| Dev / Tooling (`dev_tooling`) | ×1.4 |
| ZK / Cryptography (`zk`) | ×1.35 |
| Quantum / 后量子 (`quantum`) | ×1.35 |
| Research / Tokenomics (`research`) | ×1.3 |
| DeFi (`defi`) | ×1.25 |
| RWA (`rwa`) | ×1.25 |
| L1 / L2 / Infra (`infra_l1_l2`) | ×1.2 |
| AI x Crypto (`ai_agents`) | ×1.2 |
| Security (`security`) | ×1.15 |
| Wallet / UX / Payments (`wallet_ux`) | ×1.1 |
| DePIN (`depin`) | ×1.1 |
| Macro / Regulation (`macro_regulation`) | ×1.05 |
| Trading / TA (`trading_ta`) | ×1.0 |
| SocialFi / Consumer (`socialfi`) | ×1.0 |
| NFT / GameFi (`nft_gaming`) | ×0.9 |
| Airdrop / Points (`airdrop`) | ×0.85 |
| Memecoin (`memecoin`) | ×0.8 |

## 语言系数

| 语言 | 系数 |
|---|---|
| en | ×1.0 |
| ko | ×0.95 |
| ja | ×0.95 |
| zh | ×0.85 |
| ru | ×0.7 |
| es | ×0.7 |
| vi | ×0.6 |
| tr | ×0.6 |
| id | ×0.55 |

## 其他系数

- **互动系数** = √(互动率 / 平台基准互动率)，限制在 ×0.8 – ×1.3
- **真实度系数** = 1 − 疑似机器人粉丝比例
- **社区成交价**：有上报数据时按条数加权混合（最多 80%）
- **未披露收款**：不影响报价，但在匹配排序里降权，并在索引表中标出
