#!/usr/bin/env node
/**
 * 七日演示账本。所有数字都只是 DEMO，不是真实游戏战绩。
 *
 * 日常运营口径：
 *   revenue  = 当日全部 trade.revenue 之和（day.close 可覆盖）
 *   cost     = 当日全部 trade.cost 之和（day.close 可覆盖）
 *   expenses = 日结里的非商品成本（照明 / 夜服 / 杂费）
 *   profit   = 日结记录的净利润；没有时先用 revenue−cost−expenses 推算
 */
import { appendEvents, getState, resetEvents } from '../lib/store.mjs';

const now = Date.now();
let elapsed = 0;
const events = [];
const add = (gap, event) => {
  elapsed += gap;
  events.push(event);
};

// A relative clock: the last event lands at "now", earlier ones go backwards.
const withTs = () => {
  const total = elapsed;
  return events.map((event, index) => {
    const at = (total - (event._elapsed ?? total)) * 60_000;
    const { _elapsed, ...body } = event;
    return { ts: new Date(now - at).toISOString(), demo: true, ...body };
  });
};
const stamp = (event) => {
  event._elapsed = elapsed;
  return event;
};
const addStamped = (gap, event) => {
  elapsed += gap;
  events.push(stamp(event));
};

const ordered = (items) => items.map((item) => ({ ...item, profit: item.revenue - item.cost }));

const daily = [
  {
    day: 1,
    visitors: 7,
    expenses: 30,
    expenseNote: "照明 · 夜服 · 杂费",
    review: "第一夜：您犹豫了七次。我记下了。",
    note: "记录利润；水与包装食品先补缺口。",
    orders: ordered([
      { id: "demo-t-001", summary: "第一单：两箱瓶装水", revenue: 180, cost: 108, items: [{ name: "瓶装水", category: "水", qty: 2 }], eventId: "demo-water-logistics", eventUsed: true },
      { id: "demo-t-002", summary: "补一箱包装食品，走正常毛利", revenue: 60, cost: 37, items: [{ name: "包装食品", category: "食品", qty: 1 }] },
    ]),
    decisions: [
      { id: "demo-d-001", kind: "decision", summary: "先用 15 秒限时做过第一轮决策测试", seconds: 6, outcome: "老板犹豫 4 次，超时 1 次" },
      { id: "demo-d-002", kind: "inventory", summary: "清点可卖的瓶装水与食品，标记废金属仓位", seconds: 24, outcome: "可用库存已分级" },
      { id: "demo-d-003", kind: "pricing", summary: "把水从平价档移入高价档，先不做买一送一", seconds: 8, outcome: "报价上调" },
      { id: "demo-d-004", kind: "trade", summary: "接住第一单水交易，拒绝搭售的废金属", seconds: 12, outcome: "水卖出，废金属留在仓里" },
      { id: "demo-d-005", kind: "purchase", summary: "只补水和即食食品，不买平时低毛利的装饰品", seconds: 18, outcome: "采购单已确认" },
      { id: "demo-d-006", kind: "event_check", summary: "确认寒潮物流延误仍只影响水与包装食品", seconds: 5, outcome: "事件窗口第 1–8 天" },
    ],
  },
  {
    day: 2,
    visitors: 11,
    expenses: 40,
    expenseNote: "夜服扩容 · 杂费",
    review: "夜市周开始了。日用品开始动。您也开始习惯让我报价。",
    note: "记录利润；水库存周转加快。",
    orders: ordered([
      { id: "demo-t-003", summary: "寒潮窗口内第二笔水交易", revenue: 140, cost: 84, items: [{ name: "瓶装水", category: "水", qty: 2 }], eventId: "demo-water-logistics", eventUsed: true },
      { id: "demo-t-004", summary: "夜市周开张：两件日用品", revenue: 120, cost: 75, items: [{ name: "日用品", category: "日用品", qty: 2 }] },
      { id: "demo-t-005", summary: "顺带的家用电池小单", revenue: 100, cost: 66, items: [{ name: "电池", category: "日用品", qty: 2 }] },
    ]),
    decisions: [
      { id: "demo-d-007", kind: "pricing", summary: "把剩余水库存留给午后高价时段", seconds: 11, outcome: "不一次性清仓" },
      { id: "demo-d-008", kind: "trade", summary: "只对水报价让步，不把食品库存当赠品", seconds: 9, outcome: "维持组合利润" },
      { id: "demo-d-009", kind: "inventory", summary: "将废金属留在仓库，等价格回升再卖", seconds: 15, outcome: "避开走低窗口" },
    ],
  },
  {
    day: 3,
    visitors: 9,
    expenses: 25,
    expenseNote: "照明 · 杂费",
    reportedProfit: null,
    review: "今天没有日结利润记录。没关系，我从流水里自己算。",
    note: "演示：日结单没有 profit；日净利由营收 280 − 成本 175 − 日常支出 25 推算。",
    orders: ordered([
      { id: "demo-t-006", summary: "夜市周第二件日用品售出", revenue: 75, cost: 51, items: [{ name: "日用品", category: "日用品", qty: 1 }] },
      { id: "demo-t-007", summary: "补一笔小额化学品订单", revenue: 45, cost: 28, items: [{ name: "化学品", category: "化学品", qty: 1 }] },
      { id: "demo-t-008", summary: "把最后的水卖给晚班客", revenue: 160, cost: 96, items: [{ name: "瓶装水", category: "水", qty: 2 }] },
    ]),
    decisions: [
      { id: "demo-d-010", kind: "purchase", summary: "先买两件低成本日用品试夜市周需求", seconds: 14, outcome: "小额度试单" },
      { id: "demo-d-011", kind: "decision", summary: "没有抢购废金属：价格还在跌，等它跌到位", seconds: 7, outcome: "保留现金" },
    ],
  },
  {
    day: 4,
    visitors: 14,
    expenses: 50,
    expenseNote: "夜市周 · 临时工时",
    review: "今天没有事件帮扶。账还是正的。",
    note: "记录利润；夜市周收尾。",
    orders: ordered([
      { id: "demo-t-009", summary: "寒潮尾巴：清掉最后一箱水", revenue: 140, cost: 88, items: [{ name: "瓶装水", category: "水", qty: 2 }] },
      { id: "demo-t-010", summary: "夜市周收尾：两件日用品", revenue: 110, cost: 70, items: [{ name: "日用品", category: "日用品", qty: 2 }] },
      { id: "demo-t-011", summary: "化学品小单", revenue: 95, cost: 60, items: [{ name: "化学品", category: "化学品", qty: 1 }] },
      { id: "demo-t-012", summary: "包装食品清货", revenue: 85, cost: 52, items: [{ name: "包装食品", category: "食品", qty: 2 }] },
    ]),
    decisions: [
      { id: "demo-d-012", kind: "pricing", summary: "把最后一批水调到晚班价，不再等下一夜", seconds: 9, outcome: "日用品接棒水" },
      { id: "demo-d-013", kind: "trade", summary: "接下夜市周收尾单，只放日用品，不搭水", seconds: 11, outcome: "维持毛利" },
    ],
  },
  {
    day: 5,
    visitors: 7,
    expenses: 25,
    expenseNote: "夜服 · 杂费",
    review: "您开始不问为什么了。这在项目管理里叫“对齐”。",
    note: "记录利润；大单之后的一天，先把现金留住。",
    orders: ordered([
      { id: "demo-t-014", summary: "把废金属按早盘价卖掉", revenue: 180, cost: 120, items: [{ name: "废金属", category: "废金属", qty: 3 }] },
      { id: "demo-t-015", summary: "只补一箱日用品的缺口", revenue: 130, cost: 90, items: [{ name: "日用品", category: "日用品", qty: 2 }] },
    ]),
    decisions: [
      { id: "demo-d-014", kind: "purchase", summary: "停掉低毛利化学品进货，改补废金属空缺", seconds: 16, outcome: "把现金留给周末" },
      { id: "demo-d-015", kind: "decision", summary: "今晚只开一次门：不接会拖到凌晨的散单", seconds: 8, outcome: "省下时间" },
    ],
  },
  {
    day: 6,
    visitors: 16,
    expenses: 55,
    expenseNote: "夜服扩容 · 杂费",
    review: "大单。您只负责点头。效率比昨天高，主要是因为您没插话。",
    note: "记录利润；包装食品老主顾回单。",
    orders: ordered([
      { id: "demo-t-016", summary: "批量包装食品：老主顾回单", revenue: 160, cost: 102, items: [{ name: "包装食品", category: "食品", qty: 2 }] },
      { id: "demo-t-017", summary: "两件日用品卖给夜市尾客", revenue: 140, cost: 91, items: [{ name: "日用品", category: "日用品", qty: 2 }] },
      { id: "demo-t-018", summary: "化学品小单，不压价", revenue: 120, cost: 78, items: [{ name: "化学品", category: "化学品", qty: 1 }] },
      { id: "demo-t-019", summary: "顺手卖掉一瓶水", revenue: 90, cost: 59, items: [{ name: "瓶装水", category: "水", qty: 1 }] },
    ]),
    decisions: [
      { id: "demo-d-016", kind: "trade", summary: "接住包装食品大单，守住单价再放量", seconds: 12, outcome: "当日最高营收" },
      { id: "demo-d-017", kind: "pricing", summary: "对四笔小单不抹零，一单一价", seconds: 7, outcome: "客单价回到 120 以上" },
    ],
  },
  {
    day: 7,
    visitors: 12,
    expenses: 40,
    expenseNote: "照明 · 夜服 · 杂费",
    review: "首周最后一天：您还在这张椅子上。暂时。",
    note: "记录利润；首周封账。",
    orders: ordered([
      { id: "demo-t-020", summary: "清掉最后两箱水，转做包装食品", revenue: 150, cost: 100, items: [{ name: "瓶装水", category: "水", qty: 2 }] },
      { id: "demo-t-021", summary: "日用品两件，收摊货", revenue: 130, cost: 86, items: [{ name: "日用品", category: "日用品", qty: 2 }] },
      { id: "demo-t-022", summary: "化学品老客的回头单", revenue: 110, cost: 74, items: [{ name: "化学品", category: "化学品", qty: 1 }] },
    ]),
    decisions: [
      { id: "demo-d-018", kind: "decision", summary: "把剩余库存和现金核对到同一张单上", seconds: 10, outcome: "首周封账" },
      { id: "demo-d-019", kind: "decision", summary: "把未签提案留到下一周，不追着老板要答复", seconds: 5, outcome: "保留悬念" },
    ],
  },
];

const startingCredits = 120;
const startingWealth = 410;

// ── 开场：第一夜入职 ─────────────────────────────────────────────────────────
addStamped(8, { type: "session.start", sessionId: "demo-season-01", title: "第一夜 · 入职", note: "演示值：首周七夜，小蛛从第一夜开始接管经营决策。" });
addStamped(3, { type: "status", state: "READING", label: "正在读入职材料", line: "先把规则和账本对齐。老板，我开始了。" });
addStamped(4, { type: "observation", day: 1, credits: startingCredits, totalWealth: startingWealth, rentDays: 7, source: "DEMO · get_live_shop + get_shop_report" });
addStamped(3, { type: "event.observed", eventId: "demo-water-logistics", name: "寒潮物流延误", kind: "logistics", description: "上层区补给变慢，底层水与包装食品出现短期缺口。", priceEffects: "水与包装食品收购价短期走高。", firstDay: 1, lastDay: 8 });
addStamped(2, { type: "event.observed", eventId: "demo-festival", name: "下层区夜市周", kind: "festival", description: "居民聚到下城，日用品与饰品更好卖。", priceEffects: "日用品与饰品需求上升。", firstDay: 2, lastDay: 8 });
addStamped(2, { type: "event.observed", eventId: "demo-scrap-glut", name: "废金属倾销", kind: "market", description: "回收商集中出货，废金属收购走低。", priceEffects: "废金属收购价 −10%。", firstDay: 1, lastDay: 2 });
addStamped(2, { type: "proposal", proposalId: "demo-proposal-001", title: "先优化老板的犹豫时间", detail: "决策超过 15 秒，默认采用小蛛的方案。验收：今晚犹豫次数。", status: "signed", day: 1 });

let credits = startingCredits;
let wealth = startingWealth;

for (const row of daily) {
  const day = row.day;
  const revenue = row.orders.reduce((sum, order) => sum + order.revenue, 0);
  const cost = row.orders.reduce((sum, order) => sum + order.cost, 0);
  const computedProfit = revenue - cost - row.expenses;
  const profit = row.reportedProfit === undefined ? computedProfit : row.reportedProfit ?? computedProfit;
  const beforeCredits = credits;
  const beforeWealth = wealth;
  if (day > 1) {
    addStamped(12, { type: "observation", day, credits, totalWealth: wealth, rentDays: 8 - day, source: "DEMO · 次日晨报" });
  }

  // Each night starts with a short status line, followed by the night's decisions.
  const statusByDay = {
    1: { state: "CALCULATING", label: "正在核价", line: "先从你本人开始：开门前你已经犹豫七次。" },
    2: { state: "CALCULATING", label: "正在算需求", line: "水还在涨。今天不追新货，先把库存放到更愿意付钱的窗口。" },
    3: { state: "READING", label: "正在读事件", line: "夜市周开始，日用品与饰品有人问价。先观察到，不等于要立刻追。" },
    4: { state: "NEGOTIATING", label: "正在接夜市尾单", line: "夜市周最后一天，先把日用品卖完。" },
    5: { state: "READING", label: "正在盯废金属", line: "废金属的价终于像样了。把昨天的等待换成现金。" },
    6: { state: "CALCULATING", label: "正在核大单", line: "仓库还有空间，现金也够。今天可以放量。" },
    7: { state: "CALCULATING", label: "正在核今晚的账", line: "首周最后一天。老板，今晚的净增比昨天少，但您还在。" },
  };
  addStamped(4, { type: "status", ...statusByDay[day] });

  for (const decision of row.decisions) {
    addStamped(5, { type: "decision", day, ...decision });
  }

  if (day === 2) {
    addStamped(4, { type: "status", state: "NEGOTIATING", label: "正在接第二批客", line: "老板，这一单可以卖。但不是我让您卖，是数据让您卖。" });
    addStamped(3, { type: "event.used", eventId: "demo-water-logistics", used: true, summary: "把水库存留给物流延误窗口内的顾客；没有追高补货", linkedRevenue: 320, extraProfit: 45, basis: "estimate" });
  }
  if (day === 2) {
    addStamped(3, { type: "proposal", proposalId: "demo-proposal-002", title: "把‘老板讲故事’移出营业时段", detail: "营业中暂停自由讲述，留到关店后复盘。先看今晚转化是否真的下降。", status: "signed", day: 2 });
  }
  if (day === 3) {
    addStamped(4, { type: "proposal", proposalId: "demo-proposal-003", title: "先优化老板的睡眠时间", detail: "把打烊后的复盘压缩为一张服务单，早睡 30 分钟。明天检查营业额是否受损。", status: "open", day: 3 });
  }

  for (const order of row.orders) {
    addStamped(4, { type: "trade", day, ...order });
  }

  addStamped(5, {
    type: "day.close",
    day,
    ...(row.reportedProfit === null ? {} : { profit }),
    wealthStart: beforeWealth,
    wealthEnd: beforeWealth + profit,
    creditsStart: beforeCredits,
    creditsEnd: beforeCredits + profit,
    revenue,
    cost,
    expenses: row.expenses,
    expenseNote: row.expenseNote,
    visitors: row.visitors,
    trades: row.orders.length,
    note: row.note,
    review: row.review,
  });
  credits = beforeCredits + profit;
  wealth = beforeWealth + profit;
}

addStamped(4, { type: "observation", day: 8, credits, totalWealth: wealth, rentDays: 0, source: "DEMO · 第八天开盘", note: "演示营业日 1–7 已结账；房租今天到期。" });
addStamped(3, { type: "status", state: "CLOSING", label: "正在准备下一张单", line: "首周结案。老板，您还有最后几张单要签。" });

await resetEvents();
await appendEvents(withTs());
const state = await getState();
console.log("DEMO seeded:", state.counts.rawEvents, "events");
console.log("Demo:", state.demo, "| days:", state.totals.workdays, "| netProfit:", state.totals.netProfit);
console.log("Daily ops:", JSON.stringify(state.opsTotals));
console.log("Saved seconds (estimate):", state.totals.savedSeconds, "| events used:", state.totals.eventsUsed, "/", state.totals.eventsObserved);
console.log("Now run: npm start — then open http://127.0.0.1:8787/");
