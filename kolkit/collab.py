"""Price a whole collaboration (oneshot / launch / activity / ambassador / affiliate).

Unlike fixed per-tier price tables, every collab price is built bottom-up from the
follower-scaled per-deliverable model in pricing.py, so a 20k and a 140k account
of the same archetype get different numbers.
"""
from .pricing import estimate_price

CONF_ORDER = ["low", "medium", "high"]


def archetype_of(kol, ccfg):
    a = kol.get("archetype") or "generalist"
    return a if a in ccfg["archetypes"] else "generalist"


def resolve_format(platform, fmt, archetype, ccfg, pcfg):
    formats = pcfg["platforms"][platform]["formats"]
    aliases = ccfg.get("format_aliases", {}).get(platform, {})
    name = ccfg["archetypes"][archetype]["primary_format"] if fmt == "primary" else fmt
    if name not in formats:
        name = aliases.get(name, name)
    if name not in formats and fmt == "primary":
        name = aliases.get("primary", name)
    return name if name in formats else next(iter(formats))


def price_collab(kol, platform, collab_id, ccfg, pcfg):
    c = ccfg["collab_types"][collab_id]
    arch = archetype_of(kol, ccfg)
    rec = ccfg["recommendations"][arch].get(collab_id, "maybe")
    low = mid = high = 0.0
    items, confs = [], []
    for d in c["deliverables"]:
        f = resolve_format(platform, d["format"], arch, ccfg, pcfg)
        q = estimate_price(kol, platform, f, pcfg)
        n = d["count"]
        low, mid, high = low + q["low"] * n, mid + q["mid"] * n, high + q["high"] * n
        items.append({"format": f, "count": n, "unit_mid": q["mid"]})
        confs.append(q["confidence"])

    months = c.get("months", 1) if c.get("per_month") else 1
    mult = c.get("bundle_discount", 1.0) * months
    if kol.get("tool_builder"):
        mult *= ccfg.get("tool_builder_multiplier", 1.0)
    low, mid, high = low * mult, mid * mult, high * mult
    # role-based floors (e.g. an insider's monthly ambassador fee), per month for monthly collabs
    rf = ccfg.get("role_floors", {}).get(arch, {}).get(collab_id)
    if rf:
        f0, f1 = rf[0] * months, rf[1] * months
        low, high, mid = max(low, f0), max(high, f1), max(mid, (f0 + f1) / 2)

    return {
        "collab": collab_id,
        "label": c["label"],
        "recommended": rec,
        "note": ccfg.get("recommendation_notes", {}).get(f"{arch}/{collab_id}", ""),
        "platform": platform,
        "term": c["term"],
        "deliverables": items,
        "months": months,
        "low": round(low, -1),
        "mid": round(mid, -1),
        "high": round(high, -1),
        "per_month_mid": round(mid / months, -1) if months > 1 else None,
        "rev_share_pct": c.get("rev_share_pct"),
        "touch_points": c.get("touch_points", 1) * months,
        "confidence": min(confs, key=CONF_ORDER.index) if confs else "low",
        "tool_builder_boost": bool(kol.get("tool_builder")),
        "contract_terms": c.get("contract_terms", []),
        "playbook": c.get("playbook"),
    }


def collab_matrix(kol, platform, ccfg, pcfg):
    return [price_collab(kol, platform, cid, ccfg, pcfg) for cid in ccfg["collab_types"]]
