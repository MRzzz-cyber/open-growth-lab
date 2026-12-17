// ogl-kol-fetch — a tiny Cloudflare Worker that turns an X handle into
// { profile, posts[] } for the Open Growth Lab web app.
//
// GET /v1/x?handle=<handle>        → profile + up to 10 recent original posts (no replies / reposts)
// GET /health                      → { ok, configured }
//
// Why a worker: X's API needs a secret token and does not allow browser (CORS) calls.
// The token lives only here (secret X_BEARER_TOKEN); the page never sees it.
//
// Cost guards (X API is pay-per-use, ≈ $0.06 per lookup: 1 user + 10 posts):
//   - results cached for CACHE_TTL_SECONDS (default 12h): in KV if bound, else the edge Cache API
//   - per-IP rate limit (RATE_LIMITER binding, 20/min)
//   - global DAILY_LOOKUP_LIMIT of uncached lookups (default 200/day) — needs the KV binding
//   - only ALLOWED_ORIGINS may call it from a browser
//   - the hard cap: set a monthly spending limit in the X developer console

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
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

async function xGet(path, env) {
  const res = await fetch(`${X_API}${path}`, { headers: { Authorization: `Bearer ${env.X_BEARER_TOKEN}` } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function lookup(handle, env) {
  const u = await xGet(`/users/by/username/${handle}?user.fields=public_metrics,created_at,description,verified,protected,profile_image_url`, env);
  if (u.status === 429) return { error: "X API 限流，请稍后再试", status: 429 };
  if (u.status === 401 || u.status === 403) return { error: "X API 密钥无效或额度不足", status: 502 };
  if (!u.body.data) return { error: `找不到账号 @${handle}`, status: 404 };
  const user = u.body.data;
  if (user.protected) return { ...normalizeX(user, []), note: "受保护账号，无法读取帖子" };
  const t = await xGet(`/users/${user.id}/tweets?max_results=${POSTS_WANTED}&exclude=retweets,replies&tweet.fields=public_metrics,created_at,note_tweet,conversation_id,lang`, env);
  if (t.status !== 200 && !t.body.data) return { error: "读取帖子失败", status: 502 };
  return normalizeX(user, t.body.data || []);
}

const today = () => new Date().toISOString().slice(0, 10);

// Cache: KV when bound (global), otherwise the edge Cache API (per data centre).
const edgeCache = () => (typeof caches !== "undefined" && caches.default ? caches.default : null);
const cacheUrl = (key) => `https://ogl-cache.internal/${encodeURIComponent(key)}`;

async function cacheGet(env, key) {
  if (env.KV) return env.KV.get(key, "json");
  const c = edgeCache();
  if (!c) return null;
  const hit = await c.match(cacheUrl(key));
  return hit ? hit.json() : null;
}

async function cachePut(env, key, value, ttl) {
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

    if (url.pathname === "/health") return json({ ok: true, configured: Boolean(env.X_BEARER_TOKEN) }, 200, cors);
    if (url.pathname !== "/v1/x") return json({ ok: false, error: "not found" }, 404, cors);

    const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (origin && allowed.length && !allowed.includes(origin)) return json({ ok: false, error: "origin not allowed" }, 403, cors);

    const handle = normalizeHandle(url.searchParams.get("handle"));
    if (!handle) return json({ ok: false, error: "请输入有效的 X 账号，例如 @vitalikbuterin" }, 400, cors);

    const ttl = Number(env.CACHE_TTL_SECONDS || 43200);
    const key = `x:${handle}`;
    const hit = await cacheGet(env, key);
    if (hit) return json({ ok: true, cached: true, ...hit }, 200, cors);

    if (!env.X_BEARER_TOKEN) return json({ ok: false, error: "接口还没配置 X API 密钥（X_BEARER_TOKEN）", configured: false }, 503, cors);

    if (env.RATE_LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.RATE_LIMITER.limit({ key: ip });
      if (!success) return json({ ok: false, error: "请求太频繁，请一分钟后再试" }, 429, cors);
    }

    const limit = Number(env.DAILY_LOOKUP_LIMIT || 200);
    const counterKey = `count:${today()}`;
    let used = 0;
    if (env.KV) {
      used = Number(await env.KV.get(counterKey)) || 0;
      if (used >= limit) return json({ ok: false, error: "今日查询额度已用完，明天再试（缓存过的账号仍可查询）" }, 429, cors);
    }

    const result = await lookup(handle, env);
    if (result.error) return json({ ok: false, error: result.error }, result.status || 502, cors);

    const payload = { source: "x-api", fetched_at: new Date().toISOString(), ...result };
    if (env.KV) await env.KV.put(counterKey, String(used + 1), { expirationTtl: 172800 });
    await cachePut(env, key, payload, ttl);
    return json({ ok: true, cached: false, ...payload }, 200, cors);
  },
};
