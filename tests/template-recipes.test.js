import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTemplate, templateCatalog } from '../src/shared/charts/template-catalog.js';
import { validateChart, validateRows } from '../src/shared/charts/contract.js';
import { buildOption } from '../src/shared/charts/templates.js';

test('new templates register without editing the shared renderer', () => {
  assert.equal(templateCatalog['radar-comparison'].base, 'radar');
  assert.equal(templateCatalog['treemap-composition'].base, 'treemap');
  for (const style of [{ color: 'red' }, { formatter: 'alert(1)' }, { lineWidth: 100 }]) {
    assert.throws(() => validateTemplate('custom-test', { base: 'line', style }));
  }
  assert.throws(() => validateTemplate('custom-test', { base: 'line', css: 'body {}' }));
});

test('recipes inherit theme and retain row/table contract', () => {
  const chart = validateChart({
    id: 'C99',
    title: 'Test',
    question: 'Test',
    dataset: 'originalsViewing',
    template: 'radar-comparison',
    dimension: 'origin',
    series: [{ field: 'hours' }],
  });
  const rows = [
    { origin: 'A', hours: 2 },
    { origin: 'B', hours: 3 },
    { origin: 'C', hours: 5 },
  ];
  validateRows(rows, chart);
  const option = buildOption(chart, rows, true);
  assert.equal(option.series[0].type, 'radar');
  assert.equal(option.radar.shape, 'polygon');
  assert.equal(option.backgroundColor, 'transparent');
  assert.equal(option.animation, false);
  assert.equal(option.tooltip.renderMode, 'richText');
  assert.throws(() => validateRows([{ origin: 'A', hours: -1 }, ...rows.slice(1)], chart));
  const treemap = validateChart({
    id: 'C98',
    title: 'Test',
    question: 'Test',
    dataset: 'originalsViewing',
    template: 'treemap-composition',
    dimension: 'origin',
    series: [{ field: 'hours' }],
  });
  validateRows(rows, treemap);
  assert.equal(buildOption(treemap, rows).series[0].itemStyle.gapWidth, 3);
});
