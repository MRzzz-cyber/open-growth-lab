// render.js — pure functions that turn kolkit results into HTML strings (testable in Node).
// Visual language: taste/marcuszheng (grey ink, mono meta, hairlines, one yellow marker).

export const REPO_URL = "https://github.com/MRzzz-cyber/open-growth-lab";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const usd = (x) => x === null || x === undefined ? "—"
  : "$" + Math.round(x).toLocaleString("en-US");
export const usdShort = (x) => x >= 1000 ? `$${(x / 1000).toFixed(1)}k` : `$${Math.round(x)}`;
export const pct = (x, d = 0) => x === null || x === undefined ? "—" : `${(x * 100).toFixed(d)}%`;
export const fmtNum = (x) => x === null || x === undefined ? "—" : Number(x).toLocaleString("en-US");
const pad2 = (n) => String(n).padStart(2, "0");
const today = () => new Date().toISOString().slice(0, 10).replace(/-/g, ".");

const GRADE_CLASS = { S: "g-s", A: "g-a", B: "g-b", C: "g-c", D: "g-d" };
const REC_LABEL = { yes: "推荐", maybe: "视情况", no: "不推荐" };
const VERDICT_TEXT = { go: "合作", negotiate: "可以谈，需压价", affiliate_only: "只给返佣，不给现金", skip: "跳过" };

const rec = (r) => `<span class="rec ${esc(r)}">${REC_LABEL[r] || esc(r)}</span>`;
const line = (v) => `<span class="line"><b style="width:${Math.max(0, Math.min(100, v ?? 0))}%"></b></span>`;
const stat = (value, label, cls = "") => `<div><strong class="${cls}">${value}</strong><small>${esc(label)}</small></div>`;

export function gradeBadge(grade, score) {
  return `<span class="grade ${GRADE_CLASS[grade] || ""}" title="KOL 权重 ${esc(score)}"><b>${esc(grade)}</b><small>${Number(score).toFixed(1)}</small></span>`;
}

export function renderWeight(w, wcfg, r) {
  const dims = Object.entries(w.dims).map(([k, v]) => {
    const label = esc(wcfg.labels[k] || k);
    const weight = `${Math.round(wcfg.weights[k] * 100)}%`;
    const desc = esc(wcfg.descriptions[k] || "");
    return v === null
      ? `<div class="dim missing" title="${desc}"><span>${label}<span class="w">权重 ${weight}</span></span>${line(0)}<em>—</em></div>`
      : `<div class="dim" title="${desc}"><span>${label}<span class="w">权重 ${weight}</span></span>${line(v)}<em>${v.toFixed(1)}</em></div>`;
  }).join("");
  const missing = Object.entries(w.dims).filter(([, v]) => v === null).map(([k]) => wcfg.labels[k] || k);
  const who = r ? `${esc(r.platform)} · ${esc(r.handle || r.id || "")}` : "";
  return `<section class="card score-card">
    <div class="eyebrow">KOL 权重${who ? ` · ${who}` : ""}</div>
    <div class="score-top"><span class="score">${w.score.toFixed(1)}</span><span class="score-grade ${GRADE_CLASS[w.grade] || ""}"><span class="${["S", "A"].includes(w.grade) ? "marked" : ""}">${esc(w.grade)} 级</span></span></div>
    <div class="score-sub">${r ? `${esc(r.archetype_label)} · ${fmtNum(r.followers)} 粉丝 · ` : ""}有效触达约 ${fmtNum(w.effective_reach)}（曝光率${w.view_rate_source === "measured" ? "实测" : "默认"}）· 数据完整度 ${pct(w.coverage)}</div>
    <div class="dims">${dims}</div>
    <div class="card-foot"><span>${today()}${missing.length ? ` · 缺 ${esc(missing.join("、"))}` : ""}</span><span>悬停维度查看算法</span></div>
  </section>`;
}

export function renderProfile(r, kol, tax) {
  const topics = Object.entries(kol.topics || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const topicRows = topics.length ? topics.map(([t, v]) =>
    `<div class="topic"><span>${esc(tax.label(t))}</span>${line(v * 100)}<b>${pct(v)}</b></div>`).join("")
    : `<p>没有话题数据：粘贴最近的推文，或手动选择话题。</p>`;
  const kws = (kol.keywords || []).slice(0, 10).map((k) => `<span class="chip static">${esc(k)}</span>`).join("");
  const flags = [...(r.quality_flags || []), ...(r.disclosure_flags || [])].filter((f) => !f.startsWith("no metrics"));
  const acct = kol.account;
  const ageYears = acct?.created_at ? (Date.now() - Date.parse(acct.created_at)) / (365.25 * 864e5) : null;
  return `<section class="card">
    <div class="eyebrow">画像</div>
    <h3>${esc(r.archetype_label)}${r.tool_builder ? '<span class="tag">工具开发者 +20%</span>' : ""}</h3>
    ${acct?.bio ? `<p>${esc(acct.bio)}</p>` : ""}
    <div class="kv">
      <div><span>平台</span><b>${esc(r.platform)} ${esc(r.handle || "")}</b></div>
      <div><span>粉丝</span><b class="num">${fmtNum(r.followers)}</b></div>
      <div><span>质量分</span><b class="num">${r.quality ?? "—"}</b></div>
      <div><span>话题相似度</span><b class="num">${r.topic_similarity ?? "—"}</b></div>
      ${kol.affiliation ? `<div><span>身份</span><b>${esc(kol.affiliation.role)} <span class="marked">@${esc(kol.affiliation.org)}</span></b></div>` : ""}
      ${ageYears !== null ? `<div><span>账号年龄</span><b class="num ${ageYears < 0.5 ? "alert" : ""}">${ageYears < 1 ? `${Math.max(1, Math.round(ageYears * 12))} 个月` : `${ageYears.toFixed(1)} 年`}</b></div>` : ""}
      ${acct?.post_count ? `<div><span>累计发帖</span><b class="num">${fmtNum(acct.post_count)}</b></div>` : ""}
    </div>
    <h4>话题分布</h4>${topicRows}
    ${kws ? `<h4>关键词</h4><div class="chips">${kws}</div>` : ""}
    ${flags.length ? `<h4>风险提示</h4><ul class="flags">${flags.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
  </section>`;
}

export function renderVerdict(r) {
  const q = r.quote;
  const text = VERDICT_TEXT[r.verdict] || r.verdict_label;
  const title = r.verdict === "negotiate" || r.verdict === "affiliate_only"
    ? `<span class="marked">${esc(text)}</span>` : esc(text);
  const reasons = (r.reasons || []).map((x) => `<li>${esc(x)}</li>`).join("");
  let body = "";
  if (q) {
    const figures = [
      stat(q.high >= 10000 ? `${usdShort(q.low)}–${usdShort(q.high).slice(1)}` : `${usd(q.low)}–${usd(q.high).slice(1)}`, "报价区间"),
      stat(q.mid >= 100000 ? usdShort(q.mid) : usd(q.mid), `中位 · 可信度 ${q.confidence}`),
    ];
    if (q.per_month_mid) {
      figures[0] = stat(`${usd(q.low / q.months)}–${usd(q.high / q.months).slice(1)}`, "每月报价");
      figures[1] = stat(usd(q.per_month_mid), "月费中位数");
      figures.push(stat(`${usd(q.low)}–${usd(q.high).slice(1)}`, `${q.months} 个月总价`, "contract-total"));
    }
    if (r.target_price_usd) figures.push(stat(`<span class="marked">${usd(r.target_price_usd)}</span>`, q.per_month_mid ? "建议还价（总价）" : "建议还价"));
    if (q.rev_share_pct) figures.push(stat(`${q.rev_share_pct[0]}–${q.rev_share_pct[1]}%`, "分成"));
    body = `<div class="kv"><div><span>首选合作</span><b>${esc(q.label)} <code>${esc(q.collab)}</code></b></div>
        <div><span>周期</span><b>${esc(q.term)}</b></div></div>
      <div class="stats">${figures.join("")}</div>
      ${q.playbook ? `<div class="playbook"><span>${esc(q.playbook)}</span><a href="${REPO_URL}/blob/main/${esc(q.playbook)}" target="_blank" rel="noopener">参考 playbook ↗</a></div>` : ""}`;
  }
  return `<section class="card verdict">
    <div class="eyebrow">结论</div>
    <div class="verdict-title v-${esc(r.verdict)}">${title}</div>
    ${reasons ? `<ul>${reasons}</ul>` : ""}
    ${body}
  </section>`;
}

export function renderRoi(roi) {
  if (!roi) return "";
  const a = roi.assumptions;
  return `<section class="card">
    <div class="eyebrow">ROI 估算</div>
    <h3>按当前假设<em>仅供参考，复盘后校准</em></h3>
    <div class="stats">
      ${stat(fmtNum(roi.impressions), "曝光")}${stat(fmtNum(roi.clicks), "点击")}${stat(roi.activations, "激活用户")}
      ${stat(usd(roi.value_usd), "价值")}${stat(usd(roi.cost_usd), "成本")}
      ${stat(pct(roi.roi), "ROI", roi.roi >= 0 ? "pos" : "neg")}${stat(usd(roi.cpa_usd), "CPA")}
    </div>
    <p>曝光/粉丝 ${pct(a.view_rate, 1)}（${a.view_rate_source === "measured" ? "实测" : "默认"}）· 点击率 ${pct(a.click_rate, 2)} · 激活率 ${pct(a.activation_rate)} · LTV ${usd(a.ltv_usd)} · 触达 ${a.touch_points} 次，重复衰减 ${a.repeat_touch_decay}</p>
  </section>`;
}

export function renderMatrix(matrix, pick) {
  const rows = matrix.map((m) => `<tr class="${m.collab === pick ? "picked" : ""}">
    <td><span class="name">${esc(m.label)}</span> <code>${esc(m.collab)}</code></td><td>${rec(m.recommended)}</td>
    <td>${esc(m.term)}</td><td class="num">${m.recommended === "no" ? "—" : `${usd(m.low)} – ${usd(m.high)}`}</td>
    <td class="muted small">${esc(m.note)}</td></tr>`).join("");
  return `<section class="card"><div class="eyebrow">Collab</div><h3>全部合作方式</h3><div class="table-wrap"><table>
    <tr><th>合作方式</th><th>推荐</th><th>周期</th><th class="num">报价区间</th><th>说明</th></tr>${rows}</table></div></section>`;
}

export function renderDeliverables(quotes) {
  if (!quotes.length) return "";
  const rows = quotes.map((q) => `<tr><td><code>${esc(q.format)}</code></td><td class="num">${usd(q.low)} – ${usd(q.high)}</td>
    <td class="num">${usd(q.mid)}</td><td>${esc(q.confidence)}</td><td class="num">${q.effective_cpm_usd ? usd(q.effective_cpm_usd) : "—"}</td></tr>`).join("");
  const b = quotes[0].breakdown;
  return `<section class="card"><div class="eyebrow">Deliverables</div><h3>单项报价</h3><div class="table-wrap"><table>
    <tr><th>形式</th><th class="num">区间</th><th class="num">中位</th><th>可信度</th><th class="num">有效 CPM</th></tr>${rows}</table></div>
    <p style="margin-top:10px">系数：赛道 ×${b.niche_multiplier} · 互动 ×${b.engagement_multiplier} · 语言 ×${b.language_multiplier} · 真实度 ×${b.authenticity_multiplier} · 社区成交价 ${b.reported_deals_used} 条</p></section>`;
}

export function renderTerms(q) {
  if (!q || !q.contract_terms?.length) return "";
  return `<section class="card"><div class="eyebrow">Terms</div><h3>建议合同条款</h3>
    <div class="note"><ul>${q.contract_terms.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div></section>`;
}

export function renderEmpty() {
  return `<div class="card empty"><h3>输入一个 X 账号，按回车</h3>
    <p>会自动读取最近 10 条原创帖子，识别话题、类型和互动质量，并给出权重与报价。</p></div>`;
}

export function renderLoading(handle) {
  return `<div class="card empty"><h3>正在读取 @${esc(handle)}</h3><p>最近 10 条原创帖子 · 通常 2–5 秒</p></div>`;
}

/** The posts a lookup returned, so every number on the page can be traced back to a post. */
export function renderPosts(data, tax) {
  const posts = data?.posts || [];
  if (!posts.length) return "";
  const rows = posts.map((p) => {
    const eng = (p.likes || 0) + (p.replies || 0) + (p.reposts || 0) + (p.quotes || 0);
    const er = p.views ? eng / p.views : null;
    const top = Object.entries(tax.scoreText(p.text || "")).sort((a, b) => b[1] - a[1])[0];
    const text = String(p.text || "").replace(/\s+/g, " ");
    const date = p.created_at ? p.created_at.slice(5, 10).replace("-", ".") : "—";
    return `<tr><td class="mono small">${esc(date)}</td>
      <td class="post-text">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(text.slice(0, 90))}${text.length > 90 ? "…" : ""}</a>` : esc(text.slice(0, 90))}
        ${p.is_thread ? '<span class="tag">thread</span>' : ""}</td>
      <td class="num">${p.views ? fmtNum(p.views) : "—"}</td><td class="num">${fmtNum(eng)}</td>
      <td class="num">${er === null ? "—" : pct(er, 1)}</td><td class="small">${top ? esc(tax.label(top[0])) : "—"}</td></tr>`;
  }).join("");
  const when = data.fetched_at ? data.fetched_at.slice(0, 16).replace("T", " ") : "";
  return `<section class="card"><div class="eyebrow">Source · X API</div><h3>最近 ${posts.length} 条原创帖子<em>${data.cached ? "缓存" : "实时"} · ${esc(when)} UTC</em></h3>
    <div class="table-wrap"><table><tr><th>日期</th><th>内容</th><th class="num">曝光</th><th class="num">互动</th><th class="num">互动率</th><th>话题</th></tr>${rows}</table></div>
    <p style="margin-top:10px">不含回复和转推。互动 = 点赞 + 回复 + 转推 + 引用；互动率按曝光计算。</p></section>`;
}

export function renderResult({ report, kol, quotes, tax, wcfg, posts = "" }) {
  return `${renderWeight(report.weight, wcfg, report)}
    <div class="grid2">${renderVerdict(report)}${renderProfile(report, kol, tax)}</div>
    ${posts}${renderRoi(report.roi)}${renderMatrix(report.matrix, report.top_pick)}
    ${renderDeliverables(quotes)}${renderTerms(report.quote)}`;
}

// ---------------------------------------------------------------- library
export function renderLibraryRows(rows, tax) {
  if (!rows.length) return `<tr><td colspan="9" class="muted center">没有符合条件的 KOL</td></tr>`;
  return rows.map((r) => {
    const topics = Object.entries(r.kol.topics || {}).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(([t, v]) => `${esc(tax.label(t))} <span class="mono muted">${pct(v)}</span>`).join("<br>");
    return `<tr>
      <td>${gradeBadge(r.weight.grade, r.weight.score)}
        <span class="coverage ${r.weight.coverage < 0.7 ? "low" : ""}" title="有数据的维度占总权重的比例">数据 ${pct(r.weight.coverage)}</span></td>
      <td><b>${esc(r.kol.display_name || r.kol.id)}</b>${r.kol.is_example ? '<span class="tag">示例</span>' : ""}
        <span class="sub">${esc(r.platform)} ${esc(r.handle || "")}</span></td>
      <td class="num">${fmtNum(r.followers)}</td>
      <td>${esc(r.archetypeLabel)}</td>
      <td class="small">${topics || "—"}</td>
      <td class="num">${r.quality ?? "—"}</td>
      <td class="num">${r.collabQuote ? `${usd(r.collabQuote.mid)}<span class="sub">${esc(r.collabQuote.label)}</span>` : "—"}</td>
      <td class="num mono">${r.flags ? `<span class="alert">${pad2(r.flags)}</span>` : "00"}</td>
      <td class="num"><button class="btn small" data-eval="${esc(r.kol.id)}" data-platform="${esc(r.platform)}">评估</button></td>
    </tr>`;
  }).join("");
}

// ---------------------------------------------------------------- history
// ---------------------------------------------------------------- public board
const initials = (s) => String(s || "?").replace(/^@/, "").slice(0, 2).toUpperCase();
const avatar = (e, size = 32) => `<span class="avatar" style="width:${size}px;height:${size}px">${e.avatar
  ? `<img src="${esc(e.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<i>${esc(initials(e.display_handle || e.handle))}</i></span>`;

export function boardQuote(e) {
  const q = e.pick;
  if (q?.collab === "ambassador" && q.months > 1) {
    return { low: q.low / q.months, high: q.high / q.months,
      mid: q.per_month_mid ?? Math.round(q.mid / q.months / 10) * 10, unit: "月" };
  }
  return e.post_quote ? { ...e.post_quote, unit: "条" } : null;
}

function boardPrice(e, card = false) {
  const q = boardQuote(e);
  if (!q) return "—";
  if (card) return `${q.unit === "月" ? "大使" : "单条"} ${usdShort(q.low)}–${usdShort(q.high).slice(1)}${q.unit === "月" ? "/月" : ""}`;
  return `${usd(q.mid)}/${q.unit}<span class="sub">${usd(q.low)}–${usd(q.high).slice(1)}</span>`;
}

export function renderBoardCards(items, n = 9, now = Date.now()) {
  if (!items.length) return "";
  return `<div class="board-grid">${items.slice(0, n).map((e) => `
    <button type="button" class="kol-card" data-kol="${esc(e.handle)}" title="打开 @${esc(e.display_handle || e.handle)} 的完整评估">
      <div class="kc-head">${avatar(e)}<span class="kc-name"><b>${esc(e.name)}</b><small>@${esc(e.display_handle || e.handle)}</small></span></div>
      <div class="kc-score"><span class="score-s">${Number(e.score).toFixed(1)}</span>${gradeBadge(e.grade, e.score)}</div>
      <div class="kc-meta">${esc(e.archetype_label)} · ${fmtNum(e.followers)} 粉丝</div>
      <div class="kc-topics">${(e.topics || []).slice(0, 2).map((t) => `<span class="chip static">${esc(t.label)}</span>`).join("")}</div>
      <div class="kc-foot"><span>${boardPrice(e, true)}</span><span>${esc(timeAgo(e.fetched_at, now))}${e.fresh ? " · 不计次" : ""}</span></div>
    </button>`).join("")}</div>`;
}

export function renderBoardPreview(items) {
  if (!items.length) return "";
  return `<section class="card board-preview"><div class="eyebrow">Public board · ${items.length} KOLs</div>
    <h3>大家已经评估过的 KOL<em>点击卡片查看完整报告，或在左侧输入任意 X 账号</em></h3>
    ${renderBoardCards(items, 6)}
    <p class="board-more"><a href="#/board">查看全部 ${items.length} 个 →</a></p></section>`;
}

export function renderBoardRows(items, now = Date.now()) {
  if (!items.length) return `<tr><td colspan="8" class="muted center">还没有公开记录。</td></tr>`;
  return items.map((e, i) => `<tr>
      <td class="num mono muted">${String(i + 1).padStart(2, "0")}</td>
      <td>${gradeBadge(e.grade, e.score)}<span class="coverage ${e.coverage < 0.7 ? "low" : ""}">数据 ${pct(e.coverage)}</span></td>
      <td><span class="kol-cell">${avatar(e, 28)}<span><b>${esc(e.name)}</b><span class="sub">@${esc(e.display_handle || e.handle)}</span></span></span></td>
      <td class="num">${fmtNum(e.followers)}</td>
      <td>${esc(e.archetype_label)}${e.pick?.collab === "ambassador" ? '<span class="sub">长期大使</span>' : ''}<span class="sub">${esc((e.topics || []).map((t) => t.label).join(" / "))}</span></td>
      <td class="num nowrap">${boardPrice(e)}</td>
      <td class="small">${esc(timeAgo(e.fetched_at, now))}<span class="sub">${e.fresh ? "打开不计次" : "打开会重新读取"}</span></td>
      <td class="num"><button class="btn small" data-kol="${esc(e.handle)}">查看</button></td>
    </tr>`).join("");
}

export function timeAgo(iso, now = Date.now()) {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return "—";
  if (s < 60) return "刚刚";
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} 天前`;
  return String(iso).slice(0, 10);
}

export function renderHistoryRows(list, now = Date.now()) {
  if (!list.length) {
    return `<tr><td colspan="8" class="muted center">还没有记录。去「权重评估」输入一个 X 账号，识别结果会自动保存在这里。</td></tr>`;
  }
  return list.map((e) => `<tr>
      <td>${e.grade ? gradeBadge(e.grade, e.score) : "—"}
        ${e.coverage !== null && e.coverage !== undefined ? `<span class="coverage ${e.coverage < 0.7 ? "low" : ""}">数据 ${pct(e.coverage)}</span>` : ""}</td>
      <td><b>${esc(e.name)}</b><span class="sub">@${esc(e.handle)}</span></td>
      <td class="num">${fmtNum(e.followers)}</td>
      <td>${esc(e.archetype_label || "—")}<span class="sub">${esc((e.topics || []).join(" / "))}</span></td>
      <td><span class="${e.verdict === "skip" ? "alert" : e.verdict === "go" ? "" : "marked"}">${esc(e.verdict_text)}</span></td>
      <td class="num">${e.pick ? `${usd(e.pick.mid)}<span class="sub">${esc(e.pick.label)}</span>` : "—"}</td>
      <td class="small" title="${esc(e.saved_at)}">${esc(timeAgo(e.saved_at, now))}<span class="sub">数据 ${esc(timeAgo(e.fetched_at, now))}</span></td>
      <td class="num nowrap">
        <button class="btn small" data-open="${esc(e.handle)}" title="用保存的数据重新计算，不调用 X">查看</button>
        <button class="btn small" data-refresh="${esc(e.handle)}" title="重新读取最新帖子（可能计次）">刷新</button>
        <button class="btn small ghost-x" data-del="${esc(e.handle)}" title="删除" aria-label="删除 @${esc(e.handle)}">×</button>
      </td>
    </tr>`).join("");
}

export function renderRecent(list, n = 5) {
  const items = list.slice(0, n);
  if (!items.length) return "";
  return `最近：${items.map((e) => `<a href="#" data-recent="${esc(e.handle)}">@${esc(e.handle)}</a>`).join(" · ")}`;
}

// ---------------------------------------------------------------- rate card
export function renderRateCard(platform, rows, tiers, ccfg, pcfg, tax) {
  const head = `<tr><th>形式</th>${tiers.map(([t]) => `<th class="num">${esc(t)}</th>`).join("")}</tr>`;
  const body = rows.map((r) => `<tr><td><code>${esc(r.format)}</code></td>${r.tiers.map(([lo, hi]) =>
    `<td class="num">${usdShort(lo)}–${usdShort(hi)}</td>`).join("")}</tr>`).join("");
  const cids = Object.keys(ccfg.collab_types);
  const mHead = `<tr><th>KOL 类型</th>${cids.map((c) => `<th>${esc(ccfg.collab_types[c].label)}</th>`).join("")}</tr>`;
  const mBody = Object.entries(ccfg.archetypes).map(([a, meta]) => `<tr><td>${esc(meta.label)}</td>${cids.map((c) => {
    const cell = rec(ccfg.recommendations[a][c]);
    return `<td>${c === meta.default_pick ? `<span class="marked">${cell}</span>` : cell}</td>`;
  }).join("")}</tr>`).join("");
  const niche = Object.entries(pcfg.niche_multipliers).sort((a, b) => b[1] - a[1])
    .map(([t, m]) => `<span class="chip static">${esc(tax.label(t))} ×${m}</span>`).join("");
  const lang = Object.entries(pcfg.language_multipliers).sort((a, b) => b[1] - a[1])
    .map(([l, m]) => `<span class="chip static">${esc(l)} ×${m}</span>`).join("");
  return `<section class="card"><div class="eyebrow">${esc(platform)} · USD</div><h3>单项报价，中性账号</h3>
      <div class="table-wrap"><table>${head}${body}</table></div>
      <p style="margin-top:10px">实际报价 = 基准 × 赛道系数 × 互动系数 × 语言系数 × 真实度。${esc(pcfg.disclaimer)}</p></section>
    <section class="card"><div class="eyebrow">Collab matrix</div><h3>合作方式 × KOL 类型</h3>
      <div class="table-wrap"><table>${mHead}${mBody}</table></div>
      <p style="margin-top:10px">● 推荐 · ◐ 视情况 · ○ 不推荐；荧光标记的是该类型的默认首选。</p></section>
    <section class="card"><div class="eyebrow">Multipliers</div><h3>赛道系数</h3><div class="chips">${niche}</div>
      <h3 style="margin-top:16px">语言系数</h3><div class="chips">${lang}</div></section>`;
}
