# 贡献指南

## 你可以贡献什么
| 类型 | 位置 | 方式 |
|---|---|---|
| 新增 / 更新 KOL | `data/kols/<id>.json` | PR，跑 `python -m kolkit validate` |
| 报价数据 | KOL 文件的 `reported_rates` | PR 或匿名 issue |
| 话题关键词 | `config/taxonomy.json` | PR |
| 活动 playbook | `playbooks/` | 复制 `_template.md` |
| 实验 | `experiments/` | 复制 `_template.md` |
| 评测 | `reviews/` | 复制模板，必须附证据和利益关系披露 |

## KOL 文件规范
- 文件名 = `id`，小写、连字符分隔；`id` 用平台 handle 派生
- 必填：`id`、`display_name`、`platforms`、`languages`
- `topics` 建议用 `kolkit profile --write` 生成，不要手动编
- `last_verified` 写最后一次核实粉丝数的日期
- 以 `_example` 开头的文件是虚构示例

## 报价数据
```json
{"platform": "x", "format": "thread", "usd": 2500, "date": "2026-11", "source": "community-anonymous"}
```
- `date` 精确到月就够了
- 不知道具体数字时，可以提交区间的中点，并在 PR 描述里说明
- **不要**写是哪个项目付的钱

## 提交 PR 之前
```bash
python -m kolkit validate
python -m unittest discover -s tests
```
