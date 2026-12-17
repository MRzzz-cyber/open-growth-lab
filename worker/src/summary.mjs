// summary.mjs — score a lookup on the server with the same code the web app uses
// (web/kolkit.js + web/model.js + config/*.json), so public board entries cannot be faked
// by a browser. Only derived numbers are kept; post texts are never stored past the cache TTL.
import * as K from "../../web/kolkit.js";
import * as M from "../../web/model.js";
import taxonomy from "../../config/taxonomy.json" with { type: "json" };
import pricing from "../../config/pricing.json" with { type: "json" };
import collab from "../../config/collab_types.json" with { type: "json" };
import funnel from "../../config/funnel.json" with { type: "json" };
import weight from "../../config/weight.json" with { type: "json" };

const ctx = { tax: new K.Taxonomy(taxonomy), pricing, collab, funnel, weight };
export const MIN_POSTS = 3;

export function summarize(payload, now = new Date().toISOString()) {
  const profile = payload?.profile;
  if (!profile || profile.protected || (payload.posts || []).length < MIN_POSTS) return null;
  const input = M.inputFromFetched(payload, M.emptyInput().brief, Object.keys(pricing.language_multipliers));
  input.meta = profile;
  const kol = M.buildKol(input, null, ctx);
  const { report, quotes } = M.evaluate(kol, "x", {}, ctx);
  if (!report.weight) return null;
  const post = quotes.find((q) => q.format === "post");
  const topics = Object.entries(kol.topics || {}).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([id, share]) => ({ id, label: ctx.tax.label(id), share: Math.round(share * 100) / 100 }));
  return {
    handle: String(profile.handle).replace(/^@/, "").toLowerCase(),
    display_handle: String(profile.handle).replace(/^@/, ""),
    name: profile.name || profile.handle,
    avatar: profile.avatar || null,
    followers: profile.followers,
    account_created_at: profile.created_at || null,
    score: report.weight.score,
    grade: report.weight.grade,
    coverage: report.weight.coverage,
    dims: report.weight.dims,
    archetype: report.archetype,
    archetype_label: report.archetype_label,
    topics,
    quality: report.quality,
    post_quote: post ? { low: post.low, mid: post.mid, high: post.high } : null,
    pick: report.quote ? { collab: report.quote.collab, label: report.quote.label, low: report.quote.low, mid: report.quote.mid, high: report.quote.high, months: report.quote.months } : null,
    languages: kol.languages,
    posts_analyzed: (payload.posts || []).length,
    fetched_at: payload.fetched_at || now,
    model_version: pricing.version,
    // Derived KOL profile (topic shares, engagement metrics, quality, archetype, matched keywords):
    // enough for the browser to re-run the full evaluation for 7 days without the posts.
    kol: derivedProfile(kol, profile),
  };
}

function derivedProfile(kol, profile) {
  const out = M.exportableKol(kol);
  out.display_name = profile.name || out.display_name;
  out.account = { created_at: profile.created_at || null, post_count: profile.post_count ?? null, following: profile.following ?? null };
  delete out.onchain; // nothing on-chain comes from a lookup
  return out;
}
