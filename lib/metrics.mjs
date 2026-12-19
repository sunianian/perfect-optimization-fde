/**
 * FDE-07 执行层的数据口径。
 *
 * 设计原则：
 * - 原始事件是可审计的账本；所有总计均由事件重新推导。
 * - 没有记录的数字就留空，不补默认“战绩”。
 * - 时间节省 = 人工基线 - 实测耗时；必须标为“估算”，因为基线是配置值。
 * - 事件额外收益单独记；事件关联收入不等于因果提升。
 */

export const DEFAULT_BASELINES = Object.freeze({
  trade: 90,
  pricing: 45,
  purchase: 60,
  inventory: 90,
  decision: 40,
  event_check: 30,
  default: 45,
});

const asNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const asArray = (value) => (Array.isArray(value) ? value : []);

export function normalizeBaselines(input = {}) {
  return { ...DEFAULT_BASELINES, ...input };
}

function timeValue(value, fallback) {
  const t = Date.parse(value ?? "");
  return Number.isFinite(t) ? t : fallback;
}

function eventTimestamp(event, fallback = 0) {
  return timeValue(event.ts ?? event.createdAt ?? event.at, fallback);
}

function sumBy(items, fn) {
  return items.reduce((sum, item) => sum + (Number.isFinite(fn(item)) ? fn(item) : 0), 0);
}

function isTruthyFlag(event) {
  return event.demo === true || event.isDemo === true;
}

function makeTimelineItem(event, index) {
  switch (event.type) {
    case "session.start":
      return {
        kind: "session",
        title: event.title || "开始值班",
        detail: event.note || "FDE-07 进入营业轮",
        ts: event.ts,
      };
    case "status":
      return {
        kind: "status",
        title: event.label || "工作中",
        detail: event.line || event.activity || "",
        ts: event.ts,
      };
    case "observation":
      return {
        kind: "observation",
        title: "重新读账",
        detail: `第 ${event.day ?? "?"} 天 · ${event.credits ?? "?"} 信用点 · 总资产 ${event.totalWealth ?? "?"}`,
        ts: event.ts,
      };
    case "event.observed":
      return {
        kind: "event",
        title: `观察到事件：${event.name || event.eventId || "未命名"}`,
        detail: event.priceEffects || event.description || "",
        ts: event.ts,
      };
    case "event.used":
      return {
        kind: "event-use",
        title: `事件利用：${event.summary || event.eventId || "已记录"}`,
        detail: `关联收入 ${event.linkedRevenue ?? 0} · 额外收益 ${event.extraProfit ?? 0}`,
        ts: event.ts,
      };
    case "decision":
      return {
        kind: "decision",
        title: event.summary || "做出一项决定",
        detail: `${event.seconds ?? "?"} 秒 · ${event.outcome || event.kind || ""}`,
        ts: event.ts,
      };
    case "trade":
      return {
        kind: "trade",
        title: event.summary || "完成一笔交易",
        detail:
          event.profit === undefined
            ? `营收 ${event.revenue ?? "?"}`
            : `营收 ${event.revenue ?? "?"} · 利润 ${event.profit}`,
        ts: event.ts,
      };
    case "day.close":
      return {
        kind: "day",
        title: `第 ${event.day ?? "?"} 营业日结账`,
        detail:
          event.profit !== undefined
            ? `利润 ${event.profit} 信用点`
            : `资产 ${event.wealthStart ?? "?"} → ${event.wealthEnd ?? "?"}`,
        ts: event.ts,
      };
    case "proposal":
      return {
        kind: "proposal",
        title: `优化提案：${event.title || "未命名"}`,
        detail: `${event.status || "open"} · ${event.detail || ""}`,
        ts: event.ts,
      };
    case "alert":
      return {
        kind: "alert",
        title: event.message || "风控提醒",
        detail: event.level || "info",
        ts: event.ts,
      };
    default:
      return {
        kind: event.type || "event",
        title: event.title || event.type || "事件",
        detail: event.message || event.summary || "",
        ts: event.ts,
      };
  }
}

export function deriveState(eventsInput, options = {}) {
  const now = options.now instanceof Date ? options.now.getTime() : Number(options.now ?? Date.now());
  const baselines = normalizeBaselines(options.baselines);
  const events = eventsInput
    .filter((event) => event && typeof event === "object")
    .map((event, index) => ({ ...event, _index: index, _time: eventTimestamp(event, 0) }))
    .sort((a, b) => a._time - b._time || a._index - b._index);

  const sessions = events.filter((e) => e.type === "session.start" || e.type === "session.end");
  const start = [...sessions].reverse().find((e) => e.type === "session.start") || null;
  const end = start
    ? [...sessions].reverse().find((e) => e.type === "session.end" && e._time >= start._time)
    : null;
  const active = Boolean(start) && (!end || end._time < start._time);
  const demo = events.some(isTruthyFlag);

  const hasExplicitGameFields = (e) =>
    ["day", "credits", "totalWealth", "rentDays"].some((k) => e?.[k] !== undefined);
  const game = {
    day: null,
    credits: null,
    totalWealth: null,
    rentDays: null,
    lastSyncedAt: null,
  };
  // Merge partial snapshots (get_live_shop gives day/credits; get_shop_report gives
  // totalWealth/events). A later partial reply must not wipe fields it did not include.
  for (const e of events) {
    if (!hasExplicitGameFields(e) && e.type !== "observation") continue;
    for (const field of ["day", "credits", "totalWealth"]) {
      if (e[field] !== undefined && asNumber(e[field]) !== null) {
        game[field] = asNumber(e[field]);
        game.lastSyncedAt = e.ts;
      }
    }
    const rentDays = e.rentDays ?? e.daysUntilRent;
    if (rentDays !== undefined && asNumber(rentDays) !== null) {
      game.rentDays = asNumber(rentDays);
      game.lastSyncedAt = e.ts;
    }
  }

  const lastStatus = [...events].reverse().find((e) => e.type === "status" && (e.line || e.label || e.state));
  const activity = {
    state: lastStatus?.state || "IDLE",
    label: lastStatus?.label || "等待下一轮",
    line: lastStatus?.line || lastStatus?.activity || "还没有值班记录。",
    since: lastStatus?.ts || null,
  };

  const allDecisions = events.filter((e) => e.type === "decision");
  const allTrades = events.filter((e) => e.type === "trade");

  let aiSeconds = 0;
  let baselineSeconds = 0;
  let timedDecisions = 0;
  for (const d of allDecisions) {
    const actual = asNumber(d.seconds) ?? asNumber(d.durationSeconds);
    if (actual === null) continue;
    const baseline =
      asNumber(d.baselineSeconds) ?? asNumber(baselines[d.kind]) ?? asNumber(baselines.default) ?? 0;
    aiSeconds += Math.max(0, actual);
    baselineSeconds += Math.max(0, baseline);
    timedDecisions += 1;
  }
  const savedSeconds = Math.max(0, baselineSeconds - aiSeconds);

  const dayCloseRows = events.filter((e) => e.type === "day.close");
  // Keep the latest close per in-game day.
  const dayMap = new Map();
  for (const row of dayCloseRows) {
    const key = String(row.day ?? `unknown-${row._time}`);
    dayMap.set(key, row);
  }
  const days = [...dayMap.values()]
    .map((row) => {
      const measured = asNumber(row.profit);
      const wealthStart = asNumber(row.wealthStart);
      const wealthEnd = asNumber(row.wealthEnd);
      const wealthDelta =
        wealthStart !== null && wealthEnd !== null ? wealthEnd - wealthStart : null;
      const profit = measured !== null ? measured : wealthDelta;
      return {
        day: asNumber(row.day),
        ts: row.ts,
        profit,
        basis: measured !== null ? "reported" : wealthDelta !== null ? "wealth-delta" : "missing",
        wealthStart,
        wealthEnd,
        creditsStart: asNumber(row.creditsStart),
        creditsEnd: asNumber(row.creditsEnd),
        trades: asNumber(row.trades),
        note: row.note || "",
      };
    })
    .sort((a, b) => (a.day ?? 0) - (b.day ?? 0));
  const profitMeasurements = days.filter((d) => d.profit !== null);
  const measuredDays = profitMeasurements.filter((d) => d.basis === "reported");
  const estimatedDays = profitMeasurements.filter((d) => d.basis === "wealth-delta");
  const netProfit = sumBy(profitMeasurements, (d) => d.profit);
  const measuredProfit = sumBy(measuredDays, (d) => d.profit);
  const estimatedProfit = sumBy(estimatedDays, (d) => d.profit);

  const eventMap = new Map();
  for (const e of events) {
    if (e.type === "event.observed") {
      const id = String(e.eventId ?? e.id ?? e.name ?? `event-${e._time}`);
      eventMap.set(id, {
        id,
        name: e.name || id,
        kind: e.kind || "",
        description: e.description || "",
        priceEffects: e.priceEffects || "",
        firstDay: asNumber(e.firstDay),
        lastDay: asNumber(e.lastDay),
        used: false,
        useSummary: "",
        linkedRevenue: null,
        extraProfit: null,
        basis: null,
        observedAt: e.ts,
      });
    } else if (e.type === "event.used") {
      const id = String(e.eventId ?? e.id ?? "");
      const current = eventMap.get(id) || {
        id,
        name: e.name || id || "未命名事件",
        kind: e.kind || "",
        description: "",
        priceEffects: e.priceEffects || "",
        firstDay: null,
        lastDay: null,
        used: false,
        observedAt: null,
      };
      current.used = e.used !== false;
      current.useSummary = e.summary || "";
      current.linkedRevenue = asNumber(e.linkedRevenue);
      current.extraProfit = asNumber(e.extraProfit);
      current.basis = e.basis || null;
      current.useRecordedAt = e.ts;
      eventMap.set(id, current);
    }
  }

  // Trades remember their event link; event.used may be recorded separately.
  const eventsList = [...eventMap.values()].map((ev) => {
    const linkedTrades = allTrades.filter(
      (t) => String(t.eventId ?? "") === ev.id && (t.eventUsed === true || t.eventId),
    );
    const linkedRevenueFromTrades = sumBy(linkedTrades, (t) => asNumber(t.revenue) ?? 0);
    const day = game.day;
    const status =
      day === null || ev.firstDay === null || ev.lastDay === null
        ? "unknown"
        : day < ev.firstDay
          ? "upcoming"
          : day > ev.lastDay
            ? "ended"
            : "active";
    return {
      ...ev,
      status,
      linkedRevenue: ev.linkedRevenue ?? (linkedRevenueFromTrades || null),
      linkedTrades: linkedTrades.length,
    };
  });
  eventsList.sort((a, b) => (a.firstDay ?? 999) - (b.firstDay ?? 999));

  const observedEvents = eventsList.length;
  const usedEvents = eventsList.filter((e) => e.used).length;
  const measuredExtra = sumBy(
    eventsList.filter((e) => e.used && e.basis === "measured"),
    (e) => e.extraProfit ?? 0,
  );
  const estimatedExtra = sumBy(
    eventsList.filter((e) => e.used && e.basis === "estimate"),
    (e) => e.extraProfit ?? 0,
  );
  const eventLinkedRevenue = sumBy(eventsList, (e) => e.linkedRevenue ?? 0);

  const proposals = events
    .filter((e) => e.type === "proposal")
    .map((e) => ({
      id: e.id ?? e.proposalId ?? "",
      title: e.title || "优化提案",
      detail: e.detail || "",
      status: e.status || "open",
      day: asNumber(e.day),
      ts: e.ts,
    }));

  const lastTs = events.length ? events[events.length - 1]._time : null;
  const staleSeconds = lastTs === null ? null : Math.max(0, Math.round((now - lastTs) / 1000));
  const staleAfterSeconds = asNumber(options.staleAfterSeconds) ?? 180;

  const timeline = events
    .slice(-70)
    .reverse()
    .map((e) => ({ ...makeTimelineItem(e, 0), ts: e.ts, demo: isTruthyFlag(e) }));

  return {
    schemaVersion: 1,
    generatedAt: new Date(now).toISOString(),
    demo,
    active,
    sessionStartedAt: start?.ts ?? null,
    sessionTitle: start?.title || "",
    game,
    activity,
    baselines,
    baselineNote: options.baselineNote || "",
    staleSeconds,
    staleAfterSeconds,
    isStale: staleSeconds !== null && staleSeconds > staleAfterSeconds,
    totals: {
      decisions: allDecisions.length,
      timedDecisions,
      trades: allTrades.length,
      aiSeconds,
      baselineSeconds,
      savedSeconds,
      timeSavedBasis: "configured-human-baseline-estimate",
      workdays: days.length,
      netProfit,
      profitMeasuredDays: measuredDays.length,
      profitEstimatedDays: estimatedDays.length,
      measuredProfit,
      estimatedProfit,
      revenue: sumBy(allTrades, (t) => asNumber(t.revenue) ?? 0),
      eventsObserved: observedEvents,
      eventsUsed: usedEvents,
      eventLinkedRevenue,
      eventExtraMeasured: measuredExtra,
      eventExtraEstimated: estimatedExtra,
    },
    days,
    events: eventsList,
    proposals: proposals.slice(-8).reverse(),
    timeline,
    counts: { rawEvents: events.length },
  };
}
