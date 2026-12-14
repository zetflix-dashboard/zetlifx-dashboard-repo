import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { datasets } from '../src/shared/data/datasets.js';
import { loadDatasets, parseSource } from '../src/shared/data/sourceLoader.js';
import { validateChart } from '../src/shared/charts/contract.js';

const sample = {
  label: 'Test source',
  sources: ['pl_control.parquet'],
  sql: ["SELECT net_revenue FROM read_parquet('pl_control.parquet')"],
  grain: 'month',
  dateRole: 'month',
  filters: [],
  limitation: 'Test only',
  fields: { net_revenue: { label: 'Revenue', unit: 'rub', additive: true } },
};
const payload = (value) => 'export default ' + JSON.stringify(value) + ';';
const files = new Set(sample.sources);

test('old source IDs and SQL parameter interfaces remain available', () => {
  for (const id of [
    'financialMonthly',
    'advertisingMonthly',
    'originalsViewing',
    'titleCostPerHour',
    'rfmSnapshot',
  ]) {
    assert.ok(datasets[id]);
    assert.equal(typeof datasets[id].sql, 'string');
  }
  assert.equal(datasets.financialMonthly.localFilters[0].id, 'quarter');
  assert.equal(datasets.rfmSnapshot.filters.length, 0);
});

test('new files are discovered without editing the shared registry', () => {
  const root = mkdtempSync(join(tmpdir(), 'zetflix-sources-'));
  const data = mkdtempSync(join(tmpdir(), 'zetflix-data-'));
  try {
    writeFileSync(join(data, sample.sources[0]), '');
    writeFileSync(join(root, 'example.js'), payload(sample));
    const catalog = loadDatasets(root, data);
    assert.equal(catalog.example.sql, sample.sql.join('\n'));
    const chart = {
      id: 'C99',
      title: 'Test',
      question: 'Revenue?',
      dataset: 'example',
      template: 'indicator',
      series: [{ field: 'net_revenue' }],
      aggregation: 'sum',
    };
    assert.equal(validateChart(chart, catalog).dataset, 'example');
    writeFileSync(join(root, 'other.js'), payload(sample));
    assert.deepEqual(Object.keys(loadDatasets(root, data)), ['example', 'other']);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
});

test('source files cannot execute JS and invalid query definitions fail closed', () => {
  assert.throws(() => parseSource('globalThis.bad = true; ' + payload(sample), files));
  assert.throws(() => parseSource(payload(sample) + '\nconsole.log(1)', files));
  assert.throws(() => parseSource('export default { sql: () => 1 };', files));
  for (const sql of [
    'DROP TABLE a',
    'SELECT 1; SELECT 2',
    'SELECT ?',
    'WITH t AS (DELETE FROM a) SELECT 1',
  ])
    assert.throws(() => parseSource(payload({ ...sample, sql }), files));
  assert.throws(() => parseSource(payload({ ...sample, sources: ['missing.parquet'] }), files));
  assert.throws(() => parseSource(payload({ ...sample, filters: ['region'] }), files));
  assert.throws(() =>
    parseSource(
      payload({ ...sample, fields: { x: { label: 'X', unit: 'percent', additive: true } } }),
      files,
    ),
  );
});
