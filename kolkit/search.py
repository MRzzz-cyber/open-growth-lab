"""Keyword search over the KOL database."""
from .disclosure import disclosure_summary
from .pricing import estimate_price


def _haystack(k, tax):
    parts = [k.get("id", ""), k.get("display_name", ""), k.get("archetype") or ""]
    parts += k.get("tags", []) + k.get("keywords", []) + k.get("cashtags", []) + k.get("languages", [])
    for p, acct in k.get("platforms", {}).items():
        parts += [p, acct.get("handle", "")]
    for t in k.get("topics", {}):
        parts += [t, tax.label(t)]
    return " ".join(parts).lower()


def default_quote(k, cfg, platform=None, fmt=None):
    plats = [platform] if platform else list(k.get("platforms", {}))
    for p in plats:
        if p not in cfg["platforms"] or p not in k.get("platforms", {}):
            continue
        f = fmt if fmt in cfg["platforms"][p]["formats"] else next(iter(cfg["platforms"][p]["formats"]))
        try:
            return estimate_price(k, p, f, cfg)
        except ValueError:
            continue
    return None


def search(kols, query, tax, cfg, lang=None, platform=None, fmt=None, max_price=None,
           min_quality=None, exclude_undisclosed=False, top=20):
    terms = [t for t in (query or "").lower().split() if t]
    q_topics = tax.topics_for_query(query)
    out = []
    for k in kols:
        if lang and lang not in k.get("languages", []):
            continue
        if platform and platform not in k.get("platforms", {}):
            continue
        disc = disclosure_summary(k)
        if exclude_undisclosed and (disc["undisclosed_confirmed"] or disc["undisclosed_alleged"]):
            continue
        hay = _haystack(k, tax)
        term_hits = sum(1 for t in terms if t in hay)
        topic_hits = sum(k.get("topics", {}).get(t, 0) for t in q_topics)
        if terms and not term_hits and not topic_hits:
            continue
        q_scores = [v.get("score") for v in k.get("quality", {}).values() if v.get("score") is not None]
        quality = max(q_scores) if q_scores else None
        if min_quality is not None and (quality is None or quality < min_quality):
            continue
        quote = default_quote(k, cfg, platform, fmt)
        if max_price is not None and quote and quote["low"] > max_price:
            continue
        relevance = term_hits + 3 * topic_hits
        out.append({"id": k.get("id"), "name": k.get("display_name"), "relevance": round(relevance, 3),
                    "quality": quality, "archetype": k.get("archetype"), "languages": k.get("languages", []),
                    "quote": quote, "disclosure_flags": disc["flags"]})
    out.sort(key=lambda r: (r["relevance"], r["quality"] or 0), reverse=True)
    return out[:top]
