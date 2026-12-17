# EXP-0002: 报价模型校准

- **状态**：proposed
- **关联代码**：`kolkit/pricing.py`、`config/pricing.json`

## 假设
用 ≥ 50 条匿名成交数据校准 `base_rate` 和各乘数之后，模型 `mid` 与真实成交价的中位绝对百分比误差（MdAPE）≤ 35%。

## 设计
1. 收集成交数据：平台、形式、粉丝数、语言、话题、成交价、日期（不需要 KOL 身份）。
2. 80/20 切分，用 80% 拟合 `base_rate` 和乘数（log-线性回归）。
3. 在 20% 上报告 MdAPE，并与当前占位参数对比。

## 数据格式
见 `CONTRIBUTING.md` 的“报价数据”一节。
