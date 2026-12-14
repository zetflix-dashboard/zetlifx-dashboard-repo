import test from 'node:test';
import assert from 'node:assert/strict';
import { datasets } from '../src/shared/data/datasets.js';
import { parseDataset } from '../src/shared/data/view-contract.js';

test('existing datasets load from individual SQL files with unchanged fields', () => {
  for (const [id, field] of [
    ['financialMonthly', 'operating_profit'],
    ['advertisingMonthly', 'ecpm'],
    ['originalsViewing', 'hours'],
    ['titleCostPerHour', 'cost_per_hour'],
    ['rfmSnapshot', 'segment'],
  ]) {
    assert.ok(datasets[id].sql);
    assert.ok(datasets[id].fields[field]);
  }
});

test('view contract accepts local SELECT and rejects unsafe or mismatched queries', () => {
  const { sql, ...meta } = datasets.financialMonthly;
  const raw = (query) => '/*\n' + JSON.stringify(meta) + '\n*/\n' + query;
  assert.equal(parseDataset(raw(sql)).sql, sql);
  for (const query of [
    sql + '; DROP TABLE test',
    sql.replace('pl_control.parquet', 'unknown.parquet'),
    sql.replace('pl_control.parquet', 'https://example.com/data.parquet'),
    sql.replace('CAST(? AS DATE)', "DATE '2025-01-01'"),
    'DELETE FROM test',
  ]) {
    assert.throws(() => parseDataset(raw(query)));
  }
});
