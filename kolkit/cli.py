import argparse
import json
import sys
from pathlib import Path

from .classify import ARCHETYPES, profile_posts
from .collab import price_collab
from .disclosure import validate_onchain
from .export import build_web, kol_index_rows, rate_card_md, write_index_csv
from .io import (CONFIG_DIR, ROOT, load_collab, load_funnel, load_json, load_jsonl, load_kols,
                 load_pricing, load_weight, save_json)
from .match import match
from .pricing import estimate_price
from .quality import engagement_metrics, quality_score
from .report import analyze, render_md
from .search import search
from .taxonomy import Taxonomy

REQUIRED_FIELDS = ["id", "display_name", "platforms", "languages"]


def _print(obj):
    print(json.dumps(obj, ensure_ascii=False, indent=2))


def cmd_profile(a):
    tax = Taxonomy.load(a.taxonomy)
    cfg = load_pricing(a.pricing)
    posts = load_jsonl(a.posts)
    kol = load_json(a.kol) if a.kol else None
    followers = a.followers or (kol or {}).get("platforms", {}).get(a.platform, {}).get("followers")
    prof = profile_posts(posts, tax, followers)
    out = {"profile": prof}
    if followers:
        metrics = engagement_metrics(posts, followers)
        if kol:
            bot = kol.get("metrics", {}).get(a.platform, {}).get("bot_suspect_ratio")
            if bot is not None:
                metrics["bot_suspect_ratio"] = bot
        bench = cfg["benchmarks"].get(a.platform, cfg["benchmarks"]["default"])
        score, flags = quality_score(metrics, bench)
        out["metrics"] = metrics
        out["quality"] = {"score": score, "flags": flags}
    _print(out)
    if kol and a.write:
        kol["topics"] = prof["topics"]
        kol["archetype"] = prof["archetype"]
        kol["tool_builder"] = prof["tool_builder"]
        kol["keywords"] = prof["keywords"]
        kol["cashtags"] = prof["cashtags"]
        kol.setdefault("style", {})[a.platform] = prof["style"]
        if "metrics" in out:
            kol.setdefault("metrics", {})[a.platform] = out["metrics"]
            kol.setdefault("quality", {})[a.platform] = out["quality"]
        save_json(a.kol, kol)
        print(f"\n[ok] written to {a.kol}", file=sys.stderr)


def cmd_price(a):
    cfg = load_pricing(a.pricing)
    kol = load_json(a.kol)
    if a.collab:
        _print(price_collab(kol, a.platform, a.collab, load_collab(a.collab_cfg), cfg))
    else:
        _print(estimate_price(kol, a.platform, a.format, cfg))


def cmd_analyze(a):
    cfg, ccfg, funnel = load_pricing(a.pricing), load_collab(a.collab_cfg), load_funnel(a.funnel)
    brief = load_json(a.brief) if a.brief else {}
    report = analyze(load_json(a.kol), brief, cfg, ccfg, funnel, load_weight(a.weight))
    if a.json:
        _print(report)
        return
    md = render_md(report, brief)
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(md, encoding="utf-8", newline="\n")
        print(f"[ok] report written to {a.out}", file=sys.stderr)
    else:
        print(md)


def cmd_match(a):
    cfg = load_pricing(a.pricing)
    ctx = {"collab": load_collab(a.collab_cfg), "funnel": load_funnel(a.funnel), "weight": load_weight(a.weight)}
    res = match(load_json(a.brief), load_kols(a.kols), cfg, top=a.top, ctx=ctx)
    if a.json:
        _print(res)
        return
    if not res:
        print("no KOL matched — try lowering min_topic_similarity or widening languages/regions")
        return
    print(f"{'#':>2}  {'score':>5}  {'topic':>5}  {'qual':>5}  {'verdict':>14}  {'top pick (USD)':>26}  id / archetype")
    for i, r in enumerate(res, 1):
        q = r.get("top_pick_quote")
        qs = f"{q['collab']} {q['low']:.0f}-{q['high']:.0f} {q['platform']}" if q else "-"
        print(
            f"{i:>2}  {r['score']:>5}  {r['topic_similarity']:>5}  {r['quality']:>5}  "
            f"{r.get('verdict') or '-':>14}  {qs:>26}  "
            f"{r['id']} / {r['archetype'] or '-'}"
        )
        for fl in r.get("reasons", []):
            print(f"      ! {fl}")


def cmd_search(a):
    tax = Taxonomy.load(a.taxonomy)
    cfg = load_pricing(a.pricing)
    res = search(load_kols(a.kols), a.query, tax, cfg, lang=a.lang, platform=a.platform,
                 fmt=a.format, max_price=a.max_price, min_quality=a.min_quality,
                 exclude_undisclosed=a.exclude_undisclosed, top=a.top)
    if a.json:
        _print(res)
        return
    if not res:
        print("no result")
        return
    print(f"{'#':>2}  {'rel':>5}  {'qual':>5}  {'quote (USD)':>22}  id / archetype / lang")
    for i, r in enumerate(res, 1):
        q = r["quote"]
        qs = f"{q['low']:.0f}-{q['high']:.0f} {q['platform']}:{q['format']}" if q else "n/a"
        qual = r["quality"] if r["quality"] is not None else "-"
        print(f"{i:>2}  {r['relevance']:>5}  {qual:>5}  {qs:>22}  "
              f"{r['id']} / {r['archetype'] or '-'} / {'/'.join(r['languages'])}")
        for fl in r["disclosure_flags"]:
            print(f"      ! {fl}")


def cmd_export(a):
    tax = Taxonomy.load(a.taxonomy)
    cfg = load_pricing(a.pricing)
    ccfg = load_collab(a.collab_cfg)
    out = ROOT / "docs"
    out.mkdir(exist_ok=True)
    rows = kol_index_rows(load_kols(a.kols), tax, cfg, ccfg, load_weight(a.weight))
    write_index_csv(rows, out / "kol_index.csv")
    with open(out / "RATE_CARD.md", "w", encoding="utf-8", newline="\n") as f:
        f.write(rate_card_md(cfg, tax, ccfg))
    print(f"[ok] docs/kol_index.csv ({len(rows)} rows), docs/RATE_CARD.md")


def cmd_build_web(a):
    cfg, ccfg, wcfg = load_pricing(a.pricing), load_collab(a.collab_cfg), load_weight(a.weight)
    out = build_web(load_kols(a.kols), cfg, ccfg, wcfg, a.out,
                    tax=Taxonomy.load(a.taxonomy), funnel=load_funnel(a.funnel))
    print(f"[ok] static site written to {out}  (preview: python -m http.server -d {a.out} 8000)")


def cmd_validate(a):
    tax = Taxonomy.load(a.taxonomy)
    errors = 0
    ids = set()
    for k in load_kols(a.kols):
        path = k.get("_path")
        for f in REQUIRED_FIELDS:
            if f not in k:
                print(f"[x] {path}: missing '{f}'")
                errors += 1
        if k.get("id") in ids:
            print(f"[x] {path}: duplicate id {k.get('id')}")
            errors += 1
        ids.add(k.get("id"))
        if k.get("archetype") and k["archetype"] not in ARCHETYPES:
            print(f"[x] {path}: unknown archetype '{k['archetype']}' (one of {ARCHETYPES})")
            errors += 1
        for t in k.get("topics", {}):
            if t not in tax.topics:
                print(f"[x] {path}: unknown topic '{t}' (see config/taxonomy.json)")
                errors += 1
        for d in k.get("reported_rates", []):
            if not d.get("date") or not d.get("source"):
                print(f"[x] {path}: reported_rates entries need 'date' and 'source'")
                errors += 1
        for e in validate_onchain(k):
            print(f"[x] {path}: {e}")
            errors += 1
    print("OK" if not errors else f"{errors} error(s)")
    return 1 if errors else 0


def main(argv=None):
    p = argparse.ArgumentParser(prog="kolkit", description="Open KOL profiling / matching / pricing")
    p.add_argument("--taxonomy", default=str(CONFIG_DIR / "taxonomy.json"))
    p.add_argument("--pricing", default=str(CONFIG_DIR / "pricing.json"))
    p.add_argument("--collab-cfg", default=str(CONFIG_DIR / "collab_types.json"))
    p.add_argument("--funnel", default=str(CONFIG_DIR / "funnel.json"))
    p.add_argument("--weight", default=str(CONFIG_DIR / "weight.json"))
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("profile", help="build topic/style/quality profile from posts.jsonl")
    s.add_argument("--posts", required=True)
    s.add_argument("--kol", help="KOL json file (to read followers / write results)")
    s.add_argument("--platform", default="x")
    s.add_argument("--followers", type=int)
    s.add_argument("--write", action="store_true", help="write results back into --kol file")
    s.set_defaults(func=cmd_profile)

    s = sub.add_parser("price", help="estimate price for a deliverable (--format) or a whole collab (--collab)")
    s.add_argument("--kol", required=True)
    s.add_argument("--platform", default="x")
    s.add_argument("--format", default="post")
    s.add_argument("--collab", choices=["oneshot", "launch", "activity", "ambassador", "affiliate"])
    s.set_defaults(func=cmd_price)

    s = sub.add_parser("analyze", help="one-page decision report: verdict, top-pick collab, price, ROI, terms")
    s.add_argument("--kol", required=True)
    s.add_argument("--brief", help="campaign brief json (budget, product LTV, floors, preferences)")
    s.add_argument("--out", help="write markdown report to this file")
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_analyze)

    s = sub.add_parser("match", help="rank KOLs for a campaign brief")
    s.add_argument("--brief", required=True)
    s.add_argument("--kols", default=None, help="directory of KOL json files (default data/kols)")
    s.add_argument("--top", type=int, default=10)
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_match)

    s = sub.add_parser("search", help="keyword search, e.g. search \"defi 中文\" --max-price 2000")
    s.add_argument("query", nargs="?", default="")
    s.add_argument("--kols", default=None)
    s.add_argument("--lang")
    s.add_argument("--platform")
    s.add_argument("--format")
    s.add_argument("--max-price", type=float)
    s.add_argument("--min-quality", type=float)
    s.add_argument("--exclude-undisclosed", action="store_true",
                   help="drop KOLs with undisclosed paid-promotion records")
    s.add_argument("--top", type=int, default=20)
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_search)

    s = sub.add_parser("export", help="regenerate docs/kol_index.csv and docs/RATE_CARD.md")
    s.add_argument("--kols", default=None)
    s.set_defaults(func=cmd_export)

    s = sub.add_parser("build-web", help="build the static web app (GitHub Pages) into --out")
    s.add_argument("--kols", default=None)
    s.add_argument("--out", default="_site")
    s.set_defaults(func=cmd_build_web)

    s = sub.add_parser("validate", help="lint KOL data files")
    s.add_argument("--kols", default=None)
    s.set_defaults(func=cmd_validate)

    a = p.parse_args(argv)
    return a.func(a) or 0
