// kolkit.js — browser/Node port of the Python `kolkit` package.
// Keep in sync with kolkit/*.py: CI runs web/parity.test.mjs, which compares this file's
// output with values precomputed by Python (`python -m kolkit build-web`).

export const ARCHETYPES = ["trader", "degen", "researcher", "builder", "educator", "creator", "news",
  "mass_reach", "generalist", "insider", "community_ambassador"];
export const MASS_REACH_FOLLOWERS = 150000;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const round = (x, d = 0) => { const f = 10 ** d; return Math.round(x * f) / f; };
const r10 = (x) => Math.round(x / 10) * 10;
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const num = (v) => Math.trunc(Number(v) || 0);

export function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const n = s.length;
  if (!n) throw new Error("median of empty list");
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

// ---------------------------------------------------------------- taxonomy
const ASCII_KW = /^[a-z0-9$#.\-_ /]+$/;

export class Taxonomy {
  constructor(data) {
    this.topics = {};
    for (const [tid, t] of Object.entries(data.topics)) {
      const keywords = t.keywords.map((k) => k.toLowerCase());
      const patterns = keywords.map((kw) => ASCII_KW.test(kw)
        ? new RegExp("(?<![a-z0-9])" + escapeRe(kw) + "(?![a-z0-9])", "g")
        : new RegExp(escapeRe(kw), "g"));
      this.topics[tid] = { label: t.label || tid, keywords, patterns };
    }
  }
  label(tid) { return this.topics[tid]?.label ?? tid; }
  scoreText(text) {
    const t = (text || "").toLowerCase();
    const out = {};
    for (const [tid, topic] of Object.entries(this.topics)) {
      let n = 0;
      for (const p of topic.patterns) n += (t.match(p) || []).length;
      if (n) out[tid] = n;
    }
    return out;
  }
  matchedKeywords(text) {
    const t = (text || "").toLowerCase();
    const out = {};
    for (const topic of Object.values(this.topics)) {
      topic.keywords.forEach((kw, i) => {
        const n = (t.match(topic.patterns[i]) || []).length;
        if (n) out[kw] = (out[kw] || 0) + n;
      });
    }
    return out;
  }
}

// ---------------------------------------------------------------- classify
const SPONSOR = /(#ad\b|#sponsored|\bsponsored\b|#partner|\bpaid partnership\b|合作|广告|赞助|#推广)/i;
const EVM_ADDR = /\b0x[a-fA-F0-9]{40}\b/;
const CASHTAG = /(?<![A-Za-z0-9])\$[A-Za-z][A-Za-z0-9]{1,9}\b/g;
const LINK = /https?:\/\//;
const THREAD_HINT = /(🧵|\b1\/\d*\b|\(1\/\d+\)|thread\b)/iu;
const TOOL_BUILDER = /(github\.com\/|open[- ]source|\bshipped\b|\bshipping\b|\bv\d+\.\d+ (is )?(live|released)|开源|发布了新版本)/i;

export const engagements = (p) => num(p.likes) + num(p.replies) + num(p.reposts) + num(p.quotes);

export function isSponsored(p) {
  if (p.is_sponsored !== undefined && p.is_sponsored !== null) return Boolean(p.is_sponsored);
  return SPONSOR.test(p.text || "");
}

const ratio = (posts, pred) => posts.length ? round(posts.filter(pred).length / posts.length, 4) : 0;

export function contentStyle(posts) {
  const txt = (p) => p.text || "";
  return {
    sponsored_ratio: ratio(posts, isSponsored),
    contract_address_ratio: ratio(posts, (p) => EVM_ADDR.test(txt(p))),
    cashtag_ratio: ratio(posts, (p) => (txt(p).match(CASHTAG) || []).length > 0),
    thread_ratio: ratio(posts, (p) => Boolean(p.is_thread) || THREAD_HINT.test(txt(p))),
    link_ratio: ratio(posts, (p) => LINK.test(txt(p))),
    tool_builder_ratio: ratio(posts, (p) => TOOL_BUILDER.test(txt(p))),
    // count code points like Python's len(), not UTF-16 units (emoji would count twice)
    avg_length: posts.length ? round(sum(posts.map((p) => [...txt(p)].length)) / posts.length, 1) : 0,
  };
}

export function inferArchetype(style, topics, followers) {
  const t = (k) => topics[k] || 0;
  if (style.contract_address_ratio > 0.15 || (style.cashtag_ratio > 0.4 && t("memecoin") > 0.25)) return "degen";
  if (t("trading_ta") > 0.35) return "trader";
  if (t("dev_tooling") > 0.3) return "builder";
  if (t("airdrop") > 0.3) return "educator";
  if (t("nft_gaming") > 0.3) return "creator";
  if (t("research") > 0.25 || (style.thread_ratio > 0.3 && style.avg_length > 180)) return "researcher";
  // news accounts post headlines with links; short quote-reposts with a link are not news
  if (style.link_ratio > 0.6 && style.avg_length >= 80) return "news";
  const maxTopic = Object.values(topics).length ? Math.max(...Object.values(topics)) : 0;
  if (followers && followers >= MASS_REACH_FOLLOWERS && maxTopic < 0.35) return "mass_reach";
  return "generalist";
}

// Self-description is a strong hint when posts alone are ambiguous. Order matters; mirrors kolkit/classify.py.
const BIO_HINTS = [
  ["degen", /\b(degen|caller|calls|100x|gem hunter|ape)\b|喊单|土狗|金狗/i],
  ["trader", /\b(trader|trading|futures|perps?|scalper|ta)\b|交易员|合约|短线/i],
  ["builder", /\b(dev|developer|engineer|builder|founder|co-?founder|building|solidity|rust)\b|开发者|工程师|创始人/i],
  ["researcher", /\b(research|researcher|researching|analyst|investor|vc|thesis)\b|研究|分析师|投研/i],
  ["educator", /\b(airdrops?|tutorials?|guides?)\b|撸毛|空投|教程/i],
  ["creator", /\b(artist|nft|collector|creator|designer)\b|艺术家|创作者/i],
  ["news", /\b(news|breaking)\b|新闻|快讯|资讯/i],
];

export function archetypeFromBio(bio) {
  for (const [archetype, re] of BIO_HINTS) if (re.test(bio || "")) return archetype;
  return null;
}

/** Use the bio only when posts gave no specific archetype. */
// A stated role at a named project makes the account an ecosystem insider (mirrors classify.py).
const INSIDER_ROLE = /\b(dev ?rel|developer relations|developer advocate|head of [a-z]+|founder|co-?founder|ceo|cto|coo|cmo|core (?:contributor|team|dev|member)|ecosystem (?:lead|manager)|community (?:lead|manager)|growth lead|bd lead)\b|开发者关系|生态负责人|社区负责人|创始人|联合创始人|核心成员/i;
const AMBASSADOR_ROLE = /\bambassador\b|\bamb\b(?=\s*@)|大使/i;
const ORG_MENTION = /@([A-Za-z0-9_]{2,15})/;

export function detectAffiliation(bio) {
  bio = bio || "";
  // the @project closest to the role word; ties go to the mention after it (mirrors classify.py)
  const orgNear = (m0) => {
    const start = m0.index, end = m0.index + m0[0].length;
    let best = null;
    for (const m of bio.matchAll(new RegExp(ORG_MENTION.source, "g"))) {
      const after = m.index >= end;
      const gap = Math.max(after ? m.index - end : start - (m.index + m[0].length), 0);
      const key = [gap, after ? 0 : 1];
      if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && key[1] < best.key[1])) best = { key, org: m[1] };
    }
    return best ? best.org : null;
  };
  const role = bio.match(INSIDER_ROLE);
  if (role && orgNear(role)) return { role: role[0].trim(), org: orgNear(role), tier: "team" };
  const amb = bio.match(AMBASSADOR_ROLE);
  if (amb && orgNear(amb)) return { role: "Ambassador", org: orgNear(amb), tier: "ambassador" };
  return null;
}

/** Prefer declared ambassador roles, and team roles below mass reach. */
export function refineArchetype(archetype, bio, followers) {
  const aff = detectAffiliation(bio);
  if (aff?.tier === "ambassador") return "community_ambassador";
  if (aff && aff.tier === "team" && (!followers || followers < MASS_REACH_FOLLOWERS)) return "insider";
  return archetype === "generalist" || archetype === "mass_reach" ? archetypeFromBio(bio) || archetype : archetype;
}

const mostCommon = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n);

export function profilePosts(posts, tax, followers) {
  const weights = {}, kw = {}, cashtags = {};
  let covered = 0;
  for (const p of posts) {
    const text = p.text || "";
    for (const [k, v] of Object.entries(tax.matchedKeywords(text))) kw[k] = (kw[k] || 0) + v;
    for (const m of text.match(CASHTAG) || []) cashtags[m.toUpperCase()] = (cashtags[m.toUpperCase()] || 0) + 1;
    const hits = tax.scoreText(text);
    const total = sum(Object.values(hits));
    if (!total) continue;
    covered++;
    const w = 1 + Math.log1p(engagements(p));
    for (const [tid, c] of Object.entries(hits)) weights[tid] = (weights[tid] || 0) + w * c / total;
  }
  const s = sum(Object.values(weights));
  const topics = {};
  if (s) for (const [k, v] of mostCommon(weights)) topics[k] = round(v / s, 4);
  const style = contentStyle(posts);
  return {
    post_count: posts.length,
    topic_coverage: posts.length ? round(covered / posts.length, 4) : 0,
    topics,
    keywords: mostCommon(kw, 12).map(([k]) => k),
    cashtags: mostCommon(cashtags, 8).map(([k]) => k),
    style,
    archetype: inferArchetype(style, topics, followers),
    tool_builder: style.tool_builder_ratio >= 0.1,
  };
}

// ---------------------------------------------------------------- quality
export function engagementMetrics(posts, followers) {
  if (!posts.length || !followers) return {};
  let organic = posts.filter((p) => !isSponsored(p));
  if (!organic.length) organic = posts;
  const ers = organic.map((p) => engagements(p) / followers);
  const views = organic.filter((p) => p.views).map((p) => num(p.views));
  const likes = sum(organic.map((p) => num(p.likes)));
  const replies = sum(organic.map((p) => num(p.replies)));
  const eng = organic.map(engagements).sort((a, b) => b - a);
  const engSum = sum(eng);
  const topShare = engSum ? sum(eng.slice(0, Math.max(1, Math.floor(eng.length / 10)))) / engSum : 0;
  const sponsored = posts.filter(isSponsored);
  const m = {
    engagement_rate: round(median(ers), 5),
    reply_ratio: likes ? round(replies / likes, 4) : 0,
    top10pct_engagement_share: round(topShare, 4),
    sponsored_ratio: round(sponsored.length / posts.length, 4),
    sample_size: posts.length,
  };
  if (views.length) {
    m.median_views = Math.trunc(median(views));
    m.view_rate = round(median(views) / followers, 4);
  }
  if (sponsored.length && m.engagement_rate) {
    const spEr = median(sponsored.map((p) => engagements(p) / followers));
    m.sponsored_er_ratio = round(spEr / m.engagement_rate, 3);
  }
  return m;
}

export function qualityScore(metrics, bench) {
  if (!metrics || !Object.keys(metrics).length) return [null, ["no metrics — score unavailable"]];
  const flags = [];
  const er = metrics.engagement_rate || 0;
  const erC = clamp(er / (2 * bench.engagement_rate), 0, 1) * 35;
  if (er < bench.engagement_rate * 0.3) flags.push("互动率显著低于基准（可能粉丝老化或买粉）");
  const vr = metrics.view_rate;
  let vrC = 12.5;
  if (vr !== undefined && vr !== null) {
    vrC = clamp(vr / (2 * bench.view_rate), 0, 1) * 25;
    if (vr < bench.view_rate * 0.3) flags.push("曝光/粉丝比极低（粉丝质量存疑）");
  }
  const rr = metrics.reply_ratio || 0;
  const rrC = clamp(rr / bench.reply_ratio, 0, 1) * 15;
  if (rr < bench.reply_ratio * 0.2) flags.push("点赞多但回复极少（疑似刷赞）");
  const top = metrics.top10pct_engagement_share || 0;
  const conC = (1 - clamp((top - 0.4) / 0.5, 0, 1)) * 10;
  if (top > 0.75) flags.push("互动高度集中在极少数帖子（爆款依赖或个别刷量）");
  const sr = metrics.sponsored_ratio || 0;
  const spC = (1 - clamp((sr - 0.2) / 0.5, 0, 1)) * 15;
  if (sr > 0.4) flags.push("软广/合作帖占比过高（受众疲劳）");
  const ser = metrics.sponsored_er_ratio;
  if (ser !== undefined && ser !== null && ser < 0.4) flags.push("合作帖互动不足自然帖的 40%（付费内容转化差）");
  let score = erC + vrC + rrC + conC + spC;
  const bot = metrics.bot_suspect_ratio;
  if (bot) {
    score *= 1 - clamp(bot, 0, 1);
    if (bot > 0.2) flags.push(`可疑机器人粉丝比例 ${Math.round(bot * 100)}%`);
  }
  return [round(score, 1), flags];
}

// ---------------------------------------------------------------- pricing
/** Platform benchmarks scaled to account size (mirrors kolkit/pricing.py benchmarks_for). */
export function benchmarksFor(cfg, platform, followers) {
  const bench = { ...(cfg.benchmarks[platform] || cfg.benchmarks.default) };
  const s = cfg.benchmark_size_scaling;
  if (s && followers) {
    const factor = clamp((followers / s.reference_followers) ** -s.elasticity, s.min_factor, s.max_factor);
    for (const k of ["engagement_rate", "view_rate"]) bench[k] = bench[k] * factor;
  }
  return bench;
}

export function nicheMultiplier(topics, cfg) {
  const table = cfg.niche_multipliers || {};
  const entries = Object.entries(topics || {});
  if (!entries.length) return 1.0;
  const s = sum(entries.map(([, w]) => w));
  return round(sum(entries.map(([t, w]) => w * (table[t] ?? 1.0))) / s, 3);
}

/** Sub-linear audience for pricing (mirrors kolkit/pricing.py billed_followers). */
export function billedFollowers(followers, cfg) {
  const s = cfg.follower_scaling;
  if (!s || !followers || followers <= s.reference_followers) return followers;
  return s.reference_followers * (followers / s.reference_followers) ** s.exponent;
}

export function engagementMultiplier(er, benchEr, cfg) {
  const [lo, hi] = cfg.engagement_multiplier_range || [0.8, 1.3];
  if (!er) return 1.0;
  return round(clamp(Math.sqrt(er / benchEr), lo, hi), 3);
}

export function languageMultiplier(languages, cfg) {
  const table = cfg.language_multipliers || {};
  if (!languages || !languages.length) return 1.0;
  return Math.max(...languages.map((l) => table[l] ?? 1.0));
}

export function estimatePrice(kol, platform, fmt, cfg) {
  const pcfg = cfg.platforms[platform];
  if (!pcfg) throw new Error(`unknown platform: ${platform}`);
  if (!(fmt in pcfg.formats)) throw new Error(`unknown format '${fmt}' for ${platform}`);
  const acct = (kol.platforms || {})[platform];
  if (!acct || !acct.followers) throw new Error(`no follower count on ${platform}`);
  const followers = acct.followers;
  const [rateLo, rateHi] = pcfg.formats[fmt];
  const metrics = (kol.metrics || {})[platform] || {};
  // unscaled on purpose; see kolkit/pricing.py
  const bench = cfg.benchmarks[platform] || cfg.benchmarks.default;
  const mNiche = nicheMultiplier(kol.topics || {}, cfg);
  const mEng = engagementMultiplier(metrics.engagement_rate, bench.engagement_rate, cfg);
  const mLang = languageMultiplier(kol.languages || [], cfg);
  const mAuth = 1 - clamp(metrics.bot_suspect_ratio || 0, 0, 0.9);
  const mult = mNiche * mEng * mLang * mAuth;
  const floor = Math.max(pcfg.min_price_usd || 0, (cfg.archetype_min_price_usd || {})[kol.archetype] || 0);
  const billed = billedFollowers(followers, cfg);
  let low = Math.max(floor, billed / 1000 * rateLo * mult);
  let high = Math.max(floor * 1.5, billed / 1000 * rateHi * mult);
  const reported = (kol.reported_rates || [])
    .filter((d) => d.platform === platform && d.format === fmt && d.usd).map((d) => d.usd);
  if (reported.length) {
    const ref = median(reported);
    const w = Math.min(0.8, 0.35 * reported.length);
    low = (1 - w) * low + w * ref * 0.85;
    high = (1 - w) * high + w * ref * 1.15;
  }
  const confidence = metrics.engagement_rate && reported.length >= 2 ? "high"
    : (metrics.engagement_rate || reported.length) ? "medium" : "low";
  const mid = (low + high) / 2;
  const out = {
    kol: kol.id, platform, format: fmt, currency: "USD",
    low: r10(low), mid: r10(mid), high: r10(high), confidence,
    breakdown: {
      followers, billed_followers: Math.round(billed), base_rate_per_1k: [rateLo, rateHi], niche_multiplier: mNiche,
      engagement_multiplier: mEng, language_multiplier: mLang,
      authenticity_multiplier: round(mAuth, 3), reported_deals_used: reported.length,
    },
  };
  if (metrics.median_views) out.effective_cpm_usd = round(mid / (metrics.median_views / 1000), 2);
  return out;
}

// ---------------------------------------------------------------- disclosure
export function disclosureSummary(kol) {
  const recs = (kol.onchain || {}).paid_promotion_records || [];
  const undisclosed = recs.filter((r) => !r.disclosed);
  const confirmed = undisclosed.filter((r) => r.status === "confirmed").length;
  const alleged = undisclosed.filter((r) => r.status === "alleged").length;
  const flags = [];
  if (confirmed) flags.push(`${confirmed} 条已证实的未披露链上收款`);
  if (alleged) flags.push(`${alleged} 条公开调查指称的未披露收款（待证实）`);
  return { records: recs.length, undisclosed_confirmed: confirmed, undisclosed_alleged: alleged, flags };
}

export function trustMultiplier(kol) {
  const s = disclosureSummary(kol);
  const m = 1.0 - 0.25 * Math.min(s.undisclosed_confirmed, 2) - 0.05 * Math.min(s.undisclosed_alleged, 3);
  return Math.max(0.3, m);
}

// ---------------------------------------------------------------- collab
const CONF_ORDER = ["low", "medium", "high"];

export function archetypeOf(kol, ccfg) {
  const a = kol.archetype || "generalist";
  return a in ccfg.archetypes ? a : "generalist";
}

export function resolveFormat(platform, fmt, archetype, ccfg, pcfg) {
  const formats = pcfg.platforms[platform].formats;
  const aliases = (ccfg.format_aliases || {})[platform] || {};
  let name = fmt === "primary" ? ccfg.archetypes[archetype].primary_format : fmt;
  if (!(name in formats)) name = aliases[name] ?? name;
  if (!(name in formats) && fmt === "primary") name = aliases.primary ?? name;
  return name in formats ? name : Object.keys(formats)[0];
}

export function priceCollab(kol, platform, collabId, ccfg, pcfg) {
  const c = ccfg.collab_types[collabId];
  const arch = archetypeOf(kol, ccfg);
  const rec = ccfg.recommendations[arch][collabId] ?? "maybe";
  let low = 0, mid = 0, high = 0;
  const items = [], confs = [];
  for (const d of c.deliverables) {
    const f = resolveFormat(platform, d.format, arch, ccfg, pcfg);
    const q = estimatePrice(kol, platform, f, pcfg);
    low += q.low * d.count; mid += q.mid * d.count; high += q.high * d.count;
    items.push({ format: f, count: d.count, unit_mid: q.mid });
    confs.push(q.confidence);
  }
  const months = c.per_month ? (c.months || 1) : 1;
  let mult = (c.bundle_discount ?? 1.0) * months;
  if (kol.tool_builder) mult *= ccfg.tool_builder_multiplier ?? 1.0;
  low *= mult; mid *= mult; high *= mult;
  const rf = ((ccfg.role_floors || {})[arch] || {})[collabId];
  if (rf) {
    const f0 = rf[0] * months, f1 = rf[1] * months;
    low = Math.max(low, f0); high = Math.max(high, f1); mid = Math.max(mid, (f0 + f1) / 2);
  }
  return {
    collab: collabId, label: c.label, recommended: rec,
    note: (ccfg.recommendation_notes || {})[`${arch}/${collabId}`] || "",
    platform, term: c.term, deliverables: items, months,
    low: r10(low), mid: r10(mid), high: r10(high),
    per_month_mid: months > 1 ? r10(mid / months) : null,
    rev_share_pct: c.rev_share_pct || null,
    touch_points: (c.touch_points || 1) * months,
    confidence: confs.length ? confs.reduce((a, b) => CONF_ORDER.indexOf(a) <= CONF_ORDER.indexOf(b) ? a : b) : "low",
    tool_builder_boost: Boolean(kol.tool_builder),
    contract_terms: c.contract_terms || [], playbook: c.playbook,
  };
}

export const collabMatrix = (kol, platform, ccfg, pcfg) =>
  Object.keys(ccfg.collab_types).map((cid) => priceCollab(kol, platform, cid, ccfg, pcfg));

// ---------------------------------------------------------------- weight
export function cosine(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  let dot = 0;
  for (const k of keys) dot += (a[k] || 0) * (b[k] || 0);
  const na = Math.sqrt(sum(Object.values(a || {}).map((v) => v * v)));
  const nb = Math.sqrt(sum(Object.values(b || {}).map((v) => v * v)));
  return na && nb ? dot / (na * nb) : 0;
}

export function gradeOf(score, wcfg) {
  for (const g of wcfg.grades) if (score >= g.min) return g.grade;
  return wcfg.grades[wcfg.grades.length - 1].grade;
}

export function kolWeight(kol, platform, wcfg, pcfg, brief) {
  const acct = kol.platforms[platform];
  const followers = acct.followers || 0;
  const m = (kol.metrics || {})[platform] || {};
  const viewRate = m.view_rate || wcfg.default_view_rate;
  const reach = followers * viewRate;
  const dims = {};
  const [lo, hi] = wcfg.reach_log_range;
  dims.reach = clamp((Math.log10(Math.max(reach, 1)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1) * 100;
  const q = ((kol.quality || {})[platform] || {}).score;
  dims.engagement = q === undefined ? null : q;
  const topics = kol.topics || {};
  const vals = Object.values(topics);
  if (vals.length) {
    const total = sum(vals);
    const shares = vals.map((v) => v / total).sort((a, b) => b - a);
    const concentration = sum(shares.slice(0, 2));
    const [nlo, nhi] = wcfg.niche_norm_range;
    const niche = clamp((nicheMultiplier(topics, pcfg) - nlo) / (nhi - nlo), 0, 1);
    dims.authority = 100 * (0.6 * concentration + 0.4 * niche);
  } else dims.authority = kol.style ? 0 : null; // posts read but no crypto topic = 0, not missing (mirrors weight.py)
  if (kol.archetype === "insider") dims.authority = Math.min(100, (dims.authority ?? 50) + 25);
  const bot = clamp(m.bot_suspect_ratio || 0, 0, 1);
  const sr = m.sponsored_ratio || 0;
  dims.trust = 100 * (1 - bot) * trustMultiplier(kol) * (1 - 0.5 * clamp((sr - 0.3) / 0.5, 0, 1));
  if (brief && brief.topics && Object.keys(brief.topics).length) {
    const cos = cosine(brief.topics, topics);
    const langs = brief.languages || [];
    const lang = !langs.length || langs.some((l) => (kol.languages || []).includes(l)) ? 1 : 0;
    dims.fit = 100 * (0.8 * cos + 0.2 * lang);
  } else dims.fit = null;
  const w = wcfg.weights;
  const avail = Object.entries(dims).filter(([, v]) => v !== null);
  const wsum = sum(avail.map(([k]) => w[k]));
  const score = wsum ? sum(avail.map(([k, v]) => w[k] * v)) / wsum : 0;
  const outDims = {};
  for (const [k, v] of Object.entries(dims)) outDims[k] = v === null ? null : round(v, 1);
  return {
    score: round(score, 1), grade: gradeOf(score, wcfg), dims: outDims,
    coverage: round(wsum / sum(Object.values(w)), 2), effective_reach: Math.round(reach),
    view_rate_source: m.view_rate ? "measured" : "default",
  };
}

// ---------------------------------------------------------------- report / verdict
export const VERDICT_LABELS = {
  go: "✅ 合作", negotiate: "🟡 可以谈，需压价", affiliate_only: "🟠 只给返佣，不给现金", skip: "⛔ 跳过",
};

export function estimateRoi(kol, platform, quote, brief, funnel, ccfg) {
  const arch = archetypeOf(kol, ccfg);
  const followers = kol.platforms[platform].followers;
  const metrics = (kol.metrics || {})[platform] || {};
  const viewRate = metrics.view_rate || funnel.default_view_rate;
  const decay = funnel.repeat_touch_decay ?? 0.7;
  let reachFactor = 0;
  for (let i = 0; i < Math.max(1, quote.touch_points); i++) reachFactor += decay ** i;
  const clickRate = funnel.click_rate[arch] ?? 0.004;
  const product = brief.product || {};
  const actRate = product.activation_rate ?? funnel.default_activation_rate;
  const ltv = product.ltv_usd ?? funnel.default_ltv_usd;
  const impressions = followers * viewRate * reachFactor;
  const clicks = impressions * clickRate;
  const activations = clicks * actRate;
  const value = activations * ltv;
  let cost = quote.mid;
  if (quote.rev_share_pct) cost += value * (quote.rev_share_pct[0] + quote.rev_share_pct[1]) / 2 / 100;
  return {
    impressions: Math.round(impressions), clicks: Math.round(clicks), activations: round(activations, 1),
    value_usd: Math.round(value), cost_usd: Math.round(cost),
    roi: cost ? round((value - cost) / cost, 2) : null,
    cpa_usd: activations ? round(cost / activations, 2) : null,
    break_even_price_usd: r10(value),
    assumptions: {
      view_rate: viewRate, view_rate_source: metrics.view_rate ? "measured" : "default",
      click_rate: clickRate, activation_rate: actRate, ltv_usd: ltv,
      touch_points: quote.touch_points, repeat_touch_decay: decay,
    },
  };
}

export function pickPlatform(kol, brief, pcfg) {
  for (const p of brief.platforms || []) if ((kol.platforms || {})[p] && pcfg.platforms[p]) return p;
  for (const p of Object.keys(kol.platforms || {})) if (pcfg.platforms[p]) return p;
  return null;
}

function topPick(arch, matrix, brief, ccfg) {
  const byId = Object.fromEntries(matrix.map((m) => [m.collab, m]));
  for (const cid of brief.preferred_collabs || []) if (byId[cid]?.recommended === "yes") return cid;
  const def = ccfg.archetypes[arch].default_pick;
  if (byId[def] && byId[def].recommended !== "no") return def;
  const yes = matrix.filter((m) => m.recommended === "yes");
  return yes.length ? yes[0].collab : null;
}

export function analyze(kol, brief, pcfg, ccfg, funnel, wcfg, platformOverride) {
  brief = brief || {};
  const platform = platformOverride || pickPlatform(kol, brief, pcfg);
  if (!platform) return { id: kol.id, verdict: "skip", verdict_label: VERDICT_LABELS.skip, reasons: ["没有可评估的平台"] };
  const arch = archetypeOf(kol, ccfg);
  const acct = kol.platforms[platform];
  const metrics = (kol.metrics || {})[platform] || {};
  const q = (kol.quality || {})[platform] || {};
  const quality = q.score ?? null;
  const disc = disclosureSummary(kol);
  const hasTopics = brief.topics && Object.keys(brief.topics).length;
  const topicSim = hasTopics ? cosine(brief.topics, kol.topics || {}) : null;
  const matrix = collabMatrix(kol, platform, ccfg, pcfg);
  const byId = Object.fromEntries(matrix.map((m) => [m.collab, m]));

  const skip = [], notes = [];
  let weak = [];
  if ((brief.exclude_archetypes || []).includes(arch)) skip.push(`类型 ${arch} 被 brief 排除`);
  if (disc.undisclosed_confirmed) skip.push("存在已证实的未披露链上收款");
  const floors = brief.floors || {};
  if (floors.min_followers && (acct.followers || 0) < floors.min_followers)
    skip.push(`粉丝数 ${acct.followers} 低于下限 ${floors.min_followers}`);
  const er = metrics.engagement_rate;
  if (floors.min_engagement_rate && er !== undefined && er !== null && er < floors.min_engagement_rate)
    skip.push(`互动率 ${(er * 100).toFixed(2)}% 低于下限 ${(floors.min_engagement_rate * 100).toFixed(2)}%`);
  if (floors.min_quality && quality !== null && quality < floors.min_quality)
    skip.push(`质量分 ${quality} 低于下限 ${floors.min_quality}`);
  if (quality !== null && quality < 35 && !skip.some((s) => s.includes("质量分"))) skip.push(`质量分 ${quality} 过低`);
  const minSim = brief.min_topic_similarity ?? 0.15;
  if (topicSim !== null && topicSim < minSim) skip.push(`受众话题相似度 ${topicSim.toFixed(2)} 低于 ${minSim}`);

  let pick = topPick(arch, matrix, brief, ccfg);
  const monthlyAmbassador = arch === "community_ambassador" && pick === "ambassador";
  if (monthlyAmbassador) notes.push("月费为模型估算，含每月 3 条原创、3 条引用转发及每季度 1 次 Space 或直播。签约前核实大使身份和排他条款。");
  if (quality === null) weak.push("没有互动数据，质量未知");
  else if (quality < 50 && monthlyAmbassador) notes.push(`质量分 ${quality} 偏低，建议先核实社区活跃度和过往活动成果`);
  else if (quality < 50 && arch !== "insider") weak.push(`质量分 ${quality} 偏低`);
  else if (quality < 50) notes.push(`质量分 ${quality} 偏低：帖子互动弱，但项目方成员的价值主要在身份和生态资源`);
  if (disc.undisclosed_alleged) weak.push("有公开调查指称的未披露收款");
  if (arch === "insider" && kol.affiliation) {
    notes.push(`身份：@${kol.affiliation.org} ${kol.affiliation.role}（来自简介）。在职成员合作通常需所属项目方许可，竞品合作可能受限；更适合生态联合活动、Workshop、AMA 嘉宾或长期大使`);
  } else if (kol.affiliation?.tier === "team") {
    notes.push(`身份：@${kol.affiliation.org} ${kol.affiliation.role}（来自简介）。项目方核心人物通常不接付费推广，合作需走官方渠道`);
  } else if (kol.affiliation) {
    notes.push(`身份：@${kol.affiliation.org} 大使（来自简介）。合作前确认是否与其所在生态存在竞争`);
  }

  let verdict;
  if (skip.length) { verdict = "skip"; weak = weak.filter((w) => !w.includes("质量")); }
  else if (weak.length && byId.affiliate && byId.affiliate.recommended !== "no") { verdict = "affiliate_only"; pick = "affiliate"; }
  else if (weak.length) { verdict = "skip"; skip.push("信号偏弱，且该类型不适合返佣"); }
  else if (!pick) { verdict = "skip"; skip.push("该类型没有推荐的合作方式"); }
  else verdict = "go";

  const quote = pick ? byId[pick] : null;
  const roi = quote && !monthlyAmbassador ? estimateRoi(kol, platform, quote, brief, funnel, ccfg) : null;
  let target = null;
  if (verdict === "go" && quote) {
    const budget = brief.budget_per_kol_usd;
    const over = budget && quote.mid > budget;
    const roiBad = arch !== "insider" && roi && roi.roi !== null && roi.roi < 0;
    if (over || roiBad) {
      verdict = "negotiate";
      const caps = [quote.low];
      if (budget) caps.push(budget);
      if (roiBad && roi.break_even_price_usd > 0) caps.push(roi.break_even_price_usd);
      target = r10(Math.min(...caps));
      if (over) {
        notes.push(`模型中位价 $${quote.mid.toFixed(0)} 超出单 KOL 预算 $${Number(budget).toFixed(0)}`);
        const alts = matrix.filter((m) => m.recommended === "yes" && m.collab !== pick).sort((a, b) => a.mid - b.mid);
        if (alts.length) {
          const alt = alts.find((m) => m.mid <= budget) || alts[0];
          notes.push(`替代方案：改为${alt.label}（${alt.collab}），中位价 $${alt.mid.toFixed(0)}`);
        }
      }
      if (roiBad)
        notes.push(`按当前假设 ROI 为 ${Math.round(roi.roi * 100)}%，盈亏平衡价约 $${roi.break_even_price_usd.toFixed(0)}`);
    }
  }
  const isSkip = verdict === "skip";
  return {
    id: kol.id, name: kol.display_name, platform, handle: acct.handle, followers: acct.followers,
    archetype: arch, archetype_label: ccfg.archetypes[arch].label, tool_builder: Boolean(kol.tool_builder),
    quality, quality_flags: q.flags || [], disclosure_flags: disc.flags,
    topic_similarity: topicSim === null ? null : round(topicSim, 3),
    verdict, verdict_label: VERDICT_LABELS[verdict], reasons: [...skip, ...weak, ...notes],
    top_pick: isSkip ? null : pick, quote: isSkip ? null : quote, target_price_usd: target,
    roi: isSkip ? null : roi, matrix,
    weight: wcfg ? kolWeight(kol, platform, wcfg, pcfg, brief) : null,
  };
}

// ---------------------------------------------------------------- rate card
export const TIERS = [
  ["Nano <10k", 5000], ["Micro 10k–50k", 25000], ["Mid 50k–200k", 100000],
  ["Macro 200k–1M", 450000], ["Mega >1M", 1500000],
];

export function rateCardRows(pcfg, platform) {
  const pc = pcfg.platforms[platform];
  const floor = pc.min_price_usd || 0;
  return Object.entries(pc.formats).map(([fmt, [lo, hi]]) => ({
    format: fmt,
    tiers: TIERS.map(([, n]) => {
      const b = billedFollowers(n, pcfg);
      return [Math.max(floor, b / 1000 * lo), Math.max(floor * 1.5, b / 1000 * hi)];
    }),
  }));
}
