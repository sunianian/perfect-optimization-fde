import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveState } from '../lib/metrics.mjs';

const t0 = '2026-12-19T10:00:00.000Z';
const ts = (min) => new Date(Date.parse(t0) + min * 60_000).toISOString();

test('time saved is an explicitly estimated baseline minus actual seconds', () => {
  const state = deriveState(
    [
      { type: 'session.start', ts: ts(0), title: '测试轮' },
      { type: 'decision', kind: 'trade', seconds: 20, ts: ts(1), summary: '成交' },
      { type: 'decision', kind: 'pricing', seconds: 10, ts: ts(2), summary: '报价' },
      { type: 'decision', kind: 'unknown', seconds: 4, ts: ts(3), summary: '其他' },
    ],
    { now: Date.parse(ts(5)), baselines: { trade: 90, pricing: 45, default: 30 } },
  );
  assert.equal(state.totals.aiSeconds, 34);
  assert.equal(state.totals.baselineSeconds, 165);
  assert.equal(state.totals.savedSeconds, 131);
  assert.equal(state.totals.timeSavedBasis, 'configured-human-baseline-estimate');
  assert.equal(state.totals.timedDecisions, 3);
});

test('day profit prefers reported profit and labels wealth delta as estimated', () => {
  const state = deriveState([
    { type: 'day.close', day: 1, profit: 100, wealthStart: 500, wealthEnd: 600, ts: ts(1) },
    { type: 'day.close', day: 2, wealthStart: 600, wealthEnd: 660, ts: ts(2) },
    { type: 'day.close', day: 2, wealthStart: 600, wealthEnd: 680, ts: ts(3) }, // latest record for same day wins
  ]);
  assert.equal(state.totals.workdays, 2);
  assert.equal(state.totals.netProfit, 180);
  assert.equal(state.totals.profitMeasuredDays, 1);
  assert.equal(state.totals.profitEstimatedDays, 1);
  assert.equal(state.days.find((d) => d.day === 2).profit, 80);
});

test('event revenue is linked, while extra profit stays separately labelled', () => {
  const state = deriveState([
    { type: 'observation', day: 2, credits: 100, totalWealth: 200, rentDays: 4, ts: ts(1) },
    { type: 'event.observed', eventId: 'e1', name: '寒潮', priceEffects: '水价上涨', firstDay: 1, lastDay: 3, ts: ts(1) },
    { type: 'trade', revenue: 180, eventId: 'e1', eventUsed: true, ts: ts(2), summary: '水单' },
    { type: 'event.used', eventId: 'e1', used: true, linkedRevenue: 320, extraProfit: 45, basis: 'estimate', ts: ts(3) },
  ]);
  assert.equal(state.events[0].status, 'active');
  assert.equal(state.events[0].used, true);
  assert.equal(state.events[0].linkedRevenue, 320);
  assert.equal(state.totals.eventsObserved, 1);
  assert.equal(state.totals.eventsUsed, 1);
  assert.equal(state.totals.eventExtraEstimated, 45);
  assert.equal(state.totals.eventExtraMeasured, 0);
});

test('no recorded values stay null instead of being invented', () => {
  const state = deriveState([]);
  assert.equal(state.game.day, null);
  assert.equal(state.game.credits, null);
  assert.equal(state.totals.netProfit, 0);
  assert.equal(state.totals.workdays, 0);
  assert.equal(state.totals.eventsObserved, 0);
  assert.equal(state.counts.rawEvents, 0);
});

test('a later partial observation keeps earlier day, credits and rent fields', () => {
  const state = deriveState([
    { type: 'observation', day: 3, credits: 512, daysUntilRent: 5, ts: ts(1) },
    { type: 'observation', totalWealth: 1170, ts: ts(2) },
  ]);
  assert.equal(state.game.day, 3);
  assert.equal(state.game.credits, 512);
  assert.equal(state.game.rentDays, 5);
  assert.equal(state.game.totalWealth, 1170);
});

test('daily operations derive revenue, cost, margin and tickets from that day\'s trades', () => {
  const state = deriveState([
    { type: 'trade', day: 1, revenue: 100, cost: 60, items: [{ name: '水', qty: 2 }, { name: '食品', qty: 1 }], ts: ts(1) },
    { type: 'trade', day: 1, revenue: 50, cost: 30, items: [{ name: '水', qty: 1 }], ts: ts(2) },
    { type: 'trade', day: 2, revenue: 999, cost: 1, ts: ts(3) }, // another day must not leak in
    { type: 'decision', day: 1, kind: 'trade', seconds: 20, ts: ts(4) },
    { type: 'decision', day: 1, kind: 'pricing', seconds: 10, ts: ts(5) },
    { type: 'day.close', day: 1, expenses: 20, visitors: 5, ts: ts(6) },
  ]);
  const day1 = state.days.find((d) => d.day === 1);
  assert.equal(day1.revenue, 150);
  assert.equal(day1.cost, 90);
  assert.equal(day1.grossProfit, 60);
  assert.equal(day1.profit, 40);
  assert.equal(day1.basis, 'derived');
  assert.equal(day1.tradeCount, 2);
  assert.equal(day1.itemsSold, 4);
  assert.equal(day1.avgTicket, 75);
  assert.equal(day1.visitors, 5);
  assert.equal(day1.conversion, 0.4);
  assert.equal(day1.decisionCount, 2);
  assert.equal(day1.savedSeconds, 105);
  assert.equal(state.opsTotals.revenue, 150);
  assert.equal(state.opsTotals.tradeCount, 2);
  assert.equal(state.totals.trades, 3);
});

test('day.close financial fields can override or complete missing trade details', () => {
  const state = deriveState([
    { type: 'trade', day: 1, revenue: 100, cost: 50, ts: ts(1) },
    { type: 'day.close', day: 1, revenue: 130, cost: 70, expenses: 15, visitors: 4, ts: ts(2) },
  ]);
  const day = state.days[0];
  assert.equal(day.revenue, 130);
  assert.equal(day.cost, 70);
  assert.equal(day.grossProfit, 60);
  assert.equal(day.profit, 45);
  assert.equal(day.tradeCount, 1);
  assert.equal(day.avgTicket, 130);
  assert.equal(day.conversion, 0.25);
});

test('reputation snapshots keep the game amount, band and first-to-last delta', () => {
  const state = deriveState([
    { type: 'reputation.snapshot', day: 1, ts: ts(1), factions: [
      { factionId: 'FACTION_LOWER_LEVEL', name: '下层区', amount: 12 },
      { factionId: 'FACTION_UPPER_LEVEL', name: '上层区', amount: 6 },
    ] },
    { type: 'reputation.snapshot', day: 8, ts: ts(2), factions: [
      { factionId: 'FACTION_LOWER_LEVEL', name: '下层区', amount: 42 },
      { factionId: 'FACTION_UPPER_LEVEL', name: '上层区', amount: -15 },
    ] },
  ]);
  const lower = state.reputation.factions.find((f) => f.id === 'FACTION_LOWER_LEVEL');
  assert.equal(lower.amount, 42);
  assert.equal(lower.band, 'dependable');
  assert.equal(lower.delta, 30);
  assert.equal(state.reputation.factions.find((f) => f.id === 'FACTION_UPPER_LEVEL').band, 'inconsistent');
});

test('shop snapshots merge partial fields and keep request/customer signals', () => {
  const state = deriveState([
    { type: 'shop.report', day: 1, ts: ts(1), storeAttractiveness: 32, trashAttractivenessPenalty: 12, requests: [{ requestId: 'r1' }], wantedPosters: '甲\n乙' },
    { type: 'shop.report', day: 8, ts: ts(2), storeAttractiveness: 58, activePerks: '八面玲珑, 舌灿莲花', nightlyServicesCost: 75 },
    { type: 'customer.encounter', day: 1, name: '客人甲', factionId: 'FACTION_LOWER_LEVEL', outcome: 'deal', tradeValue: 120, reputationDelta: 2, ts: ts(3) },
    { type: 'customer.encounter', day: 2, name: '客人乙', factionId: 'FACTION_UPPER_LEVEL', outcome: 'walked', budget: 80, ts: ts(4) },
    { type: 'inventory.snapshot', day: 8, ts: ts(5), items: [{ name: '水', quantity: 2 }, { name: '水', quantity: 3 }, { name: '电池', quantity: 1 }], containers: ['展示柜'] },
  ]);
  assert.equal(state.storePulse.storeAttractiveness, 58);
  assert.equal(state.storePulse.effectiveAttractiveness, 46);
  assert.deepEqual(state.storePulse.activePerks, ['八面玲珑', '舌灿莲花']);
  assert.deepEqual(state.storePulse.wantedPosters, ['甲', '乙']);
  assert.equal(state.storePulse.requests.length, 1);
  assert.equal(state.customers.stats.total, 2);
  assert.equal(state.customers.stats.deals, 1);
  assert.equal(state.customers.stats.totalTradeValue, 120);
  assert.equal(state.customers.stats.totalReputationDelta, 2);
  assert.equal(state.customers.recent[0].name, '客人乙');
  assert.equal(state.inventory.totalQuantity, 6);
  assert.equal(state.inventory.kinds, 2);
  assert.deepEqual(state.inventory.containers, ['展示柜']);
});

test('timeline explains the value of decisions, trades, events and customer contacts', () => {
  const state = deriveState([
    { type: 'decision', day: 2, kind: 'trade', summary: '守住单价', seconds: 9, outcome: '没让步', ts: ts(1) },
    { type: 'trade', day: 2, summary: '包装食品大单', revenue: 160, cost: 102, ts: ts(2) },
    { type: 'trade', day: 2, summary: '折价清货', revenue: 30, cost: 70, ts: ts(3) },
    { type: 'event.used', day: 2, eventId: 'e1', summary: '寒潮窗口留水', linkedRevenue: 320, extraProfit: 45, basis: 'estimate', ts: ts(4) },
    { type: 'customer.encounter', day: 2, name: '埃莉诺', factionName: '上层区', outcome: 'deal', tradeValue: 160, reputationDelta: 4, ts: ts(5) },
    { type: 'day.close', day: 2, revenue: 160, cost: 102, expenses: 20, visitors: 3, trades: 2, ts: ts(6) },
  ]);
  const decision = state.timeline.find((row) => row.kind === 'decision');
  const bestTrade = state.timeline.find((row) => row.kind === 'trade' && row.impact === 58);
  const lossTrade = state.timeline.find((row) => row.kind === 'trade' && row.impact === -40);
  const event = state.timeline.find((row) => row.kind === 'event-use');
  const customer = state.timeline.find((row) => row.kind === 'customer');
  assert.equal(decision.valueLabel, '省约 81 秒（估）');
  assert.equal(decision.impact, 81);
  assert.equal(decision.day, 2);
  assert.equal(bestTrade.valueLabel, '落袋 +58 CR');
  assert.equal(bestTrade.detail, '营收 160 · 成本 102');
  assert.equal(bestTrade.valueTone, 'gain');
  assert.equal(lossTrade.valueTone, 'loss');
  assert.equal(event.valueLabel, '额外收益 +45 CR（估）');
  assert.equal(event.day, 2);
  assert.equal(customer.valueLabel, '160 CR · +4 声望');
  assert.equal(customer.day, 2);
  assert.equal(state.timeline.find((row) => row.kind === 'day').valueLabel, '日结 +38 CR');
});
