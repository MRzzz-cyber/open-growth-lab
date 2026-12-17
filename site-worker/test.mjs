// node site-worker/test.mjs — proxy behaviour with a mocked upstream.
import worker from "./src/index.mjs";

let failures = 0, checks = 0;
const check = (c, m) => { checks++; if (!c) { failures++; console.error("FAIL", m); } };

const seen = [];
globalThis.fetch = async (url, init) => {
  seen.push({ url: String(url), init });
  if (String(url).endsWith("/open-growth-lab/docs")) {
    return new Response("", { status: 301, headers: { Location: "https://mrzzz-cyber.github.io/open-growth-lab/docs/", "x-github-request-id": "1" } });
  }
  return new Response("<html>ok</html>", { status: 200, headers: { "Content-Type": "text/html", "x-github-request-id": "1" } });
};

let r = await worker.fetch(new Request("https://open-growth-lab.trade/config/web.json?x=1"));
check(r.status === 200 && (await r.text()) === "<html>ok</html>", "proxies content");
check(seen.at(-1).url === "https://mrzzz-cyber.github.io/open-growth-lab/config/web.json?x=1", "maps path to Pages project");
check(!r.headers.get("x-github-request-id"), "strips upstream headers");
check(r.headers.get("Cache-Control") === "no-cache", "code and config are revalidated, never stale");

r = await worker.fetch(new Request("https://open-growth-lab.trade/docs"));
check(r.status === 301 && r.headers.get("Location") === "https://open-growth-lab.trade/docs/", "rewrites Pages redirects to our domain");

r = await worker.fetch(new Request("https://www.open-growth-lab.trade/#/library"));
check(r.status === 301 && r.headers.get("Location").startsWith("https://open-growth-lab.trade/"), "www -> apex");

r = await worker.fetch(new Request("https://open-growth-lab.trade/", { method: "POST" }));
check(r.status === 405, "only GET/HEAD");

console.log(`${checks - failures}/${checks} site-worker checks passed`);
process.exit(failures ? 1 : 0);
