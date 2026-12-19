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
