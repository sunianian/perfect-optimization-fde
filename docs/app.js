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

const kindLabel = {
  session: "启",
  status: "值",
  observation: "账",
  event: "事",
  "event-use": "用",
  decision: "决",
  trade: "交",
  day: "结",
  proposal: "单",
  alert: "警",
  note: "记",
};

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

  $("#kpiProfit").textContent = hasDays ? fmtSigned(t.netProfit ?? 0, approxProfit) : "—";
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
  parts.push("当然，选择权在您。");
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
    el.innerHTML = "还没有营业日结账。今晚的决定只能您自己来——这很危险。";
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
    `第 ${last.day} 夜，账上净增 <b>${escapeHtml(fmtSigned(last.profit, last.basis === "wealth-delta"))}</b>${suffix}。`,
  ];
  if ((t.decisions ?? 0) > 0) {
    parts.push(`小蛛已替您处理 <b>${fmtInt(t.decisions)}</b> 个决策，约省 <b>${escapeHtml(fmtDuration(t.savedSeconds))}</b>。`);
  }
  if (finite(state.game?.rentDays)) {
    parts.push(state.game.rentDays > 0 ? `距交租还有 <b>${fmtInt(state.game.rentDays)}</b> 天。` : "今天交租。");
  }
  parts.push("您只需继续签字。");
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
      "profit",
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
        <strong class="dt-profit ${finite(d.profit) && d.profit < 0 ? "negative" : ""}">${escapeHtml(fmtDelta(d.profit, d.basis === "wealth-delta"))}</strong>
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
      <div class="day-profit"><small>当日净利</small><strong class="${finite(day.profit) && day.profit < 0 ? "negative" : ""}">${escapeHtml(fmtSigned(day.profit, day.basis === "wealth-delta"))}</strong>${basisBadge}</div>
    </div>
    ${opsWaterfall(day)}
    <div class="ops-metrics">${metrics}</div>
    <div class="day-columns">
      <div><h4>当晚流水 / ${fmtInt(day.tradeCount)} 笔</h4>${orderRows}</div>
      <div class="day-voice">${review}<div class="shift-stats">${shifts.join("")}</div><p class="fine">${escapeHtml(day.note || "本日无额外备注。")}</p></div>
    </div>`;
  fineEl.textContent =
    `日结口径：营收与商品成本来自带 day 的逐笔成交，day.close 可覆盖；日常支出为日结中的非商品成本。` +
    `${measured} 天记录利润，${derived} 天按流水推算，${estimated} 天按资产差估算。`;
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
}

function renderLedger(state) {
  const days = state.days || [];
  const t = state.totals || {};
  $("#ledgerBadge").textContent = days.length ? `${days.length} 个营业日` : "等待结账";
  if (!days.length) {
    $("#profitBars").innerHTML = '<p class="empty">还没有营业日结账记录。数字会从 day.close 事件长出来。</p>';
    $("#ledgerTable").innerHTML = "";
    $("#ledgerFine").textContent = "没有记录，就不显示赚了多少。";
    return;
  }
  const values = days.map((d) => (finite(d.profit) ? d.profit : 0));
  const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));
  $("#profitBars").innerHTML = days
    .map((day) => {
      const value = finite(day.profit) ? day.profit : 0;
      const h = Math.max(3, Math.round((Math.abs(value) / maxAbs) * 42));
      const cls = `${value < 0 ? "negative" : ""} ${day.basis === "wealth-delta" ? "estimated" : ""}`;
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
        <strong class="${day.profit < 0 ? "negative" : ""}">${escapeHtml(fmtSigned(day.profit, day.basis === "wealth-delta"))}</strong>
      </div>`,
    )
    .join("");
  const derivedDays = t.profitDerivedDays ?? 0;
  $("#ledgerFine").textContent =
    `合计按日结：${t.profitMeasuredDays} 天有记录利润，${derivedDays} 天按流水推算，${t.profitEstimatedDays} 天用 totalWealth 前后差估算。` +
    (t.profitEstimatedDays ? " 有估算口径时总额前带 ≈。" : " 未使用资产差估算。");
}

function renderTimeline(state) {
  const rows = state.timeline || [];
  $("#timelineBadge").textContent = rows.length ? `最近 ${Math.min(rows.length, 70)} 条` : "暂无活动";
  const el = $("#timeline");
  if (!rows.length) {
    el.innerHTML = '<div class="timeline-empty">还没有现场记录。接入 MCP 或载入演示数据后，这里会亮起来。</div>';
    return;
  }
  el.innerHTML = rows
    .map((row) => {
      const kind = ["session", "status", "observation", "event", "event-use", "decision", "trade", "day", "proposal", "alert", "note"].includes(row.kind)
        ? row.kind
        : "note";
      return `<div class="timeline-row">
        <div class="t-time">${escapeHtml(fmtClock(row.ts))}</div>
        <div class="t-kind ${kind}">${escapeHtml(kindLabel[kind] || "记")}</div>
        <div class="t-copy"><strong>${escapeHtml(row.title || "事件")}</strong><p>${escapeHtml(row.detail || "")}</p></div>
      </div>`;
    })
    .join("");
}

function renderProposals(state) {
  const proposals = state.proposals || [];
  const el = $("#proposalList");
  if (!proposals.length) {
    el.innerHTML = '<p class="empty">还没有优化提案。小蛛第一次递单时，会从这里开始出现。</p>';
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
boot();
