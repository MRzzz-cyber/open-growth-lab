// model.js — form input <-> KOL object, evaluation, library rows. Pure (no DOM), testable in Node.
import * as K from "./kolkit.js";

const round = (x, d = 0) => { const f = 10 ** d; return Math.round(x * f) / f; };
const isNum = (v) => v !== null && v !== undefined && v !== "" && !Number.isNaN(Number(v));
const n = (v) => (isNum(v) ? Number(v) : null);

export function slugify(s) {
  return String(s || "").toLowerCase().replace(/^@/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** "@Name", "name", "https://x.com/name/status/1" → "name"; null when invalid. Mirrors worker/src. */
export function normalizeHandle(raw) {
  let h = String(raw || "").trim();
  const m = h.match(/(?:x\.com|twitter\.com)\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})/i);
  if (m) h = m[1];
  h = h.replace(/^@/, "");
  return /^[A-Za-z0-9_]{1,15}$/.test(h) ? h.toLowerCase() : null;
}

const LANG_ALIASES = { in: "id", iw: "he", "zh-cn": "zh", "zh-tw": "zh" };
const LANG_IGNORE = new Set(["und", "qme", "qht", "qst", "zxx", "art", "qam", "qct", "qan"]);

/** Languages from X's per-post `lang` (share ≥ 25%), falling back to script detection. */
export function detectLanguages(posts, known) {
  const counts = {};
  let n = 0;
  for (const p of posts || []) {
    let l = String(p.lang || "").toLowerCase();
    l = LANG_ALIASES[l] || l.split("-")[0];
    if (!l || LANG_IGNORE.has(l)) continue;
    counts[l] = (counts[l] || 0) + 1;
    n++;
  }
  let langs = n ? Object.entries(counts).filter(([, c]) => c / n >= 0.25).sort((a, b) => b[1] - a[1]).map(([l]) => l) : [];
  if (!langs.length) {
    const text = (posts || []).map((p) => p.text || "").join(" ");
    const han = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    const kana = (text.match(/[\u3040-\u30ff]/g) || []).length;
    const hangul = (text.match(/[\uac00-\ud7af]/g) || []).length;
    const total = Math.max(1, text.replace(/\s/g, "").length);
    if (kana / total > 0.05) langs.push("ja");
    else if (han / total > 0.15) langs.push("zh");
    if (hangul / total > 0.15) langs.push("ko");
    if (!langs.length) langs.push("en");
  }
  return known ? langs.filter((l) => known.includes(l)) : langs;
}

/** Turn a worker lookup ({profile, posts}) into form input. */
export function inputFromFetched(data, brief, knownLangs) {
  const posts = (data.posts || []).map((p) => JSON.stringify({
    text: p.text, likes: p.likes, replies: p.replies, reposts: p.reposts, quotes: p.quotes,
    views: p.views, is_thread: p.is_thread, created_at: p.created_at,
  }));
  const langs = detectLanguages(data.posts, knownLangs);
  return {
    ...emptyInput(),
    platform: "x",
    handle: data.profile.handle,
    followers: data.profile.followers,
    languages: langs.length ? langs : ["en"],
    posts: posts.join("\n"),
    brief: brief || emptyInput().brief,
    meta: data.profile,
  };
}

export function parsePosts(text) {
  return String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    if (line.startsWith("{")) {
      try { const o = JSON.parse(line); if (o && typeof o === "object") return { text: "", ...o }; } catch { /* plain text */ }
    }
    return { text: line };
  });
}

export const emptyInput = () => ({
  platform: "x", handle: "", followers: null, archetype: "auto", languages: [],
  views: null, likes: null, replies: null, reposts: null, sponsored: null, bot: null,
  posts: "", topics: [], toolBuilder: false, confirmed: 0, alleged: 0,
  brief: { topics: [], languages: [], budget: null, preferred: "", ltv: null, activation: null,
    minFollowers: null, minQuality: null, exclude: [] },
});

export function briefFromInput(b = {}) {
  const brief = { min_topic_similarity: 0.15 };
  if (b.topics?.length) brief.topics = Object.fromEntries(b.topics.map((t) => [t, round(1 / b.topics.length, 4)]));
  if (b.languages?.length) brief.languages = [...b.languages];
  if (isNum(b.budget) && Number(b.budget) > 0) brief.budget_per_kol_usd = Number(b.budget);
  if (b.preferred) brief.preferred_collabs = [b.preferred];
  const product = {};
  if (isNum(b.ltv)) product.ltv_usd = Number(b.ltv);
  if (isNum(b.activation)) product.activation_rate = Number(b.activation) / 100;
  if (Object.keys(product).length) brief.product = product;
  const floors = {};
  if (isNum(b.minFollowers)) floors.min_followers = Number(b.minFollowers);
  if (isNum(b.minQuality)) floors.min_quality = Number(b.minQuality);
  if (Object.keys(floors).length) brief.floors = floors;
  if (b.exclude?.length) brief.exclude_archetypes = [...b.exclude];
  return brief;
}

const NEUTRAL_STYLE = { contract_address_ratio: 0, cashtag_ratio: 0, thread_ratio: 0, avg_length: 0, link_ratio: 0 };

/** Build a KOL object (same schema as data/kols/*.json) from form input.
 *  `base` is the library KOL the form was loaded from (its extra data is kept). */
export function buildKol(input, base, ctx) {
  const p = input.platform;
  const followers = n(input.followers) || 0;
  const posts = parsePosts(input.posts);
  const prof = posts.length ? K.profilePosts(posts, ctx.tax, followers) : null;
  const baseSame = base && base.platforms?.[p] ? base : null;

  const metrics = baseSame ? { ...((base.metrics || {})[p] || {}) } : {};
  const postMetrics = posts.some((x) => x.likes != null || x.views != null || x.replies != null);
  if (postMetrics && followers) {
    Object.assign(metrics, K.engagementMetrics(posts, followers));
  } else if (followers) {
    if ([input.likes, input.replies, input.reposts].some(isNum)) {
      const likes = n(input.likes) || 0, replies = n(input.replies) || 0, reposts = n(input.reposts) || 0;
      metrics.engagement_rate = round((likes + replies + reposts) / followers, 5);
      metrics.reply_ratio = likes ? round(replies / likes, 4) : 0;
    }
    if (isNum(input.views)) {
      metrics.median_views = Number(input.views);
      metrics.view_rate = round(Number(input.views) / followers, 4);
    }
  }
  if (isNum(input.sponsored)) metrics.sponsored_ratio = Number(input.sponsored) / 100;
  if (isNum(input.bot)) metrics.bot_suspect_ratio = Number(input.bot) / 100;

  const bench = K.benchmarksFor(ctx.pricing, p, followers);
  const quality = {};
  if (metrics.engagement_rate !== undefined && metrics.engagement_rate !== null) {
    const [score, flags] = K.qualityScore(metrics, bench);
    quality[p] = { score, flags };
  }

  let topics = prof && Object.keys(prof.topics).length ? prof.topics : null;
  // short posts ("LFG", a bare link) say little: when under 30% of posts match a topic, blend in the bio
  const bio = input.meta?.description || "";
  if (prof && prof.topic_coverage < 0.3 && bio) {
    const hits = ctx.tax.scoreText(bio);
    const bioTotal = Object.values(hits).reduce((a, b) => a + b, 0);
    if (bioTotal) {
      const cov = prof.topic_coverage;
      const mixed = {};
      for (const [t, v] of Object.entries(topics || {})) mixed[t] = v * cov;
      for (const [t, n] of Object.entries(hits)) mixed[t] = (mixed[t] || 0) + (n / bioTotal) * (1 - cov);
      const s = Object.values(mixed).reduce((a, b) => a + b, 0);
      topics = Object.fromEntries(Object.entries(mixed).sort((a, b) => b[1] - a[1]).map(([t, v]) => [t, round(v / s, 4)]));
    }
  }
  if (!topics && input.topics?.length) topics = Object.fromEntries(input.topics.map((t) => [t, round(1 / input.topics.length, 4)]));
  if (!topics) topics = baseSame?.topics || {};

  let archetype = input.archetype && input.archetype !== "auto" ? input.archetype : null;
  if (!archetype) archetype = prof ? prof.archetype : (baseSame?.archetype || K.inferArchetype(NEUTRAL_STYLE, topics, followers));
  if (!input.archetype || input.archetype === "auto") archetype = K.refineArchetype(archetype, bio, followers);
  const affiliation = K.detectAffiliation(bio) || baseSame?.affiliation || null;

  const keptRecords = ((baseSame?.onchain || {}).paid_promotion_records || []).filter((r) => r.disclosed);
  const synth = (status, count) => Array.from({ length: Math.max(0, n(count) || 0) }, () => ({
    status, disclosed: false, source_url: "", note: "entered in web app — add a public source before submitting",
  }));

  const kol = {
    id: slugify(input.handle) || baseSame?.id || "new-kol",
    display_name: baseSame?.display_name || input.meta?.name || input.handle || "新 KOL",
    platforms: { [p]: { handle: input.handle || "", followers } },
    languages: [...(input.languages || [])],
    regions: baseSame?.regions || [],
    archetype,
    tool_builder: Boolean(input.toolBuilder || prof?.tool_builder),
    topics,
    keywords: prof?.keywords || baseSame?.keywords || [],
    cashtags: prof?.cashtags || baseSame?.cashtags || [],
    metrics: Object.keys(metrics).length ? { [p]: metrics } : {},
    quality,
    reported_rates: baseSame?.reported_rates || [],
    onchain: {
      public_wallets: baseSame?.onchain?.public_wallets || [],
      paid_promotion_records: [...keptRecords, ...synth("confirmed", input.confirmed), ...synth("alleged", input.alleged)],
    },
    last_verified: new Date().toISOString().slice(0, 10),
  };
  if (prof) kol.style = { [p]: prof.style };
  if (affiliation) kol.affiliation = affiliation;
  if (input.meta) {
    kol.account = {
      created_at: input.meta.created_at, bio: input.meta.description, following: input.meta.following,
      post_count: input.meta.post_count, verified: input.meta.verified,
    };
  }
  return kol;
}

export function kolToInput(kol, platform, brief) {
  const p = platform || Object.keys(kol.platforms || {})[0] || "x";
  const m = (kol.metrics || {})[p] || {};
  const d = K.disclosureSummary(kol);
  return {
    ...emptyInput(),
    platform: p,
    handle: kol.platforms?.[p]?.handle || "",
    followers: kol.platforms?.[p]?.followers ?? null,
    languages: [...(kol.languages || [])],
    views: m.median_views ?? null,
    sponsored: m.sponsored_ratio != null ? round(m.sponsored_ratio * 100, 1) : null,
    bot: m.bot_suspect_ratio != null ? round(m.bot_suspect_ratio * 100, 1) : null,
    toolBuilder: Boolean(kol.tool_builder),
    confirmed: d.undisclosed_confirmed,
    alleged: d.undisclosed_alleged,
    brief: brief || emptyInput().brief,
  };
}

export function evaluate(kol, platform, brief, ctx) {
  const report = K.analyze(kol, brief, ctx.pricing, ctx.collab, ctx.funnel, ctx.weight, platform);
  const quotes = [];
  if (ctx.pricing.platforms[platform]) {
    for (const f of Object.keys(ctx.pricing.platforms[platform].formats)) {
      try { quotes.push(K.estimatePrice(kol, platform, f, ctx.pricing)); } catch { /* missing followers */ }
    }
  }
  return { report, quotes };
}

export function libraryRows(kols, ctx) {
  const rows = [];
  for (const kol of kols) {
    const arch = K.archetypeOf(kol, ctx.collab);
    const disc = K.disclosureSummary(kol);
    for (const [p, acct] of Object.entries(kol.platforms || {})) {
      if (!ctx.pricing.platforms[p] || !acct.followers) continue;
      let collabQuote = null;
      try { collabQuote = K.priceCollab(kol, p, ctx.collab.archetypes[arch].default_pick, ctx.collab, ctx.pricing); } catch { /* ignore */ }
      const q = (kol.quality || {})[p] || {};
      const hay = [kol.id, kol.display_name, acct.handle, p, arch, ctx.collab.archetypes[arch].label,
        ...(kol.tags || []), ...(kol.keywords || []), ...(kol.cashtags || []), ...(kol.languages || []),
        ...Object.keys(kol.topics || {}).flatMap((t) => [t, ctx.tax.label(t)])].join(" ").toLowerCase();
      rows.push({
        kol, platform: p, handle: acct.handle, followers: acct.followers, archetype: arch,
        archetypeLabel: ctx.collab.archetypes[arch].label,
        weight: K.kolWeight(kol, p, ctx.weight, ctx.pricing), quality: q.score ?? null, collabQuote,
        flags: (q.flags || []).length + disc.flags.length,
        undisclosed: disc.undisclosed_confirmed + disc.undisclosed_alleged, hay,
      });
    }
  }
  return rows;
}

export function filterRows(rows, f, tax) {
  const terms = String(f.q || "").toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (f.platform && r.platform !== f.platform) return false;
    if (f.lang && !(r.kol.languages || []).includes(f.lang)) return false;
    if (f.archetype && r.archetype !== f.archetype) return false;
    if (f.minScore && r.weight.score < Number(f.minScore)) return false;
    if (f.clean && r.undisclosed) return false;
    return terms.every((t) => r.hay.includes(t) ||
      Object.keys(tax.scoreText(t)).some((tid) => (r.kol.topics || {})[tid]));
  }).sort((a, b) => b.weight.score - a.weight.score);
}

export function encodeState(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeState(s) {
  let b = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const bin = atob(b);
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

export function exportableKol(kol) {
  const out = {};
  for (const [k, v] of Object.entries(kol)) if (!k.startsWith("_")) out[k] = v;
  delete out.is_example;
  return out;
}
