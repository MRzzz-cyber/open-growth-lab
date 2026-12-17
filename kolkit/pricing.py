"""Heuristic price estimation.

price ≈ followers/1000 × base_rate[platform][format]
        × niche_multiplier × engagement_multiplier × language_multiplier
        × (1 - bot_suspect_ratio)

then blended with community-reported deals when available. Every number in
config/pricing.json is a PLACEHOLDER to be calibrated with real (anonymised) deal data.
"""
import math
import statistics


def _clamp(x, lo, hi):
    return max(lo, min(hi, x))


def benchmarks_for(cfg, platform, followers=None):
    """Platform benchmarks, scaled to the account's size (big accounts naturally get lower rates)."""
    bench = dict(cfg["benchmarks"].get(platform, cfg["benchmarks"]["default"]))
    s = cfg.get("benchmark_size_scaling")
    if s and followers:
        factor = (followers / s["reference_followers"]) ** -s["elasticity"]
        factor = _clamp(factor, s["min_factor"], s["max_factor"])
        for k in ("engagement_rate", "view_rate"):
            bench[k] = bench[k] * factor
    return bench


def billed_followers(followers, cfg):
    """Sub-linear audience for pricing: market prices grow slower than follower counts."""
    s = cfg.get("follower_scaling")
    if not s or not followers or followers <= s["reference_followers"]:
        return followers
    ref = s["reference_followers"]
    return ref * (followers / ref) ** s["exponent"]


def niche_multiplier(topics, cfg):
    table = cfg.get("niche_multipliers", {})
    if not topics:
        return 1.0
    s = sum(topics.values())
    return round(sum(w * table.get(t, 1.0) for t, w in topics.items()) / s, 3)


def engagement_multiplier(er, bench_er, cfg):
    lo, hi = cfg.get("engagement_multiplier_range", [0.8, 1.3])
    if not er:
        return 1.0
    return round(_clamp(math.sqrt(er / bench_er), lo, hi), 3)


def language_multiplier(languages, cfg):
    table = cfg.get("language_multipliers", {})
    if not languages:
        return 1.0
    return max(table.get(lang, 1.0) for lang in languages)


def estimate_price(kol, platform, fmt, cfg):
    pcfg = cfg["platforms"].get(platform)
    if pcfg is None:
        raise ValueError(f"unknown platform: {platform}")
    if fmt not in pcfg["formats"]:
        raise ValueError(f"unknown format '{fmt}' for {platform}; options: {list(pcfg['formats'])}")
    acct = kol.get("platforms", {}).get(platform)
    if not acct or not acct.get("followers"):
        raise ValueError(f"KOL '{kol.get('id')}' has no follower count on {platform}")

    followers = acct["followers"]
    rate_lo, rate_hi = pcfg["formats"][fmt]
    metrics = kol.get("metrics", {}).get(platform, {})
    # Pricing keeps the unscaled benchmark: per-1k rates already grow linearly with followers, and the
    # engagement multiplier is what tempers that for big, low-engagement accounts. Size-scaled
    # benchmarks are for the quality score only.
    bench = cfg["benchmarks"].get(platform, cfg["benchmarks"]["default"])

    m_niche = niche_multiplier(kol.get("topics", {}), cfg)
    m_eng = engagement_multiplier(metrics.get("engagement_rate"), bench["engagement_rate"], cfg)
    m_lang = language_multiplier(kol.get("languages", []), cfg)
    m_auth = 1 - _clamp(metrics.get("bot_suspect_ratio", 0) or 0, 0, 0.9)
    mult = m_niche * m_eng * m_lang * m_auth

    # some archetypes (project insiders) have a floor set by role, not audience size
    floor = max(pcfg.get("min_price_usd", 0), cfg.get("archetype_min_price_usd", {}).get(kol.get("archetype"), 0))
    billed = billed_followers(followers, cfg)
    low = max(floor, billed / 1000 * rate_lo * mult)
    high = max(floor * 1.5, billed / 1000 * rate_hi * mult)

    reported = [
        d["usd"]
        for d in kol.get("reported_rates", [])
        if d.get("platform") == platform and d.get("format") == fmt and d.get("usd")
    ]
    if reported:
        ref = statistics.median(reported)
        w = min(0.8, 0.35 * len(reported))  # more data points -> trust reports more
        low = (1 - w) * low + w * ref * 0.85
        high = (1 - w) * high + w * ref * 1.15

    if metrics.get("engagement_rate") and len(reported) >= 2:
        confidence = "high"
    elif metrics.get("engagement_rate") or reported:
        confidence = "medium"
    else:
        confidence = "low"

    mid = (low + high) / 2
    out = {
        "kol": kol.get("id"),
        "platform": platform,
        "format": fmt,
        "currency": "USD",
        "low": round(low, -1),
        "mid": round(mid, -1),
        "high": round(high, -1),
        "confidence": confidence,
        "breakdown": {
            "followers": followers,
            "billed_followers": round(billed),
            "base_rate_per_1k": [rate_lo, rate_hi],
            "niche_multiplier": m_niche,
            "engagement_multiplier": m_eng,
            "language_multiplier": m_lang,
            "authenticity_multiplier": round(m_auth, 3),
            "reported_deals_used": len(reported),
        },
    }
    views = metrics.get("median_views")
    if views:
        out["effective_cpm_usd"] = round(mid / (views / 1000), 2)
    return out
