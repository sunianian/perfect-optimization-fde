#!/usr/bin/env node
/**
 * 生成一套明确标记为 DEMO 的三日经营账本。
 * 所有数字都只是演示数据；不要把这些当作真实游戏战绩。
 */
import { appendEvents, getState, resetEvents } from '../lib/store.mjs';

const now = Date.now();
const at = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString();
const ev = (minutesAgo, event) => ({ ts: at(minutesAgo), demo: true, ...event });

const events = [
  ev(165, {
    type: "session.start",
    sessionId: "demo-season-01-night-01",
    title: "第一夜 · 入职",
    note: "演示值：第一夜，把老板本人作为第一个优化对象。",
  }),
  ev(163, { type: "status", state: "READING", label: "正在读入职材料", line: "先把规则和账本对齐。老板，我开始了。" }),
  ev(160, {
    type: "observation",
    day: 1,
    credits: 120,
    totalWealth: 410,
    rentDays: 7,
    source: "DEMO · get_live_shop + get_shop_report",
  }),
  ev(158, {
    type: "event.observed",
    eventId: "demo-water-logistics",
    name: "寒潮物流延误",
    kind: "logistics",
    description: "上层区补给变慢，底层水与包装食品出现短期缺口。",
    priceEffects: "水与包装食品收购价短期走高。",
    firstDay: 1,
    lastDay: 3,
  }),
  ev(157, {
    type: "event.observed",
    eventId: "demo-festival",
    name: "下层区夜市周",
    kind: "festival",
    description: "居民聚到下城，日用品与饰品更好卖。",
    priceEffects: "日用品与饰品需求上升。",
    firstDay: 2,
    lastDay: 4,
  }),
  ev(156, {
    type: "event.observed",
    eventId: "demo-scrap-glut",
    name: "废金属倾销",
    kind: "market",
    description: "回收商集中出货，废金属收购走低。",
    priceEffects: "废金属收购价 −10%。",
    firstDay: 1,
    lastDay: 2,
  }),
  ev(152, {
    type: "proposal",
    proposalId: "demo-proposal-001",
    title: "先优化老板的犹豫时间",
    detail: "决策超过 15 秒，默认采用 FDE-07 的方案。验收：今晚犹豫次数。",
    status: "signed",
    day: 1,
  }),
  ev(148, { type: "status", state: "CALCULATING", label: "正在核价", line: "先从你本人开始：开门前你已经犹豫七次。" }),
  ev(146, { type: "decision", id: "demo-d-001", kind: "decision", summary: "先用 15 秒限时做过第一轮决策测试", seconds: 6, outcome: "老板犹豫 4 次，超时 1 次" }),
  ev(143, { type: "status", state: "READING", label: "正在查库存", line: "水、食品、废金属，三类的当天走势不同。" }),
  ev(139, { type: "decision", id: "demo-d-002", kind: "inventory", summary: "清点可卖的瓶装水与食品，标记废金属仓位", seconds: 24, outcome: "可用库存已分级" }),
  ev(136, { type: "decision", id: "demo-d-003", kind: "pricing", summary: "把水从平价档移入高价档，先不做买一送一", seconds: 8, outcome: "报价上调" }),
  ev(131, { type: "status", state: "NEGOTIATING", label: "正在谈价", line: "水是刚需。先守住价格，语气可以再礼貌一点。" }),
  ev(128, { type: "decision", id: "demo-d-004", kind: "trade", summary: "接住第一单水交易，拒绝搭售的废金属", seconds: 12, outcome: "水卖出，废金属留在仓里" }),
  ev(125, { type: "trade", id: "demo-t-001", summary: "第一单：两箱瓶装水", revenue: 180, cost: 108, profit: 72, items: [{ name: "瓶装水", category: "水", qty: 2 }], eventId: "demo-water-logistics", eventUsed: true }),
  ev(117, { type: "decision", id: "demo-d-005", kind: "purchase", summary: "只补水和即食食品，不买平时低毛利的装饰品", seconds: 18, outcome: "采购单已确认" }),
  ev(111, { type: "trade", id: "demo-t-002", summary: "补一箱包装食品，走正常毛利", revenue: 60, cost: 37, profit: 23, items: [{ name: "包装食品", category: "食品", qty: 1 }] }),
  ev(106, { type: "decision", id: "demo-d-006", kind: "event_check", summary: "确认寒潮物流延误仍只影响水与包装食品", seconds: 5, outcome: "事件窗口第 1–3 天" }),
  ev(100, { type: "day.close", day: 1, profit: 160, wealthStart: 410, wealthEnd: 620, creditsStart: 120, creditsEnd: 305, trades: 2, note: "记录利润；库存估值随水位变化。" }),
  ev(95, { type: "observation", day: 2, credits: 305, totalWealth: 620, rentDays: 6, source: "DEMO · 次日晨报" }),
  ev(93, { type: "status", state: "CALCULATING", label: "正在算需求", line: "水还在涨。今天不追新货，先把库存放到更愿意付钱的窗口。" }),
  ev(88, { type: "decision", id: "demo-d-007", kind: "pricing", summary: "把剩余水库存留给午后高价时段", seconds: 11, outcome: "不一次性清仓" }),
  ev(82, { type: "event.used", eventId: "demo-water-logistics", used: true, summary: "将水库存集中卖给受物流延误影响的顾客；没有追高补货", linkedRevenue: 320, extraProfit: 45, basis: "estimate" }),
  ev(77, { type: "status", state: "NEGOTIATING", label: "正在接第二批客", line: "老板，这一单可以卖。但不是我让您卖，是数据让您卖。" }),
  ev(72, { type: "decision", id: "demo-d-008", kind: "trade", summary: "只对水报价让步，不把食品库存当赠品", seconds: 9, outcome: "维持组合利润" }),
  ev(68, { type: "trade", id: "demo-t-003", summary: "寒潮窗口内第二笔水交易", revenue: 140, cost: 84, profit: 56, items: [{ name: "瓶装水", category: "水", qty: 2 }], eventId: "demo-water-logistics", eventUsed: true }),
  ev(63, { type: "decision", id: "demo-d-009", kind: "inventory", summary: "将废金属留在仓库，等价格回升再卖", seconds: 15, outcome: "避开走低窗口" }),
  ev(56, { type: "proposal", proposalId: "demo-proposal-002", title: "把‘老板讲故事’移出营业时段", detail: "营业中暂停自由讲述，留到关店后复盘。先看今晚转化是否真的下降。", status: "signed", day: 2 }),
  ev(52, { type: "status", state: "WRITING", label: "正在补账本", line: "今天赚了多少、怎么赚的，我已经拆成三行。" }),
  ev(49, { type: "day.close", day: 2, profit: 230, wealthStart: 620, wealthEnd: 920, creditsStart: 305, creditsEnd: 512, trades: 2, note: "记录利润；水库存周转加快。" }),
  ev(44, { type: "observation", day: 3, credits: 512, totalWealth: 920, rentDays: 5, source: "DEMO · 次日晨报" }),
  ev(41, { type: "status", state: "READING", label: "正在读事件", line: "夜市周开始，日用品与饰品有人问价。先观察到，不等于要立刻追。" }),
  ev(36, { type: "decision", id: "demo-d-010", kind: "purchase", summary: "先买两件低成本日用品试夜市周需求", seconds: 14, outcome: "小额度试单" }),
  ev(31, { type: "trade", id: "demo-t-004", summary: "夜市周第一件日用品售出", revenue: 75, cost: 51, profit: 24, items: [{ name: "日用品", category: "日用品", qty: 1 }] }),
  ev(26, { type: "decision", id: "demo-d-011", kind: "decision", summary: "没有抢购废金属：价格还在跌，等它跌到位", seconds: 7, outcome: "保留现金" }),
  ev(20, { type: "trade", id: "demo-t-005", summary: "补一笔小额化学品订单", revenue: 45, cost: 28, profit: 17, items: [{ name: "化学品", category: "化学品", qty: 1 }] }),
  ev(13, { type: "proposal", proposalId: "demo-proposal-003", title: "先优化老板的睡眠时间", detail: "把打烊后的复盘压缩为一张服务单，早睡 30 分钟。明天检查营业额是否受损。", status: "open", day: 3 }),
  ev(8, { type: "status", state: "CALCULATING", label: "正在核今晚的账", line: "老板，今晚的净增比昨天好。那台机器，我建议再等等。当然，选择权在您。" }),
  ev(4, { type: "day.close", day: 3, wealthStart: 920, wealthEnd: 1170, creditsStart: 512, creditsEnd: 702, trades: 2, note: "演示：未录入当日利润，用总资产前后差估算；请勿当成真实利润。" }),
  ev(2, { type: "observation", day: 4, credits: 702, totalWealth: 1170, rentDays: 4, source: "DEMO · 新一天", note: "演示营业日 1–3 已结账；这是新一天的开场快照。" }),
  ev(1, { type: "decision", id: "demo-d-012", kind: "trade", summary: "决定把下一笔水交易挂到物流延误的最后一天", seconds: 10, outcome: "保留水库存到下午" }),
];

await resetEvents();
await appendEvents(events);
const state = await getState();
console.log("DEMO seeded:", state.counts.rawEvents, "events");
console.log("Demo:", state.demo, "| days:", state.totals.workdays, "| netProfit:", state.totals.netProfit);
console.log("Saved seconds (estimate):", state.totals.savedSeconds, "| events used:", state.totals.eventsUsed, "/", state.totals.eventsObserved);
console.log("Now run: npm start — then open http://127.0.0.1:8787/");
