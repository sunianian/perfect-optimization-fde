const $ = (selector, root = document) => root.querySelector(selector);
const numberFormat = new Intl.NumberFormat("zh-CN");
const timeFormat = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

let appState = null;
let transport = "local";
let stream = null;
let lastReceivedAt = Date.now();
let selectedDay = null;
let lastWireText = "";
let timelineFilter = "worth";
let timelineDayFilter = "all";

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const fmtInt = (value) => (finite(value) ? numberFormat.format(Math.round(value)) : "—");
const fmtCredits = (value) => (finite(value) ? `${fmtInt(value)} CR` : "—");
const fmtSigned = (value, approx = false) => {
  if (!finite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${approx ? "≈ " : ""}${sign}${fmtInt(value)} CR`;
};
const fmtDuration = (seconds) => {
  if (!finite(seconds)) return "—";
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} 秒`;
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  if (hours) return `${hours} 小时 ${minutes} 分`;
  return `${minutes} 分 ${String(rest).padStart(2, "0")} 秒`;
};
const fmtPercent = (value, digits = 1) => (finite(value) ? `${(value * 100).toFixed(digits)}%` : "—");
const fmtDelta = (value, approx = false) => {
  if (!finite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${approx ? "≈ " : ""}${sign}${fmtInt(value)}`;
};
const fmtClock = (iso) => {
  const d = new Date(iso ?? "");
  return Number.isFinite(d.getTime()) ? timeFormat.format(d) : "—";
};
const fmtSince = (iso) => (iso ? `自 ${fmtClock(iso)}` : "");
const pnlClass = (value) => (finite(value) ? (value < 0 ? "loss" : value > 0 ? "gain" : "") : "");
const analystContent = (html) =>
  `<span class="analyst-seal">蛛评</span><div class="analyst-copy">${html}</div>`;
function setAnalyst(selector, html) {
  const el = $(selector);
  if (!el) return;
  el.innerHTML = html ? analystContent(html) : "";
  el.hidden = !html;
}

const kindLabel = {
  session: "启",
  status: "值",
  observation: "账",
  event: "事",
  "event-use": "用",
  shop: "店",
  reputation: "望",
  customer: "客",
  inventory: "库",
  decision: "决",
  trade: "交",
  day: "结",
  proposal: "单",
  alert: "警",
  note: "记",
};

const FACTION_SIGIL = {
  FACTION_LOWER_LEVEL: "下",
  FACTION_UPPER_LEVEL: "上",
  FACTION_SECURITY: "治",
  FACTION_BLACK_MARKET: "黑",
  FACTION_REVOLUTION: "革",
  FACTION_CARTEL: "卡",
};
const FACTION_NOTE = {
  FACTION_LOWER_LEVEL: "预算低 · 人多",
  FACTION_UPPER_LEVEL: "预算高 · 重品质",
  FACTION_SECURITY: "保护 / 盘查",
  FACTION_BLACK_MARKET: "违禁货源",
  FACTION_REVOLUTION: "触底会出大事",
  FACTION_CARTEL: "化学家线 · 隐藏",
};
const CUSTOMER_INTENT = { buy: "来买", sell: "来卖", both: "买卖都有" };
const CUSTOMER_OUTCOME = {
  deal: "成交",
  walked: "走掉",
  reported: "举报",
  dismissed: "打发了",
  unknown: "未记结果",
};

const safeColor = (value) =>
  typeof value === "string" && /^#[0-9a-f]{3,8}$/i.test(value) ? value : "var(--cyan)";

function setConnection(kind, label) {
  const el = $("#connection");
  el.classList.remove("live", "demo", "stale");
  if (kind) el.classList.add(kind);
  $("span", el).textContent = label;
}

function updateConnection() {
  if (!appState) return;
  if (transport === "static") {
    setConnection("demo", appState.demo ? "PUBLIC SNAPSHOT · 演示快照" : "PUBLIC SNAPSHOT");
    return;
  }
  if (appState.demo) {
    setConnection("demo", "DEMO · 演示回放");
  } else if (appState.active && !appState.isStale) {
    setConnection("live", "LIVE · 值班中");
  } else if (appState.active) {
    setConnection("stale", "LIVE · 等待新回包");
  } else {
    setConnection("", "OFFLINE · 等待接入");
  }
}

function renderActivity(state) {
  const activity = state.activity || {};
  $("#activityLine").textContent = activity.line || "还没有值班记录。";
  $("#activityLabel").textContent = activity.label || "等待下一轮";
  $("#activitySince").textContent = fmtSince(activity.since);
  const dot = $("#statusDot");
  dot.style.background = state.demo ? "var(--amber)" : state.active ? "var(--mint)" : "var(--muted)";
}

function renderKpis(state) {
  const t = state.totals || {};
  const workdays = t.workdays ?? 0;
  const hasDays = workdays > 0;
  const approxProfit = (t.profitEstimatedDays ?? 0) > 0;
  const measuredDays = t.profitMeasuredDays ?? 0;
  const derivedDays = t.profitDerivedDays ?? 0;
  const estimatedDays = t.profitEstimatedDays ?? 0;

  $("#kpiDecisions").textContent = Number.isFinite(t.decisions) ? fmtInt(t.decisions) : "—";
  $("#kpiDecisionsSub").textContent =
    (t.timedDecisions ?? 0) > 0
      ? `${t.timedDecisions} 条带计时 · 实际 ${fmtDuration(t.aiSeconds)}`
      : "尚无带耗时的决策";

  const kpiProfitEl = $("#kpiProfit");
  kpiProfitEl.textContent = hasDays ? fmtSigned(t.netProfit ?? 0, approxProfit) : "—";
  kpiProfitEl.className = `kpi-value ${hasDays ? pnlClass(t.netProfit) : ""}`.trim();
  const profitParts = [`${measuredDays} 天记录`];
  if (derivedDays) profitParts.push(`${derivedDays} 天流水推算`);
  if (estimatedDays) profitParts.push(`${estimatedDays} 天资产差估算`);
  $("#kpiProfitSub").textContent = hasDays
    ? `${workdays} 个营业日 · ${profitParts.join(" / ")}`
    : "等待第一个营业日结账";

  $("#kpiTime").textContent = (t.timedDecisions ?? 0) > 0 ? `≈ ${fmtDuration(t.savedSeconds)}` : "—";
  $("#kpiTimeSub").textContent =
    (t.timedDecisions ?? 0) > 0
      ? `基线 ${fmtDuration(t.baselineSeconds)} − 实测 ${fmtDuration(t.aiSeconds)}`
      : "按人工基线估算，不是实测";

  const observed = t.eventsObserved ?? 0;
  const used = t.eventsUsed ?? 0;
  $("#kpiEvents").textContent = observed > 0 ? `${used} / ${observed}` : "—";
  $("#kpiEventsSub").textContent =
    observed > 0
      ? `${Math.round((used / observed) * 100)}% 被利用 · 关联收入 ${fmtCredits(t.eventLinkedRevenue)}`
      : "还没有记录到价格事件";

  $("#cashValue").textContent = fmtCredits(state.game?.credits);
  $("#wealthValue").textContent = fmtCredits(state.game?.totalWealth);
  $("#dayValue").textContent = finite(state.game?.day) ? `第 ${fmtInt(state.game.day)} 天` : "—";
}

function renderWire(state) {
  const el = $("#wireTrack");
  if (!el) return;
  const t = state.totals || {};
  const parts = [];
  if ((t.workdays ?? 0) > 0) parts.push(`营业日 ${fmtInt(t.workdays)}`);
  if ((t.workdays ?? 0) > 0) parts.push(`累计净增 ${fmtSigned(t.netProfit, (t.profitEstimatedDays ?? 0) > 0)}`);
  if ((t.decisions ?? 0) > 0) parts.push(`小蛛决策 ${fmtInt(t.decisions)} 次`);
  if ((t.timedDecisions ?? 0) > 0) parts.push(`省时约 ${fmtDuration(t.savedSeconds)}（估）`);
  if (finite(state.game?.rentDays)) {
    parts.push(state.game.rentDays > 0 ? `房租倒计时 ${state.game.rentDays} 天` : "房租今天到期");
  }
  if ((t.eventsObserved ?? 0) > 0) parts.push(`事件利用 ${t.eventsUsed}/${t.eventsObserved}`);
  parts.push(finite(state.game?.rentDays) && state.game.rentDays === 0
    ? "房东不认‘我昨天赚得还行’。"
    : "选择权在你，账本在我这儿。");
  const text = ` ${parts.join("  ◆  ")} `;
  if (text === lastWireText) return;
  lastWireText = text;
  el.innerHTML = `<span>${escapeHtml(text)}</span><span aria-hidden="true">${escapeHtml(text)}</span>`;
}

function renderVerdict(state) {
  const el = $("#verdict");
  if (!el) return;
  const t = state.totals || {};
  const days = state.days || [];
  if (!days.length) {
    el.innerHTML = "还没开张。今晚的每个烂主意都得你自己拿，想想都危险。";
    return;
  }
  const last = days[days.length - 1];
  const suffix =
    last.basis === "derived"
      ? "（按经营流水推算）"
      : last.basis === "wealth-delta"
        ? "（按资产差估算）"
        : "";
  const parts = [
    `第 ${last.day} 夜，账上净增 <b class="verdict-pnl ${pnlClass(last.profit)}">${escapeHtml(fmtSigned(last.profit, last.basis === "wealth-delta"))}</b>${suffix}。`,
  ];
  if ((t.decisions ?? 0) > 0) {
    parts.push(`小蛛替你动了 <b>${fmtInt(t.decisions)}</b> 次脑子，省下约 <b>${escapeHtml(fmtDuration(t.savedSeconds))}</b>。这时间归你，别又拿来犹豫。`);
  }
  if (finite(state.game?.rentDays)) {
    parts.push(state.game.rentDays > 0
      ? `离交租还有 <b>${fmtInt(state.game.rentDays)}</b> 天，够你继续装作忘了。`
      : "今天交租，房东只认钱。");
  }
  parts.push("字还得你签。店名义上是你的。");
  el.innerHTML = parts.join("");
}

function opsWaterfall(day) {
  const { revenue, cost, expenses, profit } = day;
  if (![revenue, cost, expenses, profit].every(finite) || revenue <= 0 || profit < 0) return "";
  if (Math.abs(revenue - (cost + expenses + profit)) > 0.01) return "";
  const pc = (value) => `${Math.max(0, (value / revenue) * 100).toFixed(2)}%`;
  const legend = [
    ["cost", "商品成本", cost],
    ["expense", "日常支出", expenses],
    ["profit", "净利", profit],
  ]
    .map(
      ([cls, label, value]) =>
        `<span><i class="wf-swatch ${cls}"></i>${label} <b>${escapeHtml(fmtInt(value))} CR</b> · ${fmtPercent(value / revenue)}</span>`,
    )
    .join("");
  return `<div class="wf-wrap">
    <div class="wf-bar" role="img" aria-label="营收 ${escapeHtml(fmtInt(revenue))} CR：商品成本 ${escapeHtml(fmtInt(cost))}，日常支出 ${escapeHtml(fmtInt(expenses))}，净利 ${escapeHtml(fmtInt(profit))}">
      <i class="wf-seg cost" style="width:${pc(cost)}"></i><i class="wf-seg expense" style="width:${pc(expenses)}"></i><i class="wf-seg profit" style="width:${pc(profit)}"></i>
    </div>
    <div class="wf-legend">${legend}</div>
  </div>`;
}

function renderDaily(state) {
  const days = (state.days || []).filter((d) => finite(d.day));
  const ops = state.opsTotals || {};
  const totalsEl = $("#opsTotals");
  const tabsEl = $("#dayTabs");
  const sheetEl = $("#daySheet");
  const fineEl = $("#dailyFine");
  $("#opsDays").textContent = ops.daysWithOperations ? fmtInt(ops.daysWithOperations) : "—";

  if (!days.length) {
    totalsEl.innerHTML = "";
    tabsEl.innerHTML = "";
    sheetEl.innerHTML = '<div class="daily-empty">还没有日结记录，所以这里还没有流水。接上真实交易或载入演示账本后，每一夜都会长出一行账。</div>';
    fineEl.textContent = "没有记录，就不显示收入、成本、客单价或净利。";
    setAnalyst("#dailyAnalysis", "");
    return;
  }

  if (!days.some((d) => d.day === selectedDay)) selectedDay = days[days.length - 1].day;
  const day = days.find((d) => d.day === selectedDay);
  const measured = state.totals?.profitMeasuredDays ?? 0;
  const derived = state.totals?.profitDerivedDays ?? 0;
  const estimated = state.totals?.profitEstimatedDays ?? 0;

  const cell = (cls, label, value, sub) =>
    `<div class="ops-total ${cls}"><span>${label}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(sub)}</small></div>`;
  const noData = "—";
  totalsEl.innerHTML = [
    cell(
      "revenue",
      "营业收入",
      fmtCredits(ops.revenue),
      finite(ops.tradeCount) ? `${fmtInt(ops.tradeCount)} 笔成交 · 客单 ${fmtCredits(ops.avgTicket)}` : "还没有成交明细",
    ),
    cell(
      "cost",
      "商品成本",
      fmtCredits(ops.cost),
      finite(ops.grossMargin) ? `毛利率 ${fmtPercent(ops.grossMargin)}` : "还没有成本明细",
    ),
    cell(
      "expense",
      "日常支出",
      fmtCredits(ops.expenses),
      finite(ops.expenses) ? `${ops.daysWithOperations ?? "—"} 天合计` : "还没有日常支出",
    ),
    cell(
      `profit ${pnlClass(ops.operatingProfit)}`,
      "营业净利",
      fmtSigned(ops.operatingProfit),
      "营收 − 商品成本 − 日常支出",
    ),
    cell(
      "people",
      "客流 / 成交",
      finite(ops.visitors) ? `${fmtInt(ops.visitors)} 人` : noData,
      finite(ops.conversion) ? `成交率 ${fmtPercent(ops.conversion)} · 售出 ${fmtInt(ops.itemsSold)} 件` : "还没有客流记录",
    ),
  ].join("");

  const basisLabel = {
    reported: "日结记录",
    derived: "流水推算",
    "wealth-delta": "资产差估算",
    missing: "口径缺失",
  };
  const flag = { reported: "", derived: "推", "wealth-delta": "估", missing: "缺" };
  tabsEl.innerHTML = days
    .map((d) => {
      const active = d.day === selectedDay;
      const basis = basisLabel[d.basis] || "口径未知";
      return `<button type="button" class="day-tab ${active ? "active" : ""}" data-day="${d.day}" aria-pressed="${active}" title="${escapeHtml(`第 ${d.day} 营业日 · ${basis}`)}">
        <span class="dt-d">D${String(d.day).padStart(2, "0")}<span class="dt-flag">${flag[d.basis] || ""}</span></span>
        <strong class="dt-profit ${pnlClass(d.profit)}">${escapeHtml(fmtDelta(d.profit, d.basis === "wealth-delta"))}</strong>
        <span class="dt-sub">${fmtInt(d.tradeCount)} 笔 · ${fmtInt(d.visitors)} 客</span>
      </button>`;
    })
    .join("");

  const basisBadge = `<span class="basis-tag ${escapeHtml(day.basis)}">${escapeHtml(basisLabel[day.basis] || "口径未知")}</span>`;
  const metrics = [
    ["成交单数", fmtInt(day.tradeCount), "笔"],
    ["售出件数", fmtInt(day.itemsSold), "件"],
    ["客流", fmtInt(day.visitors), "人"],
    ["成交率", fmtPercent(day.conversion), ""],
    ["客单价", fmtCredits(day.avgTicket), ""],
    ["小蛛决策", fmtInt(day.decisionCount), "项"],
  ]
    .map(([label, value, unit]) => `<div class="ops-metric"><span>${label}</span><strong>${escapeHtml(value)}${unit}</strong></div>`)
    .join("");

  const orders = day.orders || [];
  const orderRows = orders.length
    ? orders
        .map((o, index) => {
          const items = (o.items || [])
            .filter((item) => item.name)
            .map((item) => `${item.name}${finite(item.qty) ? `×${item.qty}` : ""}`)
            .join(" · ");
          return `<div class="order-row">
            <span class="order-index">${String(index + 1).padStart(2, "0")}</span>
            <div><span class="order-title">${escapeHtml(o.summary)}</span><span class="order-items">${escapeHtml(items || "未记录货品明细")}${o.eventUsed ? " · 事件单" : ""}</span></div>
            <div class="order-money">${escapeHtml(fmtCredits(o.revenue))}<small>成本 ${escapeHtml(fmtCredits(o.cost))}</small></div>
          </div>`;
        })
        .join("")
    : '<div class="daily-empty">这一天只记了日结汇总，没有逐笔成交流水。</div>';

  const shifts = [];
  if (finite(day.decisionCount)) shifts.push(`<span>决策 <b>${fmtInt(day.decisionCount)}</b> 次</span>`);
  if ((day.timedDecisions ?? 0) > 0) {
    shifts.push(`<span>实测 <b>${escapeHtml(fmtDuration(day.aiSeconds))}</b></span>`);
    shifts.push(`<span>省下约 <b>${escapeHtml(fmtDuration(day.savedSeconds))}</b></span>`);
  }
  const review = day.review
    ? `<blockquote>“${escapeHtml(day.review)}”</blockquote><p class="voice-by">小蛛 · 第 ${day.day} 夜值班批注</p>`
    : "";

  sheetEl.innerHTML = `<div class="day-sheet-head">
      <div><span class="ds-kicker">DAY ${String(day.day).padStart(2, "0")} / NIGHT LEDGER</span><h3>第 ${day.day} 营业日</h3></div>
      <div class="day-profit"><small>当日净利</small><strong class="${pnlClass(day.profit)}">${escapeHtml(fmtSigned(day.profit, day.basis === "wealth-delta"))}</strong>${basisBadge}</div>
    </div>
    ${opsWaterfall(day)}
    <div class="ops-metrics">${metrics}</div>
    <div class="day-columns">
      <div><h4>当晚流水 / ${fmtInt(day.tradeCount)} 笔</h4>${orderRows}</div>
      <div class="day-voice">${review}<div class="shift-stats">${shifts.join("")}</div><p class="fine">${escapeHtml(day.note || "本日无额外备注。")}</p></div>
    </div>`;
  const dailyBits = [];
  const topOrder = [...orders].filter((o) => finite(o.profit)).sort((a, b) => b.profit - a.profit)[0];
  if (topOrder) {
    dailyBits.push(
      `最赚的一笔是「${escapeHtml(topOrder.summary)}」，落袋 <b class="${pnlClass(topOrder.profit)}">${escapeHtml(fmtSigned(topOrder.profit))}</b>。`,
    );
  }
  if (finite(day.grossMargin) && finite(ops.grossMargin)) {
    dailyBits.push(
      `毛利率 ${fmtPercent(day.grossMargin)}，${day.grossMargin >= ops.grossMargin ? "高于" : "低于"}全周 ${fmtPercent(ops.grossMargin)}。`,
    );
  }
  if (finite(day.conversion) && finite(ops.conversion)) {
    dailyBits.push(
      `成交率 ${fmtPercent(day.conversion)}（全周 ${fmtPercent(ops.conversion)}），${day.conversion >= ops.conversion ? "今天客人比较给面子。" : "今天客人只是来看看。"}`,
    );
  }
  if ((day.timedDecisions ?? 0) > 0) {
    dailyBits.push(
      `小蛛花 ${fmtDuration(day.aiSeconds)} 处理了 ${fmtInt(day.decisionCount)} 件事${finite(day.savedSeconds) ? `，按基线省下约 ${fmtDuration(day.savedSeconds)}` : ""}。`,
    );
  }
  setAnalyst("#dailyAnalysis", dailyBits.join(""));
  fineEl.textContent =
    `日结口径：营收与商品成本来自带 day 的逐笔成交，day.close 可覆盖；日常支出为日结中的非商品成本。` +
    `${measured} 天记录利润，${derived} 天按流水推算，${estimated} 天按资产差估算。`;
}

function renderPulse(state) {
  const p = state.storePulse || {};
  const reputation = state.reputation || { factions: [] };
  const customerStats = state.customers?.stats || {};
  const inventory = state.inventory || { items: [], containers: [] };
  const repFactions = reputation.factions || [];
  const byFaction = new Map((customerStats.byFaction || []).map((f) => [f.id, f]));
  const repById = new Map(repFactions.map((f) => [f.id, f]));
  const hasSnapshot = Boolean(p.updatedAt) || repFactions.length > 0 ||
    (state.customers?.recent || []).length > 0 || (inventory.items || []).length > 0;

  $("#pulseBadge").textContent = hasSnapshot
    ? `快照 · 第 ${fmtInt(p.day ?? state.game?.day ?? "?")} 天`
    : "等待快照";

  const rentValue = p.propertyPaid ? "已买断" : fmtCredits(p.rentAmount);
  const rentSub = p.propertyPaid
    ? `买断价 ${fmtCredits(p.propertyPrice)}`
    : finite(state.game?.rentDays)
      ? state.game.rentDays > 0
        ? `还有 ${fmtInt(state.game.rentDays)} 天`
        : "今天到期"
      : "未记录到期日";
  const nightCount = (p.nightlyServices || []).filter((service) => service.selected).length;
  const vitals = [
    ["attr", "门面吸引力", fmtInt(p.storeAttractiveness), finite(p.effectiveAttractiveness)
      ? `垃圾 −${fmtInt(p.trashAttractivenessPenalty ?? 0)} → 有效 ${fmtInt(p.effectiveAttractiveness)}`
      : "未记录"],
    ["", "店前排队", finite(p.queuedCustomers) ? `${fmtInt(p.queuedCustomers)} 人` : "—", "当下等候"],
    ["", "今夜晚服", fmtCredits(p.nightlyServicesCost), finite(p.nightlyServicesCost) ? `${fmtInt(nightCount)} 项已选` : "未记录"],
    ["rent", "房租", rentValue, rentSub],
    ["", "现金", fmtCredits(state.game?.credits), `总资产 ${fmtCredits(state.game?.totalWealth)}`],
    ["", "代币 / 人情", `${fmtInt(p.commissaryTokens)} / ${fmtInt(p.wildFavor)}`, "配给代币 · 王尔德人情"],
  ];
  $("#pulseVitals").innerHTML = vitals
    .map(([cls, label, value, sub]) =>
      `<div class="vital ${cls}"><span>${label}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(sub)}</small></div>`,
    )
    .join("");

  const factionBoard = $("#factionBoard");
  if (!repFactions.length) {
    factionBoard.innerHTML = '<p class="pulse-empty">还没有派系声望快照。StoreReputation.amount 没录进来，这里就不编一个“好感度”。</p>';
    $("#factionFine").textContent = "等待 reputation.snapshot；范围、阈值与中文状态详见 README。";
  } else {
    factionBoard.innerHTML = repFactions
      .map((f) => {
        const contact = byFaction.get(f.id);
        const pct = finite(f.amount)
          ? Math.max(0, Math.min(100, ((f.amount + 200) / 400) * 100))
          : null;
        const color = safeColor(f.color);
        const sigil = FACTION_SIGIL[f.id] || (f.name || "?").slice(0, 1);
        const pin = pct === null ? "" : `<i class="rep-pin" style="left:${pct.toFixed(1)}%"></i>`;
        const contactBit = contact ? ` · 接触 ${fmtInt(contact.encounters)} 次` : "";
        return `<div class="faction-row" style="--fc:${color}">
          <span class="faction-sigil">${escapeHtml(sigil)}</span>
          <div class="faction-id">${escapeHtml(f.name)}${f.hidden ? '<span class="faction-hidden">隐藏</span>' : ""}<small>${escapeHtml(FACTION_NOTE[f.id] || "阵营")}</small></div>
          <div class="rep-track" role="img" aria-label="${escapeHtml(`${f.name}：${fmtDelta(f.amount)}，${f.bandLabel || "未知"}，范围 −200 到 +200`)}">${pin}</div>
          <div class="faction-meta"><strong>${escapeHtml(fmtDelta(f.amount))}</strong><span>${escapeHtml(f.bandLabel || "未知")}${contactBit}</span><em class="${(f.delta ?? 0) < 0 ? "negative" : ""}">首周 ${escapeHtml(fmtDelta(f.delta))}</em></div>
        </div>`;
      })
      .join("");
    $("#factionFine").textContent =
      "阈值按游戏 StoreReputation.GetReputationStatus，范围 −200…+200；中文为界面简写。首周 Δ 对比第一份声望快照；「隐藏」为 13 区卡特尔。";
  }

  const recentCustomers = state.customers?.recent || [];
  const totalCustomers = customerStats.total ?? 0;
  $("#customerBadge").textContent = totalCustomers
    ? `${fmtInt(customerStats.deals ?? 0)} / ${fmtInt(totalCustomers)} 成交`
    : "—";
  $("#customerStats").innerHTML = totalCustomers
    ? `<span><b>${fmtInt(totalCustomers)}</b> 次接触</span>
       <span><b>${fmtInt(customerStats.deals ?? 0)}</b> 笔成交</span>
       <span><b>${fmtPercent(customerStats.dealRate)}</b> 成交率</span>
       <span><b>${escapeHtml(fmtCredits(customerStats.totalTradeValue))}</b> 成交额</span>
       <span><b>${escapeHtml(fmtDelta(customerStats.totalReputationDelta))}</b> 派系声望合计</span>`
    : "";
  if (!recentCustomers.length) {
    $("#customerBoard").innerHTML = '<p class="pulse-empty">还没有 customer.encounter。成交对象、预算、不耐烦、需求倾向与声望反馈会在这里出现。</p>';
    $("#customerFine").textContent = "先由 FDE 记下 customer.encounter 与成交，再谈关系。";
  } else {
    $("#customerBoard").innerHTML = recentCustomers
      .slice(0, 4)
      .map((c) => {
        const faction = repById.get(c.factionId) || byFaction.get(c.factionId);
        const color = safeColor(faction?.color);
        const outcome = String(c.outcome || "unknown").toLowerCase();
        const outcomeLabel = CUSTOMER_OUTCOME[outcome] || outcome;
        const intent = CUSTOMER_INTENT[String(c.intent || "").toLowerCase()] || c.intent || "意图未记";
        const facts = [intent];
        if (finite(c.budget)) facts.push(`预算 <b>${fmtCredits(c.budget)}</b>`);
        if (finite(c.impatience)) facts.push(`不耐烦 <b>${fmtInt(c.impatience)}</b>`);
        const changes = [];
        if (finite(c.tradeValue)) changes.push(`成交 <b>${fmtCredits(c.tradeValue)}</b>`);
        if (finite(c.reputationDelta)) {
          changes.push(`<span class="change ${c.reputationDelta < 0 ? "neg" : ""}">派系声望 ${fmtDelta(c.reputationDelta)}</span>`);
        }
        const repeat = c.encounters > 1
          ? `<span class="customer-repeat">熟客 · 接触 ${fmtInt(c.encounters)} 次 / 成交 ${fmtInt(c.deals)} 次</span> `
          : "";
        return `<article class="customer-card" style="--fc:${color}">
          <div class="customer-top">
            <span class="customer-name">${escapeHtml(c.name)}</span>
            <span class="customer-faction">${escapeHtml(faction?.name || c.factionName || c.factionId || "未知派系")}</span>
            ${c.wanted ? '<span class="customer-tag">通缉</span>' : ""}${c.isAug ? '<span class="customer-tag">改造体</span>' : ""}
            <span class="customer-pill ${escapeHtml(outcome)}">${escapeHtml(outcomeLabel)}</span>
          </div>
          <div class="customer-line">${facts.join(" · ")}</div>
          ${c.wants ? `<div class="customer-line">需求：<b>${escapeHtml(c.wants)}</b></div>` : ""}
          ${changes.length ? `<div class="customer-line">${changes.join(" · ")}</div>` : ""}
          ${repeat}
          ${c.note ? `<p class="customer-note">${escapeHtml(c.note)}</p>` : ""}
        </article>`;
      })
      .join("");
    $("#customerFine").textContent =
      "游戏没有单个 NPC 的独立好感分数。可验证的关系信号是所属派系 StoreReputation、这次接触的派系声望变化，以及本店的成交/熟客记录。画面展示最近 4 位，全部接触在事件账本。";
  }

  const chips = [];
  if (p.activePerks?.length) chips.push(`<span class="pulse-chip">特性 <b>${escapeHtml(p.activePerks.join(" / "))}</b></span>`);
  if (p.wantedPosters?.length) chips.push(`<span class="pulse-chip hot">未结通缉 <b>${fmtInt(p.wantedPosters.length)}</b></span>`);
  if (inventory.totalQuantity !== null) chips.push(`<span class="pulse-chip">库存 <b>${fmtInt(inventory.totalQuantity)} 件 · ${fmtInt(inventory.kinds)} 类</b></span>`);
  if (p.requests?.length) {
    const ready = p.requests.filter((r) => r.canFill).length;
    chips.push(`<span class="${ready ? "pulse-chip ok" : "pulse-chip"}">可交委托 <b>${fmtInt(ready)} / ${fmtInt(p.requests.length)}</b></span>`);
  }
  if (p.exchangeOffers?.length) {
    const ready = p.exchangeOffers.filter((o) => o.readyTonight).length;
    chips.push(`<span class="${ready ? "pulse-chip ok" : "pulse-chip"}">Exchange <b>${fmtInt(ready)} / ${fmtInt(p.exchangeOffers.length)} 今晚可换</b></span>`);
  }
  if (finite(p.propertyPrice)) chips.push(`<span class="pulse-chip">店铺买断 <b>${p.propertyPaid ? "已买断" : fmtCredits(p.propertyPrice)}</b></span>`);
  if (p.shopState) chips.push(`<span class="pulse-chip">店况 <b>${escapeHtml(p.shopState)}</b></span>`);
  $("#pulseFoot").innerHTML = chips.length ? chips.join("") : '<span class="pulse-empty">还没有 storePulse / 库存快照。</span>';

  const detailEl = $(".pulse-details", $("#pulse"));
  const details = [];
  const detail = (title, html) => `<div class="pulse-detail"><h4>${title}</h4>${html}</div>`;
  if (p.requests?.length) {
    details.push(
      detail(
        "委托板 / FACTION REQUESTS",
        p.requests.map((r) => `<div class="request-line"><b>${escapeHtml(r.title || "未命名委托")}</b> · <span class="${r.canFill ? "ready" : ""}">${r.canFill ? "可交" : "未满足"}</span><br>${escapeHtml(r.requester || "未知")} · ${escapeHtml(r.faction || "未知阵营")} · ${escapeHtml(r.item || "物品")} ${fmtInt(r.owned)} / ${fmtInt(r.count)} · 剩 ${fmtInt(r.daysLeft)} 天 · <span class="request-money">${fmtInt(r.creditReward)} CR + ${fmtInt(r.reputationReward)} 声望</span></div>`).join(""),
      ),
    );
  }
  if (p.exchangeOffers?.length) {
    details.push(
      detail(
        "交易所 / EXCHANGE",
        `<ul>${p.exchangeOffers.map((o) => `<li>${escapeHtml(o.requires || o.exchangeId || "未知")} · ${o.readyTonight ? '<span class="ready">今晚就绪</span>' : "未就绪"}${o.promotional ? " · 推广" : ""}</li>`).join("")}</ul>`,
      ),
    );
  }
  if (p.nightlyServices?.length) {
    details.push(
      detail(
        "夜间服务 / NIGHTLY SERVICES",
        `<ul>${p.nightlyServices.map((s) => `<li>${escapeHtml(s.name || s.serviceId)} · ${fmtInt(s.cost)} CR${s.selected ? " · 已选" : " · 未选"}${s.mandatory ? " · 强制" : ""}</li>`).join("")}</ul>`,
      ),
    );
  }
  if (inventory.items?.length || p.wantedPosters?.length) {
    const wanted = p.wantedPosters?.length ? `<p>通缉海报：${p.wantedPosters.map(escapeHtml).join(" · ")}</p>` : "";
    details.push(
      detail(
        "库存与通缉 / STOCK · WANTED",
        `<div class="inventory-chips">${inventory.items.map((item) => `<span class="inventory-chip">${escapeHtml(item.name)} <b>×${fmtInt(item.quantity)}</b></span>`).join("")}</div>
         <p>${inventory.totalQuantity !== null ? `${fmtInt(inventory.totalQuantity)} 件 · ${fmtInt(inventory.kinds)} 类` : "未记录库存"}${inventory.containers?.length ? ` · 仓位：${inventory.containers.map(escapeHtml).join(" / ")}` : ""}</p>${wanted}`,
      ),
    );
  }
  const morning = [
    p.clientele ? `<p><b>客流板：</b>${escapeHtml(p.clientele)}</p>` : "",
    p.nightlyReport ? `<p><b>昨夜报告：</b>${escapeHtml(p.nightlyReport)}</p>` : "",
    p.landlordNotice ? `<p><b>房东通知：</b>${escapeHtml(p.landlordNotice)}</p>` : "",
    p.propertyNotice ? `<p><b>物业通知：</b>${escapeHtml(p.propertyNotice)}</p>` : "",
  ].filter(Boolean);
  if (morning.length) details.push(detail("今晨原文 / MORNING NOTES", morning.join("")));

  $("#pulseDetails").innerHTML = details.length
    ? details.join("")
    : '<p class="pulse-empty">这份快照还没有委托、交易所、夜服、库存或晨报字段。</p>';
  if (detailEl) detailEl.hidden = false;

  const pulseBits = [];
  const topFaction = [...repFactions].filter((f) => finite(f.amount)).sort((a, b) => b.amount - a.amount)[0];
  if (topFaction) {
    const contact = byFaction.get(topFaction.id);
    pulseBits.push(
      `声望最高的是 ${escapeHtml(topFaction.name)}（${escapeHtml(fmtDelta(topFaction.amount))}，${escapeHtml(topFaction.bandLabel || "未知")}）` +
        `${finite(topFaction.delta) ? `，首周 ${escapeHtml(fmtDelta(topFaction.delta))}` : ""}` +
        `${contact ? `，接触 ${fmtInt(contact.encounters)} 次` : ""}。`,
    );
  }
  const negativeFactions = repFactions.filter((f) => finite(f.amount) && f.amount < 0);
  if (negativeFactions.length) {
    pulseBits.push(
      `${negativeFactions.map((f) => `${escapeHtml(f.name)} ${escapeHtml(fmtDelta(f.amount))}`).join("、")} 还没转正。先把人缘补上，别只顾着数钱。`,
    );
  }
  if ((customerStats.total ?? 0) > 0) {
    const missed = (customerStats.total ?? 0) - (customerStats.deals ?? 0);
    pulseBits.push(
      `接待 ${fmtInt(customerStats.total)} 次，成交 ${fmtInt(customerStats.deals ?? 0)} 笔；` +
        `${missed > 0 ? `${fmtInt(missed)} 位没掏钱就走了。` : "一个没跑。"}`,
    );
  }
  if (finite(p.rentAmount) && finite(state.game?.credits)) {
    const afterRent = state.game.credits - p.rentAmount;
    pulseBits.push(
      `交完今天的 ${fmtCredits(p.rentAmount)} 房租，账上还剩 ${fmtCredits(afterRent)}${afterRent < 0 ? "，还差一口。先别装没事。" : "。"}`,
    );
  }
  setAnalyst("#pulseAnalysis", pulseBits.join(""));
}

function eventStatusLabel(event) {
  if (event.status === "active") return "生效中";
  if (event.status === "upcoming") return "即将生效";
  if (event.status === "ended") return "已结束";
  return "时期未知";
}

function renderEvents(state) {
  const events = state.events || [];
  const active = events.filter((e) => e.status === "active").length;
  $("#eventBadge").textContent = events.length ? `${active} 生效中 / ${events.length} 条` : "暂无";
  const list = $("#eventList");
  if (!events.length) {
    list.innerHTML =
      '<p class="empty">还没有观察到价格事件。小蛛每次读晨报时，把它看到的 <code>reportEvents</code> 记到这里；没有观察就不填。</p>';
    setAnalyst("#eventAnalysis", "");
    return;
  }
  list.innerHTML = events
    .slice(0, 5)
    .map((ev) => {
      const usedClass = ev.used ? "used" : "";
      const statusClass = ev.status === "active" ? "active" : "";
      const span = finite(ev.firstDay) && finite(ev.lastDay)
        ? `第 ${ev.firstDay}${ev.firstDay === ev.lastDay ? "" : `–${ev.lastDay}`} 天`
        : "未记录日期";
      const revenue = finite(ev.linkedRevenue) ? fmtCredits(ev.linkedRevenue) : "未记录";
      const extra = finite(ev.extraProfit)
        ? `<span>额外 ${ev.basis === "measured" ? "实测" : "估算"} <b>${ev.basis === "measured" ? "" : "≈ "}${fmtInt(ev.extraProfit)} CR</b></span>`
        : "";
      return `
        <article class="event-item ${statusClass}">
          <div class="event-mark">${ev.used ? "用" : "事"}</div>
          <div>
            <div class="event-title">${escapeHtml(ev.name || ev.id)}
              <span class="event-status ${statusClass} ${usedClass}">${eventStatusLabel(ev)} · ${ev.used ? "已利用" : "未记录利用"}</span>
            </div>
            <div class="event-meta">${escapeHtml(span)}${ev.kind ? ` · ${escapeHtml(ev.kind)}` : ""}</div>
            <div class="event-effect">${escapeHtml(ev.priceEffects || ev.description || "未提供价格影响描述。")}</div>
            <div class="event-link"><span>关联收入 <b>${escapeHtml(revenue)}</b></span>${extra}${ev.linkedTrades ? `<span>${ev.linkedTrades} 笔标记成交</span>` : ""}</div>
          </div>
          <div class="event-status ${statusClass}">${ev.used ? "USED" : "OPEN"}</div>
        </article>`;
    })
    .join("");

  const eventBits = [];
  const usedEvents = events
    .filter((ev) => ev.used)
    .sort((a, b) => (b.extraProfit ?? b.linkedRevenue ?? 0) - (a.extraProfit ?? a.linkedRevenue ?? 0));
  if (usedEvents.length) {
    const best = usedEvents[0];
    const gain = finite(best.extraProfit)
      ? `额外收益 ${fmtSigned(best.extraProfit, best.basis === "estimate")}`
      : finite(best.linkedRevenue)
        ? `关联收入 ${fmtCredits(best.linkedRevenue)}`
        : "已利用";
    eventBits.push(`真正薅到的是「${escapeHtml(best.name || best.id)}」：${gain}。`);
  } else {
    eventBits.push("一条事件都没用上。雷达亮着，不代表钱会自己来。");
  }
  const activeUnused = events.filter((ev) => ev.status === "active" && !ev.used);
  if (activeUnused.length) {
    eventBits.push(`还在窗口里没动手的：${activeUnused.map((ev) => escapeHtml(ev.name || ev.id)).join("、")}。别等它凉了再拍大腿。`);
  }
  const expiredUnused = events.filter((ev) => ev.status === "ended" && !ev.used).length;
  if (expiredUnused) {
    eventBits.push(`已经过期 ${fmtInt(expiredUnused)} 条。记在账上当学费。`);
  }
  setAnalyst("#eventAnalysis", eventBits.join(""));
}

function renderLedger(state) {
  const days = state.days || [];
  const t = state.totals || {};
  $("#ledgerBadge").textContent = days.length ? `${days.length} 个营业日` : "等待结账";
  if (!days.length) {
    $("#profitBars").innerHTML = '<p class="empty">还没有营业日结账记录。数字会从 day.close 事件长出来。</p>';
    $("#ledgerTable").innerHTML = "";
    $("#ledgerFine").textContent = "没有记录，就不显示赚了多少。";
    setAnalyst("#ledgerAnalysis", "");
    return;
  }
  const values = days.map((d) => (finite(d.profit) ? d.profit : 0));
  const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));
  $("#profitBars").innerHTML = days
    .map((day) => {
      const value = finite(day.profit) ? day.profit : 0;
      const h = Math.max(3, Math.round((Math.abs(value) / maxAbs) * 42));
      const cls = `${pnlClass(value)} ${day.basis === "wealth-delta" ? "estimated" : ""}`;
      return `<div class="profit-bar ${cls}" title="${escapeHtml(`第 ${day.day} 天：${fmtSigned(value, day.basis === "wealth-delta")}`)}">
        <span class="bval">${escapeHtml(fmtSigned(value, day.basis === "wealth-delta"))}</span>
        <div class="bar" style="height:${h}px"></div>
        <span class="dlabel">D${escapeHtml(day.day ?? "?")}</span>
      </div>`;
    })
    .join("");
  $("#ledgerTable").innerHTML = days
    .map(
      (day) => `<div class="ledger-row">
        <span>第 ${escapeHtml(day.day ?? "?")} 天 · ${day.basis === "reported" ? "记录利润" : day.basis === "derived" ? "流水推算" : day.basis === "wealth-delta" ? "资产差估算" : "口径缺失"}
          ${day.note ? `<small>${escapeHtml(day.note)}</small>` : ""}
        </span>
        <strong class="${pnlClass(day.profit)}">${escapeHtml(fmtSigned(day.profit, day.basis === "wealth-delta"))}</strong>
      </div>`,
    )
    .join("");
  const plotted = days.filter((d) => finite(d.profit));
  const bestDay = [...plotted].sort((a, b) => b.profit - a.profit)[0];
  const worstDay = [...plotted].sort((a, b) => a.profit - b.profit)[0];
  const lossDays = plotted.filter((d) => d.profit < 0).length;
  const ledgerBits = [];
  if (bestDay && worstDay && bestDay.day !== worstDay.day) {
    ledgerBits.push(
      `最赚的是第 ${bestDay.day} 夜 ${fmtSigned(bestDay.profit, bestDay.basis === "wealth-delta")}，最薄的是第 ${worstDay.day} 夜 ${fmtSigned(worstDay.profit, worstDay.basis === "wealth-delta")}。`,
    );
  }
  if (plotted.length) {
    ledgerBits.push(
      lossDays
        ? `${fmtInt(lossDays)} 天是绿的；整周合计 ${fmtSigned(t.netProfit ?? 0, (t.profitEstimatedDays ?? 0) > 0)}。`
        : `${fmtInt(plotted.length)} 天全是红的，最薄的一天也没让你倒贴。`,
    );
    ledgerBits.push(`日均 ${fmtSigned(t.netProfit / plotted.length, (t.profitEstimatedDays ?? 0) > 0)}。`);
  }
  setAnalyst("#ledgerAnalysis", ledgerBits.join(""));
  const derivedDays = t.profitDerivedDays ?? 0;
  $("#ledgerFine").textContent =
    `合计按日结：${t.profitMeasuredDays} 天有记录利润，${derivedDays} 天按流水推算，${t.profitEstimatedDays} 天用 totalWealth 前后差估算。` +
    (t.profitEstimatedDays ? " 有估算口径时总额前带 ≈。" : " 未使用资产差估算。") +
    " 配色按 A 股习惯：红涨、绿跌。";
}

const TIMELINE_KINDS = ["session", "status", "observation", "event", "event-use", "shop", "reputation", "customer", "inventory", "decision", "trade", "day", "proposal", "alert", "note"];
const TIMELINE_FILTERS = [
  ["worth", "值得看"],
  ["decision", "决策"],
  ["trade", "成交"],
  ["event", "事件"],
  ["customer", "对象"],
  ["day", "账本"],
  ["all", "全部"],
];
const TIMELINE_WORTH_QUOTA = { trade: 3, decision: 3, "event-use": 1, customer: 1 };

function timelineRowsWorth(rows) {
  const picked = [];
  for (const [kind, limit] of Object.entries(TIMELINE_WORTH_QUOTA)) {
    picked.push(
      ...rows
        .filter((row) => row.kind === kind)
        .sort((a, b) => (finite(b.impact) ? b.impact : -Infinity) - (finite(a.impact) ? a.impact : -Infinity))
        .slice(0, limit),
    );
  }
  picked.push(...rows.filter((row) => row.kind === "alert"));
  return picked.sort((a, b) => Date.parse(b.ts || 0) - Date.parse(a.ts || 0));
}

function timelineFiltered(rows, filter) {
  if (filter === "all") return rows;
  if (filter === "event") return rows.filter((row) => row.kind === "event" || row.kind === "event-use");
  return rows.filter((row) => row.kind === filter);
}

function renderTimeline(state) {
  const rows = state.timeline || [];
  const badge = $("#timelineBadge");
  const digestEl = $("#timelineDigest");
  const filtersEl = $("#timelineFilters");
  const dayEl = $("#timelineDay");
  const el = $("#timeline");
  const fineEl = $("#timelineFine");
  badge.textContent = rows.length ? `原始 ${fmtInt(rows.length)} 条` : "暂无记录";

  if (!rows.length) {
    digestEl.hidden = true;
    digestEl.innerHTML = "";
    filtersEl.innerHTML = "";
    dayEl.innerHTML = '<option value="all">全部营业日</option>';
    el.innerHTML = '<div class="timeline-empty">还没有记录。接上真实的 MCP，或者载入演示账本，才有东西可复盘。</div>';
    fineEl.textContent = "没有记录，就没有价值可谈。";
    return;
  }

  const recordedDays = (state.days || []).map((day) => day.day).filter(finite);
  const dayValues = [
    ...new Set(recordedDays.length ? recordedDays : rows.map((row) => row.day).filter(finite)),
  ].sort((a, b) => a - b);
  if (timelineDayFilter !== "all" && !dayValues.includes(Number(timelineDayFilter))) timelineDayFilter = "all";
  dayEl.innerHTML =
    '<option value="all">全部营业日</option>' +
    dayValues.map((day) => `<option value="${day}">D${day}</option>`).join("");
  dayEl.value = timelineDayFilter;

  const allValidFilters = TIMELINE_FILTERS.map(([id]) => id);
  if (!allValidFilters.includes(timelineFilter)) timelineFilter = "worth";
  const dayRows = timelineDayFilter === "all"
    ? rows
    : rows.filter((row) => row.day === Number(timelineDayFilter));
  const worthCount = timelineRowsWorth(dayRows).length;
  const counts = { worth: worthCount, all: dayRows.length };
  for (const [id] of TIMELINE_FILTERS) {
    if (id !== "worth" && id !== "all") counts[id] = timelineFiltered(dayRows, id).length;
  }
  filtersEl.innerHTML = TIMELINE_FILTERS.map(([id, label]) =>
    `<button type="button" data-tl-filter="${id}" aria-pressed="${timelineFilter === id}" class="${timelineFilter === id ? "active" : ""}">${label}<b>${fmtInt(counts[id] ?? 0)}</b></button>`,
  ).join("");

  const topTrade = [...rows].filter((row) => row.kind === "trade" && finite(row.impact)).sort((a, b) => b.impact - a.impact)[0];
  const topDecision = [...rows].filter((row) => row.kind === "decision" && finite(row.impact)).sort((a, b) => b.impact - a.impact)[0];
  const topEvent = [...rows].filter((row) => row.kind === "event-use" && finite(row.impact)).sort((a, b) => b.impact - a.impact)[0];
  const digestBits = [];
  if (topTrade) {
    digestBits.push(`最赚的一笔是「${escapeHtml(topTrade.title)}」，${escapeHtml(topTrade.valueLabel)}。`);
  }
  if (topDecision) {
    digestBits.push(`最省时的一签是「${escapeHtml(topDecision.title)}」，${escapeHtml(topDecision.valueLabel)}。`);
  }
  if (topEvent) {
    const eventName = topEvent.eventName || topEvent.title.replace(/^事件利用：/, "");
    digestBits.push(`薅得最狠的是「${escapeHtml(eventName)}」，${escapeHtml(topEvent.valueLabel)}。`);
  }
  if (digestBits.length) {
    digestBits.push(`下面默认只留 ${fmtInt(timelineRowsWorth(rows).length)} 条值得看的；其余是过程记录，想查再用筛选。`);
  }
  digestEl.hidden = !digestBits.length;
  digestEl.innerHTML = digestBits.length ? analystContent(`<p>${digestBits.join("")}</p>`) : "";

  let visible;
  if (timelineFilter === "worth") visible = timelineRowsWorth(dayRows);
  else visible = timelineFiltered(dayRows, timelineFilter);
  visible = [...visible].sort((a, b) => Date.parse(b.ts || 0) - Date.parse(a.ts || 0));

  if (!visible.length) {
    el.innerHTML = '<div class="timeline-empty">这个筛选下没记录。换个类别，或者去「全部」翻旧账。</div>';
  } else {
    el.innerHTML = visible
      .map((row) => {
        const kind = TIMELINE_KINDS.includes(row.kind) ? row.kind : "note";
        const tone = ["gain", "loss", "time", "relation", "info", "alert"].includes(row.valueTone) ? row.valueTone : "system";
        const dayText = finite(row.day) ? `D${fmtInt(row.day)}` : "—";
        return `<div class="timeline-row">
          <div class="t-time"><span>${dayText}</span><small>${escapeHtml(fmtClock(row.ts))}</small></div>
          <div class="t-kind ${kind}">${escapeHtml(kindLabel[kind] || "记")}</div>
          <div class="t-copy"><strong>${escapeHtml(row.title || "事件")}</strong><p>${escapeHtml(row.detail || "")}</p></div>
          <span class="t-value ${tone}">${escapeHtml(row.valueLabel || "留档")}</span>
        </div>`;
      })
      .join("");
  }
  fineEl.textContent =
    "「值得看」按类别挑影响最大的几条：成交看落袋利润，决策看相对人工基线省下的时间（估），事件看额外收益。其余记录用筛选和营业日查。";
}

function renderProposals(state) {
  const proposals = state.proposals || [];
  const el = $("#proposalList");
  const badge = $("#proposalBadge");
  if (!proposals.length) {
    el.innerHTML = '<p class="empty">还没有优化提案。小蛛第一次递单时，会从这里开始出现。</p>';
    if (badge) badge.textContent = "暂无提案";
    setAnalyst("#proposalAnalysis", "");
    return;
  }
  el.innerHTML = proposals
    .map((p) => {
      const status = ["open", "signed", "rejected"].includes(p.status) ? p.status : "open";
      const label = { open: "待签", signed: "已签", rejected: "已打回" }[status];
      return `<article class="proposal-card">
        <h3>${escapeHtml(p.title || "优化提案")}</h3>
        <p>${escapeHtml(p.detail || "")}</p>
        <span class="proposal-status ${status}">${label}${finite(p.day) ? ` · 第 ${p.day} 天` : ""}</span>
      </article>`;
    })
    .join("");

  const open = proposals.filter((p) => p.status === "open");
  const signed = proposals.filter((p) => p.status === "signed").length;
  if (badge) badge.textContent = open.length ? `${fmtInt(open.length)} 张待签` : `${fmtInt(signed)} 张已签`;
  const proposalBits = [];
  if (open.length) {
    const oldest = [...open].sort((a, b) => (a.day ?? 999) - (b.day ?? 999))[0];
    const age = finite(oldest.day) && finite(state.game?.day) ? state.game.day - oldest.day : null;
    proposalBits.push(
      `还有 ${fmtInt(open.length)} 张单等你签` +
        (age !== null ? `；最老那张第 ${fmtInt(oldest.day)} 天递的，已经压了 ${fmtInt(age)} 天。` : "。") +
        "签不完就先打回，别让它当传家宝。",
    );
  } else {
    proposalBits.push(`没有待签单。已签 ${fmtInt(signed)} 张，今天的进度没人拖。`);
  }
  setAnalyst("#proposalAnalysis", proposalBits.join(""));
}

function render(state) {
  appState = state;
  lastReceivedAt = Date.now();
  $("#demoBanner").hidden = !state.demo;
  $("#updatedAt").textContent = `更新于 ${fmtClock(state.generatedAt)} · 账本事件 ${state.counts?.rawEvents ?? 0} 条`;
  document.body.classList.toggle("is-demo", Boolean(state.demo));
  renderWire(state);
  renderVerdict(state);
  renderActivity(state);
  renderKpis(state);
  renderDaily(state);
  renderPulse(state);
  renderEvents(state);
  renderLedger(state);
  renderTimeline(state);
  renderProposals(state);
  $("#baselineNote").textContent = state.baselineNote || "人工基线尚未配置。";
  updateConnection();
  $("#footerMode").textContent = transport === "static" ? "静态公共快照" : "本地实时服务";
}

async function askRules(query) {
  const result = $("#ruleResults");
  if (transport === "static") {
    result.innerHTML = '<p class="empty">公开快照只带控制台画面，不提供规则搜索。请在本机启动小蛛服务后查询。</p>';
    return;
  }
  result.innerHTML = '<p class="empty">在规则库里查……</p>';
  try {
    const res = await fetch(`api/rules/search?q=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.results?.length) {
      result.innerHTML = `<p class="empty">没有找到“${escapeHtml(query)}”。规则库共 ${escapeHtml(data.totalChunks ?? 0)} 段。换一个关键词试试。</p>`;
      return;
    }
    result.innerHTML = `<div class="small-note">命中 ${data.results.length} 段 · 共 ${data.totalChunks} 段</div>` +
      data.results
        .map(
          (r) => `<article class="rule-result">
            <small>${escapeHtml(r.sourceTitle)} · ${escapeHtml(r.section)}</small>
            <p>${escapeHtml(r.text.slice(0, 900))}${r.text.length > 900 ? "…" : ""}</p>
          </article>`,
        )
        .join("");
  } catch (error) {
    result.innerHTML = `<p class="empty">查询失败：${escapeHtml(error.message)}</p>`;
  }
}

async function boot() {
  try {
    const local = await fetch("api/state", { cache: "no-store" });
    if (local.ok) {
      transport = "local";
      const state = await local.json();
      render(state);
      if (stream) stream.close();
      stream = new EventSource("api/stream");
      stream.addEventListener("state", (event) => {
        try {
          render(JSON.parse(event.data));
        } catch (error) {
          console.error("Bad state from stream", error);
        }
      });
      stream.onerror = () => {
        if (appState) setConnection("stale", "LIVE · 正在重连");
      };
      $("#ruleQuery").disabled = false;
      const stats = await fetch("api/rules/search", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
      if (stats?.sources) {
        $("#ruleResults").innerHTML = `<p class="empty">规则库已加载 ${stats.totalChunks} 段：${stats.sources.map((s) => escapeHtml(s.title)).join("、")}。输入关键词查询。</p>`;
      }
      return;
    }
    throw new Error("No local API");
  } catch {
    transport = "static";
    try {
      const res = await fetch("data.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`Static snapshot HTTP ${res.status}`);
      render(await res.json());
      setInterval(async () => {
        try {
          const next = await fetch("data.json", { cache: "no-store" });
          if (next.ok) render(await next.json());
        } catch {
          /* keep showing last known snapshot */
        }
      }, 60000);
    } catch (error) {
      setConnection("stale", "NO DATA · 无法读取状态");
      $("#activityLine").textContent = "无法连接本地服务，也没有找到可用的公共快照。";
      $("#activityLabel").textContent = "等待接入";
      console.error(error);
    }
  }
}

$("#ruleForm").addEventListener("submit", (event) => {
  event.preventDefault();
  askRules($("#ruleQuery").value.trim() || "事件 价格");
});
$("#ruleQuery").disabled = true;
$("#dayTabs").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-day]");
  if (!button || !appState) return;
  const day = Number(button.dataset.day);
  if (!Number.isFinite(day)) return;
  selectedDay = day;
  renderDaily(appState);
});
$("#timelineFilters").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-tl-filter]");
  if (!button || !appState) return;
  timelineFilter = button.dataset.tlFilter;
  renderTimeline(appState);
});
$("#timelineDay").addEventListener("change", (event) => {
  if (!appState) return;
  timelineDayFilter = event.target.value;
  renderTimeline(appState);
});
boot();
