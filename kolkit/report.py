"""One-page KOL decision report: verdict, top-pick collab, price, ROI, contract terms.

Verdicts:
  go             — fits the brief, priced within budget, ROI estimate ≥ 0
  negotiate      — fits, but over budget or ROI < 0 at the modelled price → counter-offer
  affiliate_only — weak/uncertain signals → no cash upfront, performance-only
  skip           — excluded, below floors, audience mismatch, or confirmed undisclosed paid posts
"""
from .collab import archetype_of, collab_matrix
from .disclosure import disclosure_summary
from .match import cosine
from .weight import kol_weight

VERDICT_LABELS = {
    "go": "✅ 合作",
    "negotiate": "🟡 可以谈，需压价",
    "affiliate_only": "🟠 只给返佣，不给现金",
    "skip": "⛔ 跳过",
}
WEIGHT_LABELS = {"reach": "影响力", "engagement": "互动质量", "authority": "垂直度",
                 "trust": "可信度", "fit": "匹配度"}


def pick_platform(kol, brief, pcfg):
    for p in brief.get("platforms") or []:
        if p in kol.get("platforms", {}) and p in pcfg["platforms"]:
            return p
    for p in kol.get("platforms", {}):
        if p in pcfg["platforms"]:
            return p
    return None


def estimate_roi(kol, platform, quote, brief, funnel, ccfg):
    arch = archetype_of(kol, ccfg)
    followers = kol["platforms"][platform]["followers"]
    metrics = kol.get("metrics", {}).get(platform, {})
    view_rate = metrics.get("view_rate") or funnel["default_view_rate"]
    decay = funnel.get("repeat_touch_decay", 0.7)
    reach_factor = sum(decay ** i for i in range(max(1, quote["touch_points"])))
    click_rate = funnel["click_rate"].get(arch, 0.004)
    product = brief.get("product", {})
    act_rate = product.get("activation_rate", funnel["default_activation_rate"])
    ltv = product.get("ltv_usd", funnel["default_ltv_usd"])

    impressions = followers * view_rate * reach_factor
    clicks = impressions * click_rate
    activations = clicks * act_rate
    value = activations * ltv
    cost = quote["mid"]
    if quote.get("rev_share_pct"):
        lo, hi = quote["rev_share_pct"]
        cost += value * (lo + hi) / 2 / 100
    return {
        "impressions": round(impressions),
        "clicks": round(clicks),
        "activations": round(activations, 1),
        "value_usd": round(value),
        "cost_usd": round(cost),
        "roi": round((value - cost) / cost, 2) if cost else None,
        "cpa_usd": round(cost / activations, 2) if activations else None,
        "break_even_price_usd": round(value, -1),
        "assumptions": {
            "view_rate": view_rate,
            "view_rate_source": "measured" if metrics.get("view_rate") else "default",
            "click_rate": click_rate,
            "activation_rate": act_rate,
            "ltv_usd": ltv,
            "touch_points": quote["touch_points"],
            "repeat_touch_decay": decay,
        },
    }


def _top_pick(arch, matrix, brief, ccfg):
    by_id = {m["collab"]: m for m in matrix}
    for cid in brief.get("preferred_collabs", []):
        if by_id.get(cid, {}).get("recommended") == "yes":
            return cid
    default = ccfg["archetypes"][arch]["default_pick"]
    if by_id.get(default, {}).get("recommended") != "no":
        return default
    yes = [m["collab"] for m in matrix if m["recommended"] == "yes"]
    return yes[0] if yes else None


def analyze(kol, brief, pcfg, ccfg, funnel, wcfg=None):
    platform = pick_platform(kol, brief, pcfg)
    if platform is None:
        return {"id": kol.get("id"), "verdict": "skip", "reasons": ["没有可评估的平台"]}
    arch = archetype_of(kol, ccfg)
    acct = kol["platforms"][platform]
    metrics = kol.get("metrics", {}).get(platform, {})
    q = kol.get("quality", {}).get(platform, {})
    quality = q.get("score")
    disc = disclosure_summary(kol)
    topic_sim = cosine(brief.get("topics", {}), kol.get("topics", {})) if brief.get("topics") else None
    matrix = collab_matrix(kol, platform, ccfg, pcfg)
    by_id = {m["collab"]: m for m in matrix}

    skip, weak, notes = [], [], []
    if arch in brief.get("exclude_archetypes", []):
        skip.append(f"类型 {arch} 被 brief 排除")
    if disc["undisclosed_confirmed"]:
        skip.append("存在已证实的未披露链上收款")
    floors = brief.get("floors", {})
    if floors.get("min_followers") and acct.get("followers", 0) < floors["min_followers"]:
        skip.append(f"粉丝数 {acct.get('followers')} 低于下限 {floors['min_followers']}")
    er = metrics.get("engagement_rate")
    if floors.get("min_engagement_rate") and er is not None and er < floors["min_engagement_rate"]:
        skip.append(f"互动率 {er:.2%} 低于下限 {floors['min_engagement_rate']:.2%}")
    if floors.get("min_quality") and quality is not None and quality < floors["min_quality"]:
        skip.append(f"质量分 {quality} 低于下限 {floors['min_quality']}")
    if quality is not None and quality < 35 and not any("质量分" in s for s in skip):
        skip.append(f"质量分 {quality} 过低")
    min_sim = brief.get("min_topic_similarity", 0.15)
    if topic_sim is not None and topic_sim < min_sim:
        skip.append(f"受众话题相似度 {topic_sim:.2f} 低于 {min_sim}")

    pick = _top_pick(arch, matrix, brief, ccfg)
    monthly_ambassador = arch == "community_ambassador" and pick == "ambassador"
    if monthly_ambassador:
        notes.append("月费为模型估算，含每月 3 条原创、3 条引用转发及每季度 1 次 Space 或直播。签约前核实大使身份和排他条款。")
    if quality is None:
        weak.append("没有互动数据，质量未知")
    elif quality < 50 and monthly_ambassador:
        notes.append(f"质量分 {quality} 偏低，建议先核实社区活跃度和过往活动成果")
    elif quality < 50 and arch != "insider":
        weak.append(f"质量分 {quality} 偏低")
    elif quality < 50:
        notes.append(f"质量分 {quality} 偏低：帖子互动弱，但项目方成员的价值主要在身份和生态资源")
    if disc["undisclosed_alleged"]:
        weak.append("有公开调查指称的未披露收款")
    aff = kol.get("affiliation")
    if arch == "insider" and aff:
        notes.append(f"身份：@{aff['org']} {aff['role']}（来自简介）。在职成员合作通常需所属项目方许可，"
                     "竞品合作可能受限；更适合生态联合活动、Workshop、AMA 嘉宾或长期大使")
    elif aff and aff.get("tier") == "team":
        notes.append(f"身份：@{aff['org']} {aff['role']}（来自简介）。项目方核心人物通常不接付费推广，合作需走官方渠道")
    elif aff:
        notes.append(f"身份：@{aff['org']} 大使（来自简介）。合作前确认是否与其所在生态存在竞争")

    if skip:
        # quality is already covered by the skip reasons; keep only non-duplicate weak signals
        weak = [w for w in weak if "质量" not in w]
        verdict = "skip"
    elif weak and by_id.get("affiliate", {}).get("recommended") != "no":
        verdict, pick = "affiliate_only", "affiliate"
    elif weak:
        verdict = "skip"
        skip.append("信号偏弱，且该类型不适合返佣")
    elif pick is None:
        verdict = "skip"
        skip.append("该类型没有推荐的合作方式")
    else:
        verdict = "go"

    quote = by_id.get(pick) if pick else None
    roi = estimate_roi(kol, platform, quote, brief, funnel, ccfg) if quote and not monthly_ambassador else None
    target_price = None
    if verdict == "go" and quote:
        budget = brief.get("budget_per_kol_usd")
        over_budget = budget and quote["mid"] > budget
        # insiders are not valued by audience reach, so a reach-based ROI does not drive the counter-offer
        roi_bad = arch != "insider" and roi and roi["roi"] is not None and roi["roi"] < 0
        if over_budget or roi_bad:
            verdict = "negotiate"
            caps = [quote["low"]]
            if budget:
                caps.append(budget)
            if roi_bad and roi["break_even_price_usd"] > 0:
                caps.append(roi["break_even_price_usd"])
            target_price = round(min(caps), -1)
            if over_budget:
                notes.append(f"模型中位价 ${quote['mid']:.0f} 超出单 KOL 预算 ${budget:.0f}")
                alts = sorted((m for m in matrix if m["recommended"] == "yes" and m["collab"] != pick),
                              key=lambda m: m["mid"])
                if alts:
                    alt = next((m for m in alts if m["mid"] <= budget), alts[0])
                    notes.append(f"替代方案：改为{alt['label']}（`{alt['collab']}`），中位价 ${alt['mid']:.0f}")
            if roi_bad:
                notes.append(f"按当前假设 ROI 为 {roi['roi']:.0%}，盈亏平衡价约 ${roi['break_even_price_usd']:.0f}")

    return {
        "id": kol.get("id"),
        "name": kol.get("display_name"),
        "platform": platform,
        "handle": acct.get("handle"),
        "followers": acct.get("followers"),
        "archetype": arch,
        "archetype_label": ccfg["archetypes"][arch]["label"],
        "tool_builder": bool(kol.get("tool_builder")),
        "quality": quality,
        "quality_flags": q.get("flags", []),
        "disclosure_flags": disc["flags"],
        "topic_similarity": round(topic_sim, 3) if topic_sim is not None else None,
        "verdict": verdict,
        "verdict_label": VERDICT_LABELS[verdict],
        "reasons": skip + weak + notes,
        "top_pick": pick if verdict != "skip" else None,
        "quote": quote if verdict != "skip" else None,
        "target_price_usd": target_price,
        "roi": roi if verdict != "skip" else None,
        "matrix": matrix,
        "weight": kol_weight(kol, platform, wcfg, pcfg, brief) if wcfg else None,
    }


def _usd(x):
    return f"${x:,.0f}"


def render_md(r, brief=None):
    L = [f"# KOL 评估：{r.get('name') or r['id']}", ""]
    if brief and brief.get("name"):
        L += [f"> Brief：{brief['name']}", ""]
    L += [f"## 结论：{r['verdict_label']}", ""]
    if r.get("weight"):
        w = r["weight"]
        L += [f"**KOL 权重**：{w['score']} / 100（{w['grade']} 级，数据完整度 {w['coverage']:.0%}）", ""]
    for reason in r.get("reasons", []):
        L.append(f"- {reason}")
    if r.get("quote"):
        q = r["quote"]
        L += ["", f"**首选合作方式**：{q['label']}（`{q['collab']}`）· {q['term']}",
              f"**报价区间**：{_usd(q['low'])} – {_usd(q['high'])}（中位 {_usd(q['mid'])}，可信度 {q['confidence']}）"]
        if q.get("per_month_mid"):
            L.append(f"**月均**：约 {_usd(q['per_month_mid'])} × {q['months']} 个月")
        if q.get("rev_share_pct"):
            L.append(f"**分成**：{q['rev_share_pct'][0]}–{q['rev_share_pct'][1]}%")
        if r.get("target_price_usd"):
            L.append(f"**建议还价目标**：{_usd(r['target_price_usd'])}")
        if q.get("playbook"):
            L.append(f"**参考 playbook**：[{q['playbook']}](/{q['playbook']})")
    L += ["", "## 画像", "",
          "| 项 | 值 |", "|---|---|",
          f"| 平台 / 账号 | {r['platform']} {r.get('handle') or ''} |",
          f"| 粉丝 | {r.get('followers'):,} |",
          f"| 类型 | {r['archetype_label']}{' + 工具开发者' if r['tool_builder'] else ''} |",
          f"| 质量分 | {r['quality'] if r['quality'] is not None else '—'} |",
          f"| 与 brief 的话题相似度 | {r['topic_similarity'] if r['topic_similarity'] is not None else '—'} |"]
    flags = r.get("quality_flags", []) + r.get("disclosure_flags", [])
    if flags:
        L += ["", "**风险提示**："] + [f"- {f}" for f in flags]
    if r.get("weight"):
        w = r["weight"]
        L += ["", "## 权重拆解", "", "| 维度 | 分数 |", "|---|---|"]
        for k, v in w["dims"].items():
            L.append(f"| {WEIGHT_LABELS.get(k, k)} | {v if v is not None else '—（缺数据）'} |")
    if r.get("roi"):
        roi, a = r["roi"], r["roi"]["assumptions"]
        L += ["", "## ROI 估算（基于假设，仅供参考）", "",
              "| 曝光 | 点击 | 激活用户 | 价值 | 成本 | ROI | CPA |", "|---|---|---|---|---|---|---|",
              f"| {roi['impressions']:,} | {roi['clicks']:,} | {roi['activations']} | {_usd(roi['value_usd'])} "
              f"| {_usd(roi['cost_usd'])} | {roi['roi']:.0%} | {_usd(roi['cpa_usd']) if roi['cpa_usd'] else '—'} |",
              "",
              f"假设：曝光/粉丝 {a['view_rate']:.1%}（{'实测' if a['view_rate_source'] == 'measured' else '默认'}）、"
              f"点击率 {a['click_rate']:.2%}、激活率 {a['activation_rate']:.0%}、LTV {_usd(a['ltv_usd'])}、"
              f"触达 {a['touch_points']} 次（重复衰减 {a['repeat_touch_decay']}）。"
              "跑完后请把实际数据写进 `reviews/kol/`，用来校准 `config/funnel.json`。"]
    L += ["", "## 全部合作方式", "", "| 合作方式 | 推荐 | 周期 | 报价区间 | 说明 |", "|---|---|---|---|---|"]
    icon = {"yes": "✅", "maybe": "🟡", "no": "⛔"}
    for m in r.get("matrix", []):
        price = "—" if m["recommended"] == "no" else f"{_usd(m['low'])}–{_usd(m['high'])}"
        L.append(f"| {m['label']} `{m['collab']}` | {icon[m['recommended']]} | {m['term']} | {price} | {m['note']} |")
    if r.get("quote") and r["quote"].get("contract_terms"):
        L += ["", "## 建议合同条款", ""] + [f"- {t}" for t in r["quote"]["contract_terms"]]
    L += ["", "---", "_由 `python -m kolkit analyze` 生成。报价与 ROI 参数为占位假设，请结合实际判断。_", ""]
    return "\n".join(L)
