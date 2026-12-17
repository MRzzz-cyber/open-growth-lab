"""KOL Weight Score: a single 0-100 number with an explainable 5-dimension breakdown.

Kept deliberately simple and mirrored 1:1 in web/kolkit.js (parity-tested in CI).
"""
import math

from .disclosure import trust_multiplier
from .pricing import niche_multiplier


def _clamp(x, lo, hi):
    return max(lo, min(hi, x))


def _cosine(a, b):
    keys = set(a) | set(b)
    dot = sum(a.get(k, 0) * b.get(k, 0) for k in keys)
    na = math.sqrt(sum(v * v for v in a.values()))
    nb = math.sqrt(sum(v * v for v in b.values()))
    return dot / (na * nb) if na and nb else 0.0


def grade_of(score, wcfg):
    for g in wcfg["grades"]:
        if score >= g["min"]:
            return g["grade"]
    return wcfg["grades"][-1]["grade"]


def kol_weight(kol, platform, wcfg, pcfg, brief=None):
    acct = kol["platforms"][platform]
    followers = acct.get("followers") or 0
    m = kol.get("metrics", {}).get(platform, {})
    view_rate = m.get("view_rate") or wcfg["default_view_rate"]
    reach = followers * view_rate

    dims = {}
    lo, hi = wcfg["reach_log_range"]
    dims["reach"] = _clamp(
        (math.log10(max(reach, 1)) - math.log10(lo)) / (math.log10(hi) - math.log10(lo)), 0, 1
    ) * 100

    dims["engagement"] = kol.get("quality", {}).get(platform, {}).get("score")

    topics = kol.get("topics") or {}
    if topics:
        total = sum(topics.values())
        shares = sorted((v / total for v in topics.values()), reverse=True)
        concentration = sum(shares[:2])
        nlo, nhi = wcfg["niche_norm_range"]
        niche = _clamp((niche_multiplier(topics, pcfg) - nlo) / (nhi - nlo), 0, 1)
        dims["authority"] = 100 * (0.6 * concentration + 0.4 * niche)
    else:
        # posts were read (style present) but no crypto topic matched: that is a real 0, not missing data
        dims["authority"] = 0.0 if kol.get("style") else None
    if kol.get("archetype") == "insider":
        # a stated role at a project is domain authority that topic counts cannot see
        dims["authority"] = min(100.0, (dims["authority"] if dims["authority"] is not None else 50.0) + 25)

    bot = _clamp(m.get("bot_suspect_ratio") or 0, 0, 1)
    sr = m.get("sponsored_ratio") or 0
    dims["trust"] = 100 * (1 - bot) * trust_multiplier(kol) * (1 - 0.5 * _clamp((sr - 0.3) / 0.5, 0, 1))

    if brief and brief.get("topics"):
        cos = _cosine(brief["topics"], topics)
        langs = brief.get("languages") or []
        lang = 1.0 if not langs or set(langs) & set(kol.get("languages") or []) else 0.0
        dims["fit"] = 100 * (0.8 * cos + 0.2 * lang)
    else:
        dims["fit"] = None

    w = wcfg["weights"]
    avail = {k: v for k, v in dims.items() if v is not None}
    wsum = sum(w[k] for k in avail)
    score = sum(w[k] * v for k, v in avail.items()) / wsum if wsum else 0.0
    return {
        "score": round(score, 1),
        "grade": grade_of(score, wcfg),
        "dims": {k: (round(v, 1) if v is not None else None) for k, v in dims.items()},
        "coverage": round(wsum / sum(w.values()), 2),
        "effective_reach": round(reach),
        "view_rate_source": "measured" if m.get("view_rate") else "default",
    }
