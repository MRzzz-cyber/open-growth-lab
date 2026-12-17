"""Build a KOL content profile (topic distribution + content style) from posts.

Input posts are dicts (one per line in a .jsonl file):
  {"text": "...", "likes": 0, "replies": 0, "reposts": 0, "quotes": 0,
   "views": 0, "created_at": "2026-12-01", "is_thread": false, "is_sponsored": false}
Only "text" is required.
"""
import math
import re
from collections import Counter

SPONSOR_PATTERNS = re.compile(
    r"(#ad\b|#sponsored|\bsponsored\b|#partner|\bpaid partnership\b|合作|广告|赞助|#推广)",
    re.IGNORECASE,
)
EVM_ADDR = re.compile(r"\b0x[a-fA-F0-9]{40}\b")
CASHTAG = re.compile(r"(?<![A-Za-z0-9])\$[A-Za-z][A-Za-z0-9]{1,9}\b")
LINK = re.compile(r"https?://")
THREAD_HINT = re.compile(r"(🧵|\b1/\d*\b|\(1/\d+\)|thread\b)", re.IGNORECASE)
TOOL_BUILDER = re.compile(
    r"(github\.com/|open[- ]source|\bshipped\b|\bshipping\b|\bv\d+\.\d+ (is )?(live|released)|开源|发布了新版本)",
    re.IGNORECASE,
)

# Stable archetype ids. Labels / collab recommendations live in config/collab_types.json.
ARCHETYPES = ["trader", "degen", "researcher", "builder", "educator", "creator", "news",
              "mass_reach", "generalist", "insider", "community_ambassador"]
MASS_REACH_FOLLOWERS = 150_000


def engagements(p):
    return sum(int(p.get(k) or 0) for k in ("likes", "replies", "reposts", "quotes"))


def is_sponsored(p):
    if p.get("is_sponsored") is not None:
        return bool(p["is_sponsored"])
    return bool(SPONSOR_PATTERNS.search(p.get("text", "")))


def _ratio(posts, pred):
    return round(sum(1 for p in posts if pred(p)) / len(posts), 4) if posts else 0.0


def content_style(posts):
    return {
        "sponsored_ratio": _ratio(posts, is_sponsored),
        "contract_address_ratio": _ratio(posts, lambda p: bool(EVM_ADDR.search(p.get("text", "")))),
        "cashtag_ratio": _ratio(posts, lambda p: bool(CASHTAG.search(p.get("text", "")))),
        "thread_ratio": _ratio(
            posts, lambda p: bool(p.get("is_thread")) or bool(THREAD_HINT.search(p.get("text", "")))
        ),
        "link_ratio": _ratio(posts, lambda p: bool(LINK.search(p.get("text", "")))),
        "tool_builder_ratio": _ratio(posts, lambda p: bool(TOOL_BUILDER.search(p.get("text", "")))),
        "avg_length": round(sum(len(p.get("text", "")) for p in posts) / len(posts), 1) if posts else 0,
    }


def infer_archetype(style, topics, followers=None):
    """Rough archetype id; a hint for humans, not a verdict. Order matters."""
    if style["contract_address_ratio"] > 0.15 or (
        style["cashtag_ratio"] > 0.4 and topics.get("memecoin", 0) > 0.25
    ):
        return "degen"
    if topics.get("trading_ta", 0) > 0.35:
        return "trader"
    if topics.get("dev_tooling", 0) > 0.3:
        return "builder"
    if topics.get("airdrop", 0) > 0.3:
        return "educator"
    if topics.get("nft_gaming", 0) > 0.3:
        return "creator"
    if topics.get("research", 0) > 0.25 or (style["thread_ratio"] > 0.3 and style["avg_length"] > 180):
        return "researcher"
    # news accounts post headlines with links; short quote-reposts with a link are not news
    if style["link_ratio"] > 0.6 and style["avg_length"] >= 80:
        return "news"
    if followers and followers >= MASS_REACH_FOLLOWERS and (max(topics.values()) if topics else 0) < 0.35:
        return "mass_reach"
    return "generalist"


# Self-description is a strong hint when posts alone are ambiguous. Order matters; mirrored in web/kolkit.js.
BIO_HINTS = [
    ("degen", re.compile(r"\b(degen|caller|calls|100x|gem hunter|ape)\b|喊单|土狗|金狗", re.I)),
    ("trader", re.compile(r"\b(trader|trading|futures|perps?|scalper|ta)\b|交易员|合约|短线", re.I)),
    ("builder", re.compile(r"\b(dev|developer|engineer|builder|founder|co-?founder|building|solidity|rust)\b|开发者|工程师|创始人", re.I)),
    ("researcher", re.compile(r"\b(research|researcher|researching|analyst|investor|vc|thesis)\b|研究|分析师|投研", re.I)),
    ("educator", re.compile(r"\b(airdrops?|tutorials?|guides?)\b|撸毛|空投|教程", re.I)),
    ("creator", re.compile(r"\b(artist|nft|collector|creator|designer)\b|艺术家|创作者", re.I)),
    ("news", re.compile(r"\b(news|breaking)\b|新闻|快讯|资讯", re.I)),
]


def archetype_from_bio(bio):
    for archetype, pattern in BIO_HINTS:
        if pattern.search(bio or ""):
            return archetype
    return None


# A stated role at a named project ("Injective(@injective) APAC DevRel") makes the account an
# ecosystem insider: valued for credibility and relationships, not reach. Mirrored in web/kolkit.js.
INSIDER_ROLE = re.compile(
    r"\b(dev ?rel|developer relations|developer advocate|head of [a-z]+|founder|co-?founder|ceo|cto|coo|cmo"
    r"|core (?:contributor|team|dev|member)|ecosystem (?:lead|manager)|community (?:lead|manager)|growth lead|bd lead)\b"
    r"|开发者关系|生态负责人|社区负责人|创始人|联合创始人|核心成员",
    re.I,
)
# community ambassadors: worth flagging (competitor conflicts) but they are hireable creators, not staff
AMBASSADOR_ROLE = re.compile(r"\bambassador\b|\bamb\b(?=\s*@)|大使", re.I)
ORG_MENTION = re.compile(r"@([A-Za-z0-9_]{2,15})")


def _org_near(bio, start, end):
    """The @project closest to the role word (gap in characters; ties go to the mention after it)."""
    best = None
    for m in ORG_MENTION.finditer(bio):
        gap = m.start() - end if m.start() >= end else start - m.end()
        key = (max(gap, 0), 0 if m.start() >= end else 1)
        if best is None or key < best[0]:
            best = (key, m.group(1))
    return best[1] if best else None


def detect_affiliation(bio):
    """{'role', 'org', 'tier': 'team' | 'ambassador'} when the bio states a role at an @project, else None."""
    bio = bio or ""
    role = INSIDER_ROLE.search(bio)
    if role and _org_near(bio, role.start(), role.end()):
        return {"role": role.group(0).strip(), "org": _org_near(bio, role.start(), role.end()), "tier": "team"}
    amb = AMBASSADOR_ROLE.search(bio)
    if amb and _org_near(bio, amb.start(), amb.end()):
        return {"role": "Ambassador", "org": _org_near(bio, amb.start(), amb.end()), "tier": "ambassador"}
    return None


def refine_archetype(archetype, bio, followers=None):
    """Prefer declared ambassador roles, and team roles below mass reach."""
    aff = detect_affiliation(bio)
    if aff and aff["tier"] == "ambassador":
        return "community_ambassador"
    if aff and aff["tier"] == "team" and (not followers or followers < MASS_REACH_FOLLOWERS):
        return "insider"
    if archetype in ("generalist", "mass_reach"):
        return archetype_from_bio(bio) or archetype
    return archetype


def profile_posts(posts, taxonomy, followers=None):
    weights = Counter()
    kw_counter = Counter()
    cashtags = Counter()
    covered = 0
    for p in posts:
        text = p.get("text", "")
        kw_counter.update(taxonomy.matched_keywords(text))
        cashtags.update(m.upper() for m in CASHTAG.findall(text))
        hits = taxonomy.score_text(text)
        total = sum(hits.values())
        if not total:
            continue
        covered += 1
        # posts the audience actually engaged with say more about the KOL's real niche
        w = 1.0 + math.log1p(engagements(p))
        for tid, c in hits.items():
            weights[tid] += w * c / total
    s = sum(weights.values())
    topics = {k: round(v / s, 4) for k, v in weights.most_common()} if s else {}
    style = content_style(posts)
    return {
        "post_count": len(posts),
        "topic_coverage": round(covered / len(posts), 4) if posts else 0.0,
        "topics": topics,
        "keywords": [k for k, _ in kw_counter.most_common(12)],
        "cashtags": [k for k, _ in cashtags.most_common(8)],
        "style": style,
        "archetype": infer_archetype(style, topics, followers),
        "tool_builder": style["tool_builder_ratio"] >= 0.1,
    }
