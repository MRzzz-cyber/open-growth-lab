// Local stand-in for the X API, for testing the web lookup without spending credits:
//   node worker/mock-server.mjs [port]
// Runs the real worker code with a fake X API behind it, serving GET /v1/x?handle=… with CORS.
import { createServer } from "node:http";
import worker, { Quota, Store } from "./src/index.mjs";

const port = Number(process.argv[2] || 8790);
const user = (handle) => ({
  id: "1", username: handle, name: "Mock · " + handle, created_at: "2021-03-02T00:00:00Z",
  description: "Researching DeFi lending, restaking and L2 rollups. Threads every week.",
  public_metrics: { followers_count: 64000, following_count: 410, tweet_count: 7200, listed_count: 90 },
});
const texts = [
  "🧵 Restaking yield is compressing. What it means for LRT tokenomics (1/9)",
  "Stablecoin supply on L2s hit a new high; lending TVL follows liquidity.",
  "Tokenized T-bills are the quiet RWA winner of the year.",
  "Perp DEX market structure: funding, liquidity and who earns the fees",
  "Data availability costs are the real bottleneck for rollups.",
  "#ad Walking through a lending protocol's new isolated vaults.",
  "Unlock schedules matter more than FDV headlines.",
  "Parallel EVM benchmarks vs real workloads, a short thread 🧵",
  "gm. coffee, then research.",
  "Why stablecoin yields on base lending markets diverge.",
];
const tweets = texts.map((text, i) => ({
  id: String(1000 + i), conversation_id: String(1000 + i), lang: "en", text, created_at: `2026-12-${String(16 - i).padStart(2, "0")}T08:00:00Z`,
  public_metrics: { like_count: 300 + 37 * i, reply_count: 28 + i, retweet_count: 60 + 5 * i, quote_count: 4, bookmark_count: 20, impression_count: 14000 + 900 * i },
}));
globalThis.fetch = async (url) => {
  const u = String(url);
  const m = u.match(/username\/([^?]+)/);
  if (m) return new Response(JSON.stringify({ data: user(m[1]) }));
  return new Response(JSON.stringify({ data: tweets }));
};
// in-memory Durable Object stand-in, so the free quota behaves like production
const mem = new Map();
const quota = new Quota({ storage: {
  get: async (k) => mem.get(k),
  put: async (k, v) => { if (typeof k === "object") for (const [a, b] of Object.entries(k)) mem.set(a, b); else mem.set(k, v); },
  deleteAll: async () => mem.clear(),
} });
const smem = new Map();
const store = new Store({ storage: {
  get: async (k) => smem.get(k),
  put: async (k, v) => { smem.set(k, v); },
  delete: async (k) => { for (const x of [].concat(k)) smem.delete(x); },
  list: async ({ prefix }) => new Map([...smem].filter(([k]) => k.startsWith(prefix))),
} });
const env = {
  X_BEARER_TOKEN: "mock", ALLOWED_ORIGINS: "http://127.0.0.1:8000,http://localhost:8000,http://127.0.0.1:8769",
  FREE_LOOKUPS_PER_IP_PER_DAY: process.env.FREE || "5", DAILY_LOOKUP_LIMIT: "200",
  QUOTA: { idFromName: () => "daily", get: () => ({ fetch: (u, init) => quota.fetch(new Request(u, init)) }) },
  STORE: { idFromName: () => "public", get: () => ({ fetch: (u, init) => store.fetch(new Request(u, init)) }) },
};

createServer(async (req, res) => {
  const r = await worker.fetch(new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers: req.headers }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(await r.text());
}).listen(port, "127.0.0.1", () => console.log(`mock X lookup on http://127.0.0.1:${port}`));
