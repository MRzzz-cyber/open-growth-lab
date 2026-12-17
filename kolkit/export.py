"""Generate shareable reference tables (KOL index CSV, rate card Markdown) and the web bundle."""
import csv
import json
import os
import shutil
from pathlib import Path

from .collab import archetype_of, price_collab
from .disclosure import disclosure_summary
from .io import CONFIG_DIR, ROOT
from .pricing import billed_followers, estimate_price
from .weight import kol_weight

TIERS = [  # (label, representative follower count)
    ("Nano <10k", 5_000),
    ("Micro 10k–50k", 25_000),
    ("Mid 50k–200k", 100_000),
    ("Macro 200k–1M", 450_000),
    ("Mega >1M", 1_500_000),
]

INDEX_COLUMNS = [
    "id", "name", "platform", "handle", "followers", "weight_score", "weight_grade",
    "languages", "regions", "archetype",
    "top_topics", "keywords", "quality", "red_flags", "main_format", "price_low_usd",
    "price_mid_usd", "price_high_usd", "price_confidence", "reported_deals",
    "default_collab", "default_collab_mid_usd",
    "undisclosed_paid_confirmed", "undisclosed_paid_alleged", "last_verified", "is_example",
]


def _main_format(platform, cfg):
    prefs = {"x": "thread", "youtube": "integration", "telegram": "post"}
    fmts = cfg["platforms"][platform]["formats"]
    return prefs.get(platform) if prefs.get(platform) in fmts else next(iter(fmts))


def kol_index_rows(kols, tax, cfg, ccfg, wcfg):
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
            wt = kol_weight(k, p, wcfg, cfg)
            rows.append({
                "id": k.get("id"),
                "name": k.get("display_name"),
                "platform": p,
                "handle": acct.get("handle", ""),
                "followers": acct.get("followers", ""),
                "weight_score": wt["score"],
                "weight_grade": wt["grade"],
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
    rows.sort(key=lambda r: (r["platform"], -r["weight_score"]))
    return rows


WEB_CONFIGS = ["taxonomy.json", "pricing.json", "collab_types.json", "funnel.json", "weight.json", "web.json"]


def _parity_fixture(kols, tax, cfg, ccfg, funnel, wcfg):
    """Reference outputs from Python for web/parity.test.mjs."""
    from .classify import profile_posts
    from .io import load_json, load_jsonl
    from .quality import engagement_metrics, quality_score
    from .report import analyze

    posts = load_jsonl(ROOT / "examples/posts/example-defi-researcher.jsonl")
    metrics = engagement_metrics(posts, 85000)
    from .pricing import benchmarks_for
    score, flags = quality_score(metrics, benchmarks_for(cfg, "x", 85000))
    brief = load_json(ROOT / "examples/briefs/l2-mainnet-launch.json")
    reports = {}
    for k in kols:
        r = analyze(k, brief, cfg, ccfg, funnel, wcfg)
        reports[k["id"]] = {
            "platform": r.get("platform"), "verdict": r["verdict"], "top_pick": r.get("top_pick"),
            "quote_mid": (r.get("quote") or {}).get("mid"), "target_price_usd": r.get("target_price_usd"),
            "roi": (r.get("roi") or {}).get("roi"), "weight": r.get("weight"),
        }
    return {
        "posts_file": "examples/posts/example-defi-researcher.jsonl",
        "followers": 85000,
        "profile": profile_posts(posts, tax, 85000),
        "metrics": metrics,
        "quality": {"score": score, "flags": flags},
        "brief": brief,
        "reports": reports,
    }


def build_web(kols, cfg, ccfg, wcfg, out_dir, tax=None, funnel=None):
    """Static site bundle: web/ + config/*.json + data/kols.json (with precomputed values
    that the JS parity test compares against)."""
    out = Path(out_dir)
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(ROOT / "web", out, ignore=shutil.ignore_patterns("*.test.mjs"))
    (out / "config").mkdir()
    for name in WEB_CONFIGS:
        shutil.copy(CONFIG_DIR / name, out / "config" / name)
    endpoint = os.environ.get("OGL_FETCH_ENDPOINT", "").strip().rstrip("/")
    if endpoint:  # set by the Pages workflow from a repository variable
        web_cfg = json.loads((out / "config" / "web.json").read_text(encoding="utf-8"))
        web_cfg["fetch_endpoint"] = endpoint
        (out / "config" / "web.json").write_text(json.dumps(web_cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    bundle = []
    for k in kols:
        k = {key: v for key, v in k.items() if not key.startswith("_")}
        computed = {}
        arch = archetype_of(k, ccfg)
        for p in k.get("platforms", {}):
            if p not in cfg["platforms"]:
                continue
            fmts = list(cfg["platforms"][p]["formats"])
            computed[p] = {
                "weight": kol_weight(k, p, wcfg, cfg),
                "first_format_quote": estimate_price(k, p, fmts[0], cfg),
                "default_collab_quote": price_collab(k, p, ccfg["archetypes"][arch]["default_pick"], ccfg, cfg),
            }
        k["_computed"] = computed
        bundle.append(k)
    (out / "data").mkdir()
    with open(out / "data" / "kols.json", "w", encoding="utf-8", newline="\n") as f:
        json.dump(bundle, f, ensure_ascii=False, indent=1)
    if tax is not None and funnel is not None:
        clean = [{key: v for key, v in k.items() if not key.startswith("_")} for k in kols]
        with open(out / "data" / "parity.json", "w", encoding="utf-8", newline="\n") as f:
            json.dump(_parity_fixture(clean, tax, cfg, ccfg, funnel, wcfg), f, ensure_ascii=False, indent=1)
    (out / ".nojekyll").write_text("")
    _version_assets(out)
    return out


def _version_assets(out):
    """Cache-bust: add ?v=<content hash> to the page's CSS/JS and to relative ES module imports,
    so browsers never run a stale mix of old and new files after a deploy."""
    import hashlib
    import re

    h = hashlib.sha256()
    for p in sorted(out.rglob("*")):
        if p.is_file() and p.suffix in (".js", ".css", ".json", ".html"):
            h.update(p.relative_to(out).as_posix().encode())
            h.update(p.read_bytes())
    v = h.hexdigest()[:10]
    index = out / "index.html"
    html = index.read_text(encoding="utf-8")
    html = html.replace('href="style.css"', f'href="style.css?v={v}"').replace('src="app.js"', f'src="app.js?v={v}"')
    index.write_text(html, encoding="utf-8", newline="\n")
    for js in out.glob("*.js"):
        src = js.read_text(encoding="utf-8")
        src = re.sub(r'(from\s+|import\()(["\'])\./([\w-]+\.js)\2', lambda m: f'{m.group(1)}{m.group(2)}./{m.group(3)}?v={v}{m.group(2)}', src)
        js.write_text(src, encoding="utf-8", newline="\n")
    (out / "version.txt").write_text(v + "\n")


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
                b = billed_followers(n, cfg)
                low = max(floor, b / 1000 * lo)
                high = max(floor * 1.5, b / 1000 * hi)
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
    role_floors = ccfg.get("role_floors", {})
    if role_floors:
        cids_rf = list(ccfg["collab_types"])
        lines += [
            "## 身份报价下限",
            "",
            "简介写明在某个 @项目 担任 DevRel、创始人、核心成员等职位的账号（15 万粉以下）归为“项目方成员”，"
            "价值来自身份和生态资源而不是曝光，所以报价有按身份设定的下限，与粉丝数无关。下限为判断值，待成交价校准。",
            "",
            "| 类型 | 单项下限 | " + " | ".join(ccfg["collab_types"][c]["label"] for c in cids_rf) + " |",
            "|---|---|" + "---|" * len(cids_rf),
        ]
        for arch, floors in role_floors.items():
            cells = []
            for c in cids_rf:
                f = floors.get(c)
                per = " / 月" if f and ccfg["collab_types"][c].get("per_month") else ""
                cells.append(f"{_fmt_usd(f[0])}–{_fmt_usd(f[1])}{per}" if f else "—")
            unit = cfg.get("archetype_min_price_usd", {}).get(arch)
            lines.append(f"| {ccfg['archetypes'][arch]['label']} | {_fmt_usd(unit) if unit else '—'} | " + " | ".join(cells) + " |")
        lines.append("")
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
