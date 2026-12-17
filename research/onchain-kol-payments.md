# 链上 KOL 收款追踪

> 背景：链上分析团队多次公开过这类调查——一批 KOL 的钱包**反复收到同一来源的付款**，而对应的推文没有任何合作披露。
> 对项目方来说，这直接说明 KOL 的“自然推荐”其实是付费内容；对 KOL 评估来说，这是最硬的一类证据。

## 为什么值得收录
- **粉丝和互动可以造假，链上转账很难造假。**
- 同一个付款方给多个 KOL 打钱 → 这些 KOL 的“共识”可能是同一笔预算买来的，**受众信号要打折**。
- 收到的是项目代币，而且很快卖出 → 说明是“拉盘后出货”的利益结构。

## 方法（可复现）
1. **钱包归属**：只用 KOL **自己公开过**的地址（简介、ENS / SNS、过去的推文），或者被公开调查**明确指认并附证据**的地址。
2. **反向追踪**：从这些钱包的入账出发，找出共同的付款方（同一地址，或资金同源的地址簇）。
3. **时间对齐**：入账时间与该 KOL 推广某代币的推文时间做对比（常见为推文前 0–72 小时）。
4. **披露核对**：对应推文里有没有 #ad / 合作 / sponsored 之类的标注。
5. **出货检查**（可选）：收到代币后多久卖出。

可用工具：区块浏览器、地址聚类与资金流可视化工具、Dune / Flipside 等 SQL 平台。

## 数据格式
```json
"onchain": {
  "public_wallets": [
    {"chain": "solana", "address": "...", "attribution_source": "https://公开归属依据"}
  ],
  "paid_promotion_records": [
    {"date": "2026-10", "token": "$XXX", "payer_label": "cluster-A", "amount_usd": 4000,
     "disclosed": false, "status": "alleged", "source_url": "https://公开调查链接"}
  ]
}
```

| status | 含义 |
|---|---|
| `self_disclosed` | KOL 自己披露的合作（这是**好**信号） |
| `alleged` | 公开调查指称，尚未被当事人确认，或证据不完整 |
| `confirmed` | 当事人承认，或有多方独立证据 |

## kolkit 如何使用这些数据
- `search --exclude-undisclosed`、brief 里的 `"exclude_undisclosed_paid": true`：直接排除
- 默认在匹配里降权：每条 `confirmed` −25%，每条 `alleged` −5%
- 索引表 `docs/kol_index.csv` 中单独列出两项计数

## 红线
见 [ETHICS.md](../ETHICS.md) 第 8 条。**没有公开来源链接的记录一律不收。**
