"""Generate shareable reference tables: KOL index (CSV) and rate card (Markdown)."""
import csv

from .collab import archetype_of, price_collab
from .disclosure import disclosure_summary
from .pricing import estimate_price

TIERS = [  # (label, representative follower count)
    ("Nano <10k", 5_000),
    ("Micro 10k–50k", 25_000),
    ("Mid 50k–200k", 100_000),
    ("Macro 200k–1M", 450_000),
    ("Mega >1M", 1_500_000),
]

INDEX_COLUMNS = [
    "id", "name", "platform", "handle", "followers", "languages", "regions", "archetype",
    "top_topics", "keywords", "quality", "red_flags", "main_format", "price_low_usd",
    "price_mid_usd", "price_high_usd", "price_confidence", "reported_deals",
    "default_collab", "default_collab_mid_usd",
    "undisclosed_paid_confirmed", "undisclosed_paid_alleged", "last_verified", "is_example",
]


def _main_format(platform, cfg):
    prefs = {"x": "thread", "youtube": "integration", "telegram": "post"}
    fmts = cfg["platforms"][platform]["formats"]
    return prefs.get(platform) if prefs.get(platform) in fmts else next(iter(fmts))


def kol_index_rows(kols, tax, cfg, ccfg):
    rows = []
    for k in kols:
        disc = disclosure_summary(k)
        arch = archetype_of(k, ccfg)
        default_collab = ccfg["archetypes"][arch]["default_pick"]
        topics = sorted(k.get("topics", {}).items(), key=lambda kv: -kv[1])[:3]
        for p, acct in k.get("platforms", {}).items():
            if p not in cfg["platforms"]:
                continue
            fmt = _main_format(p, cfg)
            try:
                q = estimate_price(k, p, fmt, cfg)
            except ValueError:
                q = None
            try:
                cq = price_collab(k, p, default_collab, ccfg, cfg)
            except ValueError:
                cq = None
            qual = k.get("quality", {}).get(p, {})
            rows.append({
                "id": k.get("id"),
                "name": k.get("display_name"),
                "platform": p,
                "handle": acct.get("handle", ""),
                "followers": acct.get("followers", ""),
                "languages": "/".join(k.get("languages", [])),
                "regions": "/".join(k.get("regions", [])),
                "archetype": ccfg["archetypes"][arch]["label"],
                "top_topics": "; ".join(f"{tax.label(t)} {w:.0%}" for t, w in topics),
                "keywords": ", ".join(k.get("keywords", [])[:8]),
                "quality": qual.get("score", ""),
                "red_flags": len(qual.get("flags", [])) + len(disc["flags"]),
                "main_format": fmt,
                "price_low_usd": q["low"] if q else "",
                "price_mid_usd": q["mid"] if q else "",
                "price_high_usd": q["high"] if q else "",
                "price_confidence": q["confidence"] if q else "",
                "reported_deals": q["breakdown"]["reported_deals_used"] if q else 0,
                "default_collab": default_collab,
                "default_collab_mid_usd": cq["mid"] if cq else "",
                "undisclosed_paid_confirmed": disc["undisclosed_confirmed"],
                "undisclosed_paid_alleged": disc["undisclosed_alleged"],
                "last_verified": k.get("last_verified", ""),
                "is_example": bool(k.get("is_example")),
            })
    rows.sort(key=lambda r: (r["platform"], -(r["followers"] or 0)))
    return rows


def write_index_csv(rows, path):
    # utf-8-sig so Excel opens Chinese text correctly
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=INDEX_COLUMNS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def _fmt_usd(x):
    return f"${x/1000:.1f}k" if x >= 1000 else f"${x:.0f}"


def rate_card_md(cfg, tax, ccfg):
    lines = [
        "# KOL 报价参考表（Rate Card）",
        "",
        "> 自动生成：`python -m kolkit export`。请勿手改，改 `config/pricing.json`。",
        f"> 版本 {cfg.get('version')} — {cfg.get('disclaimer')}",
        "",
        "**基准价**：赛道 / 互动 / 语言系数均取 1.0，即“中性”账号。实际报价 = 基准 × 下方系数。",
        "",
    ]
    header = "| 形式 | " + " | ".join(t for t, _ in TIERS) + " |"
    sep = "|---|" + "---|" * len(TIERS)
    for p, pc in cfg["platforms"].items():
        lines += [f"## {p}", "", header, sep]
        floor = pc.get("min_price_usd", 0)
        for fmt, (lo, hi) in pc["formats"].items():
            cells = []
            for _, n in TIERS:
                low = max(floor, n / 1000 * lo)
                high = max(floor * 1.5, n / 1000 * hi)
                cells.append(f"{_fmt_usd(low)}–{_fmt_usd(high)}")
            lines.append(f"| {fmt} | " + " | ".join(cells) + " |")
        lines.append("")
    icon = {"yes": "✅", "maybe": "🟡", "no": "⛔"}
    cids = list(ccfg["collab_types"])
    lines += [
        "## 合作方式 × KOL 类型",
        "",
        "✅ 推荐 · 🟡 视情况 · ⛔ 不推荐。**加粗**为该类型的默认首选。",
        "",
        "| KOL 类型 | " + " | ".join(f"{ccfg['collab_types'][c]['label']} `{c}`" for c in cids) + " |",
        "|---|" + "---|" * len(cids),
    ]
    for a, meta in ccfg["archetypes"].items():
        cells = []
        for c in cids:
            cell = icon[ccfg["recommendations"][a][c]]
            cells.append(f"**{cell}**" if c == meta["default_pick"] else cell)
        lines.append(f"| {meta['label']} | " + " | ".join(cells) + " |")
    lines += ["", "| 合作方式 | 周期 | 交付物 | 打包系数 | 说明 |", "|---|---|---|---|---|"]
    for c in cids:
        ct = ccfg["collab_types"][c]
        deliv = " + ".join(f"{d['count']}×{d['format']}" for d in ct["deliverables"])
        if ct.get("per_month"):
            deliv += f" / 月 × {ct.get('months', 1)} 月"
        extra = f"分成 {ct['rev_share_pct'][0]}–{ct['rev_share_pct'][1]}%" if ct.get("rev_share_pct") else ""
        lines.append(f"| {ct['label']} `{c}` | {ct['term']} | {deliv} | ×{ct.get('bundle_discount', 1.0)} | {extra} |")
    lines += [
        "",
        "合作报价 = Σ(单项交付价 × 数量) × 打包系数（× 月数），单项交付价随粉丝量和各项系数变化，不是固定档位。"
        f"`primary` 表示该类型的主力形式（研究型/开发者/教程为 thread，其他为 post）。"
        f"工具开发者额外 ×{ccfg.get('tool_builder_multiplier', 1.0)}。",
        "",
    ]
    lines += ["## 赛道系数", "", "| 赛道 | 系数 |", "|---|---|"]
    for t, m in sorted(cfg.get("niche_multipliers", {}).items(), key=lambda kv: -kv[1]):
        lines.append(f"| {tax.label(t)} (`{t}`) | ×{m} |")
    lines += ["", "## 语言系数", "", "| 语言 | 系数 |", "|---|---|"]
    for l, m in sorted(cfg.get("language_multipliers", {}).items(), key=lambda kv: -kv[1]):
        lines.append(f"| {l} | ×{m} |")
    lo, hi = cfg.get("engagement_multiplier_range", [0.5, 1.8])
    lines += [
        "",
        "## 其他系数",
        "",
        f"- **互动系数** = √(互动率 / 平台基准互动率)，限制在 ×{lo} – ×{hi}",
        "- **真实度系数** = 1 − 疑似机器人粉丝比例",
        "- **社区成交价**：有上报数据时按条数加权混合（最多 80%）",
        "- **未披露收款**：不影响报价，但在匹配排序里降权，并在索引表中标出",
        "",
    ]
    return "\n".join(lines)
