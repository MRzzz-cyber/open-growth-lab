// Parity + smoke tests for the web app.
//   python -m kolkit build-web --out _site && node web/parity.test.mjs _site
// Compares web/kolkit.js against values precomputed by the Python package, then smoke-tests
// model.js / render.js so a broken page fails CI instead of production.
import { readFileSync } from "node:fs";
import * as K from "./kolkit.js";
import * as M from "./model.js";
import * as R from "./render.js";

const site = process.argv[2] || "_site";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const cfgs = Object.fromEntries(["taxonomy", "pricing", "collab_types", "funnel", "weight"]
  .map((n) => [n, read(`${site}/config/${n}.json`)]));
const kols = read(`${site}/data/kols.json`);
const fixture = read(`${site}/data/parity.json`);
const ctx = { tax: new K.Taxonomy(cfgs.taxonomy), pricing: cfgs.pricing, collab: cfgs.collab_types,
  funnel: cfgs.funnel, weight: cfgs.weight };

let failures = 0, checks = 0;
function check(cond, msg) { checks++; if (!cond) { failures++; console.error("FAIL", msg); } }
const near = (a, b, tol, msg) => check(a === b || (a !== null && b !== null && Math.abs(a - b) <= tol),
  `${msg}: js=${a} py=${b}`);

// ---------------------------------------------------------------- weight & pricing parity
for (const kol of kols) {
  for (const [p, py] of Object.entries(kol._computed)) {
    const w = K.kolWeight(kol, p, ctx.weight, ctx.pricing);
    near(w.score, py.weight.score, 0.15, `${kol.id}/${p} weight`);
    check(w.grade === py.weight.grade, `${kol.id}/${p} grade ${w.grade} vs ${py.weight.grade}`);
    for (const d of Object.keys(py.weight.dims)) near(w.dims[d], py.weight.dims[d], 0.15, `${kol.id}/${p} dim ${d}`);
    near(w.coverage, py.weight.coverage, 0.005, `${kol.id}/${p} coverage`);
    const fq = py.first_format_quote;
    const q = K.estimatePrice(kol, p, fq.format, ctx.pricing);
    for (const k of ["low", "mid", "high"]) near(q[k], fq[k], 10, `${kol.id}/${p} ${fq.format} ${k}`);
    check(q.confidence === fq.confidence, `${kol.id}/${p} confidence`);
    const cq = py.default_collab_quote;
    const c = K.priceCollab(kol, p, cq.collab, ctx.collab, ctx.pricing);
    for (const k of ["low", "mid", "high"]) near(c[k], cq[k], 10, `${kol.id}/${p} collab ${cq.collab} ${k}`);
    check(c.recommended === cq.recommended, `${kol.id}/${p} collab recommendation`);
  }
}

// ---------------------------------------------------------------- classify / quality parity
const posts = readFileSync(fixture.posts_file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const prof = K.profilePosts(posts, ctx.tax, fixture.followers);
for (const [t, v] of Object.entries(fixture.profile.topics)) near(prof.topics[t] ?? null, v, 0.001, `topic ${t}`);
check(prof.archetype === fixture.profile.archetype, `archetype ${prof.archetype} vs ${fixture.profile.archetype}`);
check(JSON.stringify(prof.keywords) === JSON.stringify(fixture.profile.keywords), `keywords ${prof.keywords} vs ${fixture.profile.keywords}`);
for (const [k, v] of Object.entries(fixture.profile.style)) near(prof.style[k], v, 0.001, `style ${k}`);
const metrics = K.engagementMetrics(posts, fixture.followers);
for (const [k, v] of Object.entries(fixture.metrics)) near(metrics[k], v, Math.max(1e-4, Math.abs(v) * 1e-3), `metric ${k}`);
const [qs, qflags] = K.qualityScore(metrics, K.benchmarksFor(ctx.pricing, "x", fixture.followers));
near(qs, fixture.quality.score, 0.15, "quality score");
check(qflags.length === fixture.quality.flags.length, "quality flags count");

// ---------------------------------------------------------------- analyze parity
for (const kol of kols) {
  const py = fixture.reports[kol.id];
  const r = K.analyze(kol, fixture.brief, ctx.pricing, ctx.collab, ctx.funnel, ctx.weight);
  check(r.verdict === py.verdict, `${kol.id} verdict ${r.verdict} vs ${py.verdict}`);
  check((r.top_pick ?? null) === py.top_pick, `${kol.id} top_pick ${r.top_pick} vs ${py.top_pick}`);
  near(r.quote?.mid ?? null, py.quote_mid, 10, `${kol.id} quote mid`);
  near(r.target_price_usd, py.target_price_usd, 10, `${kol.id} target price`);
  near(r.roi?.roi ?? null, py.roi, 0.011, `${kol.id} roi`);
  near(r.weight.score, py.weight.score, 0.15, `${kol.id} weight (with brief)`);
}

// ---------------------------------------------------------------- web model & render smoke tests
const rows = M.libraryRows(kols, ctx);
check(rows.length >= kols.length, "library rows");
const zh = M.filterRows(rows, { q: "空投" }, ctx.tax);
check(zh.length && zh[0].kol.id === "example-zh-airdrop-educator", "library search 空投");
check(M.filterRows(rows, { clean: true }, ctx.tax).every((r) => !r.undisclosed), "library clean filter");
check(R.renderLibraryRows(rows, ctx.tax).includes("data-eval"), "library render");

const input = { ...M.emptyInput(), handle: "@new_kol", followers: 50000, languages: ["zh"],
  views: 9000, likes: 300, replies: 40, reposts: 50, sponsored: 10,
  posts: "新测试网空投教程，记得交互拿积分\n钱包账户抽象体验 thread 🧵", brief: { ...M.emptyInput().brief, topics: ["airdrop"], budget: 1500 } };
const kol = M.buildKol(input, null, ctx);
check(kol.id === "new-kol" && kol.platforms.x.followers === 50000, "buildKol basics");
check(kol.quality.x && kol.quality.x.score > 0, "buildKol quality");
check(kol.topics.airdrop > 0, "buildKol topics from posts");
const { report, quotes } = M.evaluate(kol, "x", M.briefFromInput(input.brief), ctx);
check(report.weight && report.weight.dims.fit !== null, "evaluate weight with fit");
check(quotes.length === Object.keys(ctx.pricing.platforms.x.formats).length, "evaluate quotes");
const html = R.renderResult({ report, kol, quotes, tax: ctx.tax, wcfg: ctx.weight });
check(html.includes("KOL 权重") && html.includes("全部合作方式") && !html.includes("undefined"), "render result");

const bare = M.buildKol({ ...M.emptyInput(), followers: 3000 }, null, ctx);
const bareEval = M.evaluate(bare, "x", {}, ctx);
check(bareEval.report.weight.coverage < 1, "missing dims lower coverage");
check(!R.renderResult({ ...bareEval, kol: bare, tax: ctx.tax, wcfg: ctx.weight }).includes("undefined"), "render bare");

const base = kols.find((k) => k.id === "example-defi-researcher");
const edited = M.buildKol({ ...M.kolToInput(base, "x"), bot: 50 }, base, ctx);
check(edited.reported_rates.length === base.reported_rates.length, "buildKol keeps base reported_rates");
check(edited.metrics.x.bot_suspect_ratio === 0.5, "buildKol override bot");

const st = { input, base: null, dirty: true };
check(JSON.stringify(M.decodeState(M.encodeState(st))) === JSON.stringify(st), "share state round-trip (unicode)");
check(R.esc('<a href="x">') === "&lt;a href=&quot;x&quot;&gt;", "html escape");
check(!R.renderRateCard("x", K.rateCardRows(ctx.pricing, "x"), K.TIERS, ctx.collab, ctx.pricing, ctx.tax).includes("undefined"), "render rate card");

// ---------------------------------------------------------------- X lookup → form → evaluation
check(M.normalizeHandle("@Example_DeFi") === "example_defi", "normalizeHandle @");
check(M.normalizeHandle("https://x.com/abc/status/1") === "abc", "normalizeHandle url");
check(M.normalizeHandle("no spaces allowed") === null, "normalizeHandle invalid");
check(JSON.stringify(M.detectLanguages([{ lang: "zh" }, { lang: "zh" }, { lang: "en" }, { lang: "und" }])) === '["zh","en"]', "detectLanguages by lang");
check(JSON.stringify(M.detectLanguages([{ text: "今天聊聊以太坊二层的空投" }])) === '["zh"]', "detectLanguages by script");
check(JSON.stringify(M.detectLanguages([{ lang: "in" }], ["en", "id"])) === '["id"]', "detectLanguages alias + known filter");

const fetched = {
  ok: true, cached: false, fetched_at: "2026-12-17T12:00:00Z",
  profile: { platform: "x", handle: "@example_defi", name: "Example DeFi", followers: 85000, following: 300,
    post_count: 9000, created_at: "2019-05-01T00:00:00Z", description: "DeFi research, threads on lending & restaking" },
  posts: posts.slice(0, 8).map((p, i) => ({ ...p, id: String(i), url: `https://x.com/example_defi/status/${i}`,
    created_at: "2026-12-0" + (i + 1) + "T00:00:00Z", lang: "en" })),
};
const fin = M.inputFromFetched(fetched, M.emptyInput().brief, Object.keys(ctx.pricing.language_multipliers));
check(fin.followers === 85000 && fin.handle === "@example_defi" && fin.languages.includes("en"), "inputFromFetched basics");
check(fin.posts.split("\n").length === 8, "inputFromFetched posts as JSONL");
const fk = M.buildKol(fin, null, ctx);
check(fk.display_name === "Example DeFi" && fk.account?.created_at, "buildKol keeps profile meta");
check(fk.quality.x && fk.quality.x.score > 0 && fk.metrics.x.view_rate > 0, "metrics computed from fetched posts");
check(fk.archetype === fixture.profile.archetype || fk.archetype === "researcher", `archetype from posts: ${fk.archetype}`);
const fe = M.evaluate(fk, "x", {}, ctx);
const fhtml = R.renderResult({ ...fe, kol: fk, tax: ctx.tax, wcfg: ctx.weight }) + R.renderPosts(fetched, ctx.tax);
check(fhtml.includes("账号年龄") && fhtml.includes("最近 8 条原创帖子") && !fhtml.includes("undefined"), "render fetched result");
check(R.renderPosts({ posts: [] }, ctx.tax) === "", "renderPosts empty");
for (const [bio, want] of [["DeFi researcher, threads weekly", "researcher"], ["Full-time trader. Perps & TA", "trader"],
  ["Building zk tooling, co-founder @x", "builder"], ["每天分享撸毛教程", "educator"], ["gm", null]]) {
  check(K.archetypeFromBio(bio) === want, `bio hint ${bio} -> ${K.archetypeFromBio(bio)}`);
}
check(K.refineArchetype("generalist", "DeFi analyst") === "researcher" && K.refineArchetype("trader", "DeFi analyst") === "trader", "refineArchetype only overrides generic");
check(M.buildKol({ ...fin, posts: "gm\nhello" }, null, ctx).archetype === "researcher", "bio refines a generic archetype");

// ---------------------------------------------------------------- history (browser-local)
{
  const H = await import("./history.js");
  const fe2 = M.evaluate(fk, "x", {}, ctx);
  const e1 = H.makeEntry(fetched, fe2.report, fk, ctx.tax, "2026-12-17T10:00:00Z");
  check(e1.handle === "example_defi" && e1.grade && e1.pick && e1.data.posts.length === 8, "history entry has summary + raw data");
  let list = H.upsert([], e1);
  list = H.upsert(list, { ...e1, handle: "other", saved_at: "2026-12-17T11:00:00Z" });
  list = H.upsert(list, { ...e1, saved_at: "2026-12-17T12:00:00Z" });
  check(list.length === 2 && list[0].handle === "example_defi", "upsert dedupes and moves to front");
  check(list[0].first_saved_at === "2026-12-17T10:00:00Z", "upsert keeps first lookup time");
  check(H.upsert(list, { ...e1, handle: "x3" }, 2).length === 2, "history capped");
  check(H.remove(list, "other").length === 1, "remove");
  check(H.parse(H.serialize(list)).length === 2 && H.parse("not json").length === 0, "serialize/parse round-trip");
  check(H.parse(H.serialize(list, 10)).length === 1, "serialize trims to budget");
  check(H.filterSort(list, { q: "other" }).length === 1, "history search");
  const csv = H.toCsv(list);
  check(csv.startsWith("\ufeff") && csv.split("\n").length === 4 && csv.includes("@example_defi"), "history csv");
  const reopened = M.buildKol(M.inputFromFetched(e1.data, M.emptyInput().brief, Object.keys(ctx.pricing.language_multipliers)), null, ctx);
  check(M.evaluate(reopened, "x", {}, ctx).report.weight.score === fe2.report.weight.score, "reopening from history reproduces the score offline");
  const hhtml = R.renderHistoryRows(list, Date.parse("2026-12-17T13:00:00Z"));
  check(hhtml.includes("data-open=\"example_defi\"") && hhtml.includes("1 小时前") && !hhtml.includes("undefined"), "render history rows");
  check(R.renderHistoryRows([]).includes("还没有记录"), "render empty history");
  check(R.renderRecent(list).includes("data-recent"), "render recent");
}

// ---------------------------------------------------------------- public board render
{
  const items = [{ handle: "vitalikbuterin", display_handle: "VitalikButerin", name: "vitalik.eth", avatar: null, followers: 7884166,
    score: 84.6, grade: "A", coverage: 0.85, archetype_label: "泛内容 / Generalist", topics: [{ id: "ai_agents", label: "AI x Crypto", share: 0.67 }],
    post_quote: { low: 14240, mid: 24900, high: 35590 }, fetched_at: "2026-12-17T12:00:00Z", instant: true, fresh: true }];
  const cards = R.renderBoardCards(items);
  check(cards.includes('data-kol="vitalikbuterin"') && cards.includes("不计次") && !cards.includes("undefined"), "render board cards");
  check(R.renderBoardPreview(items).includes("#/board") && R.renderBoardPreview([]) === "", "render board preview");
  const rows = R.renderBoardRows(items, Date.parse("2026-12-17T14:00:00Z"));
  check(rows.includes("2 小时前") && rows.includes("$24,900/条") && !rows.includes("undefined"), "render board rows");
  for (const [low, mid, high, expected] of [[1500, 3000, 4500, "$1,000/月"], [4500, 8250, 12000, "$2,750/月"]]) {
    const entry = { ...items[0], pick: { collab: "ambassador", months: 3, low, mid, high } };
    const row = R.renderBoardRows([entry]);
    check(row.includes(expected) && !row.includes("$24,900") && R.boardQuote(entry).mid === mid / 3, "board monthly price and sort key");
  }
  // a board snapshot (derived profile, no posts) evaluates fully in the browser
  const snapKol = { ...M.exportableKol(fk), id: "example_defi" };
  delete snapKol.style;
  const snapEval = M.evaluate(snapKol, "x", {}, ctx);
  check(snapEval.report.weight.score === M.evaluate(fk, "x", {}, ctx).report.weight.score || Math.abs(snapEval.report.weight.score - M.evaluate(fk, "x", {}, ctx).report.weight.score) < 0.01, "snapshot profile reproduces the score");
  const edited = M.buildKol({ ...M.kolToInput(snapKol, "x"), brief: { ...M.emptyInput().brief, budget: 500 } }, snapKol, ctx);
  check(M.evaluate(edited, "x", M.briefFromInput({ ...M.emptyInput().brief, budget: 500 }), ctx).report.verdict, "snapshot works with a brief");
}

console.log(`${checks - failures}/${checks} checks passed`);

// ---------------------------------------------------------------- insiders (mirrors tests/test_kolkit.py test_insider)
{
  const bio = "vincentjin.eth Injective(@injective) APAC DevRel NYU alumni Building @ninjalabscn";
  const a = K.detectAffiliation(bio);
  check(a && a.role === "DevRel" && a.org === "injective", "detectAffiliation");
  check(K.detectAffiliation("Digital Artist | Amb @Injective $INJ")?.tier === "ambassador", "ambassador tier");
  check(K.detectAffiliation("Core Member @lxdao_official")?.tier === "team", "core member is team");
  check(K.refineArchetype("trader", "Ambassador @injective", 700) === "community_ambassador", "ambassador role takes priority");
  check(K.detectAffiliation("Cooking @INJ_Pass | Ambassador @injective")?.org === "injective", "org nearest the role");
  check(K.refineArchetype("news", bio, 812) === "insider" && K.refineArchetype("news", bio, 3e6) === "news", "insider only below mass reach");
  check(!("memecoin" in ctx.tax.scoreText("LFG")), "LFG is not memecoin");
  const posts = ["good jobs! https://t.co/a", "LFG https://t.co/b", "lets build together! https://t.co/c", "see ya in Bangkok! https://t.co/d"]
    .map((text) => JSON.stringify({ text, likes: 8, replies: 1, reposts: 1, views: 250 })).join("\n");
  const inp = { ...M.emptyInput(), handle: "@chuhan", followers: 812, languages: ["en"], posts,
    meta: { handle: "@chuhan", name: "Chuhan", description: bio, followers: 812 } };
  const k = M.buildKol(inp, null, ctx);
  check(k.archetype === "insider" && k.affiliation?.org === "injective", `insider from bio: ${k.archetype}`);
  check(k.topics.infra_l1_l2 > 0 && !k.topics.memecoin, `topics from bio: ${JSON.stringify(k.topics)}`);
  const ev = M.evaluate(k, "x", {}, ctx);
  check(ev.report.top_pick === "ambassador" && ev.report.quote.per_month_mid >= 2000, `insider pick ${ev.report.top_pick} ${ev.report.quote?.per_month_mid}`);
  check(ev.quotes.find((q) => q.format === "post").low >= 300, "insider post floor");
  check(ev.report.target_price_usd === null, "no reach-based counter-offer for insiders");
  check(R.renderResult({ ...ev, kol: k, tax: ctx.tax, wcfg: ctx.weight }).includes("@injective"), "profile shows affiliation");
  const amb = M.buildKol({ ...inp, followers: 4884, meta: { ...inp.meta, followers: 4884,
    description: "Digital Artist & Trader | Amb @Injective $INJ | member of @Imperial_Alpha_" } }, null, ctx);
  amb.quality.x.score = 56.2;
  const result = M.evaluate(amb, "x", {}, ctx);
  const r = result.report;
  check(amb.archetype === "community_ambassador" && amb.affiliation.org === "Injective", "Maryam role");
  check(r.top_pick === "ambassador" && r.quote.low === 1500 && r.quote.high === 4500, "three-month ambassador estimate");
  check(r.verdict === "go" && r.roi === null && r.target_price_usd === null, "no exposure counter-offer");
  const html = R.renderResult({ ...result, kol: amb, tax: ctx.tax, wcfg: ctx.weight });
  check(html.includes("$500–1,500") && html.includes("3 个月总价") && !html.includes("建议还价"), "monthly vs total");
  check(M.evaluate(amb, "x", { budget_per_kol_usd: 1200 }, ctx).report.target_price_usd === 1200, "total budget cap");
  amb.quality.x.score = 34;
  check(M.evaluate(amb, "x", {}, ctx).report.verdict === "skip", "quality threshold still applies");
  console.log(`${checks - failures}/${checks} checks passed (incl. insiders and ambassadors)`);
}
process.exit(failures ? 1 : 0);
