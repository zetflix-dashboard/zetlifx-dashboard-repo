import test from 'node:test';
import assert from 'node:assert/strict';
import { profitMetricSelection } from '../src/shared/data/models/profitMetricSelection.js';
import { existsSync } from 'node:fs';
import { datasets } from '../src/shared/data/datasets.js';
import { validateDependencies } from '../src/shared/data/sourceLoader.js';
const row = (node, parent, metric_id, profit_delta, patch = {}) => ({
  node,
  parent,
  metric_id,
  label: node,
  profit_delta,
  profit_delta_pct: profit_delta,
  baseline_profit: 100,
  actual_change_pct: 20,
  requested_change_pct: 20,
  direction: 'Рост',
  scenario_status: 'Рассчитано',
  scenario_note: 'Условный сценарий',
  ...patch,
});

test('selection excludes economic aggregates even when an alias is a visual leaf, and never sums effects', () => {
  const input = [
    row('op', null, 'op', null),
    row('tvod', 'op', 'tvod', 100),
    row('price', 'tvod', 'price', 12),
    row('costs', 'op', 'costs', 200),
    row('tvod_cost', 'costs', 'tvod', 100),
    row('price_copy', 'costs', 'price', 12),
    row('zero', 'costs', 'zero', 0),
    row('limited', 'costs', 'limited', 3, { actual_change_pct: 5 }),
    row('missing', 'costs', 'missing', null),
    row('history', 'costs', 'history', null, { scenario_status: 'Не применяется' }),
  ];
  const before = structuredClone(input),
    result = profitMetricSelection([input]);
  assert.deepEqual(
    result.map((r) => r.metric_id),
    ['price', 'limited', 'zero'],
  );
  assert.equal(result[0].profit_delta, 12);
  assert.equal(result[1].achievement_pct, 25);
  assert.equal(result[2].profit_delta, 0);
  assert.deepEqual(input, before);
});
test('metric feasibility uses the validated dependency chain ending in the single fact source', () => {
  validateDependencies(datasets);
  assert.deepEqual(datasets.profitMetricSelection.dependencies, ['profitTreeSensitivity']);
  assert.deepEqual(datasets.profitTreeSensitivity.dependencies, ['profitTreeFull']);
  for (const id of ['profitMetricSelection']) {
    assert.equal(datasets[id].sql, undefined);
    assert.equal(datasets[id].fields.profit_delta.additive, false);
  }
});

test('feasibility retains its original profit normalization independently of C60 display', () => {
  const result = profitMetricSelection([
    [
      row('op', null, 'op', null),
      row('leaf', 'op', 'leaf', 12, { baseline_profit: -60, profit_delta_pct: 3 }),
    ],
  ]);
  assert.equal(result[0].profit_delta_pct, 20);
});

test('removed ranking has no declaration, source or trusted transform; feasibility stays available', async () => {
  const { transformContracts } = await import('../src/shared/data/transformContracts.js');
  assert.equal(datasets.profitMetricLeaders, undefined);
  assert.equal(transformContracts.profitMetricLeadersV1, undefined);
  assert.equal(existsSync('src/charts/C61-profit-metric-ranking/chart.json'), false);
  assert.equal(existsSync('src/charts/C62-profit-metric-feasibility/chart.json'), true);
});
