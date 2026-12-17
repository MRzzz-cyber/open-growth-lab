// history.js — lookup history kept in this browser only (pure helpers; storage is done by app.js).
// Each entry stores the evaluated summary AND the raw lookup payload, so reopening an entry
// re-computes locally without calling the X API or spending a free lookup.

export const HISTORY_KEY = "ogl.history.v1";
export const HISTORY_MAX = 100;

const VERDICT_TEXT = { go: "合作", negotiate: "可以谈", affiliate_only: "只给返佣", skip: "跳过" };

export function makeEntry(data, report, kol, tax, now = new Date().toISOString()) {
  const handle = String(data.profile.handle || "").replace(/^@/, "").toLowerCase();
  const q = report.quote;
  const topics = Object.entries(kol.topics || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => tax.label(t));
  return {
    handle,
    name: data.profile.name || handle,
    followers: data.profile.followers,
    archetype: report.archetype,
    archetype_label: report.archetype_label,
    topics,
    score: report.weight?.score ?? null,
    grade: report.weight?.grade ?? null,
    coverage: report.weight?.coverage ?? null,
    quality: report.quality,
    verdict: report.verdict,
    verdict_text: VERDICT_TEXT[report.verdict] || report.verdict,
    pick: q ? { collab: q.collab, label: q.label, low: q.low, mid: q.mid, high: q.high } : null,
    fetched_at: data.fetched_at || now,
    saved_at: now,
    data: { profile: data.profile, posts: data.posts, fetched_at: data.fetched_at, source: data.source },
  };
}

/** Newest first, one entry per handle, capped. Keeps the first time it was looked up. */
export function upsert(list, entry, max = HISTORY_MAX) {
  const prev = (list || []).find((e) => e.handle === entry.handle);
  const merged = prev ? { ...entry, first_saved_at: prev.first_saved_at || prev.saved_at } : { ...entry, first_saved_at: entry.saved_at };
  return [merged, ...(list || []).filter((e) => e.handle !== entry.handle)].slice(0, max);
}

export function remove(list, handle) {
  return (list || []).filter((e) => e.handle !== handle);
}

export function parse(raw) {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter((e) => e && e.handle && e.data?.profile) : [];
  } catch {
    return [];
  }
}

/** Serialise, dropping the oldest entries until it fits a storage budget (bytes). */
export function serialize(list, budget = 2_000_000) {
  let items = [...(list || [])];
  let s = JSON.stringify(items);
  while (s.length > budget && items.length > 1) {
    items = items.slice(0, -1);
    s = JSON.stringify(items);
  }
  return s;
}

export function filterSort(list, { q = "", sort = "recent" } = {}) {
  const terms = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const rows = (list || []).filter((e) => {
    const hay = [e.handle, e.name, e.archetype_label, e.verdict_text, ...(e.topics || [])].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
  const by = {
    recent: (a, b) => String(b.saved_at).localeCompare(String(a.saved_at)),
    score: (a, b) => (b.score ?? -1) - (a.score ?? -1),
    followers: (a, b) => (b.followers ?? 0) - (a.followers ?? 0),
    price: (a, b) => (b.pick?.mid ?? -1) - (a.pick?.mid ?? -1),
  }[sort] || (() => 0);
  return rows.sort(by);
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(list) {
  const head = ["handle", "name", "followers", "weight", "grade", "data_coverage", "quality", "archetype", "topics",
    "verdict", "top_pick", "price_low_usd", "price_mid_usd", "price_high_usd", "fetched_at", "saved_at"];
  const rows = (list || []).map((e) => [
    `@${e.handle}`, e.name, e.followers, e.score, e.grade, e.coverage, e.quality, e.archetype_label,
    (e.topics || []).join(" / "), e.verdict_text, e.pick?.label, e.pick?.low, e.pick?.mid, e.pick?.high,
    e.fetched_at, e.saved_at,
  ].map(csvCell).join(","));
  return "\ufeff" + [head.join(","), ...rows].join("\n") + "\n";
}
