// ogl-site — serves the GitHub Pages build on a custom domain.
// Pages stays the only build/deploy pipeline; this worker just proxies it (with a short edge cache),
// so pushing to main keeps updating the custom domain with no extra credentials.

export const UPSTREAM = "https://mrzzz-cyber.github.io/open-growth-lab";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const upstream = env?.UPSTREAM || UPSTREAM;

    // www → apex
    if (url.hostname.startsWith("www.")) {
      url.hostname = url.hostname.slice(4);
      return Response.redirect(url.toString(), 301);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const res = await fetch(upstream + url.pathname + url.search, {
      method: request.method,
      headers: { "User-Agent": request.headers.get("User-Agent") || "ogl-site", Accept: request.headers.get("Accept") || "*/*" },
      redirect: "manual",
      cf: { cacheEverything: true, cacheTtl: 300 },
    });

    const headers = new Headers(res.headers);
    // keep redirects (e.g. "/dir" → "/dir/") on our own domain
    const loc = headers.get("Location");
    if (loc) {
      const target = new URL(loc, upstream + url.pathname);
      const base = new URL(upstream);
      if (target.host === base.host && target.pathname.startsWith(base.pathname)) {
        headers.set("Location", `${url.origin}${target.pathname.slice(base.pathname.length) || "/"}${target.search}`);
      }
    }
    for (const h of ["x-github-request-id", "x-fastly-request-id", "x-served-by", "x-cache", "x-cache-hits", "x-timer", "via"]) headers.delete(h);
    // HTML, scripts, styles and config change with every deploy and are not versioned in their URLs:
    // make browsers revalidate (cheap 304s) instead of running a stale mix of old and new files.
    if (/(\/|\.html|\.js|\.mjs|\.css|\.json)$/.test(url.pathname)) headers.set("Cache-Control", "no-cache");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  },
};
