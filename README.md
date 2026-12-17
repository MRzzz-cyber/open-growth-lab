# Open Growth Lab 🧪

> 开源的 Web3 社区增长工具箱：**KOL 识别 / 匹配 / 报价** + **增长活动手册** + **实验与评测**。
> An open-source toolkit for Web3 community growth: KOL profiling, matching & pricing, growth playbooks, experiments and reviews.

做社区 GTM 的人每天都在重复回答同一批问题：

- 这个 KOL 的受众真的是我们要的人吗？是不是买的粉？
- 一条 thread 该报多少钱？对方开价贵了还是便宜了？
- 交易赛、任务平台、积分空投，哪种活动适合我们这个阶段？别人做下来效果怎么样？

这些知识大多散落在私聊、表格和个人经验里。这个仓库想把它们**结构化、开源、可验证**。

## 四个模块

| 模块 | 目录 | 内容 |
|---|---|---|
| **kolkit**（工具） | `kolkit/` `config/` | 帖子 → 话题分布 / 内容风格 / 质量分 / 报价区间；brief → KOL 排序 |
| **KOL 数据库** | `data/kols/` | 社区维护的 KOL 档案（只收公开信息 + 匿名成交价） |
| **Playbooks** | `playbooks/` | KOL 投放、AMA/Space、交易赛、邀请、任务平台、积分空投、UGC、大使计划、反女巫 |
| **实验 & 评测** | `experiments/` `reviews/` | 有假设、有数据的增长实验；单次 KOL 合作 / 活动的复盘 |

## 快速开始

只需要 Python ≥ 3.10，不依赖任何第三方库。

```bash
# 1. 从帖子识别 KOL 的内容方向、风格和互动质量
python -m kolkit profile --posts examples/posts/example-defi-researcher.jsonl --followers 85000

# 2. 估算一次合作的报价
python -m kolkit price --kol data/kols/_example-defi-researcher.json --platform x --format thread

# 3. 拿 campaign brief 匹配 KOL
python -m kolkit match --brief examples/briefs/l2-mainnet-launch.json
```

```
 #  score  topic   qual         quote (USD)  id / archetype
 1   79.2  0.721   82.0         2400-3840 x  example-defi-researcher / researcher / thread writer
 2   63.8  0.373   68.0     80-150 telegram  example-zh-airdrop-educator / airdrop hunter / tutorial
```

（meme 喊单号被 brief 的 `exclude_archetypes` 排除了。）

```bash
# 4. 关键词搜索（中英文、话题、handle、cashtag 都能搜），支持预算 / 语言 / 质量过滤
python -m kolkit search "空投 中文" --max-price 1000
python -m kolkit search "defi" --lang en --min-quality 60 --exclude-undisclosed

# 5. 重新生成参考表
python -m kolkit export
```

## 参考表

| 表 | 说明 |
|---|---|
| [docs/RATE_CARD.md](docs/RATE_CARD.md) | **报价参考表**：平台 × 形式 × 粉丝量级的价格区间，加上各项系数 |
| [docs/kol_index.csv](docs/kol_index.csv) | **KOL 索引表**：一行对应一个 KOL 的一个平台账号，包括话题、关键词、质量分、报价区间、未披露收款计数。GitHub 上可以直接搜索，也能用 Excel 打开 |

两张表都由 `kolkit export` 从 `data/` 和 `config/` 生成，CI 会检查是否已同步。

## 链上收款追踪

粉丝和互动都能造假，链上转账很难造假。KOL 档案支持 `onchain.paid_promotion_records` 字段，用来收录有公开来源的“收钱不披露”记录（例如链上分析团队发现的“一批 KOL 反复收到同一来源付款”）。这些记录会让 KOL 在匹配排序中降权，也可以直接排除。方法和红线见 [research/onchain-kol-payments.md](research/onchain-kol-payments.md)。

## kolkit 的工作原理

```
posts.jsonl ──► taxonomy（中英关键词）──► 话题分布（按互动加权）
            ├─► 内容风格：软广比例、合约地址、$cashtag、thread、外链 ──► 人设标签
            └─► 互动指标：互动率、曝光/粉丝比、回复/点赞比、互动集中度、合作帖衰减
                                                   └──► 质量分 0–100 + red flags

报价 = 粉丝/1000 × 平台·形式基准价 × 赛道系数 × 互动系数 × 语言系数 × (1 − 疑似机器人比例)
       └─ 有社区上报的成交价时，按数据点数量加权混合

匹配 = 话题余弦相似度 × 0.45 + 质量 × 0.20 + 语言 × 0.12 + 地区 × 0.08 + 预算契合 × 0.15
       （权重可以在 brief 里覆盖）
```

> ⚠️ `config/pricing.json` 里的数字目前都是**占位参数**，用来把流程跑通。真正的价值来自社区提交的匿名成交数据，见 [EXP-0002](experiments/EXP-0002-pricing-model-calibration.md)。

## 数据从哪来

kolkit **不内置爬虫**。输入的是 `posts.jsonl`：你可以通过官方 API、平台自带的数据导出或第三方分析工具的导出拿到，然后转成下面的格式：

```json
{"text": "...", "likes": 0, "replies": 0, "reposts": 0, "quotes": 0, "views": 0, "is_thread": false}
```

## 贡献

- 加 KOL / 补报价 / 改关键词 / 写 playbook / 提实验 / 写评测 → [CONTRIBUTING.md](CONTRIBUTING.md)
- 底线规则 → [ETHICS.md](ETHICS.md)（只用公开信息、报价匿名、KOL 可以自主更正或下架、评测对事不对人）
- 规划 → [ROADMAP.md](ROADMAP.md)

## License

MIT
