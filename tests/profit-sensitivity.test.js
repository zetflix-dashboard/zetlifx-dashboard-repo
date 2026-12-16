import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProfitModel,
  calculateScenario,
  evaluateProfit,
  profitTreeSensitivity,
} from '../src/shared/data/models/profitTreeSensitivity.js';
const filters = { periodFrom: '2025-01', periodTo: '2025-03' };
const row = (node, parent, value, operator = null, unit = 'number', node_order = 0) => ({
  node,
  parent,
  value,
  operator,
  unit,
  node_order,
  label: node,
  formula: node,
});
function fixture() {
  return [
    row('op', null, 36, '-'),
    row('net', 'op', 100, '+', 'rub'),
    row('costs', 'op', 64, '+', 'rub', 1),
    row('tvod', 'net', 100, '*', 'rub'),
    row('rent_aov', 'tvod', 10),
    row('rentals_count', 'tvod', 10, null, 'number', 1),
    row('rental_licensor_cost', 'costs', 50, '*', 'rub'),
    row('tvod_cost', 'rental_licensor_cost', 100, null, 'rub'),
    row('licensor_rate', 'rental_licensor_cost', 50, null, 'percent', 1),
    row('store_comm', 'costs', 12, '+', 'rub', 1),
    row('apple_comm', 'store_comm', 8, '*', 'rub'),
    row('google_comm', 'store_comm', 4, '*', 'rub', 1),
    row('apple_sales', 'apple_comm', 40, '*', 'rub'),
    row('apple_rate', 'apple_comm', 20, null, 'percent', 1),
    row('google_sales', 'google_comm', 20, '*', 'rub'),
    row('google_rate', 'google_comm', 20, null, 'percent', 1),
    row('payment_fees', 'costs', 2, '*', 'rub', 2),
    row('card_sales', 'payment_fees', 40, '*', 'rub'),
    row('acquiring_rate', 'payment_fees', 5, null, 'percent', 1),
    ...['apple', 'google', 'card'].flatMap((channel, i) => [
      row('retail_volume_' + channel, channel + '_sales', 100, null, 'rub'),
      row(channel + '_share', channel + '_sales', [40, 20, 40][i], null, 'percent', 1),
    ]),
  ];
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('TVOD changes revenue, licensor costs and all payment commissions; overrides remain independent', () => {
  const rows = fixture(),
    before = structuredClone(rows),
    model = buildProfitModel(rows);
  near(evaluateProfit(model).profit, 36);
  const s = calculateScenario(model, 'tvod', 20, filters);
  near(s.profit, 43.2);
  near(s.values.get('rental_licensor_cost'), 60);
  near(s.values.get('retail_volume'), 120);
  near(s.values.get('apple_comm'), 9.6);
  near(s.values.get('payment_fees'), 2.4);
  const intermediate = calculateScenario(model, 'net', 20, filters);
  near(intermediate.profit, 56);
  near(intermediate.values.get('tvod'), 100);
  near(calculateScenario(model, 'tvod', 20, filters).profit, s.profit);
  assert.deepEqual(rows, before);
  const result = profitTreeSensitivity([rows], filters);
  near(
    result.find((r) => r.node === 'tvod_cost').profit_delta,
    result.find((r) => r.node === 'tvod').profit_delta,
  );
  for (const id of ['retail_volume_apple', 'retail_volume_google', 'retail_volume_card'])
    assert.equal(result.find((r) => r.node === id).scenario_status, 'Не применяется');
});
test('payment mix conserves total, adjusts other channels and all shares, never creates volume', () => {
  const model = buildProfitModel(fixture());
  for (const [id, pct] of [
    ['apple_share', -20],
    ['google_sales', -20],
    ['card_sales', 20],
  ]) {
    const s = calculateScenario(model, id, pct, filters);
    near(s.values.get('retail_volume'), 100);
    near(
      ['apple_share', 'google_share', 'card_share'].reduce((sum, k) => sum + s.values.get(k), 0),
      100,
    );
    near(
      ['apple_sales', 'google_sales', 'card_sales'].reduce((sum, k) => sum + s.values.get(k), 0),
      100,
    );
  }
});
test('relative effect uses period net revenue regardless of profit sign or zero profit', () => {
  for (const costs of [150, 100]) {
    const rows = [
      row('op', null, 100 - costs, '-'),
      row('net', 'op', 100),
      row('costs', 'op', costs, null, 'rub', 1),
    ];
    const result = profitTreeSensitivity([rows], filters).find((r) => r.node === 'net');
    near(result.profit_delta, 20);
    near(result.profit_delta_pct, 20);
  }
});
test('inventory, reactivation and percentage caps report actual change; null and zero are distinct', () => {
  for (const [id, value, otherId, otherValue, unit] of [
    ['sold_impressions', 95, 'available_impressions', 100, 'number'],
    ['returned', 95, 'inactive_base', 100, 'users'],
    ['fill_rate', 95, 'other', 0, 'percent'],
  ]) {
    const model = buildProfitModel([
      row('op', null, value, '-'),
      row('net', 'op', value, '+'),
      row('costs', 'op', 0, null, 'rub', 1),
      row(id, 'net', value, null, unit),
      row(otherId, 'net', otherValue, null, 'number', 1),
    ]);
    const s = calculateScenario(model, id, 20, filters);
    near(s.value, 100);
    near(s.actual, (100 / 95) * 100 - 100);
    assert.equal(s.status, 'Ограничено');
  }
  for (const value of [0, null]) {
    const model = buildProfitModel([
      row('op', null, 0, '-'),
      row('net', 'op', 0),
      row('costs', 'op', value, null, 'rub', 1),
    ]);
    const s = calculateScenario(model, 'costs', -20, filters);
    assert.equal(s.value, value);
    assert.equal(s.profit, value === null ? null : 0);
  }
});
test('unknown rules stay visible, conflicting aliases and cycles fail closed', () => {
  const rows = fixture();
  rows.push(row('future_metric', 'net', 5));
  assert.equal(
    profitTreeSensitivity([rows], filters).find((r) => r.node === 'future_metric').scenario_status,
    'Не применяется',
  );
  assert.throws(
    () =>
      buildProfitModel(fixture().map((r) => (r.node === 'tvod_cost' ? { ...r, value: 99 } : r))),
    /aliases/,
  );
  assert.throws(
    () => buildProfitModel([row('op', null, 1), row('a', 'b', 1), row('b', 'a', 1)]),
    /cycle/,
  );
});

test('tariff share direction follows actual period economics, including reversed ARPU ordering', () => {
  for (const [price1, price2, direction] of [
    [100, 200, -20],
    [200, 100, 20],
  ]) {
    const rows = [
      row('op', null, 150, '-'),
      row('net', 'op', 150, '+'),
      row('costs', 'op', 0, null, 'rub', 1),
      row('arpu_month', 'net', 150, '+'),
      row('pl1_contribution', 'arpu_month', price1 / 2, '*'),
      row('pl2_contribution', 'arpu_month', price2 / 2, '*', 'number', 1),
      row('arpu_pl1', 'pl1_contribution', price1),
      row('share_pl1', 'pl1_contribution', 50, null, 'percent', 1),
      row('arpu_pl2', 'pl2_contribution', price2),
      row('share_pl2', 'pl2_contribution', 50, null, 'percent', 1),
    ];
    const result = profitTreeSensitivity([rows], filters).find((r) => r.node === 'share_pl1');
    assert.equal(result.requested_change_pct, direction);
    near(result.scenario_profit, 160);
  }
});

test('signed net revenue follows relative arithmetic without clipping negative values', () => {
  const graph = buildProfitModel([
    row('op', null, -120, '-'),
    row('net', 'op', -100),
    row('costs', 'op', 20, null, 'rub', 1),
  ]);
  near(calculateScenario(graph, 'net', 0, filters).profit, -120);
  const scenario = calculateScenario(graph, 'net', 20, filters);
  near(scenario.value, -120);
  near(scenario.actual, 20);
  near(scenario.profit, -140);
});

test('zero or missing baseline revenue has no relative effect, signed revenue keeps its sign', () => {
  for (const revenue of [0, null, -100]) {
    const rows = [
      row('op', null, (revenue ?? 0) - 50, '-'),
      row('net', 'op', revenue),
      row('costs', 'op', 50, null, 'rub', 1),
    ];
    const result = profitTreeSensitivity([rows], filters).find((r) => r.node === 'costs');
    if (revenue === -100) near(result.profit_delta_pct, -10);
    else assert.equal(result.profit_delta_pct, null);
  }
});

test('all nodes sort globally by effect descending, with nulls last and facts unchanged', () => {
  const input = fixture(),
    before = structuredClone(input);
  const result = profitTreeSensitivity([input], filters);
  assert.equal(result.length, input.length);
  assert.deepEqual(new Set(result.map((r) => r.node)), new Set(input.map((r) => r.node)));
  for (let i = 1; i < result.length; i++) {
    const a = result[i - 1].profit_delta,
      b = result[i].profit_delta;
    assert.ok(b === null || (a !== null && a >= b));
  }
  assert.notEqual(result[0].node, 'op');
  assert.ok(result.some((r) => r.parent !== 'op' && r.profit_delta !== null));
  assert.deepEqual(input, before);
});
