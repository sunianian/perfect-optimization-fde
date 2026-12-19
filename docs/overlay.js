const qs = new URLSearchParams(location.search);
if (qs.has("preview")) document.body.classList.add("preview");

const $ = (selector) => document.querySelector(selector);
const timeFormat = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const finite = (n) => typeof n === "number" && Number.isFinite(n);
const clock = (iso) => (iso && Number.isFinite(new Date(iso).getTime()) ? timeFormat.format(new Date(iso)) : "");
const duration = (s) => {
  if (!finite(s)) return "—";
  const n = Math.max(0, Math.round(s));
  if (n < 60) return `${n}秒`;
  if (n < 3600) return `${Math.floor(n / 60)}分`;
  return `${(n / 3600).toFixed(1)}时`;
};
const signed = (value) => {
  if (!finite(value)) return "—";
  const abs = new Intl.NumberFormat("zh-CN").format(Math.abs(Math.round(value)));
  return `${value >= 0 ? "+" : "−"}${abs}`;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));

function show(activity = {}) {
  const line = $("#activityLine");
  const next = activity.line || "老板，先看房租。";
  if (line.textContent !== next) {
    line.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    line.textContent = next;
  }
  $("#statusLabel").textContent = activity.label || "等待中";
  $("#activitySince").textContent = activity.since ? `自 ${clock(activity.since)}` : "";
}

function paint(state) {
  show(state.activity || {});
  const t = state.totals || {};
  $("#statTime").textContent = (t.timedDecisions ?? 0) > 0 ? `≈${duration(t.savedSeconds)}` : "—";
  const profit = t.netProfit;
  $("#statProfit").textContent = (t.workdays ?? 0) > 0 ? `${(t.profitEstimatedDays ?? 0) > 0 ? "≈" : ""}${signed(profit)}` : "—";
  const observed = t.eventsObserved ?? 0;
  $("#statEvents").textContent = observed > 0 ? `${t.eventsUsed ?? 0}/${observed}` : "—";
  const dot = $("#dot");
  if (dot) dot.style.background = state.demo ? "var(--amber)" : state.active ? "var(--mint)" : "var(--muted)";
  if (qs.has("preview")) document.title = `FDE-07 overlay · ${state.activity?.label || "预览"}`;
}

async function load() {
  try {
    const r = await fetch("api/state", { cache: "no-store" });
    if (r.ok) {
      paint(await r.json());
      const stream = new EventSource("api/stream");
      stream.addEventListener("state", (ev) => {
        try { paint(JSON.parse(ev.data)); } catch {}
      });
      return;
    }
    throw new Error("no local api");
  } catch {
    try {
      const r = await fetch("data.json", { cache: "no-store" });
      if (r.ok) paint(await r.json());
    } catch {}
  }
}
load();
