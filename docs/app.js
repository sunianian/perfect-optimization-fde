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
  const estimatedDays = t.profitEstimatedDays ?? 0;

  $("#kpiDecisions").textContent = Number.isFinite(t.decisions) ? fmtInt(t.decisions) : "—";
  $("#kpiDecisionsSub").textContent =
    (t.timedDecisions ?? 0) > 0
      ? `${t.timedDecisions} 条带计时 · 实际 ${fmtDuration(t.aiSeconds)}`
      : "尚无带耗时的决策";

  $("#kpiProfit").textContent = hasDays ? fmtSigned(t.netProfit ?? 0, approxProfit) : "—";
  $("#kpiProfitSub").textContent = hasDays
    ? `${workdays} 个营业日 · ${measuredDays} 天记录 / ${estimatedDays} 天估算`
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
      '<p class="empty">还没有观察到价格事件。FDE 每次读晨报时，把它看到的 <code>reportEvents</code> 记到这里；没有观察就不填。</p>';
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
        <span>第 ${escapeHtml(day.day ?? "?")} 天 · ${day.basis === "reported" ? "记录利润" : day.basis === "wealth-delta" ? "资产差估算" : "口径缺失"}
          ${day.note ? `<small>${escapeHtml(day.note)}</small>` : ""}
        </span>
        <strong class="${day.profit < 0 ? "negative" : ""}">${escapeHtml(fmtSigned(day.profit, day.basis === "wealth-delta"))}</strong>
      </div>`,
    )
    .join("");
  $("#ledgerFine").textContent =
    `合计按日结记录：${t.profitMeasuredDays} 天有记录利润，${t.profitEstimatedDays} 天用 totalWealth 前后差估算。` +
    (t.profitEstimatedDays ? " 有估算口径时总额前带 ≈。" : " 当前均来自记录值。");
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
    el.innerHTML = '<p class="empty">还没有优化提案。FDE 第一次递单时，会从这里开始出现。</p>';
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
  renderActivity(state);
  renderKpis(state);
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
    result.innerHTML = '<p class="empty">公开快照只带控制台画面，不提供规则搜索。请在本机启动 FDE 服务后查询。</p>';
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
boot();
