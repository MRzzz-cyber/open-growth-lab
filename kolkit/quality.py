"""Engagement quality & authenticity heuristics.

All thresholds live in config/pricing.json -> "benchmarks" so the community can
calibrate them. Output is a 0-100 score plus human-readable red flags.
"""
import statistics

from .classify import engagements, is_sponsored


def _clamp(x, lo, hi):
    return max(lo, min(hi, x))


def engagement_metrics(posts, followers):
    if not posts or not followers:
        return {}
    organic = [p for p in posts if not is_sponsored(p)] or posts
    ers = [engagements(p) / followers for p in organic]
    views = [int(p.get("views") or 0) for p in organic if p.get("views")]
    likes = sum(int(p.get("likes") or 0) for p in organic)
    replies = sum(int(p.get("replies") or 0) for p in organic)
    eng = sorted((engagements(p) for p in organic), reverse=True)
    top_share = (sum(eng[: max(1, len(eng) // 10)]) / sum(eng)) if sum(eng) else 0
    sponsored = [p for p in posts if is_sponsored(p)]
    sp_er = (
        statistics.median(engagements(p) / followers for p in sponsored) if sponsored else None
    )
    m = {
        "engagement_rate": round(statistics.median(ers), 5),
        "reply_ratio": round(replies / likes, 4) if likes else 0.0,
        "top10pct_engagement_share": round(top_share, 4),
        "sponsored_ratio": round(len(sponsored) / len(posts), 4),
        "sample_size": len(posts),
    }
    if views:
        m["median_views"] = int(statistics.median(views))
        m["view_rate"] = round(statistics.median(views) / followers, 4)
    if sp_er is not None and m["engagement_rate"]:
        # how much engagement drops on paid posts (audience fatigue signal)
        m["sponsored_er_ratio"] = round(sp_er / m["engagement_rate"], 3)
    return m


def quality_score(metrics, bench):
    """Return (score 0-100, flags[])."""
    if not metrics:
        return None, ["no metrics — score unavailable"]
    flags = []
    er = metrics.get("engagement_rate", 0)
    er_c = _clamp(er / (2 * bench["engagement_rate"]), 0, 1) * 35
    if er < bench["engagement_rate"] * 0.3:
        flags.append("互动率显著低于基准（可能粉丝老化或买粉）")

    vr = metrics.get("view_rate")
    if vr is not None:
        vr_c = _clamp(vr / (2 * bench["view_rate"]), 0, 1) * 25
        if vr < bench["view_rate"] * 0.3:
            flags.append("曝光/粉丝比极低（粉丝质量存疑）")
    else:
        vr_c = 12.5  # neutral when unknown

    rr = metrics.get("reply_ratio", 0)
    rr_c = _clamp(rr / bench["reply_ratio"], 0, 1) * 15
    if rr < bench["reply_ratio"] * 0.2:
        flags.append("点赞多但回复极少（疑似刷赞）")

    top = metrics.get("top10pct_engagement_share", 0)
    con_c = (1 - _clamp((top - 0.4) / 0.5, 0, 1)) * 10
    if top > 0.75:
        flags.append("互动高度集中在极少数帖子（爆款依赖或个别刷量）")

    sr = metrics.get("sponsored_ratio", 0)
    sp_c = (1 - _clamp((sr - 0.2) / 0.5, 0, 1)) * 15
    if sr > 0.4:
        flags.append("软广/合作帖占比过高（受众疲劳）")
    ser = metrics.get("sponsored_er_ratio")
    if ser is not None and ser < 0.4:
        flags.append("合作帖互动不足自然帖的 40%（付费内容转化差）")

    score = er_c + vr_c + rr_c + con_c + sp_c
    bot = metrics.get("bot_suspect_ratio")
    if bot:
        score *= 1 - _clamp(bot, 0, 1)
        if bot > 0.2:
            flags.append(f"可疑机器人粉丝比例 {bot:.0%}")
    return round(score, 1), flags
