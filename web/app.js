// app.js — DOM wiring. All computation lives in kolkit.js / model.js; all HTML in render.js.
import * as K from "./kolkit.js";
import * as M from "./model.js";
import * as R from "./render.js";
import * as H from "./history.js";

const $ = (id) => document.getElementById(id);
const ctx = {};
const state = { base: null, dirty: false, kols: [], rows: [], history: [], board: [] };

async function loadJSON(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

// ------------------------------------------------------------------ chips
function makeChips(container, items) {
  container.innerHTML = items.map(([v, label]) =>
    `<button type="button" class="chip" data-v="${R.esc(v)}">${R.esc(label)}</button>`).join("");
  container.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    b.classList.toggle("on");
    onFormChange();
  });
}
const getChips = (c) => [...c.querySelectorAll(".chip.on")].map((b) => b.dataset.v);
const setChips = (c, values) => c.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", values.includes(b.dataset.v)));

// ------------------------------------------------------------------ form <-> input
const numVal = (id) => ($(id).value === "" ? null : Number($(id).value));
const setVal = (id, v) => { $(id).value = v === null || v === undefined ? "" : v; };

function readInput() {
  return {
    platform: $("f-platform").value, handle: $("f-handle").value.trim(), followers: numVal("f-followers"),
    archetype: $("f-archetype").value, languages: getChips($("f-languages")),
    views: numVal("f-views"), likes: numVal("f-likes"), replies: numVal("f-replies"), reposts: numVal("f-reposts"),
    sponsored: numVal("f-sponsored"), bot: numVal("f-bot"), posts: $("f-posts").value,
    topics: getChips($("f-topics")), toolBuilder: $("f-toolbuilder").checked,
    confirmed: numVal("f-confirmed") || 0, alleged: numVal("f-alleged") || 0,
    brief: {
      topics: getChips($("b-topics")), languages: getChips($("b-languages")), budget: numVal("b-budget"),
      preferred: $("b-preferred").value, ltv: numVal("b-ltv"), activation: numVal("b-activation"),
      minFollowers: numVal("b-minfollowers"), minQuality: numVal("b-minquality"), exclude: getChips($("b-exclude")),
    },
  };
}

function writeInput(i) {
  $("f-platform").value = i.platform; setVal("f-handle", i.handle); setVal("f-followers", i.followers);
  $("f-archetype").value = i.archetype || "auto"; setChips($("f-languages"), i.languages || []);
  for (const k of ["views", "likes", "replies", "reposts", "sponsored", "bot"]) setVal(`f-${k}`, i[k]);
  $("f-posts").value = i.posts || ""; setChips($("f-topics"), i.topics || []);
  $("f-toolbuilder").checked = Boolean(i.toolBuilder);
  setVal("f-confirmed", i.confirmed || 0); setVal("f-alleged", i.alleged || 0);
  const b = i.brief || {};
  setChips($("b-topics"), b.topics || []); setChips($("b-languages"), b.languages || []);
  setVal("b-budget", b.budget); $("b-preferred").value = b.preferred || ""; setVal("b-ltv", b.ltv);
  setVal("b-activation", b.activation); setVal("b-minfollowers", b.minFollowers); setVal("b-minquality", b.minQuality);
  setChips($("b-exclude"), b.exclude || []);
}

// ------------------------------------------------------------------ evaluate
let timer = null;
function onFormChange(e) {
  if (e && e.target && ["f-load", "q-handle", "k-token"].includes(e.target.id)) return;
  if (state.base) state.dirty = true;
  clearTimeout(timer);
  timer = setTimeout(renderEvaluation, 120);
}

// the last X lookup belongs to the form only while the handle and platform still match it
function fetchedFor(input) {
  const f = state.fetched;
  return f && input.platform === "x" && M.normalizeHandle(input.handle) === M.normalizeHandle(f.profile.handle) ? f : null;
}

function currentKol(input) {
  if (state.base && !state.dirty) return state.base;
  if (!input.followers) return null;
  const f = fetchedFor(input);
  if (f) input.meta = f.profile;
  return M.buildKol(input, state.base, ctx);
}

function renderEvaluation() {
  if (state.loading) return;
  const input = readInput();
  const kol = currentKol(input);
  if (!kol) {
    // with a public board, the cards themselves are the call to action; the empty hint is only for a cold start
    $("result").innerHTML = state.board.length ? R.renderBoardPreview(state.board) : R.renderEmpty();
    return;
  }
  const platform = kol.platforms[input.platform] ? input.platform : Object.keys(kol.platforms)[0];
  try {
    const { report, quotes } = M.evaluate(kol, platform, M.briefFromInput(input.brief), ctx);
    state.lastKol = kol;
    const f = fetchedFor(input);
    $("result").innerHTML = R.renderResult({ report, kol, quotes, tax: ctx.tax, wcfg: ctx.weight,
      posts: f ? R.renderPosts(f, ctx.tax) : "" });
    if (f) saveHistory(H.upsert(state.history, H.makeEntry(f, report, kol, ctx.tax)));
  } catch (err) {
    $("result").innerHTML = `<div class="card error">计算出错：${R.esc(err.message)}</div>`;
    console.error(err);
  }
}

// ------------------------------------------------------------------ X lookup
const TOKEN_KEY = "ogl.xToken";
const savedToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };

function renderKeyState() {
  const has = Boolean(savedToken());
  $("k-state").textContent = has ? "已启用 · 不限次数" : "不限次数";
  $("k-state").classList.toggle("on", has);
}

function idleStatus() {
  const free = ctx.web.free_lookups_per_day ?? 5;
  return savedToken()
    ? "回车即可 · 使用你自己的 X API 密钥，不限次数"
    : `回车即可 · 每天免费 ${free} 次新查询 · 查过的账号 ${ctx.web.cache_hours ?? 12} 小时内不计次`;
}

function quotaText(q) {
  if (!q) return "";
  if (q.plan === "history") return "历史记录 · 不计次";
  if (q.plan === "cache") return "缓存 · 不计次";
  if (q.plan === "byok") return "你的密钥";
  if (q.plan === "free" && q.remaining !== undefined) return `今日免费还剩 ${q.remaining}/${q.per_day} 次`;
  return "免费";
}

function setStatus(html, cls = "") {
  $("q-status").className = `quick-status ${cls}`;
  $("q-status").innerHTML = html;
}

// ------------------------------------------------------------------ history (this browser only)
function loadHistory() {
  try { state.history = H.parse(localStorage.getItem(H.HISTORY_KEY)); } catch { state.history = []; }
}

function saveHistory(list) {
  state.history = list;
  try { localStorage.setItem(H.HISTORY_KEY, H.serialize(list)); } catch { /* storage full or disabled */ }
  renderHistoryChrome();
}

function renderHistoryChrome() {
  $("n-history").textContent = String(state.history.length).padStart(2, "0");
  $("q-recent").innerHTML = R.renderRecent(state.history);
  if (!$("tab-history").hidden) renderHistory();
}

function renderHistory() {
  const rows = H.filterSort(state.history, { q: $("h-q").value, sort: $("h-sort").value });
  $("h-rows").innerHTML = R.renderHistoryRows(rows);
}

// show the evaluate tab for a handle without triggering a new lookup
function goEvaluate(handle) {
  state.lookedUp = handle;
  history.replaceState(null, "", `#/evaluate?h=${handle}`);
  route();
}

// ------------------------------------------------------------------ public board (shared, server-side summaries)
const BOARD_SORT = {
  score: (a, b) => (b.score ?? 0) - (a.score ?? 0),
  followers: (a, b) => (b.followers ?? 0) - (a.followers ?? 0),
  price: (a, b) => (R.boardQuote(b)?.mid ?? 0) - (R.boardQuote(a)?.mid ?? 0),
  recent: (a, b) => String(b.fetched_at).localeCompare(String(a.fetched_at)),
};

async function loadBoard() {
  const endpoint = (ctx.web.fetch_endpoint || "").replace(/\/$/, "");
  if (!endpoint) return;
  try {
    const res = await fetch(`${endpoint}/v1/public`);
    const data = await res.json();
    state.board = (Array.isArray(data.items) ? data.items : []).map((e) => ({ ...e, fresh: Boolean(e.instant) || isFresh(e) }));
  } catch { state.board = []; }
  $("n-board").textContent = String(state.board.length).padStart(2, "0");
  if (!$("tab-board").hidden) renderBoard();
  if (!$("tab-evaluate").hidden && !state.lastKol && !state.loading) renderEvaluation();
}

function renderBoard() {
  const terms = $("b-q").value.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = state.board.filter((e) => {
    const hay = [e.handle, e.name, e.archetype_label, ...(e.topics || []).map((t) => t.label)].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  }).sort(BOARD_SORT[$("b-sort").value] || BOARD_SORT.score);
  $("b-rows").innerHTML = R.renderBoardRows(rows);
}

function openFromBoard(handle) {
  goEvaluate(handle);
  lookupHandle(handle);
}

function openFromHistory(handle) {
  const e = state.history.find((x) => x.handle === handle);
  if (!e) return;
  goEvaluate(handle);
  state.fetched = { ...e.data, ok: true, cached: true, quota: { plan: "history" } };
  state.base = null;
  state.dirty = false;
  $("f-load").value = "";
  $("q-handle").value = `@${handle}`;
  writeInput(M.inputFromFetched(e.data, readInput().brief, Object.keys(ctx.pricing.language_multipliers)));
  setStatus(`<b>@${R.esc(handle)}</b> · ${R.fmtNum(e.followers)} 粉丝 · 历史记录 · 数据读取于 ${R.esc(R.timeAgo(e.fetched_at))} · 不计次`, "ok");
  renderEvaluation();
}

function refreshFromHistory(handle) {
  goEvaluate(handle);
  lookupHandle(handle, undefined, { force: true });
}

const freshDays = () => ctx.web.board_fresh_days ?? 7;
const isFresh = (e) => Boolean(e?.fetched_at) && Date.now() - Date.parse(e.fetched_at) < freshDays() * 864e5;

// open a public-board evaluation (derived profile, no posts) without calling X
function openSnapshot(item, handle, briefOverride) {
  state.fetched = null;
  state.base = { ...item.kol, id: handle, is_example: false };
  state.dirty = false;
  $("f-load").value = "";
  writeInput(M.kolToInput(state.base, "x", briefOverride || readInput().brief));
  setStatus(`<b>@${R.esc(item.display_handle || handle)}</b> · ${R.fmtNum(item.followers)} 粉丝 · 公共榜单 · 评估于 ${R.esc(R.timeAgo(item.fetched_at))} · 不计次 · <a href="#" data-latest="${R.esc(handle)}">读取最新帖子</a>`, "ok");
  history.replaceState(null, "", `#/evaluate?h=${handle}`);
  state.lookedUp = handle;
}

async function lookupHandle(raw, briefOverride, { force = false } = {}) {
  const handle = M.normalizeHandle(raw);
  if (!handle) { setStatus("请输入有效的 X 账号，例如 @vitalikbuterin", "err"); return; }
  $("q-handle").value = `@${handle}`;
  const endpoint = (ctx.web.fetch_endpoint || "").replace(/\/$/, "");
  if (!endpoint) {
    setStatus("自动识别接口还没有配置，请先在下方手动填写", "err");
    $("manual").open = true;
    return;
  }
  state.loading = true;
  $("q-go").disabled = true;
  $("q-go").textContent = "读取中…";
  setStatus(`正在读取 @${R.esc(handle)} 的最近帖子…`);
  $("result").innerHTML = R.renderLoading(handle);
  try {
    // 1) a recent public-board evaluation: open it for free (posts themselves are only cached 12h)
    if (!force) {
      const snap = await fetch(`${endpoint}/v1/kol?handle=${encodeURIComponent(handle)}`).then((r) => r.json()).catch(() => null);
      const item = snap?.item;
      if (item?.kol && !item.instant && isFresh(item)) { openSnapshot(item, handle, briefOverride); return; }
    }
    // 2) otherwise read X (served from the shared 12h cache when someone looked it up recently)
    const token = savedToken();
    const res = await fetch(`${endpoint}/v1/x?handle=${encodeURIComponent(handle)}`,
      token ? { headers: { "X-User-Token": token } } : undefined);
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!data.ok) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.code = data.code;
      err.unconfigured = data.configured === false;
      throw err;
    }
    state.fetched = data;
    state.base = null;
    state.dirty = false;
    $("f-load").value = "";
    const brief = briefOverride || readInput().brief;
    writeInput(M.inputFromFetched(data, brief, Object.keys(ctx.pricing.language_multipliers)));
    setStatus(`<b>@${R.esc(handle)}</b> · ${R.fmtNum(data.profile.followers)} 粉丝 · ${data.posts.length} 条帖子 · ${quotaText(data.quota)}`, "ok");
    history.replaceState(null, "", `#/evaluate?h=${handle}`);
    state.lookedUp = handle;
    if (!data.cached) setTimeout(loadBoard, 1500); // a fresh lookup lands on the public board
  } catch (err) {
    setStatus(R.esc(err.message || "读取失败"), "err");
    // out of free lookups (or the site has no token): offer the own-key option right there
    if (["free_quota_exhausted", "global_quota_exhausted", "not_configured"].includes(err.code) || err.unconfigured) {
      $("keybox").open = true;
    }
    if (err.unconfigured && !savedToken()) $("manual").open = true;
  } finally {
    state.loading = false;
    $("q-go").disabled = false;
    $("q-go").textContent = "识别";
    renderEvaluation();
  }
}

function loadKol(id, platform) {
  const kol = state.kols.find((k) => k.id === id);
  if (!kol) return;
  state.base = kol;
  state.dirty = false;
  $("f-load").value = id;
  writeInput(M.kolToInput(kol, platform, readInput().brief));
  renderEvaluation();
}

function toast(msg) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 1800);
}

// ------------------------------------------------------------------ library / rate card / about
function renderLibrary() {
  const f = {
    q: $("l-q").value, platform: $("l-platform").value, lang: $("l-lang").value,
    archetype: $("l-archetype").value, minScore: $("l-grade").value, clean: $("l-clean").checked,
  };
  $("l-rows").innerHTML = R.renderLibraryRows(M.filterRows(state.rows, f, ctx.tax), ctx.tax);
}

function renderRateCard() {
  const p = $("r-platform").value;
  $("r-body").innerHTML = R.renderRateCard(p, K.rateCardRows(ctx.pricing, p), K.TIERS, ctx.collab, ctx.pricing, ctx.tax);
}

function renderAbout() {
  const w = ctx.weight;
  $("a-dims").innerHTML = `<div class="table-wrap"><table><tr><th>维度</th><th>权重</th><th>怎么算</th></tr>${
    Object.keys(w.weights).map((k) => `<tr><td><b>${R.esc(w.labels[k])}</b></td><td>${Math.round(w.weights[k] * 100)}%</td>
      <td>${R.esc(w.descriptions[k])}</td></tr>`).join("")}</table></div>`;
  $("a-grades").textContent = w.grades.map((g) => `${g.grade} ≥ ${g.min}`).join(" · ");
}

// ------------------------------------------------------------------ routing
function route() {
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const tab = ["evaluate", "board", "library", "history", "ratecard", "about"].includes(path) ? path : "evaluate";
  document.querySelectorAll(".tab").forEach((s) => { s.hidden = s.id !== `tab-${tab}`; });
  document.querySelectorAll("nav a[data-tab]").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
  window.scrollTo(0, 0);
  if (tab === "history") renderHistory();
  if (tab === "board") renderBoard();
  const params = new URLSearchParams(query || "");
  const h = params.get("h");
  if (tab === "evaluate" && h && M.normalizeHandle(h) !== state.lookedUp) {
    let brief;
    try { brief = params.get("b") ? M.decodeState(params.get("b")) : undefined; } catch { brief = undefined; }
    if (brief) writeInput({ ...readInput(), brief });
    state.lookedUp = M.normalizeHandle(h);
    lookupHandle(h, brief);
    return;
  }
  const s = params.get("s");
  if (tab === "evaluate" && s && s !== state.restored) {
    try {
      const saved = M.decodeState(s);
      state.restored = s;
      state.base = saved.base ? state.kols.find((k) => k.id === saved.base) || null : null;
      state.dirty = Boolean(saved.dirty);
      $("f-load").value = state.base ? state.base.id : "";
      writeInput({ ...M.emptyInput(), ...saved.input });
      renderEvaluation();
    } catch { toast("分享链接无法解析"); }
  }
}

// ------------------------------------------------------------------ init
async function init() {
  const [taxonomy, pricing, collab, funnel, weight, kols, web] = await Promise.all([
    "config/taxonomy.json", "config/pricing.json", "config/collab_types.json", "config/funnel.json",
    "config/weight.json", "data/kols.json"].map(loadJSON).concat(loadJSON("config/web.json").catch(() => ({}))));
  Object.assign(ctx, { tax: new K.Taxonomy(taxonomy), pricing, collab, funnel, weight, web });
  if (!web.fetch_endpoint) {
    setStatus("自动识别接口还没有配置 · 可以先在下方手动填写", "err");
    $("manual").open = true;
  } else {
    setStatus(idleStatus());
  }
  renderKeyState();
  $("a-free").textContent = `每人每天 ${web.free_lookups_per_day ?? 5} 次新查询，全站每天有总上限`;
  $("k-save").addEventListener("click", () => {
    const v = $("k-token").value.trim().replace(/^Bearer\s+/i, "");
    if (v.length < 20) { toast("密钥看起来不完整"); return; }
    try { localStorage.setItem(TOKEN_KEY, v); } catch { toast("浏览器不允许保存"); return; }
    $("k-token").value = "";
    renderKeyState();
    setStatus(idleStatus());
    toast("已保存，只存在这台设备上");
  });
  $("k-clear").addEventListener("click", (e) => {
    e.preventDefault();
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
    renderKeyState();
    setStatus(idleStatus());
    toast("已清除");
  });
  state.kols = kols;
  state.rows = M.libraryRows(kols, ctx);
  const pad2 = (n) => String(n).padStart(2, "0");
  $("n-kols").textContent = pad2(state.rows.length);
  $("n-platforms").textContent = pad2(Object.keys(pricing.platforms).length);
  $("n-dims").textContent = pad2(Object.keys(weight.weights).length);

  const platforms = Object.keys(pricing.platforms);
  const langs = Object.keys(pricing.language_multipliers);
  const topics = Object.keys(taxonomy.topics).map((t) => [t, ctx.tax.label(t)]);
  const archetypes = Object.entries(collab.archetypes).map(([a, m]) => [a, m.label]);
  const opts = (items) => items.map(([v, l]) => `<option value="${R.esc(v)}">${R.esc(l)}</option>`).join("");

  $("f-platform").innerHTML = opts(platforms.map((p) => [p, p]));
  $("f-archetype").innerHTML += opts(archetypes);
  $("f-load").innerHTML += opts(kols.map((k) => [k.id, `${k.display_name || k.id}${k.is_example ? "（示例）" : ""}`]));
  $("b-preferred").innerHTML += opts(Object.entries(collab.collab_types).map(([c, m]) => [c, m.label]));
  makeChips($("f-languages"), langs.map((l) => [l, l]));
  makeChips($("f-topics"), topics);
  makeChips($("b-topics"), topics);
  makeChips($("b-languages"), langs.map((l) => [l, l]));
  makeChips($("b-exclude"), archetypes);
  $("l-platform").innerHTML += opts(platforms.map((p) => [p, p]));
  $("l-lang").innerHTML += opts(langs.map((l) => [l, l]));
  $("l-archetype").innerHTML += opts(archetypes);
  $("r-platform").innerHTML = opts(platforms.map((p) => [p, p]));

  $("form").addEventListener("input", onFormChange);
  $("form").addEventListener("change", onFormChange);
  $("q-go").addEventListener("click", () => lookupHandle($("q-handle").value));
  $("q-handle").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); lookupHandle($("q-handle").value); }
  });
  $("f-load").addEventListener("change", (e) => {
    if (e.target.value) loadKol(e.target.value);
    else { state.base = null; state.dirty = false; renderEvaluation(); }
  });
  $("btn-reset").addEventListener("click", () => {
    state.base = null; state.dirty = false; state.fetched = null; state.lookedUp = null; $("f-load").value = "";
    $("q-handle").value = "";
    setStatus(idleStatus());
    history.replaceState(null, "", "#/evaluate");
    writeInput(M.emptyInput()); renderEvaluation();
  });
  $("btn-share").addEventListener("click", async () => {
    const input = readInput();
    const f = fetchedFor(input);
    if (f) {
      // short link: the page re-reads the account (served from cache) and keeps the brief
      const handle = M.normalizeHandle(f.profile.handle);
      const hasBrief = JSON.stringify(input.brief) !== JSON.stringify(M.emptyInput().brief);
      history.replaceState(null, "", `#/evaluate?h=${handle}${hasBrief ? `&b=${M.encodeState(input.brief)}` : ""}`);
    } else {
      const s = M.encodeState({ input, base: state.base?.id || null, dirty: state.dirty });
      state.restored = s;
      history.replaceState(null, "", `#/evaluate?s=${s}`);
    }
    try { await navigator.clipboard.writeText(location.href); toast("分享链接已复制"); }
    catch { toast("已写入地址栏，请手动复制"); }
  });
  $("btn-download").addEventListener("click", () => {
    const kol = state.lastKol;
    if (!kol) { toast("先填写粉丝数"); return; }
    const blob = new Blob([JSON.stringify(M.exportableKol(kol), null, 2) + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${kol.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  for (const id of ["l-q", "l-platform", "l-lang", "l-archetype", "l-grade", "l-clean"]) {
    $(id).addEventListener("input", renderLibrary);
    $(id).addEventListener("change", renderLibrary);
  }
  $("l-rows").addEventListener("click", (e) => {
    const b = e.target.closest("[data-eval]");
    if (!b) return;
    loadKol(b.dataset.eval, b.dataset.platform);
    location.hash = "#/evaluate";
  });
  $("r-platform").addEventListener("change", renderRateCard);

  // history
  $("h-q").addEventListener("input", renderHistory);
  $("h-sort").addEventListener("change", renderHistory);
  $("h-rows").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.open) openFromHistory(b.dataset.open);
    else if (b.dataset.refresh) refreshFromHistory(b.dataset.refresh);
    else if (b.dataset.del) { saveHistory(H.remove(state.history, b.dataset.del)); toast(`已删除 @${b.dataset.del}`); }
  });
  $("q-recent").addEventListener("click", (e) => {
    const a = e.target.closest("[data-recent]");
    if (!a) return;
    e.preventDefault();
    openFromHistory(a.dataset.recent);
  });
  $("h-export").addEventListener("click", () => {
    if (!state.history.length) { toast("还没有记录"); return; }
    const rows = H.filterSort(state.history, { q: $("h-q").value, sort: $("h-sort").value });
    const blob = new Blob([H.toCsv(rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kol-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $("h-clear").addEventListener("click", () => {
    if (!state.history.length) return;
    if (!confirm(`清空全部 ${state.history.length} 条历史记录？此操作不可恢复。`)) return;
    saveHistory([]);
    toast("已清空");
  });
  loadHistory();
  $("b-q").addEventListener("input", renderBoard);
  $("b-sort").addEventListener("change", renderBoard);
  for (const id of ["b-rows", "result"]) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("[data-kol]");
      if (!b) return;
      e.preventDefault();
      openFromBoard(b.dataset.kol);
    });
  }
  loadBoard();
  $("q-status").addEventListener("click", (e) => {
    const a = e.target.closest("[data-latest]");
    if (!a) return;
    e.preventDefault();
    lookupHandle(a.dataset.latest, undefined, { force: true });
  });
  renderHistoryChrome();

  renderLibrary();
  renderRateCard();
  renderAbout();
  writeInput(M.emptyInput());
  $("loading").hidden = true;
  window.addEventListener("hashchange", route);
  route();
  renderEvaluation();
}

init().catch((err) => {
  $("loading").hidden = true;
  $("error").hidden = false;
  $("error").textContent = `加载失败：${err.message}。如果是直接双击打开的 HTML，请用 \`python -m kolkit build-web\` 构建后通过本地服务器访问。`;
  console.error(err);
});
