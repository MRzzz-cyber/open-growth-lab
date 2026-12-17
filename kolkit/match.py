"""Match a campaign brief against the KOL database."""
import math

from .disclosure import disclosure_summary, trust_multiplier
from .pricing import estimate_price

DEFAULT_WEIGHTS = {"topic": 0.45, "quality": 0.20, "language": 0.12, "region": 0.08, "budget": 0.15}


def cosine(a, b):
    keys = set(a) | set(b)
    dot = sum(a.get(k, 0) * b.get(k, 0) for k in keys)
    na = math.sqrt(sum(v * v for v in a.values()))
    nb = math.sqrt(sum(v * v for v in b.values()))
    return dot / (na * nb) if na and nb else 0.0


def _overlap(wanted, have):
    if not wanted:
        return 1.0
    return 1.0 if set(wanted) & set(have or []) else 0.0


def match(brief, kols, cfg, top=10, ctx=None):
    """Rank KOLs. If ctx={"collab": ..., "funnel": ...} is given, each row also gets a verdict."""
    if ctx:
        from .report import analyze  # local import avoids a circular import
    weights = {**DEFAULT_WEIGHTS, **brief.get("weights", {})}
    want_platforms = brief.get("platforms") or list(cfg["platforms"])
    fmt_pref = brief.get("formats", {})
    budget = brief.get("budget_per_kol_usd")
    min_topic = brief.get("min_topic_similarity", 0.15)
    exclude_archetypes = set(brief.get("exclude_archetypes", []))

    results = []
    for k in kols:
        if k.get("archetype") in exclude_archetypes:
            continue
        disc = disclosure_summary(k)
        if brief.get("exclude_undisclosed_paid") and (
            disc["undisclosed_confirmed"] or disc["undisclosed_alleged"]
        ):
            continue
        platforms = [p for p in want_platforms if p in k.get("platforms", {})]
        if not platforms:
            continue
        topic = cosine(brief.get("topics", {}), k.get("topics", {}))
        if topic < min_topic:
            continue
        lang = _overlap(brief.get("languages"), k.get("languages"))
        region = _overlap(brief.get("regions"), k.get("regions"))

        q_scores = [k.get("quality", {}).get(p, {}).get("score") for p in platforms]
        q_scores = [s for s in q_scores if s is not None]
        quality = ((max(q_scores) / 100) if q_scores else 0.5) * trust_multiplier(k)

        quotes = []
        for p in platforms:
            fmt = fmt_pref.get(p) or next(iter(cfg["platforms"][p]["formats"]))
            try:
                quotes.append(estimate_price(k, p, fmt, cfg))
            except ValueError:
                pass
        best_quote = min(quotes, key=lambda q: q["mid"]) if quotes else None

        if budget and best_quote:
            mid = best_quote["mid"]
            budget_fit = 1.0 if mid <= budget else max(0.0, 1 - (mid - budget) / budget)
        else:
            budget_fit = 0.5
        if brief.get("hard_budget") and budget and best_quote and best_quote["low"] > budget:
            continue

        score = (
            weights["topic"] * topic
            + weights["quality"] * quality
            + weights["language"] * lang
            + weights["region"] * region
            + weights["budget"] * budget_fit
        )
        row = {
                "id": k.get("id"),
                "name": k.get("display_name"),
                "score": round(score * 100, 1),
                "topic_similarity": round(topic, 3),
                "quality": round(quality * 100, 1),
                "language_fit": lang,
                "region_fit": region,
                "budget_fit": round(budget_fit, 2),
                "archetype": k.get("archetype"),
                "disclosure_flags": disc["flags"],
                "quote": best_quote,
        }
        if ctx:
            rep = analyze(k, brief, cfg, ctx["collab"], ctx["funnel"], ctx.get("weight"))
            row.update(verdict=rep["verdict"], top_pick=rep.get("top_pick"),
                       top_pick_quote=rep.get("quote"), reasons=rep.get("reasons", []),
                       weight=rep.get("weight"))
        results.append(row)
    results.sort(key=lambda r: r["score"], reverse=True)
    return results[:top]
