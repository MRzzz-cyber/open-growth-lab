"""Paid-promotion disclosure signals, including on-chain payment records.

Inspired by public on-chain investigations (e.g. bubble-map style clustering
showing many KOL wallets repeatedly funded by one source). Records must cite a
public source; see ETHICS.md.
"""

STATUSES = {"self_disclosed", "alleged", "confirmed"}


def paid_records(kol):
    return kol.get("onchain", {}).get("paid_promotion_records", [])


def disclosure_summary(kol):
    recs = paid_records(kol)
    undisclosed = [r for r in recs if not r.get("disclosed")]
    confirmed = [r for r in undisclosed if r.get("status") == "confirmed"]
    alleged = [r for r in undisclosed if r.get("status") == "alleged"]
    payers = {r.get("payer_label") or r.get("payer_address") for r in recs}
    payers.discard(None)
    flags = []
    if confirmed:
        flags.append(f"{len(confirmed)} 条已证实的未披露链上收款")
    if alleged:
        flags.append(f"{len(alleged)} 条公开调查指称的未披露收款（待证实）")
    return {
        "records": len(recs),
        "undisclosed_confirmed": len(confirmed),
        "undisclosed_alleged": len(alleged),
        "distinct_payers": len(payers),
        "flags": flags,
    }


def trust_multiplier(kol):
    """Down-weight KOLs with undisclosed paid promotions in matching."""
    s = disclosure_summary(kol)
    m = 1.0 - 0.25 * min(s["undisclosed_confirmed"], 2) - 0.05 * min(s["undisclosed_alleged"], 3)
    return max(0.3, m)


def validate_onchain(kol):
    errors = []
    oc = kol.get("onchain", {})
    for w in oc.get("public_wallets", []):
        if not w.get("address") or not w.get("chain"):
            errors.append("public_wallets entries need 'chain' and 'address'")
        if not w.get("attribution_source"):
            errors.append(f"wallet {w.get('address')}: 'attribution_source' (public link) is required")
    for r in oc.get("paid_promotion_records", []):
        if r.get("status") not in STATUSES:
            errors.append(f"paid_promotion_records.status must be one of {sorted(STATUSES)}")
        if not r.get("source_url"):
            errors.append("paid_promotion_records entries need a public 'source_url'")
        if "disclosed" not in r:
            errors.append("paid_promotion_records entries need 'disclosed' (true/false)")
    return errors
