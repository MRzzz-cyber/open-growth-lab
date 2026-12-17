# Open Growth Lab 🧪

> 开源的 Web3 社区增长工具箱：**KOL 识别 / 匹配 / 报价** + **增长活动手册** + **实验与评测**。
> An open-source toolkit for Web3 community growth: KOL profiling, matching & pricing, growth playbooks, experiments and reviews.

做社区 GTM 的人每天都在重复回答同一批问题：

- 这个 KOL 的受众真的是我们要的人吗？是不是买的粉？
- 一条 thread 该报多少钱？对方开价贵了还是便宜了？
- 交易赛、任务平台、积分空投，哪种活动适合我们这个阶段？别人做下来效果怎么样？

这些知识大多散落在私聊、表格和个人经验里。这个仓库想把它们**结构化、开源、可验证**。

## 🌐 在线使用：KOL 权重识别

**https://open-growth-lab.trade**（备用：[mrzzz-cyber.github.io/open-growth-lab](https://mrzzz-cyber.github.io/open-growth-lab/)）

不需要安装。**输入一个 X 账号按回车**，页面会读取最近 10 条原创帖子（不含回复和转推），自动识别话题、类型、语言和互动质量，几秒内给出结果。也可以展开“手动填写”自己录入数据。所有评分计算都在浏览器本地完成。

### 自动识别是怎么读取 X 数据的

X 的官方 API 需要密钥，也不允许浏览器直接调用，所以仓库里有一个很小的 Cloudflare Worker（[worker/](worker/src/index.mjs)）做中转：

- 密钥只存放在 Worker 的 secret `X_BEARER_TOKEN` 里，网页拿不到
- X API 按量计费（X 已在 2026-02 取消免费档），查一次约 $0.06（1 个账号 + 10 条帖子）

| 额度 | 次数 | 谁付费 |
|---|---|---|
| 免费 | 每个访客每天 5 次新查询，全站每天 50 次（Durable Object 计数，IP 只存加盐哈希） | 站点的 X 额度 |
| 缓存 | 12 小时内查过的账号不限次数，不计次 | — |
| 自带密钥 | 不限次数。密钥只存在访客浏览器里，随请求经中转转发给 X，不记录不存储 | 访客自己的 X 账户 |
| 手动填写 / KOL 库 | 不限次数，不调用 X | — |

- 每个 IP 每分钟最多 20 次，只允许本站域名调用；**最可靠的上限是在 X 开发者后台设置每月消费上限**
- 自己部署：`npx wrangler deploy --config worker/wrangler.jsonc`，再 `npx wrangler secret put X_BEARER_TOKEN --config worker/wrangler.jsonc`，最后把 Worker 地址填到仓库的 Actions 变量 `OGL_FETCH_ENDPOINT`（本站为 `https://api.open-growth-lab.trade`）。自定义域名由 [site-worker/](site-worker/src/index.mjs) 转发 GitHub Pages 的内容
- 本地测试不花钱：`node worker/mock-server.mjs` 会启动一个模拟的 X 接口

- **权重评估**：填粉丝数和互动数据，或直接粘贴最近的推文。页面会给出 **KOL 权重（0–100，S/A/B/C/D）** 和五个维度的拆解，同时给出合作结论、报价、ROI 和合同条款。结果可以生成分享链接，也可以下载成 KOL JSON 直接提 PR。
- **KOL 库**：按关键词、平台、语言、类型、评级搜索和筛选，按权重排序。
- **报价参考**：各平台、各粉丝量级的价格区间，以及合作方式 × KOL 类型矩阵。

| 维度 | 权重 | 怎么算 |
|---|---|---|
| 影响力 | 25% | 有效触达 = 粉丝 × 曝光率（实测优先），按对数刻度映射 |
| 互动质量 | 30% | 互动率、曝光/粉丝比、回复/点赞比、互动集中度、软广比例 |
| 垂直度 | 15% | 前两大话题占比 × 赛道价值 |
| 可信度 | 15% | 疑似机器人粉丝、软广过多、未披露的链上收款 |
| 匹配度 | 15% | 与活动需求的话题相似度 + 语言匹配（填了 brief 才计算） |

缺数据的维度会被剔除，剩余权重按比例重新分配，并显示“数据完整度”。权重配置在 `config/weight.json`，网页和命令行共用同一份。

### 设计

网页的视觉语言按 [extract-taste](https://github.com/ibelick/skills/tree/main/skills/extract-taste) 的方法，从 [marcuszheng.org](https://marcuszheng.org/) 实测提取。配色、字体、字号阶梯、标志性元素和组件都整理成了一张可交互的品味画布 [taste/marcuszheng/](taste/marcuszheng/index.html)，本地用浏览器打开即可查看。改界面之前，先读画布顶部的规则和 `:root` 变量。

- 白底、灰色正文、等宽字体的元信息；1px 细线、14px 圆角，不用阴影
- 唯一的强调色是荧光笔划痕 `#ffeb6b`，只用于选中状态和关键数字
- 字体 Inter（OFL 协议，自托管拉丁字符子集，见 `web/fonts/OFL.txt`），中文使用系统字体

## 四个模块

| 模块 | 目录 | 内容 |
|---|---|---|
| **kolkit**（工具） | `kolkit/` `config/` | 帖子 → 话题 / 类型 / 质量分；KOL + brief → **结论、首选合作方式、报价、ROI、合同条款** |
| **KOL 数据库** | `data/kols/` | 社区维护的 KOL 档案（只收公开信息 + 匿名成交价） |
| **Playbooks** | `playbooks/` | KOL 投放、AMA/Space、交易赛、邀请、任务平台、积分空投、UGC、大使计划、反女巫 |
| **实验 & 评测** | `experiments/` `reviews/` | 有假设、有数据的增长实验；单次 KOL 合作 / 活动的复盘 |

## 快速开始

只需要 Python ≥ 3.10，不依赖任何第三方库。

```bash
# 1. 一页决策报告：该不该合作？用哪种合作方式？报多少？ROI 怎样？合同怎么写？
python -m kolkit analyze --kol data/kols/_example-defi-researcher.json \
                         --brief examples/briefs/l2-mainnet-launch.json --out report.md

# 2. 拿 campaign brief 批量匹配 KOL，每个都带结论
python -m kolkit match --brief examples/briefs/l2-mainnet-launch.json
```

```
 #  score  topic   qual    verdict          top pick (USD)  id / archetype
 1   79.2  0.721   82.0  negotiate  launch 3890-7890 x      example-defi-researcher / researcher
      ! 模型中位价 $5880 超出单 KOL 预算 $2500
      ! 替代方案：改为单次投放（`oneshot`），中位价 $3120
 2   77.2   0.56   88.0  negotiate  launch 1070-2600 x      example-zk-builder / builder
 3   63.8  0.373   68.0         go  launch 990-2360 x       example-zh-airdrop-educator / educator
```

报告示例：[examples/reports/](examples/reports/)。Meme 喊单号因为被 brief 排除、质量分低、有未披露收款，结论为“跳过”。

```bash
# 3. 从帖子识别 KOL 的话题、类型和互动质量（--write 写回档案）
python -m kolkit profile --posts examples/posts/example-defi-researcher.jsonl --followers 85000

# 4. 单项或整套合作的报价
python -m kolkit price --kol data/kols/_example-defi-researcher.json --format thread
python -m kolkit price --kol data/kols/_example-defi-researcher.json --collab ambassador

# 5. 关键词搜索（中英文、话题、handle、cashtag 都能搜），支持预算 / 语言 / 质量过滤
python -m kolkit search "空投 中文" --max-price 1000
python -m kolkit search "defi" --lang en --min-quality 60 --exclude-undisclosed

# 6. 重新生成参考表
python -m kolkit export

# 7. 本地预览网页
python -m kolkit build-web --out _site && python -m http.server -d _site 8000
```

## 结论怎么来

| 结论 | 条件 |
|---|---|
| ✅ **合作** `go` | 符合 brief，模型中位价在预算内，ROI 估算 ≥ 0 |
| 🟡 **可以谈，需压价** `negotiate` | 符合 brief，但超预算或 ROI < 0。给出还价目标（取 预算 / 盈亏平衡价 / 报价下限 中的最小值）和更便宜的替代合作方式 |
| 🟠 **只给返佣** `affiliate_only` | 质量分偏低、没有互动数据，或被公开调查指称收钱未披露：不付现金，只按效果分成 |
| ⛔ **跳过** `skip` | 类型被排除、低于门槛、话题不匹配、质量分 < 35，或有已证实的未披露收款 |

## 合作方式 × KOL 类型

五种合作方式：单次投放 / 上线打包 / 活动参与 / 长期大使 / 返佣。九种 KOL 类型：交易员 / Meme 喊单 / 研究型 / 开发者 / 教程·撸毛 / NFT·创作者 / 资讯号 / 大众号（15 万粉以上且无明显垂类）/ 泛内容，外加“工具开发者”加成。

每种组合都标明推荐、视情况或不推荐，并链接到对应的 playbook。**报价不是固定档位**，而是按“单项交付价 × 数量 × 打包系数”自下而上计算，所以 2 万粉和 14 万粉的同类 KOL 报价不同。完整矩阵见 [docs/RATE_CARD.md](docs/RATE_CARD.md)，配置在 `config/collab_types.json`。

ROI 估算：曝光（优先用实测的曝光/粉丝比）→ 点击 → 激活 → × LTV。参数在 `config/funnel.json`，产品 LTV 和激活率填在 brief 里。**所有转化参数都是假设**，复盘数据写进 `reviews/kol/` 后再逐步校准。

## 参考表

| 表 | 说明 |
|---|---|
| [docs/RATE_CARD.md](docs/RATE_CARD.md) | **报价参考表**：平台 × 形式 × 粉丝量级的价格区间、合作方式 × KOL 类型矩阵、各项系数 |
| [docs/PRICING_METHODOLOGY.md](docs/PRICING_METHODOLOGY.md) | **报价依据**：每个参数怎么算、有没有依据、和公开市场数据（Oznaka、Transformer）的对比、校准路线 |
| [docs/kol_index.csv](docs/kol_index.csv) | **KOL 索引表**：一行对应一个 KOL 的一个平台账号，包括类型、话题、关键词、质量分、单帖报价、默认合作方式报价、未披露收款计数。GitHub 上可以直接搜索，也能用 Excel 打开 |

两张表都由 `kolkit export` 从 `data/` 和 `config/` 生成，CI 会检查是否已同步。

网页（`web/`）是 Python 计算逻辑的 JS 移植版。CI 会运行 `web/parity.test.mjs`，逐项比较两边的权重、报价、结论和话题识别结果，保证完全一致。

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

## 相关项目

- [kol-pricing](https://github.com/Antoniaiaiaiaia/kol-pricing)：输入 X 账号，生成分级报价和私信。本仓库的“合作方式矩阵”“结论层”“ROI 漏斗”“合同条款”参考了它的思路，代码重新实现；在此基础上加入了按粉丝量连续计价、中英文分类、开放数据和链上披露检查。

## License

MIT
