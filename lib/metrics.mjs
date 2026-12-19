/**
 *小蛛执行层的数据口径。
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
const asStringList = (value) => {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item : item?.name || item?.displayName || item?.title || ""))
      .map((item) => String(item).trim())
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[\r\n,，]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

// Thresholds mirror StoreReputation.GetReputationStatus (game 1.0.1.5 assembly).
// Labels are short Chinese UI paraphrases, not official localized strings.
export function reputationBand(amountValue) {
  const amount = asNumber(amountValue);
  if (amount === null) return { code: "unknown", label: "未记录" };
  if (amount > 200 || amount < -200) return { code: "out-of-range", label: "超出范围" };
  if (amount >= 100) return { code: "prestigious", label: "有声望" };
  if (amount >= 90) return { code: "esteemed", label: "受尊敬" };
  if (amount >= 80) return { code: "renowned", label: "知名" };
  if (amount >= 70) return { code: "highly-rated", label: "高度评价" };
  if (amount >= 60) return { code: "trusted", label: "信赖" };
  if (amount >= 50) return { code: "recommended", label: "推荐" };
  if (amount >= 40) return { code: "dependable", label: "可靠" };
  if (amount >= 30) return { code: "recognized", label: "认可" };
  if (amount >= 20) return { code: "established", label: "已立足" };
  if (amount >= 10) return { code: "known", label: "相识" };
  if (amount > 0) return { code: "neutral", label: "中立" };
  if (amount === 0) return { code: "neutral", label: "中立" };
  if (amount >= -9) return { code: "neutral", label: "中立" };
  if (amount >= -19) return { code: "inconsistent", label: "反复无常" };
  if (amount >= -29) return { code: "disfavored", label: "不受欢迎" };
  if (amount >= -39) return { code: "unreliable", label: "不可靠" };
  if (amount >= -49) return { code: "shady", label: "可疑" };
  if (amount >= -59) return { code: "dubious", label: "存疑" };
  if (amount >= -69) return { code: "questionable", label: "有问题" };
  if (amount >= -79) return { code: "notorious", label: "臭名昭著" };
  if (amount >= -89) return { code: "disreputable", label: "声誉不佳" };
  if (amount >= -99) return { code: "avoided", label: "避之不及" };
  if (amount >= -149) return { code: "boycotted", label: "被抵制" };
  return { code: "blacklisted", label: "黑名单" };
}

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

// Sum only values that were actually recorded; an all-missing column stays null.
function sumKnown(items, fn) {
  let sum = 0;
  let any = false;
  for (const item of items) {
    const n = asNumber(fn(item));
    if (n === null) continue;
    sum += n;
    any = true;
  }
  return any ? sum : null;
}

function tradeItemSummary(trades) {
  const itemMap = new Map();
  let quantity = 0;
  let hasQuantity = false;
  for (const trade of trades) {
    for (const item of asArray(trade.items)) {
      const name = String(item?.name || item?.item || item?.title || "未命名商品").slice(0, 60);
      const qty = asNumber(item?.qty ?? item?.quantity ?? item?.count);
      const current = itemMap.get(name) || { name, qty: 0 };
      if (qty !== null) {
        current.qty += qty;
        quantity += qty;
        hasQuantity = true;
      }
      itemMap.set(name, current);
    }
  }
  return {
    itemsSold: hasQuantity ? quantity : null,
    items: [...itemMap.values()]
      .filter((item) => item.qty > 0)
      .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name))
      .slice(0, 6),
  };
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
        detail: event.note || "小蛛进入营业轮",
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
    case "shop.report":
      return {
        kind: "shop",
        title: "重新看全店体征",
        detail: `门面 ${event.storeAttractiveness ?? "—"} · 垃圾惩罚 ${event.trashAttractivenessPenalty ?? "—"} · 排队 ${event.queuedCustomers ?? "—"} · 委托 ${asArray(event.requests).length} · 库存快照来自 inventory.snapshot`,
        ts: event.ts,
      };
    case "reputation.snapshot":
      return {
        kind: "reputation",
        title: "更新派系声望",
        detail: asArray(event.factions)
          .slice(0, 3)
          .map((f) => `${f.name || f.factionId || "阵营"} ${f.amount ?? "—"}`)
          .join(" · "),
        ts: event.ts,
      };
    case "customer.encounter": {
      const outcome = String(event.outcome || "").toLowerCase();
      const outcomeLabel = { deal: "成交", walked: "走掉", reported: "已举报", dismissed: "打发了" }[outcome] || event.outcome || "未记结果";
      return {
        kind: "customer",
        title: `成交对象：${event.name || event.customerName || "未命名"}`,
        detail: `${event.factionName || event.factionId || event.faction || "未知阵营"} · ${outcomeLabel}${event.tradeValue !== undefined && event.tradeValue !== null ? ` · ${event.tradeValue} CR` : ""}`,
        ts: event.ts,
      };
    }
    case "inventory.snapshot":
      return {
        kind: "inventory",
        title: "更新库存快照",
        detail: `${asArray(event.items).length} 类 · ${asArray(event.containers).length} 个仓位`,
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

// Attach the business meaning of each activity row. The ledger already has the
// raw event; this adds the "so what" that the review feed sorts and displays.
function timelineValue(event, item, baselines, dayProfitByDay) {
  let valueLabel = "";
  let valueTone = "system";
  let impact = null;
  const day = asNumber(event.day);
  const profit = asNumber(event.profit ?? event.netProfit);

  switch (event.type) {
    case "trade": {
      const revenue = asNumber(event.revenue);
      const cost = asNumber(event.cost);
      const made = profit ?? (revenue !== null && cost !== null ? revenue - cost : null);
      if (made !== null) {
        valueLabel = `落袋 ${made > 0 ? "+" : ""}${made} CR`;
        valueTone = made < 0 ? "loss" : made > 0 ? "gain" : "flat";
        impact = made;
      } else if (revenue !== null) {
        valueLabel = `营收 ${revenue} CR`;
        valueTone = "info";
        impact = revenue;
      }
      if (cost !== null) {
        item = { ...item, detail: `营收 ${revenue ?? "?"} · 成本 ${cost}` };
      }
      break;
    }
    case "decision": {
      const actual = asNumber(event.seconds ?? event.durationSeconds);
      if (actual !== null) {
        const baseline =
          asNumber(event.baselineSeconds) ?? asNumber(baselines[event.kind]) ?? asNumber(baselines.default) ?? 0;
        const saved = baseline - actual;
        valueLabel =
          saved > 0 ? `省约 ${saved} 秒（估）` : saved < 0 ? `多花 ${Math.abs(saved)} 秒` : "按基线完成";
        valueTone = saved > 0 ? "time" : saved < 0 ? "loss" : "flat";
        impact = saved;
        item = {
          ...item,
          detail: `${event.outcome || event.kind || "已处理"} · 用时 ${actual} 秒（基线约 ${baseline} 秒）`,
          subtype: event.kind || "decision",
        };
      }
      break;
    }
    case "event.used": {
      const extra = asNumber(event.extraProfit);
      const linked = asNumber(event.linkedRevenue);
      if (extra !== null) {
        valueLabel = `额外收益 ${extra > 0 ? "+" : ""}${extra} CR${event.basis === "measured" ? "（实测）" : "（估）"}`;
        valueTone = extra < 0 ? "loss" : "gain";
        impact = extra;
      } else if (linked !== null) {
        valueLabel = `关联收入 ${linked} CR`;
        valueTone = "info";
        impact = linked * 0.01;
      } else {
        valueLabel = "已利用";
        valueTone = "info";
      }
      break;
    }
    case "event.observed": {
      const first = asNumber(event.firstDay);
      const last = asNumber(event.lastDay);
      valueLabel = first !== null && last !== null ? `窗口 D${first}–D${last}` : "情报";
      valueTone = "info";
      break;
    }
    case "customer.encounter": {
      const tradeValue = asNumber(event.tradeValue);
      const reputationDelta = asNumber(event.reputationDelta);
      const bits = [];
      if (tradeValue !== null) bits.push(`${tradeValue} CR`);
      if (reputationDelta !== null) {
        bits.push(`${reputationDelta > 0 ? "+" : ""}${reputationDelta} 声望`);
      }
      valueLabel = bits.join(" · ");
      valueTone =
        reputationDelta !== null && reputationDelta < 0
          ? "loss"
          : reputationDelta !== null && reputationDelta > 0
            ? "relation"
            : "info";
      impact = tradeValue ?? (reputationDelta !== null ? Math.abs(reputationDelta) * 10 : null);
      break;
    }
    case "day.close": {
      const settled = profit ?? dayProfitByDay.get(day);
      if (settled !== null && settled !== undefined) {
        valueLabel = `日结 ${settled > 0 ? "+" : ""}${settled} CR`;
        valueTone = settled < 0 ? "loss" : settled > 0 ? "gain" : "flat";
        impact = settled;
      }
      break;
    }
    case "alert":
      valueLabel = "风险";
      valueTone = "alert";
      impact = 1e6;
      break;
    case "proposal":
      valueLabel = event.status === "signed" ? "已签" : event.status === "rejected" ? "已打回" : "待签";
      valueTone = "info";
      break;
    default:
      break;
  }

  return { ...item, day, valueLabel, valueTone, impact };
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

  const decisionDayStats = new Map();
  for (const d of allDecisions) {
    const day = asNumber(d.day);
    if (day === null) continue;
    const stats = decisionDayStats.get(day) || {
      decisions: 0,
      timedDecisions: 0,
      aiSeconds: 0,
      baselineSeconds: 0,
      savedSeconds: 0,
    };
    stats.decisions += 1;
    const actual = asNumber(d.seconds) ?? asNumber(d.durationSeconds);
    if (actual !== null) {
      const baseline =
        asNumber(d.baselineSeconds) ?? asNumber(baselines[d.kind]) ?? asNumber(baselines.default) ?? 0;
      stats.aiSeconds += Math.max(0, actual);
      stats.baselineSeconds += Math.max(0, baseline);
      stats.savedSeconds = Math.max(0, stats.baselineSeconds - stats.aiSeconds);
      stats.timedDecisions += 1;
    }
    decisionDayStats.set(day, stats);
  }

  const tradesByDay = new Map();
  for (const trade of allTrades) {
    const day = asNumber(trade.day);
    if (day === null) continue;
    if (!tradesByDay.has(day)) tradesByDay.set(day, []);
    tradesByDay.get(day).push(trade);
  }

  const dayCloseRows = events.filter((e) => e.type === "day.close");
  // Keep the latest close per in-game day.
  const dayMap = new Map();
  for (const row of dayCloseRows) {
    const key = String(row.day ?? `unknown-${row._time}`);
    dayMap.set(key, row);
  }
  const days = [...dayMap.values()]
    .map((row) => {
      const day = asNumber(row.day);
      const rowTrades = day === null ? [] : tradesByDay.get(day) || [];
      const tradeRevenue = sumKnown(rowTrades, (t) => t.revenue);
      const tradeCost = sumKnown(rowTrades, (t) => t.cost);
      const revenue = asNumber(row.revenue) ?? tradeRevenue;
      const cost = asNumber(row.cost) ?? tradeCost;
      const expenses = asNumber(row.expenses);
      const grossProfit =
        asNumber(row.grossProfit) ??
        (revenue !== null && cost !== null ? revenue - cost : null);
      const itemInfo = tradeItemSummary(rowTrades);
      const explicitTradeCount = asNumber(row.trades);
      const tradeCount = rowTrades.length > 0 ? rowTrades.length : explicitTradeCount;
      const itemsSold = asNumber(row.itemsSold) ?? itemInfo.itemsSold;
      const visitors = asNumber(row.visitors ?? row.footfall);
      const avgTicket =
        revenue !== null && tradeCount !== null && tradeCount > 0 ? revenue / tradeCount : null;
      const grossMargin = grossProfit !== null && revenue !== null && revenue > 0 ? grossProfit / revenue : null;
      const conversion =
        visitors !== null && visitors > 0 && tradeCount !== null ? tradeCount / visitors : null;
      const operatingProfit =
        asNumber(row.operatingProfit) ??
        (grossProfit !== null && expenses !== null ? grossProfit - expenses : null);
      const measured = asNumber(row.profit ?? row.netProfit);
      const wealthStart = asNumber(row.wealthStart);
      const wealthEnd = asNumber(row.wealthEnd);
      const wealthDelta =
        wealthStart !== null && wealthEnd !== null ? wealthEnd - wealthStart : null;
      const profit = measured ?? operatingProfit ?? wealthDelta;
      const basis =
        measured !== null
          ? "reported"
          : operatingProfit !== null
            ? "derived"
            : wealthDelta !== null
              ? "wealth-delta"
              : "missing";
      const orders = rowTrades.map((trade) => {
        const r = asNumber(trade.revenue);
        const c = asNumber(trade.cost);
        return {
          id: trade.id || "",
          summary: trade.summary || "未命名成交",
          revenue: r,
          cost: c,
          profit: asNumber(trade.profit) ?? (r !== null && c !== null ? r - c : null),
          items: asArray(trade.items).map((item) => ({
            name: String(item?.name || item?.item || "未命名商品"),
            qty: asNumber(item?.qty ?? item?.quantity ?? item?.count),
          })),
          eventId: trade.eventId || "",
          eventUsed: trade.eventUsed === true,
        };
      });
      const decisions = decisionDayStats.get(day) || {
        decisions: 0,
        timedDecisions: 0,
        aiSeconds: 0,
        baselineSeconds: 0,
        savedSeconds: 0,
      };
      return {
        day,
        ts: row.ts,
        profit,
        basis,
        wealthStart,
        wealthEnd,
        creditsStart: asNumber(row.creditsStart),
        creditsEnd: asNumber(row.creditsEnd),
        trades: tradeCount,
        revenue,
        cost,
        expenses,
        grossProfit,
        operatingProfit,
        grossMargin,
        tradeCount,
        itemsSold,
        visitors,
        avgTicket,
        conversion,
        revenueBasis:
          asNumber(row.revenue) !== null
            ? "reported"
            : tradeRevenue !== null
              ? "trades"
              : "missing",
        costBasis:
          asNumber(row.cost) !== null ? "reported" : tradeCost !== null ? "trades" : "missing",
        orders,
        itemBreakdown: itemInfo.items,
        decisionCount: decisions.decisions,
        timedDecisions: decisions.timedDecisions,
        aiSeconds: decisions.aiSeconds,
        baselineSeconds: decisions.baselineSeconds,
        savedSeconds: decisions.savedSeconds,
        expenseNote: row.expenseNote || "",
        review: row.review || "",
        note: row.note || "",
      };
    })
    .sort((a, b) => (a.day ?? 0) - (b.day ?? 0));
  const profitMeasurements = days.filter((d) => d.profit !== null);
  const measuredDays = profitMeasurements.filter((d) => d.basis === "reported");
  const derivedDays = profitMeasurements.filter((d) => d.basis === "derived");
  const estimatedDays = profitMeasurements.filter((d) => d.basis === "wealth-delta");
  const netProfit = sumBy(profitMeasurements, (d) => d.profit);
  const measuredProfit = sumBy(measuredDays, (d) => d.profit);
  const derivedProfit = sumBy(derivedDays, (d) => d.profit);
  const estimatedProfit = sumBy(estimatedDays, (d) => d.profit);

  const opsRevenue = sumKnown(days, (d) => d.revenue);
  const opsCost = sumKnown(days, (d) => d.cost);
  const opsExpenses = sumKnown(days, (d) => d.expenses);
  const opsGrossProfit = sumKnown(days, (d) => d.grossProfit);
  const opsOperatingProfit = sumKnown(days, (d) => d.operatingProfit);
  const opsTradeCount = sumKnown(days, (d) => d.tradeCount);
  const opsItemsSold = sumKnown(days, (d) => d.itemsSold);
  const opsVisitors = sumKnown(days, (d) => d.visitors);
  const opsTotals = {
    revenue: opsRevenue,
    cost: opsCost,
    expenses: opsExpenses,
    grossProfit: opsGrossProfit,
    operatingProfit: opsOperatingProfit,
    tradeCount: opsTradeCount,
    itemsSold: opsItemsSold,
    visitors: opsVisitors,
    avgTicket:
      opsRevenue !== null && opsTradeCount !== null && opsTradeCount > 0
        ? opsRevenue / opsTradeCount
        : null,
    grossMargin:
      opsGrossProfit !== null && opsRevenue !== null && opsRevenue > 0
        ? opsGrossProfit / opsRevenue
        : null,
    conversion:
      opsVisitors !== null && opsVisitors > 0 && opsTradeCount !== null
        ? opsTradeCount / opsVisitors
        : null,
    netProfit,
    daysWithOperations: days.filter((d) => d.revenue !== null || d.tradeCount !== null).length,
  };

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

  // ── Faction standings, store conditions, customer encounters and stock ──
  // These are read from explicit snapshots, never inferred from accounting profit.
  const reputationSnapshots = events.filter(
    (e) => e.type === "reputation.snapshot" && Array.isArray(e.factions),
  );
  const reputation = { observedAt: null, day: null, factions: [] };
  if (reputationSnapshots.length) {
    const latest = reputationSnapshots[reputationSnapshots.length - 1];
    const first = reputationSnapshots[0];
    const firstAmounts = new Map(
      first.factions.map((f) => [
        String(f.factionId ?? f.id ?? f.name ?? ""),
        asNumber(f.amount ?? f.value),
      ]),
    );
    reputation.factions = latest.factions.map((f) => {
      const id = String(f.factionId ?? f.id ?? f.name ?? "");
      const amount = asNumber(f.amount ?? f.value);
      const previousAmount = firstAmounts.has(id) ? firstAmounts.get(id) : null;
      const band = reputationBand(amount);
      return {
        id,
        name: f.factionDisplay || f.name || f.displayName || id || "未命名阵营",
        amount,
        band: band.code,
        bandLabel: band.label,
        previousAmount,
        delta: amount !== null && previousAmount !== null ? amount - previousAmount : null,
        color: f.color || f.factionColor1 || null,
        hidden: f.hidden === true || (f.hidden === undefined && id === "FACTION_CARTEL"),
        perks: asArray(f.perks)
          .map((p) => (typeof p === "string" ? p : p?.name || p?.displayName || ""))
          .filter(Boolean),
        strength: asNumber(f.strength),
        influence: asNumber(f.influence),
        maxInfluence: asNumber(f.maxInfluence),
        currentReportPenalty: asNumber(f.currentReportPenalty),
        repLossMultiplier: asNumber(f.repLossMultiplier),
      };
    });
    reputation.observedAt = latest.ts ?? null;
    reputation.day = asNumber(latest.day);
  }

  const storePulse = {
    updatedAt: null,
    day: null,
    storeAttractiveness: null,
    trashAttractivenessPenalty: null,
    effectiveAttractiveness: null,
    queuedCustomers: null,
    hasCustomer: null,
    customerName: "",
    customerIntent: "",
    customerBudget: null,
    rentAmount: null,
    rentIsActive: null,
    nightlyServicesCost: null,
    commissaryTokens: null,
    wildFavor: null,
    propertyPrice: null,
    propertyPaid: null,
    mortgageActive: null,
    mortgagePaymentsLeft: null,
    mortgagePayment: null,
    mortgagePayoffAmount: null,
    activePerks: [],
    wantedPosters: [],
    clientele: "",
    requests: [],
    exchangeOffers: [],
    nightlyServices: [],
    nightlyReport: "",
    landlordNotice: "",
    propertyNotice: "",
    shopState: "",
    reportOpen: null,
    marketplaceRequestsUnlocked: null,
    exchangeUnlocked: null,
  };
  const shopScalarFields = [
    "storeAttractiveness",
    "trashAttractivenessPenalty",
    "queuedCustomers",
    "hasCustomer",
    "customerName",
    "customerIntent",
    "customerBudget",
    "rentAmount",
    "rentIsActive",
    "nightlyServicesCost",
    "commissaryTokens",
    "wildFavor",
    "propertyPrice",
    "propertyPaid",
    "mortgageActive",
    "mortgagePaymentsLeft",
    "mortgagePayment",
    "mortgagePayoffAmount",
    "nightlyReport",
    "landlordNotice",
    "propertyNotice",
    "shopState",
    "reportOpen",
    "marketplaceRequestsUnlocked",
    "exchangeUnlocked",
  ];
  for (const snapshot of events.filter((e) => e.type === "shop.report")) {
    for (const field of shopScalarFields) {
      if (snapshot[field] !== undefined && snapshot[field] !== null) storePulse[field] = snapshot[field];
    }
    if (snapshot.activePerks !== undefined) storePulse.activePerks = asStringList(snapshot.activePerks);
    if (snapshot.wantedPosters !== undefined) {
      storePulse.wantedPosters = (typeof snapshot.wantedPosters === "string"
        ? snapshot.wantedPosters.split(/\r?\n/)
        : asArray(snapshot.wantedPosters).map((p) => (typeof p === "string" ? p : p?.name || ""))
      )
        .map((s) => String(s).trim())
        .filter(Boolean);
    }
    if (snapshot.clientele !== undefined) storePulse.clientele = String(snapshot.clientele ?? "");
    if (snapshot.requests !== undefined) storePulse.requests = asArray(snapshot.requests);
    if (snapshot.exchangeOffers !== undefined) storePulse.exchangeOffers = asArray(snapshot.exchangeOffers);
    if (snapshot.nightlyServices !== undefined) storePulse.nightlyServices = asArray(snapshot.nightlyServices);
    storePulse.updatedAt = snapshot.ts ?? storePulse.updatedAt;
    storePulse.day = asNumber(snapshot.day) ?? storePulse.day;
  }
  if (storePulse.storeAttractiveness !== null) {
    storePulse.effectiveAttractiveness =
      storePulse.storeAttractiveness - (storePulse.trashAttractivenessPenalty ?? 0);
  }

  const customerEvents = events.filter((e) => e.type === "customer.encounter");
  const customerNameCounts = new Map();
  const customerDealCounts = new Map();
  const customerRows = customerEvents.map((e) => {
    const name = String(e.name || e.customerName || "未命名成交对象");
    const outcome = String(e.outcome || e.result || "unknown").toLowerCase();
    customerNameCounts.set(name, (customerNameCounts.get(name) || 0) + 1);
    if (outcome === "deal") customerDealCounts.set(name, (customerDealCounts.get(name) || 0) + 1);
    return {
      id: e.customerId || e.id || "",
      name,
      factionId: e.factionId || e.faction || e.clientFaction || null,
      factionName: e.factionName || null,
      intent: e.intent || e.customerIntent || null,
      budget: asNumber(e.budget ?? e.customerBudget),
      impatience: asNumber(e.impatience ?? e.clientImpatience),
      wanted: e.wanted === true || e.isWanted === true,
      isAug: e.isAug === true || e.augment === true,
      outcome,
      tradeValue: asNumber(e.tradeValue ?? e.value ?? e.revenue),
      reputationDelta: asNumber(e.reputationDelta ?? e.repDelta),
      wants: e.wants || e.customerWants || "",
      refuses: e.refuses || e.customerRefuses || "",
      attractedBy: e.attractedBy || e.customerAttractedBy || "",
      note: e.note || "",
      day: asNumber(e.day),
      ts: e.ts,
    };
  });
  for (const row of customerRows) {
    row.encounters = customerNameCounts.get(row.name) || 1;
    row.deals = customerDealCounts.get(row.name) || 0;
  }
  const customerDeals = customerRows.filter((row) => row.outcome === "deal");
  const customersByFaction = new Map();
  for (const row of customerRows) {
    const key = row.factionId || "unknown";
    const current = customersByFaction.get(key) || {
      id: key,
      name: reputation.factions.find((f) => f.id === key)?.name || key,
      encounters: 0,
      deals: 0,
    };
    current.encounters += 1;
    if (row.outcome === "deal") current.deals += 1;
    customersByFaction.set(key, current);
  }
  const customers = {
    recent: [...customerRows].reverse().slice(0, 8),
    stats: {
      total: customerRows.length,
      deals: customerDeals.length,
      dealRate: customerRows.length ? customerDeals.length / customerRows.length : null,
      totalTradeValue: sumKnown(customerDeals, (row) => row.tradeValue),
      totalReputationDelta: sumKnown(customerRows, (row) => row.reputationDelta),
      byFaction: [...customersByFaction.values()],
    },
  };

  const inventorySnapshots = events.filter(
    (e) => e.type === "inventory.snapshot" && Array.isArray(e.items),
  );
  const inventory = { updatedAt: null, day: null, items: [], totalQuantity: null, kinds: 0, containers: [] };
  if (inventorySnapshots.length) {
    const latest = inventorySnapshots[inventorySnapshots.length - 1];
    const byName = new Map();
    for (const item of latest.items) {
      const name = String(item?.name || item?.itemName || "未命名物品").slice(0, 80);
      const qty = asNumber(item?.quantity ?? item?.qty ?? item?.count) ?? 0;
      const current = byName.get(name) || { name, quantity: 0, category: item?.category || "" };
      current.quantity += qty;
      if (!current.category && item?.category) current.category = item.category;
      byName.set(name, current);
    }
    inventory.items = [...byName.values()].sort((a, b) => b.quantity - a.quantity);
    inventory.kinds = inventory.items.length;
    inventory.totalQuantity = inventory.items.length
      ? inventory.items.reduce((sum, item) => sum + item.quantity, 0)
      : null;
    inventory.updatedAt = latest.ts ?? null;
    inventory.day = asNumber(latest.day);
    inventory.containers = asArray(latest.containers)
      .map((c) => (typeof c === "string" ? c : c?.name || ""))
      .filter(Boolean);
  }

  const lastTs = events.length ? events[events.length - 1]._time : null;
  const staleSeconds = lastTs === null ? null : Math.max(0, Math.round((now - lastTs) / 1000));
  const staleAfterSeconds = asNumber(options.staleAfterSeconds) ?? 180;

  const dayProfitByDay = new Map(
    days.filter((d) => d.day !== null).map((d) => [d.day, d.profit]),
  );
  const eventNameById = new Map(eventsList.map((ev) => [ev.id, ev.name]));
  const timeline = events
    .slice(-300)
    .map((e) => {
      const item = timelineValue(e, makeTimelineItem(e, 0), baselines, dayProfitByDay);
      return {
        ...item,
        eventName: e.type === "event.used" ? eventNameById.get(String(e.eventId)) || "" : null,
        ts: e.ts,
        demo: isTruthyFlag(e),
      };
    })
    .reverse();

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
      profitDerivedDays: derivedDays.length,
      profitEstimatedDays: estimatedDays.length,
      measuredProfit,
      derivedProfit,
      estimatedProfit,
      revenue: sumBy(allTrades, (t) => asNumber(t.revenue) ?? 0),
      eventsObserved: observedEvents,
      eventsUsed: usedEvents,
      eventLinkedRevenue,
      eventExtraMeasured: measuredExtra,
      eventExtraEstimated: estimatedExtra,
    },
    days,
    opsTotals,
    events: eventsList,
    proposals: proposals.slice(-8).reverse(),
    timeline,
    reputation,
    storePulse,
    customers,
    inventory,
    counts: { rawEvents: events.length },
  };
}
