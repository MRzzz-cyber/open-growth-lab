// render.js — pure functions that turn kolkit results into HTML strings (testable in Node).

export const REPO_URL = "https://github.com/MRzzz-cyber/open-growth-lab";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const usd = (x) => x === null || x === undefined ? "—"
  : "$" + Math.round(x).toLocaleString("en-US");
export const usdShort = (x) => x >= 1000 ? `$${(x / 1000).toFixed(1)}k` : `$${Math.round(x)}`;
export const pct = (x, d = 0) => x === null || x === undefined ? "—" : `${(x * 100).toFixed(d)}%`;
export const fmtNum = (x) => x === null || x === undefined ? "—" : Number(x).toLocaleString("en-US");

const GRADE_CLASS = { S: "g-s", A: "g-a", B: "g-b", C: "g-c", D: "g-d" };
const REC_ICON = { yes: "✅", maybe: "🟡", no: "⛔" };
const VERDICT_CLASS = { go: "v-go", negotiate: "v-neg", affiliate_only: "v-aff", skip: "v-skip" };

export function gradeBadge(grade, score) {
  return `<span class="grade ${GRADE_CLASS[grade] || ""}" title="KOL 权重 ${esc(score)}">${esc(grade)}<small>${esc(score)}</small></span>`;
}

export function renderWeight(w, wcfg) {
  const dims = Object.entries(w.dims).map(([k, v]) => {
    const label = wcfg.labels[k] || k;
    const desc = wcfg.descriptions[k] || "";
    const weight = Math.round(wcfg.weights[k] * 100);
    if (v === null) {
      return `<div class="dim missing"><div class="dim-head"><span>${esc(label)} <em>权重 ${weight}%</em></span><b>缺数据</b></div>
        <div class="bar"><i style="width:0"></i></div><p>${esc(desc)}</p></div>`;
    }
    return `<div class="dim"><div class="dim-head"><span>${esc(label)} <em>权重 ${weight}%</em></span><b>${v.toFixed(1)}</b></div>
      <div class="bar"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></div><p>${esc(desc)}</p></div>`;
  }).join("");
  const missing = Object.entries(w.dims).filter(([, v]) => v === null).map(([k]) => wcfg.labels[k] || k);
  return `<section class="card score-card">
    <div class="score-main">
      <div class="score-ring ${GRADE_CLASS[w.grade] || ""}" style="--p:${w.score}">
        <div><strong>${w.score.toFixed(1)}</strong><span>/ 100</span></div>
      </div>
      <div class="score-meta">
        <div class="score-grade">${esc(w.grade)} 级</div>
        <div>KOL 权重</div>
        <div class="muted">有效触达 ≈ ${fmtNum(w.effective_reach)}（曝光率${w.view_rate_source === "measured" ? "实测" : "默认"}）</div>
        <div class="muted">数据完整度 ${pct(w.coverage)}${missing.length ? `，缺：${esc(missing.join("、"))}` : ""}</div>
      </div>
    </div>
    <div class="dims">${dims}</div>
  </section>`;
}

export function renderProfile(r, kol, tax) {
  const topics = Object.entries(kol.topics || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const topicBars = topics.length ? topics.map(([t, v]) =>
    `<div class="topic"><span>${esc(tax.label(t))}</span><div class="bar small"><i style="width:${(v * 100).toFixed(1)}%"></i></div><b>${pct(v)}</b></div>`
  ).join("") : `<p class="muted">没有话题数据：粘贴最近的推文，或手动选择话题。</p>`;
  const kws = (kol.keywords || []).slice(0, 12).map((k) => `<span class="chip static">${esc(k)}</span>`).join("");
  const flags = [...(r.quality_flags || []), ...(r.disclosure_flags || [])]
    .filter((f) => !f.startsWith("no metrics"));
  return `<section class="card">
    <h3>画像</h3>
    <div class="kv">
      <div><span>类型</span><b>${esc(r.archetype_label)}${r.tool_builder ? ' <span class="tag">工具开发者 +20%</span>' : ""}</b></div>
      <div><span>平台</span><b>${esc(r.platform)} ${esc(r.handle || "")}</b></div>
      <div><span>粉丝</span><b>${fmtNum(r.followers)}</b></div>
      <div><span>质量分</span><b>${r.quality ?? "—"}</b></div>
      <div><span>话题相似度</span><b>${r.topic_similarity ?? "—"}</b></div>
    </div>
    <h4>话题分布</h4>${topicBars}
    ${kws ? `<h4>关键词</h4><div class="chips">${kws}</div>` : ""}
    ${flags.length ? `<h4>风险提示</h4><ul class="flags">${flags.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
  </section>`;
}

export function renderVerdict(r) {
  const q = r.quote;
  const reasons = (r.reasons || []).map((x) => `<li>${esc(x)}</li>`).join("");
  let body = "";
  if (q) {
    body = `<div class="kv">
      <div><span>首选合作</span><b>${esc(q.label)} <code>${esc(q.collab)}</code></b></div>
      <div><span>周期</span><b>${esc(q.term)}</b></div>
      <div><span>报价区间</span><b>${usd(q.low)} – ${usd(q.high)}</b></div>
      <div><span>中位价</span><b>${usd(q.mid)} <em class="muted">可信度 ${esc(q.confidence)}</em></b></div>
      ${q.per_month_mid ? `<div><span>月均</span><b>${usd(q.per_month_mid)} × ${q.months} 月</b></div>` : ""}
      ${q.rev_share_pct ? `<div><span>分成</span><b>${q.rev_share_pct[0]}–${q.rev_share_pct[1]}%</b></div>` : ""}
      ${r.target_price_usd ? `<div><span>建议还价</span><b class="accent">${usd(r.target_price_usd)}</b></div>` : ""}
    </div>
    ${q.playbook ? `<p class="muted">参考 playbook：<a href="${REPO_URL}/blob/main/${esc(q.playbook)}" target="_blank" rel="noopener">${esc(q.playbook)}</a></p>` : ""}`;
  }
  return `<section class="card verdict ${VERDICT_CLASS[r.verdict] || ""}">
    <h3>结论：${esc(r.verdict_label)}</h3>
    ${reasons ? `<ul>${reasons}</ul>` : ""}
    ${body}
  </section>`;
}

export function renderRoi(roi) {
  if (!roi) return "";
  const a = roi.assumptions;
  return `<section class="card">
    <h3>ROI 估算 <em class="muted">基于假设，仅供参考</em></h3>
    <div class="table-wrap"><table>
      <tr><th>曝光</th><th>点击</th><th>激活</th><th>价值</th><th>成本</th><th>ROI</th><th>CPA</th></tr>
      <tr><td>${fmtNum(roi.impressions)}</td><td>${fmtNum(roi.clicks)}</td><td>${roi.activations}</td>
        <td>${usd(roi.value_usd)}</td><td>${usd(roi.cost_usd)}</td>
        <td class="${roi.roi >= 0 ? "pos" : "neg"}">${pct(roi.roi)}</td><td>${usd(roi.cpa_usd)}</td></tr>
    </table></div>
    <p class="muted">曝光/粉丝 ${pct(a.view_rate, 1)}（${a.view_rate_source === "measured" ? "实测" : "默认"}）· 点击率 ${pct(a.click_rate, 2)}
      · 激活率 ${pct(a.activation_rate)} · LTV ${usd(a.ltv_usd)} · 触达 ${a.touch_points} 次（衰减 ${a.repeat_touch_decay}）</p>
  </section>`;
}

export function renderMatrix(matrix, pick) {
  const rows = matrix.map((m) => `<tr class="${m.collab === pick ? "picked" : ""}">
    <td>${esc(m.label)} <code>${esc(m.collab)}</code></td><td>${REC_ICON[m.recommended]}</td>
    <td>${esc(m.term)}</td><td>${m.recommended === "no" ? "—" : `${usd(m.low)} – ${usd(m.high)}`}</td>
    <td class="muted">${esc(m.note)}</td></tr>`).join("");
  return `<section class="card"><h3>全部合作方式</h3><div class="table-wrap"><table>
    <tr><th>合作方式</th><th>推荐</th><th>周期</th><th>报价区间</th><th>说明</th></tr>${rows}</table></div></section>`;
}

export function renderDeliverables(quotes) {
  if (!quotes.length) return "";
  const rows = quotes.map((q) => `<tr><td><code>${esc(q.format)}</code></td><td>${usd(q.low)} – ${usd(q.high)}</td>
    <td>${usd(q.mid)}</td><td>${esc(q.confidence)}</td><td>${q.effective_cpm_usd ? usd(q.effective_cpm_usd) : "—"}</td></tr>`).join("");
  const b = quotes[0].breakdown;
  return `<section class="card"><h3>单项报价</h3><div class="table-wrap"><table>
    <tr><th>形式</th><th>区间</th><th>中位</th><th>可信度</th><th>有效 CPM</th></tr>${rows}</table></div>
    <p class="muted">系数：赛道 ×${b.niche_multiplier} · 互动 ×${b.engagement_multiplier} · 语言 ×${b.language_multiplier}
      · 真实度 ×${b.authenticity_multiplier} · 社区成交价 ${b.reported_deals_used} 条</p></section>`;
}

export function renderTerms(q) {
  if (!q || !q.contract_terms?.length) return "";
  return `<section class="card"><h3>建议合同条款</h3><ul>${q.contract_terms.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></section>`;
}

export function renderResult({ report, kol, quotes, tax, wcfg }) {
  return `${renderWeight(report.weight, wcfg)}
    <div class="grid2">${renderVerdict(report)}${renderProfile(report, kol, tax)}</div>
    ${renderRoi(report.roi)}${renderMatrix(report.matrix, report.top_pick)}
    ${renderDeliverables(quotes)}${renderTerms(report.quote)}`;
}

// ---------------------------------------------------------------- library
export function renderLibraryRows(rows, tax) {
  if (!rows.length) return `<tr><td colspan="9" class="muted center">没有符合条件的 KOL</td></tr>`;
  return rows.map((r) => {
    const topics = Object.entries(r.kol.topics || {}).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(([t, v]) => `${esc(tax.label(t))} ${pct(v)}`).join("<br>");
    return `<tr>
      <td>${gradeBadge(r.weight.grade, r.weight.score)}
        <span class="coverage ${r.weight.coverage < 0.7 ? "low" : ""}" title="有数据的维度占总权重的比例">数据 ${pct(r.weight.coverage)}</span></td>
      <td><b>${esc(r.kol.display_name || r.kol.id)}</b>${r.kol.is_example ? ' <span class="tag">示例</span>' : ""}
        <div class="muted">${esc(r.platform)} ${esc(r.handle || "")}</div></td>
      <td class="num">${fmtNum(r.followers)}</td>
      <td>${esc(r.archetypeLabel)}</td>
      <td class="small">${topics || "—"}</td>
      <td class="num">${r.quality ?? "—"}</td>
      <td class="num">${r.collabQuote ? `${usd(r.collabQuote.mid)}<div class="muted">${esc(r.collabQuote.label)}</div>` : "—"}</td>
      <td class="num">${r.flags ? `<span class="warn">${r.flags}</span>` : "0"}</td>
      <td><button class="btn small" data-eval="${esc(r.kol.id)}" data-platform="${esc(r.platform)}">评估</button></td>
    </tr>`;
  }).join("");
}

// ---------------------------------------------------------------- rate card
export function renderRateCard(platform, rows, tiers, ccfg, pcfg, tax) {
  const head = `<tr><th>形式</th>${tiers.map(([t]) => `<th>${esc(t)}</th>`).join("")}</tr>`;
  const body = rows.map((r) => `<tr><td><code>${esc(r.format)}</code></td>${r.tiers.map(([lo, hi]) =>
    `<td>${usdShort(lo)}–${usdShort(hi)}</td>`).join("")}</tr>`).join("");
  const cids = Object.keys(ccfg.collab_types);
  const mHead = `<tr><th>KOL 类型</th>${cids.map((c) => `<th>${esc(ccfg.collab_types[c].label)}</th>`).join("")}</tr>`;
  const mBody = Object.entries(ccfg.archetypes).map(([a, meta]) => `<tr><td>${esc(meta.label)}</td>${cids.map((c) => {
    const icon = REC_ICON[ccfg.recommendations[a][c]];
    return `<td class="center">${c === meta.default_pick ? `<b class="pick">${icon}</b>` : icon}</td>`;
  }).join("")}</tr>`).join("");
  const niche = Object.entries(pcfg.niche_multipliers).sort((a, b) => b[1] - a[1])
    .map(([t, m]) => `<span class="chip static">${esc(tax.label(t))} ×${m}</span>`).join("");
  const lang = Object.entries(pcfg.language_multipliers).sort((a, b) => b[1] - a[1])
    .map(([l, m]) => `<span class="chip static">${esc(l)} ×${m}</span>`).join("");
  return `<section class="card"><h3>${esc(platform)} 单项报价（中性账号，USD）</h3>
      <div class="table-wrap"><table>${head}${body}</table></div>
      <p class="muted">实际报价 = 基准 × 赛道系数 × 互动系数 × 语言系数 × 真实度。${esc(pcfg.disclaimer)}</p></section>
    <section class="card"><h3>合作方式 × KOL 类型</h3>
      <div class="table-wrap"><table>${mHead}${mBody}</table></div>
      <p class="muted">✅ 推荐 · 🟡 视情况 · ⛔ 不推荐；带底色的是该类型的默认首选。</p></section>
    <section class="card"><h3>赛道系数</h3><div class="chips">${niche}</div>
      <h3>语言系数</h3><div class="chips">${lang}</div></section>`;
}
