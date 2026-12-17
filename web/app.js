// app.js — DOM wiring. All computation lives in kolkit.js / model.js; all HTML in render.js.
import * as K from "./kolkit.js";
import * as M from "./model.js";
import * as R from "./render.js";

const $ = (id) => document.getElementById(id);
const ctx = {};
const state = { base: null, dirty: false, kols: [], rows: [] };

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
  if (e && e.target && e.target.id === "f-load") return;
  if (state.base) state.dirty = true;
  clearTimeout(timer);
  timer = setTimeout(renderEvaluation, 120);
}

function currentKol(input) {
  if (state.base && !state.dirty) return state.base;
  if (!input.followers) return null;
  return M.buildKol(input, state.base, ctx);
}

function renderEvaluation() {
  const input = readInput();
  const kol = currentKol(input);
  if (!kol) {
    $("result").innerHTML = R.renderEmpty();
    return;
  }
  const platform = kol.platforms[input.platform] ? input.platform : Object.keys(kol.platforms)[0];
  try {
    const { report, quotes } = M.evaluate(kol, platform, M.briefFromInput(input.brief), ctx);
    state.lastKol = kol;
    $("result").innerHTML = R.renderResult({ report, kol, quotes, tax: ctx.tax, wcfg: ctx.weight });
  } catch (err) {
    $("result").innerHTML = `<div class="card error">计算出错：${R.esc(err.message)}</div>`;
    console.error(err);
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
  const tab = ["evaluate", "library", "ratecard", "about"].includes(path) ? path : "evaluate";
  document.querySelectorAll(".tab").forEach((s) => { s.hidden = s.id !== `tab-${tab}`; });
  document.querySelectorAll("nav a[data-tab]").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
  window.scrollTo(0, 0);
  const s = new URLSearchParams(query || "").get("s");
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
  const [taxonomy, pricing, collab, funnel, weight, kols] = await Promise.all([
    "config/taxonomy.json", "config/pricing.json", "config/collab_types.json", "config/funnel.json",
    "config/weight.json", "data/kols.json"].map(loadJSON));
  Object.assign(ctx, { tax: new K.Taxonomy(taxonomy), pricing, collab, funnel, weight });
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
  $("f-load").addEventListener("change", (e) => {
    if (e.target.value) loadKol(e.target.value);
    else { state.base = null; state.dirty = false; renderEvaluation(); }
  });
  $("btn-reset").addEventListener("click", () => {
    state.base = null; state.dirty = false; $("f-load").value = "";
    writeInput(M.emptyInput()); renderEvaluation();
  });
  $("btn-share").addEventListener("click", async () => {
    const s = M.encodeState({ input: readInput(), base: state.base?.id || null, dirty: state.dirty });
    state.restored = s;
    history.replaceState(null, "", `#/evaluate?s=${s}`);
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
