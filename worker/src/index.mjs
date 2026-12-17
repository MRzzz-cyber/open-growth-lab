// ogl-kol-fetch — a tiny Cloudflare Worker that turns an X handle into
// { profile, posts[] } for the Open Growth Lab web app.
//
// GET /v1/x?handle=<handle>        → profile + up to 10 recent original posts (no replies / reposts)
// GET /health                      → { ok, configured }
//
// Why a worker: X's API needs a secret token and does not allow browser (CORS) calls.
// The token lives only here (secret X_BEARER_TOKEN); the page never sees it.
//
// Plans (X API is pay-per-use, ≈ $0.06 per lookup: 1 user + 10 posts):
//   - free:  FREE_LOOKUPS_PER_IP_PER_DAY new lookups per visitor per day (default 5), and at most
//            DAILY_LOOKUP_LIMIT for the whole site (default 200), paid from the site's token.
//            Counted in the Quota Durable Object; IPs are stored only as salted hashes.
//   - byok:  the visitor sends their own X token in the X-User-Token header. No quota; the token is
//            used for that one request and never stored or logged.
//   - cache: lookups served from the 12h cache are free and never counted.
// Other guards: per-IP rate limit (RATE_LIMITER, 20/min), ALLOWED_ORIGINS, and — the hard cap —
// a monthly spending limit set in the X developer console.

import { summarize } from "./summary.mjs";

const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
const X_API = "https://api.x.com/2";
const POSTS_WANTED = 10;

export function normalizeHandle(raw) {
  let h = String(raw || "").trim();
  const m = h.match(/(?:x\.com|twitter\.com)\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})/i);
  if (m) h = m[1];
  h = h.replace(/^@/, "");
  return HANDLE_RE.test(h) ? h.toLowerCase() : null;
}

export function normalizeX(user, tweets) {
  const pm = user.public_metrics || {};
  const posts = (tweets || []).slice(0, POSTS_WANTED).map((t) => {
    const m = t.public_metrics || {};
    const text = t.note_tweet?.text || t.text || "";
    return {
      id: t.id,
      url: `https://x.com/${user.username}/status/${t.id}`,
      created_at: t.created_at,
      lang: t.lang,
      text,
      likes: m.like_count ?? 0,
      replies: m.reply_count ?? 0,
      reposts: m.retweet_count ?? 0,
      quotes: m.quote_count ?? 0,
      bookmarks: m.bookmark_count ?? 0,
      views: m.impression_count ?? null,
      is_thread: Boolean(t.conversation_id && t.conversation_id === t.id && /🧵|\b1\/\d*\b/u.test(text)),
    };
  });
  return {
    profile: {
      platform: "x",
      handle: `@${user.username}`,
      name: user.name,
      followers: pm.followers_count ?? 0,
      following: pm.following_count ?? 0,
      post_count: pm.tweet_count ?? 0,
      listed: pm.listed_count ?? 0,
      created_at: user.created_at,
      description: user.description || "",
      verified: Boolean(user.verified),
      protected: Boolean(user.protected),
      avatar: user.profile_image_url || null,
    },
    posts,
  };
}

function corsHeaders(origin, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = origin && allowed.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "null",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-User-Token",
    "Vary": "Origin",
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

async function xGet(path, token) {
  const res = await fetch(`${X_API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function lookup(handle, token, own) {
  const u = await xGet(`/users/by/username/${handle}?user.fields=public_metrics,created_at,description,verified,protected,profile_image_url`, token);
  if (u.status === 429) return { error: "X API 限流，请稍后再试", status: 429 };
  if (u.status === 401 || u.status === 403 || u.status === 402) {
    return { error: own ? "你的 X API 密钥无效或额度不足" : "本站的 X API 额度暂时用完了，可以使用自己的密钥", status: own ? 401 : 502 };
  }
  if (!u.body.data) return { error: `找不到账号 @${handle}`, status: 404 };
  const user = u.body.data;
  if (user.protected) return { ...normalizeX(user, []), note: "受保护账号，无法读取帖子" };
  const t = await xGet(`/users/${user.id}/tweets?max_results=${POSTS_WANTED}&exclude=retweets,replies&tweet.fields=public_metrics,created_at,note_tweet,conversation_id,lang`, token);
  if (t.status !== 200 && !t.body.data) return { error: "读取帖子失败", status: 502 };
  return normalizeX(user, t.body.data || []);
}

const today = () => new Date().toISOString().slice(0, 10);

// ------------------------------------------------------------ shared store (Durable Object)
// p:<handle> = raw lookup payload, kept only for the cache TTL (12h) — the limit promised to X.
// s:<handle> = derived public summary (scores, prices, counts; no post text), kept for the board.
export class Store {
  constructor(state) { this.storage = state.storage; }

  async fetch(request) {
    const b = await request.json();
    const now = Date.now();
    if (b.op === "get") {
      const p = await this.storage.get(`p:${b.handle}`);
      if (!p) return Response.json(null);
      if (p.exp <= now) { await this.storage.delete(`p:${b.handle}`); return Response.json(null); }
      return Response.json(p.payload);
    }
    if (b.op === "put") {
      await this.storage.put(`p:${b.handle}`, { payload: b.payload, exp: now + b.ttl * 1000 });
      if (b.summary) await this.storage.put(`s:${b.handle}`, b.summary);
      return Response.json({ ok: true });
    }
    if (b.op === "list") {
      // also sweep raw payloads past their TTL
      const raw = await this.storage.list({ prefix: "p:" });
      const expired = [...raw].filter(([, v]) => v.exp <= now).map(([k]) => k);
      if (expired.length) await this.storage.delete(expired);
      const live = new Set([...raw].filter(([, v]) => v.exp > now).map(([k]) => k.slice(2)));
      const items = [...(await this.storage.list({ prefix: "s:" })).values()].map((s) => ({ ...s, instant: live.has(s.handle) }));
      return Response.json(items);
    }
    if (b.op === "delete") {
      await this.storage.delete([`p:${b.handle}`, `s:${b.handle}`]);
      return Response.json({ ok: true });
    }
    if (b.op === "one") {
      const s = await this.storage.get(`s:${b.handle}`);
      if (!s) return Response.json(null);
      const p = await this.storage.get(`p:${b.handle}`);
      return Response.json({ ...s, instant: Boolean(p && p.exp > now) });
    }
    if (b.op === "live") {
      const raw = await this.storage.list({ prefix: "p:" });
      return Response.json([...raw].filter(([, v]) => v.exp > now).map(([k, v]) => ({ handle: k.slice(2), payload: v.payload, exp: v.exp })));
    }
    if (b.op === "summaries") {
      for (const [h, s] of Object.entries(b.items)) await this.storage.put(`s:${h}`, s);
      return Response.json({ ok: true, updated: Object.keys(b.items).length });
    }
    return Response.json({ ok: false }, { status: 400 });
  }
}

async function storeCall(env, body) {
  const stub = env.STORE.get(env.STORE.idFromName("public"));
  const res = await stub.fetch("https://store.internal/", { method: "POST", body: JSON.stringify(body) });
  return res.json();
}

const hiddenSet = (env) => new Set(String(env.HIDDEN_HANDLES || "").toLowerCase().split(",").map((s) => s.trim().replace(/^@/, "")).filter(Boolean));

// ------------------------------------------------------------ free-plan quota (Durable Object)
// One instance holds today's counters; a Durable Object runs requests one at a time, so the
// check-and-increment cannot race. Yesterday's counters are dropped on the first call of a day.
export class Quota {
  constructor(state) { this.storage = state.storage; }

  async fetch(request) {
    const { op, ip, perIp, global } = await request.json();
    const day = today();
    if ((await this.storage.get("day")) !== day) {
      await this.storage.deleteAll();
      await this.storage.put("day", day);
    }
    const ik = `ip:${ip}`;
    const g = (await this.storage.get("global")) || 0;
    const i = (await this.storage.get(ik)) || 0;
    if (op === "refund") {
      await this.storage.put({ global: Math.max(0, g - 1), [ik]: Math.max(0, i - 1) });
      return Response.json({ ok: true, ipUsed: Math.max(0, i - 1) });
    }
    if (op === "peek") return Response.json({ ok: true, ipUsed: i, globalUsed: g });
    if (g >= global) return Response.json({ ok: false, reason: "global", ipUsed: i });
    if (i >= perIp) return Response.json({ ok: false, reason: "ip", ipUsed: i });
    await this.storage.put({ global: g + 1, [ik]: i + 1 });
    return Response.json({ ok: true, ipUsed: i + 1, globalUsed: g + 1 });
  }
}

async function hashIp(ip, salt) {
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function quotaCall(env, body) {
  const stub = env.QUOTA.get(env.QUOTA.idFromName("daily"));
  const res = await stub.fetch("https://quota.internal/", { method: "POST", body: JSON.stringify(body) });
  return res.json();
}

const TOKEN_RE = /^[A-Za-z0-9%._~+/=-]{20,400}$/;

// Cache: KV when bound (global), otherwise the edge Cache API (per data centre).
const edgeCache = () => (typeof caches !== "undefined" && caches.default ? caches.default : null);
const cacheUrl = (key) => `https://ogl-cache.internal/${encodeURIComponent(key)}`;

async function cacheGet(env, key) {
  if (env.STORE) {
    const hit = await storeCall(env, { op: "get", handle: key.slice(2) });
    if (hit) return hit;
  }
  if (env.KV) return env.KV.get(key, "json");
  const c = edgeCache();
  if (!c) return null;
  const hit = await c.match(cacheUrl(key));
  return hit ? hit.json() : null;
}

async function cachePut(env, key, value, ttl, summarize) {
  if (env.STORE) {
    const handle = key.slice(2);
    let summary = null;
    if (summarize && !hiddenSet(env).has(handle)) {
      try { summary = summarize(value); } catch (err) { console.error("summary failed", err); }
    }
    return storeCall(env, { op: "put", handle, payload: value, ttl: Math.max(60, ttl), summary });
  }
  if (env.KV) return env.KV.put(key, JSON.stringify(value), { expirationTtl: Math.max(60, ttl) });
  const c = edgeCache();
  if (!c) return;
  await c.put(cacheUrl(key), new Response(JSON.stringify(value), {
    headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${Math.max(60, ttl)}` },
  }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const cors = corsHeaders(origin, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return json({ ok: false, error: "method not allowed" }, 405, cors);

    const perIp = Number(env.FREE_LOOKUPS_PER_IP_PER_DAY || 5);
    const globalLimit = Number(env.DAILY_LOOKUP_LIMIT || 200);
    if (url.pathname === "/health") {
      return json({ ok: true, configured: Boolean(env.X_BEARER_TOKEN), free_per_day: perIp }, 200, cors);
    }
    const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (origin && allowed.length && !allowed.includes(origin)) return json({ ok: false, error: "origin not allowed" }, 403, cors);

    if (url.pathname === "/v1/public") {
      if (!env.STORE) return json({ ok: true, items: [] }, 200, cors);
      const hidden = hiddenSet(env);
      const items = (await storeCall(env, { op: "list" })).filter((s) => !hidden.has(s.handle))
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
        .map(({ kol, ...rest }) => rest); // the list stays small; full profiles come from /v1/kol
      return new Response(JSON.stringify({ ok: true, items }), {
        status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60", ...cors },
      });
    }
    // one board entry with its derived profile (no post text) — lets the page open a KOL without an X call
    if (url.pathname === "/v1/kol") {
      const h = normalizeHandle(url.searchParams.get("handle"));
      if (!h) return json({ ok: false, error: "invalid handle" }, 400, cors);
      const item = env.STORE && !hiddenSet(env).has(h) ? await storeCall(env, { op: "one", handle: h }) : null;
      return new Response(JSON.stringify({ ok: true, item }), {
        status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60", ...cors },
      });
    }
    // maintainer: re-score board entries from payloads still inside the 12h cache (after a model change)
    if (url.pathname === "/v1/admin/resummarize") {
      if (!env.STORE || !env.ADMIN_TOKEN || request.headers.get("X-Admin-Token") !== env.ADMIN_TOKEN) {
        return json({ ok: false, error: "forbidden" }, 403, cors);
      }
      const hidden = hiddenSet(env);
      const items = {};
      for (const { handle, payload } of await storeCall(env, { op: "live" })) {
        if (hidden.has(handle)) continue;
        const s = summarize(payload);
        if (s) items[handle] = s;
      }
      return json(await storeCall(env, { op: "summaries", items }), 200, cors);
    }
    if (url.pathname !== "/v1/x") return json({ ok: false, error: "not found" }, 404, cors);

    const handle = normalizeHandle(url.searchParams.get("handle"));
    if (!handle) return json({ ok: false, error: "请输入有效的 X 账号，例如 @vitalikbuterin" }, 400, cors);

    const ttl = Number(env.CACHE_TTL_SECONDS || 43200);
    const key = `x:${handle}`;
    const hit = await cacheGet(env, key);
    if (hit) {
      // a payload from the older per-datacentre cache: copy it into the shared store once
      if (env.STORE && !hit._store) await cachePut(env, key, { ...hit, _store: true }, ttl, summarize);
      const { _store, ...rest } = hit;
      return json({ ok: true, cached: true, ...rest, quota: { plan: "cache" } }, 200, cors);
    }

    // maintainer seeding: skips the free quota and rate limit, uses the site token
    const admin = Boolean(env.ADMIN_TOKEN) && request.headers.get("X-Admin-Token") === env.ADMIN_TOKEN;

    const userToken = (request.headers.get("X-User-Token") || "").trim().replace(/^Bearer\s+/i, "");
    if (userToken && !TOKEN_RE.test(userToken)) return json({ ok: false, error: "X API 密钥格式不对" }, 400, cors);
    const own = Boolean(userToken);
    const token = userToken || env.X_BEARER_TOKEN;
    if (!token) {
      return json({ ok: false, error: "本站还没配置 X API 密钥，可以使用自己的密钥", configured: false, code: "not_configured" }, 503, cors);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (env.RATE_LIMITER && !admin) {
      const { success } = await env.RATE_LIMITER.limit({ key: ip });
      if (!success) return json({ ok: false, error: "请求太频繁，请一分钟后再试" }, 429, cors);
    }

    let quota = { plan: admin ? "admin" : own ? "byok" : "free", per_day: perIp };
    let ipHash = null;
    if (!own && !admin && env.QUOTA) {
      ipHash = await hashIp(ip, env.IP_SALT || "ogl");
      const q = await quotaCall(env, { op: "consume", ip: ipHash, perIp, global: globalLimit });
      if (!q.ok) {
        const msg = q.reason === "ip"
          ? `今天的 ${perIp} 次免费查询已用完。明天再来，或者使用自己的 X API 密钥（不限次数）`
          : "全站今天的免费额度已用完。明天再来，或者使用自己的 X API 密钥";
        return json({ ok: false, error: msg, code: q.reason === "ip" ? "free_quota_exhausted" : "global_quota_exhausted",
          quota: { plan: "free", per_day: perIp, remaining: 0 } }, 429, cors);
      }
      quota = { plan: "free", per_day: perIp, remaining: Math.max(0, perIp - q.ipUsed) };
    }

    const result = await lookup(handle, token, own);
    if (result.error) {
      if (ipHash) {
        const r = await quotaCall(env, { op: "refund", ip: ipHash });
        quota.remaining = Math.max(0, perIp - r.ipUsed);
      }
      return json({ ok: false, error: result.error, quota }, result.status || 502, cors);
    }

    const payload = { source: "x-api", fetched_at: new Date().toISOString(), ...result };
    await cachePut(env, key, { ...payload, _store: true }, ttl, summarize);
    return json({ ok: true, cached: false, ...payload, quota }, 200, cors);
  },
};
