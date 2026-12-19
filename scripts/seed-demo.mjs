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
    review: "第一夜：你犹豫了七次。我替你数了，不收钱。",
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
    review: "夜市周开张，日用品动得比你脑子快。挺好，你只负责点头。",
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
    review: "今天的日结单没写利润。行，我自己从流水里扒。别指望我替你补个好看数字。",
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
    review: "今天没占到事件的便宜，账照样是正的。运气下班了，我没下。",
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
    review: "你今天没问为什么。项目管理把这叫“对齐”，我管它叫省口水。",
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
    review: "大单。你负责点头，我负责算钱。效率比昨天高，主要因为你没插话。",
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
    review: "首周最后一天：你还在这张椅子上。暂时。别多想，我不是在关心你。",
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

// 派系声望：参考游戏 StoreReputation.amount（−200…+200）。
// 两份快照只用于演示“首周变化”，不是从流水倒推的。
const reputationStart = [
  { factionId: "FACTION_LOWER_LEVEL", name: "下层区", amount: 12, color: "#b39b84" },
  { factionId: "FACTION_UPPER_LEVEL", name: "上层区", amount: 6, color: "#c38baf" },
  { factionId: "FACTION_SECURITY", name: "治安部", amount: 15, color: "#d85c47" },
  { factionId: "FACTION_BLACK_MARKET", name: "黑市", amount: -8, color: "#5d6665" },
  { factionId: "FACTION_REVOLUTION", name: "革命军", amount: 4, color: "#9ebd76" },
  { factionId: "FACTION_CARTEL", name: "13区卡特尔", amount: 0, color: "#c7a657", hidden: true },
];
const reputationEnd = [
  { factionId: "FACTION_LOWER_LEVEL", name: "下层区", amount: 42, color: "#b39b84" },
  { factionId: "FACTION_UPPER_LEVEL", name: "上层区", amount: 31, color: "#c38baf" },
  { factionId: "FACTION_SECURITY", name: "治安部", amount: 20, color: "#d85c47" },
  { factionId: "FACTION_BLACK_MARKET", name: "黑市", amount: -3, color: "#5d6665" },
  { factionId: "FACTION_REVOLUTION", name: "革命军", amount: 18, color: "#9ebd76" },
  { factionId: "FACTION_CARTEL", name: "13区卡特尔", amount: 10, color: "#c7a657", hidden: true },
];

const customerEncounters = {
  1: [
    { customerId: "demo-c-jo", name: "乔·王尔德", factionId: "FACTION_LOWER_LEVEL", intent: "buy", budget: 190, impatience: 34, outcome: "deal", tradeValue: 180, reputationDelta: 2, wants: "瓶装水", note: "两箱瓶装水，刚好压进预算。" },
  ],
  2: [
    { customerId: "demo-c-eleanor", name: "埃莉诺", factionId: "FACTION_UPPER_LEVEL", intent: "buy", budget: 260, impatience: 12, outcome: "deal", tradeValue: 120, reputationDelta: 3, wants: "日用品", note: "夜市周开张；没砍价就拿走两件日用品。" },
  ],
  3: [
    { customerId: "demo-c-sawyer", name: "索耶", factionId: "FACTION_BLACK_MARKET", intent: "buy", budget: 80, impatience: 20, wanted: true, outcome: "deal", tradeValue: 45, reputationDelta: 1, wants: "化学品", note: "只问化学品，出价低于平时；成交。" },
  ],
  4: [
    { customerId: "demo-c-arthur", name: "亚瑟·拉弗勒", factionId: "FACTION_REVOLUTION", intent: "buy", budget: 160, impatience: 18, outcome: "walked", tradeValue: null, reputationDelta: -2, wants: "包装食品", note: "嫌报价太高，没成交就走了。" },
  ],
  5: [
    { customerId: "demo-c-lun", name: "伦警官", factionId: "FACTION_SECURITY", intent: "buy", budget: 300, impatience: 8, outcome: "deal", tradeValue: 180, reputationDelta: 4, wants: "废金属", note: "没多问，按报价收走货。" },
  ],
  6: [
    { customerId: "demo-c-eleanor", name: "埃莉诺", factionId: "FACTION_UPPER_LEVEL", intent: "buy", budget: 300, impatience: 10, outcome: "deal", tradeValue: 160, reputationDelta: 4, wants: "包装食品", note: "第二次来。记得她认品质，不认赠品。" },
  ],
  7: [
    { customerId: "demo-c-jo", name: "乔·王尔德", factionId: "FACTION_LOWER_LEVEL", intent: "buy", budget: 160, impatience: 26, outcome: "deal", tradeValue: 150, reputationDelta: 2, wants: "瓶装水", note: "首周最后一位老主顾。少收一点，声望多一点。" },
  ],
};

const demoRequests = [
  { requestId: "demo-req-bandages", title: "补齐诊所的绷带", description: "下层区诊所：绷带快用完了。", requester: "杰克逊博士", faction: "下层区", item: "绷带", count: 5, owned: 2, daysLeft: 2, creditReward: 120, reputationReward: 10, canFill: false },
  { requestId: "demo-req-meal", title: "夜班工人的热饭", description: "夜班工人；需要能直接吃的包装食品。", requester: "食堂阿姨", faction: "下层区", item: "包装食品", count: 2, owned: 3, daysLeft: 2, creditReward: 140, reputationReward: 8, canFill: true },
  { requestId: "demo-req-water", title: "治安部夜间补给", description: "治安部：夜间值班需要三瓶水。", requester: "伦警官", faction: "治安部", item: "瓶装水", count: 3, owned: 2, daysLeft: 1, creditReward: 160, reputationReward: 12, canFill: false },
];

const demoExchangeOffers = [
  { exchangeId: "demo-ex-metal", requires: "废金属 ×3", promotional: false, readyTonight: true },
  { exchangeId: "demo-ex-chem", requires: "化学品 ×1", promotional: true, readyTonight: false },
];

const demoNightlyServices = [
  { serviceId: "demo-svc-security", name: "夜间安保", cost: 35, mandatory: false, selected: true, cooldownDays: 0 },
  { serviceId: "demo-svc-clean", name: "夜间清洁", cost: 20, mandatory: true, selected: true, cooldownDays: 0 },
  { serviceId: "demo-svc-insurance", name: "货物保险", cost: 20, mandatory: false, selected: true, cooldownDays: 0 },
];

// ── 开场：第一夜入职 ─────────────────────────────────────────────────────────
addStamped(8, { type: "session.start", sessionId: "demo-season-01", title: "第一夜 · 入职", note: "演示值：首周七夜，小蛛从第一夜开始接管经营决策。" });
addStamped(3, { type: "status", state: "READING", label: "正在读入职材料", line: "规矩读完了。先从你开始，老板。" });
addStamped(4, { type: "observation", day: 1, credits: startingCredits, totalWealth: startingWealth, rentDays: 7, source: "DEMO · get_live_shop + get_shop_report" });
addStamped(3, { type: "event.observed", eventId: "demo-water-logistics", name: "寒潮物流延误", kind: "logistics", description: "上层区补给变慢，底层水与包装食品出现短期缺口。", priceEffects: "水与包装食品收购价短期走高。", firstDay: 1, lastDay: 8 });
addStamped(2, { type: "event.observed", eventId: "demo-festival", name: "下层区夜市周", kind: "festival", description: "居民聚到下城，日用品与饰品更好卖。", priceEffects: "日用品与饰品需求上升。", firstDay: 2, lastDay: 8 });
addStamped(2, { type: "event.observed", eventId: "demo-scrap-glut", name: "废金属倾销", kind: "market", description: "回收商集中出货，废金属收购走低。", priceEffects: "废金属收购价 −10%。", firstDay: 1, lastDay: 2 });
addStamped(2, { type: "proposal", proposalId: "demo-proposal-001", title: "先优化老板的犹豫时间", detail: "决策超过 15 秒，默认采用小蛛的方案。验收：今晚犹豫次数。", status: "signed", day: 1 });
addStamped(1, { type: "reputation.snapshot", day: 1, source: "DEMO · StoreReputation", factions: reputationStart });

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
    1: { state: "CALCULATING", label: "正在核价", line: "开门前你犹豫了七次。我替你数了，别想赖。" },
    2: { state: "CALCULATING", label: "正在算需求", line: "水还在涨。别急着当好人，先把库存留给最愿意掏钱的那位。" },
    3: { state: "READING", label: "正在读事件", line: "夜市周开场。有人问价，不代表你该上头。我替你冷静。" },
    4: { state: "NEGOTIATING", label: "正在接夜市尾单", line: "夜市周最后一天。日用品先清掉，别留着过年。" },
    5: { state: "READING", label: "正在盯废金属", line: "废金属终于涨回人样。把昨天装死的等待换成现金。" },
    6: { state: "CALCULATING", label: "正在核大单", line: "仓库有地，现金够用。今天可以多卖点。亏不了你。" },
    7: { state: "CALCULATING", label: "正在核今晚的账", line: "首周最后一天。净增比昨天少，不过你还在，算赠品。" },
  };
  addStamped(4, { type: "status", ...statusByDay[day] });

  for (const decision of row.decisions) {
    addStamped(5, { type: "decision", day, ...decision });
  }

  if (day === 2) {
    addStamped(4, { type: "status", state: "NEGOTIATING", label: "正在接第二批客", line: "这单能卖。不是我心软，是数据先点的头。" });
    addStamped(3, { type: "event.used", day: 2, eventId: "demo-water-logistics", used: true, summary: "把水库存留给物流延误窗口内的顾客；没有追高补货", linkedRevenue: 320, extraProfit: 45, basis: "estimate" });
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

  for (const encounter of customerEncounters[day] || []) {
    const factionName = reputationEnd.find((f) => f.factionId === encounter.factionId)?.name;
    addStamped(3, { type: "customer.encounter", day, ...encounter, factionName });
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
addStamped(3, { type: "status", state: "CLOSING", label: "正在准备下一张单", line: "首周结案。老板，你还有几张单要签。别装看不见。" });
addStamped(1, { type: "reputation.snapshot", day: 8, source: "DEMO · StoreReputation", factions: reputationEnd });
addStamped(1, {
  type: "shop.report",
  day: 8,
  source: "DEMO · get_shop_report + get_live_shop",
  storeAttractiveness: 58,
  trashAttractivenessPenalty: 12,
  queuedCustomers: 3,
  rentAmount: 300,
  rentIsActive: true,
  nightlyServicesCost: 75,
  commissaryTokens: 18,
  wildFavor: 4,
  propertyPrice: 1800,
  propertyPaid: false,
  mortgageActive: false,
  activePerks: ["八面玲珑", "舌灿莲花"],
  wantedPosters: "李北文\n屠夫",
  clientele: "下层区：工人、拾荒客偏多\n上层区：少量买家\n展示柜：包装食品、日用品会带客",
  requests: demoRequests,
  exchangeOffers: demoExchangeOffers,
  nightlyServices: demoNightlyServices,
  nightlyReport: "昨夜没有闯入。夜服费 75 CR 已扣。今天交租 300 CR。",
  landlordNotice: "今天交租：300 CR。",
  propertyNotice: "店铺买断价：1,800 CR。",
  reportOpen: false,
  marketplaceRequestsUnlocked: true,
  exchangeUnlocked: true,
  shopState: "OPEN",
});
addStamped(1, {
  type: "inventory.snapshot",
  day: 8,
  source: "DEMO · list_live_inventory",
  items: [
    { name: "瓶装水", quantity: 2, category: "水" },
    { name: "包装食品", quantity: 3, category: "食品" },
    { name: "日用品", quantity: 1, category: "日用品" },
    { name: "化学品", quantity: 1, category: "化学品" },
    { name: "废金属", quantity: 3, category: "废金属" },
  ],
  containers: ["展示柜", "柜台", "后仓"],
});

await resetEvents();
await appendEvents(withTs());
const state = await getState();
console.log("DEMO seeded:", state.counts.rawEvents, "events");
console.log("Demo:", state.demo, "| days:", state.totals.workdays, "| netProfit:", state.totals.netProfit);
console.log("Daily ops:", JSON.stringify(state.opsTotals));
console.log("Saved seconds (estimate):", state.totals.savedSeconds, "| events used:", state.totals.eventsUsed, "/", state.totals.eventsObserved);
console.log("Now run: npm start — then open http://127.0.0.1:8787/");
