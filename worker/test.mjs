// node worker/test.mjs — unit tests for the fetch worker with a mocked X API, cache and quota object.
import worker, { normalizeHandle, normalizeX, Quota } from "./src/index.mjs";

let failures = 0, checks = 0;
const check = (c, m) => { checks++; if (!c) { failures++; console.error("FAIL", m); } };

check(normalizeHandle("@VitalikButerin") === "vitalikbuterin", "strip @ and lowercase");
check(normalizeHandle("https://x.com/example_defi/status/1") === "example_defi", "parse x.com url");
check(normalizeHandle("twitter.com/abc") === "abc", "parse twitter.com url");
check(normalizeHandle("bad handle!") === null, "reject invalid");
check(normalizeHandle("a".repeat(16)) === null, "reject too long");

const user = { id: "42", username: "example_defi", name: "Example", created_at: "2020-01-01T00:00:00Z",
  description: "DeFi research", public_metrics: { followers_count: 85000, following_count: 300, tweet_count: 9000, listed_count: 50 } };
const tweets = Array.from({ length: 12 }, (_, i) => ({ id: String(100 + i), conversation_id: String(100 + i), lang: "en",
  text: i === 0 ? "🧵 Deep dive on restaking (1/8)" : `post ${i} about lending`, created_at: "2026-12-01T00:00:00Z",
  public_metrics: { like_count: 100 + i, reply_count: 10, retweet_count: 20, quote_count: 2, bookmark_count: 5, impression_count: 15000 } }));
const n = normalizeX(user, tweets);
check(n.profile.followers === 85000 && n.profile.handle === "@example_defi", "profile normalized");
check(n.posts.length === 10, "posts capped at 10");
check(n.posts[0].views === 15000 && n.posts[0].reposts === 20, "post metrics mapped");
check(n.posts[0].is_thread === true && n.posts[1].is_thread === false, "thread detection");

// ---- mocks: X API, KV cache, Durable Object quota
const calls = [];
globalThis.fetch = async (url, init) => {
  const auth = init?.headers?.Authorization || "";
  calls.push({ url: String(url), auth });
  if (auth === "Bearer badtoken_badtoken_bad") return new Response(JSON.stringify({ title: "Unauthorized" }), { status: 401 });
  if (String(url).includes("/users/by/username/nobody")) return new Response(JSON.stringify({ errors: [{}] }), { status: 200 });
  if (String(url).includes("/users/by/username/")) return new Response(JSON.stringify({ data: user }), { status: 200 });
  return new Response(JSON.stringify({ data: tweets.slice(0, 10) }), { status: 200 });
};
const memStorage = () => {
  const m = new Map();
  return {
    get: async (k) => m.get(k),
    put: async (k, v) => { if (typeof k === "object") for (const [a, b] of Object.entries(k)) m.set(a, b); else m.set(k, v); },
    deleteAll: async () => m.clear(),
    _map: m,
  };
};
const quotaStorage = memStorage();
const quotaObj = new Quota({ storage: quotaStorage });
const QUOTA = { idFromName: () => "daily", get: () => ({ fetch: (u, init) => quotaObj.fetch(new Request(u, init)) }) };
const store = new Map();
const KV = { get: async (k, t) => { const v = store.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; },
  put: async (k, v) => { store.set(k, v); } };
const env = { X_BEARER_TOKEN: "site-token", KV, QUOTA, ALLOWED_ORIGINS: "https://mrzzz-cyber.github.io",
  FREE_LOOKUPS_PER_IP_PER_DAY: "2", DAILY_LOOKUP_LIMIT: "3", RATE_LIMITER: { limit: async () => ({ success: true }) } };
const req = (q, { origin = "https://mrzzz-cyber.github.io", ip = "1.1.1.1", token } = {}) => {
  const headers = { "CF-Connecting-IP": ip };
  if (origin) headers.Origin = origin;
  if (token) headers["X-User-Token"] = token;
  return new Request(`https://w.example/v1/x?handle=${encodeURIComponent(q)}`, { headers });
};
const call = async (...a) => { const r = await worker.fetch(req(...a), env); return { r, b: await r.json() }; };

let { r, b } = await call("@example_defi");
check(r.status === 200 && b.ok && !b.cached && b.posts.length === 10, "first lookup hits X");
check(b.quota.plan === "free" && b.quota.remaining === 1 && b.quota.per_day === 2, "free quota decremented");
check(r.headers.get("Access-Control-Allow-Origin") === "https://mrzzz-cyber.github.io", "cors header");
check(r.headers.get("Access-Control-Allow-Headers").includes("X-User-Token"), "cors allows token header");
check(calls.length === 2 && calls[0].auth === "Bearer site-token", "two X calls with the site token");

({ r, b } = await call("example_defi"));
check(b.cached === true && b.quota.plan === "cache" && calls.length === 2, "cached lookup is free and not counted");

({ r, b } = await call("@nobody"));
check(r.status === 404 && b.quota.remaining === 1, "failed lookup refunds the quota");

({ r, b } = await call("@second"));
check(r.status === 200 && b.quota.remaining === 0, "second free lookup");
({ r, b } = await call("@third"));
check(r.status === 429 && b.code === "free_quota_exhausted", "per-visitor free quota enforced");
check([...quotaStorage._map.keys()].every((k) => !k.includes("1.1.1.1")), "raw IPs are never stored");

({ r, b } = await call("@third", { ip: "2.2.2.2" }));
check(r.status === 200, "another visitor still has quota");
({ r, b } = await call("@fourth", { ip: "3.3.3.3" }));
check(r.status === 429 && b.code === "global_quota_exhausted", "site-wide daily cap enforced");

const before = calls.length;
({ r, b } = await call("@byok_user", { token: "Bearer user_token_1234567890abcdef" }));
check(r.status === 200 && b.quota.plan === "byok", "own token bypasses the quota");
check(calls[before].auth === "Bearer user_token_1234567890abcdef", "own token is used for the X call");

({ r, b } = await call("@another", { token: "badtoken_badtoken_bad" }));
check(r.status === 401 && b.error.includes("你的"), "bad own token -> clear error");
({ r, b } = await call("@another", { token: "short" }));
check(r.status === 400, "malformed own token -> 400");

({ r, b } = await call("@example_defi", { origin: "https://evil.example" }));
check(r.status === 403, "foreign origin rejected");
({ r, b } = await call("not valid!"));
check(r.status === 400, "invalid handle -> 400");

r = await worker.fetch(req("@fresh"), { ...env, X_BEARER_TOKEN: undefined, KV: { get: async () => null, put: async () => {} } });
check(r.status === 503 && (await r.json()).code === "not_configured", "no site token -> 503");
r = await worker.fetch(req("@fresh", { token: "user_token_1234567890abcdef" }), { ...env, X_BEARER_TOKEN: undefined, KV: { get: async () => null, put: async () => {} } });
check(r.status === 200, "own token works even without a site token");

r = await worker.fetch(req("@fresh2"), { ...env, RATE_LIMITER: { limit: async () => ({ success: false }) },
  KV: { get: async () => null, put: async () => {} } });
check(r.status === 429, "rate limited -> 429");

// counters reset on a new day
await quotaStorage.put("day", "2000-01-01");
({ r, b } = await call("@newday"));
check(r.status === 200 && b.quota.remaining === 1, "quota resets on a new day");

r = await worker.fetch(new Request("https://w.example/health"), env);
const h = await r.json();
check(h.configured === true && h.free_per_day === 2, "health");

console.log(`${checks - failures}/${checks} worker checks passed`);
process.exit(failures ? 1 : 0);
