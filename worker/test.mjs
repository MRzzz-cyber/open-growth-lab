// node worker/test.mjs — unit tests for the fetch worker with a mocked X API and KV.
import worker, { normalizeHandle, normalizeX } from "./src/index.mjs";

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

// ---- request flow with mocked fetch + KV + rate limiter
const calls = [];
globalThis.fetch = async (url) => {
  calls.push(String(url));
  if (String(url).includes("/users/by/username/nobody")) return new Response(JSON.stringify({ errors: [{}] }), { status: 200 });
  if (String(url).includes("/users/by/username/")) return new Response(JSON.stringify({ data: user }), { status: 200 });
  return new Response(JSON.stringify({ data: tweets.slice(0, 10) }), { status: 200 });
};
const store = new Map();
const KV = { get: async (k, t) => { const v = store.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; },
  put: async (k, v) => { store.set(k, v); } };
const env = { X_BEARER_TOKEN: "t", KV, ALLOWED_ORIGINS: "https://mrzzz-cyber.github.io", DAILY_LOOKUP_LIMIT: "2",
  RATE_LIMITER: { limit: async () => ({ success: true }) } };
const req = (q, origin = "https://mrzzz-cyber.github.io") =>
  new Request(`https://w.example/v1/x?handle=${encodeURIComponent(q)}`, { headers: origin ? { Origin: origin } : {} });

let r = await worker.fetch(req("@example_defi"), env);
let b = await r.json();
check(r.status === 200 && b.ok && !b.cached && b.posts.length === 10, "first lookup hits X");
check(r.headers.get("Access-Control-Allow-Origin") === "https://mrzzz-cyber.github.io", "cors header");
check(calls.length === 2, "two X calls (user + tweets)");

r = await worker.fetch(req("example_defi"), env);
b = await r.json();
check(b.cached === true && calls.length === 2, "second lookup served from cache, no X call");

r = await worker.fetch(req("@nobody"), env);
check(r.status === 404, "unknown account -> 404");

r = await worker.fetch(req("@third"), env);
check(r.status === 200, "second uncached lookup ok");
r = await worker.fetch(req("@fourth"), env);
check(r.status === 429, "daily limit enforced");

r = await worker.fetch(req("@example_defi", "https://evil.example"), env);
check(r.status === 403, "foreign origin rejected");

r = await worker.fetch(req("not valid!"), env);
check(r.status === 400, "invalid handle -> 400");

r = await worker.fetch(req("@fresh"), { ...env, X_BEARER_TOKEN: undefined, KV: { get: async () => null, put: async () => {} } });
check(r.status === 503, "missing token -> 503");

r = await worker.fetch(req("@fresh2"), { ...env, RATE_LIMITER: { limit: async () => ({ success: false }) },
  KV: { get: async () => null, put: async () => {} } });
check(r.status === 429, "rate limited -> 429");

r = await worker.fetch(new Request("https://w.example/health"), env);
check((await r.json()).configured === true, "health");

console.log(`${checks - failures}/${checks} worker checks passed`);
process.exit(failures ? 1 : 0);
