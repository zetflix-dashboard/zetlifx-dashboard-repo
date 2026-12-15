import test from 'node:test';
import assert from 'node:assert/strict';
import { datasets } from '../src/shared/data/datasets.js';
import { parseSource, validateDependencies } from '../src/shared/data/sourceLoader.js';
import { SourceExecutor } from '../src/shared/data/SourceExecutor.js';
const filters = { periodFrom: '2025-01', periodTo: '2025-03' };
const source = structuredClone(datasets.profitTreeSensitivity);
const parse = (x) => parseSource('export default ' + JSON.stringify(x) + ';', new Set());

test('derived definitions reject executable code, SQL, unknown transforms and ambiguous filters', () => {
  assert.equal(parse(source).dependencies[0], 'profitTreeFull');
  for (const patch of [
    { sql: 'SELECT 1' },
    { sources: [] },
    { transform: 'constructor' },
    { transform: 'arbitrary' },
    { dependencies: [] },
    { dependencies: ['profitTreeFull', 'profitTreeFull'] },
    { localFilters: [{ id: 'x' }] },
  ])
    assert.throws(() => parse({ ...source, ...patch }));
});
test('dependency graph rejects missing sources, cycles, incompatible schema and period propagation', () => {
  validateDependencies(datasets);
  assert.throws(() => validateDependencies({ derived: source }), /Unknown source/);
  assert.throws(
    () =>
      validateDependencies({
        a: { ...source, dependencies: ['b'] },
        b: { ...source, dependencies: ['a'] },
      }),
    /cycle/,
  );
  for (const patch of [{ filters: [] }, { fields: {} }, { localFilters: [{ id: 'segment' }] }])
    assert.throws(() =>
      validateDependencies({
        ...datasets,
        profitTreeFull: { ...datasets.profitTreeFull, ...patch },
      }),
    );
});
test('source identity and period snapshots reach SQL; transforms never mutate cached facts', async () => {
  const rows = [
    {
      node: 'op',
      parent: null,
      label: 'Profit',
      value: -10,
      unit: 'rub',
      operator: null,
      node_order: 0,
      formula: 'net-costs',
      description: 'RUB. net-costs',
    },
  ];
  const calls = [];
  const executor = new SourceExecutor(
    {
      query: async (...args) => {
        calls.push(args);
        return rows;
      },
    },
    datasets,
  );
  const mutable = { ...filters };
  const pending = executor.query('profitTreeSensitivity', mutable);
  mutable.periodTo = '2025-12';
  const first = await pending;
  assert.deepEqual(calls[0][2], ['2025-01-01', '2025-03-01']);
  assert.equal(calls[0][4].definition, 'profitTreeFull');
  first[0].baseline_value = 123;
  assert.equal((await executor.query('profitTreeSensitivity', filters))[0].baseline_value, -10);
  assert.equal(rows[0].value, -10);
});
test('aborted consumers cannot expose stale results; failure remains retryable and force propagates', async () => {
  let release,
    fail = true;
  const rows = [
    {
      node: 'op',
      parent: null,
      label: 'Profit',
      value: 1,
      unit: 'rub',
      operator: null,
      node_order: 0,
      formula: 'net-costs',
      description: 'RUB. net-costs',
    },
  ];
  const executor = new SourceExecutor(
    {
      query: async (files, sql, params, signal, options) => {
        assert.equal(options.force, true);
        if (fail)
          return new Promise((resolve) => {
            release = () => resolve(rows);
          });
        return rows;
      },
    },
    datasets,
  );
  const controller = new AbortController();
  const promise = executor.query(
    'profitTreeSensitivity',
    filters,
    {},
    { signal: controller.signal, force: true },
  );
  controller.abort();
  release();
  await assert.rejects(promise, { name: 'AbortError' });
  fail = false;
  assert.equal(
    (await executor.query('profitTreeSensitivity', filters, {}, { force: true }))[0].baseline_value,
    1,
  );
  const broken = new SourceExecutor(
    {
      query: async () => {
        throw new Error('SQL failed');
      },
    },
    datasets,
  );
  await assert.rejects(broken.query('profitTreeSensitivity', filters), /SQL failed/);
});

test('C60 exposes numeric fields without allowing summed scenario effects and validates optional columns', async () => {
  const { readFileSync } = await import('node:fs');
  const { validateChart } = await import('../src/shared/charts/contract.js');
  const chart = JSON.parse(
    readFileSync(new URL('../src/charts/C60-profit-sensitivity/chart.json', import.meta.url)),
  );
  validateChart(chart);
  assert.throws(() => validateChart({ ...chart, totals: ['profit_delta'] }));
  for (const patch of [
    { defaultHiddenColumns: ['unknown'] },
    { defaultHiddenColumns: chart.columns },
    { nullText: { scenario_value: 'profit_delta' } },
    { nullText: { unknown: 'scenario_status' } },
  ])
    assert.throws(() =>
      validateChart({ ...chart, tableOptions: { ...chart.tableOptions, ...patch } }),
    );
});
