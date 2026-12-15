import test from 'node:test';
import assert from 'node:assert/strict';
import * as echarts from 'echarts';
import { fields, definitions as defs, data, catalog } from './fixtures/analytics.js';
import { validateChart, validateRows } from '../src/shared/charts/contract.js';
import { buildOption, chartTheme } from '../src/shared/charts/templates.js';
import {
  categoryColor,
  analyticalLines,
  bubblePoints,
  bubbleDiameter,
} from '../src/shared/charts/analyticalOptions.js';
import { pivotModel, heatStrength } from '../src/shared/charts/pivotModel.js';
import { tableModel } from '../src/shared/charts/analyticalTable.js';
import { validateViewState } from '../src/shared/charts/ViewState.js';
import { validateWorkspace } from '../src/layout/WorkspaceStore.js';
import { formatValue } from '../src/shared/ui/format.js';
const clone = (x) => structuredClone(x);
const option = (name, state = {}, rows = data[name], definition = defs[name]) =>
  buildOption(definition, rows, true, chartTheme(), null, state, catalog);
for (const name of Object.keys(defs))
  test(name + ': declaration and bounded source pass the shared validator', () => {
    assert.deepEqual(validateChart(defs[name], catalog), defs[name]);
    assert.equal(validateRows(data[name], defs[name], catalog), data[name]);
  });
test('extensions reject unknown parameters, executable hooks, incorrect units and combinations', () => {
  for (const [name, change] of [
    ['stack', { stack: { ...defs.stack.stack, formatter: 'alert(1)' } }],
    ['stack', { stack: { ...defs.stack.stack, segment: 'value' } }],
    ['bubble', { bubble: { size: 'label' } }],
    ['bubble', { bubble: { minSize: 100, maxSize: 10 } }],
    ['bubble', { bubble: { color: 'category', colorField: 'x' } }],
    ['bubble', { bubble: { lines: [{ axis: 'x', type: 'eval' }] } }],
    ['table', { columns: [...defs.table.columns, 'x'] }],
    ['table', { tableOptions: { pageSize: 10000 } }],
    ['tree', { dependency: { unit: 'value' } }],
    ['pivot', { pivot: { ...defs.pivot.pivot, rows: ['value'] } }],
    ['table', { bubble: {} }],
  ])
    assert.throws(() => validateChart({ ...defs[name], ...change }, catalog));
});
test('stacked percentages use complete totals, zero denominator and missing periods remain missing', () => {
  const o = option('stack', { mode: 'percent', legend: { 'Сегмент 0': false } });
  assert.equal(o.series.length, 8);
  assert.ok(Math.abs(o.series.reduce((sum, s) => sum + s.data[0].value, 0) - 100) < 1e-10);
  assert.equal(o.series[0].data[0].total, 36);
  assert.equal(o.series[0].data[1].value, null);
  assert.equal(o.series[0].data[2].value, null);
  assert.equal(o.legend.selected['Сегмент 0'], false);
  assert.match(o.series[0].tooltip.formatter({ data: o.series[0].data[0] }), /Итого/);
  assert.equal(o.series[0].stackStrategy, 'samesign');
  assert.equal(categoryColor('Общий', chartTheme()), categoryColor('Общий', chartTheme()));
  assert.throws(
    () => validateRows([...data.stack, data.stack[0]], defs.stack, catalog),
    /дубликаты/,
  );
  assert.throws(
    () => validateRows([{ ...data.stack[0], value: -1 }], defs.stack, catalog),
    /неотрицательные/,
  );
  const absolute = { ...defs.stack, stack: { segment: 'segment' } };
  validateRows([{ ...data.stack[0], value: -1 }], absolute, catalog);
  assert.equal(
    option('stack', {}, [{ ...data.stack[0], value: -1 }], absolute).series[0].data[0].value,
    -1,
  );
  const nonadd = {
    ...catalog,
    stack: { ...catalog.stack, fields: { ...fields, value: { ...fields.value, additive: false } } },
  };
  assert.throws(() => validateChart(defs.stack, nonadd), /аддитивный/);
});
test('bubble area, color-safe spatial grouping, counts and raw-point lines are deterministic', () => {
  const points = bubblePoints(defs.bubble, data.bubble);
  assert.equal(points.length, 3);
  assert.equal(points[0].count, 2);
  assert.equal(points[0].x, 1.5);
  assert.equal(points[0].y, 1.5);
  assert.equal(points[0].size, 30);
  assert.equal(
    points.reduce((sum, p) => sum + p.count, 0),
    4,
  );
  assert.equal(analyticalLines(defs.bubble, data.bubble)[0].xAxis, 1.5);
  assert.equal(analyticalLines(defs.bubble, data.bubble)[1].yAxis, 1);
  assert.equal(bubbleDiameter(null, 10), 6);
  assert.equal(bubbleDiameter(0, 10), 6);
  assert.equal(bubbleDiameter(10, 10), 48);
  assert.ok(Math.abs(bubbleDiameter(5, 10) ** 2 - (6 ** 2 + 48 ** 2) / 2) < 1e-9);
  assert.throws(
    () => validateRows([{ ...data.bubble[0], size: -1 }], defs.bubble, catalog),
    /размер/,
  );
  assert.throws(() => validateRows([data.bubble[0], data.bubble[0]], defs.bubble, catalog), /ID/);
  assert.throws(
    () => validateRows(Array(20001).fill(data.bubble[0]), defs.bubble, catalog),
    /агрегировать/,
  );
  const o = option('bubble');
  assert.equal(o.dataZoom.length, 2);
  assert.equal(o.series[0].data[0].symbol, 'diamond');
  assert.equal(o.series[0].data[0].count, 2);
});
test('table sorts/searches the full 20000 rows, computes ratios from trusted atoms and bounds pages', () => {
  const model = tableModel(defs.table, data.table, fields, {
    sort: { field: 'value', direction: 'descending' },
  });
  assert.equal(model.rows[0].values.value, 19999);
  assert.equal(model.totals.value, 199990000);
  assert.equal(model.totals.ratio, 4999.75);
  const filtered = tableModel(defs.table, data.table, fields, { search: '19999' });
  assert.equal(filtered.count, 1);
  assert.equal(filtered.totals.ratio, 9999.5);
  assert.throws(() => validateRows(Array(50001).fill(data.table[0]), defs.table, catalog), /лимит/);
  assert.throws(
    () => validateRows(data.table, { ...defs.table, tableOptions: undefined }, catalog),
    /лимит/,
  );
});
test('hierarchies sort siblings, total leaves once and reject cycles, duplicates, bad parents/depth', () => {
  const model = tableModel(defs.hierarchy, data.hierarchy, fields, {
    expanded: ['r', 'b'],
    sort: { field: 'value', direction: 'descending' },
  });
  assert.deepEqual(
    model.rows.map((r) => r.id),
    ['r', 'b', 'b1', 'a'],
  );
  assert.equal(model.totals.value, 30);
  for (const rows of [
    [...data.hierarchy, data.hierarchy[0]],
    [{ ...data.hierarchy[0], parent: 'x' }],
    [{ ...data.hierarchy[0], parent: 'r' }],
  ])
    assert.throws(() => validateRows(rows, defs.hierarchy, catalog));
  assert.throws(
    () =>
      validateRows(
        data.hierarchy,
        {
          ...defs.hierarchy,
          tableOptions: { hierarchy: { ...defs.hierarchy.tableOptions.hierarchy, maxDepth: 2 } },
        },
        catalog,
      ),
    /уровней/,
  );
});
test('nonadditive table totals come from exactly one source total or approved ratio', () => {
  const d = {
    ...defs.hierarchy,
    columns: ['label', 'distinct'],
    totals: ['distinct'],
    tableOptions: { totalKind: 'kind', pageSize: 25 },
  };
  validateChart(d, catalog);
  const rows = [
    { label: 'А', distinct: 5, kind: 'detail' },
    { label: 'Б', distinct: 5, kind: 'detail' },
    { label: null, distinct: 7, kind: 'total' },
  ];
  validateRows(rows, d, catalog);
  assert.equal(tableModel(d, rows, fields).totals.distinct, 7);
  assert.throws(() => validateRows(rows.slice(0, 2), d, catalog), /итог/);
  assert.throws(
    () => validateChart({ ...d, tableOptions: { ...d.tableOptions, search: true } }, catalog),
    /числитель/,
  );
});
test('pivot builds dynamic multilevel columns, preserves holes and avoids parent double counting', () => {
  const rows = [...data.pivot, { region: 'Север', label: null, segment: 'Один', value: 10 }];
  const model = pivotModel(defs.pivot, rows, fields);
  assert.equal(model.columns.length, 3);
  assert.equal(model.rows.length, 5);
  assert.equal(model.total.values[model.columns[2].id], 38);
  const leaf = model.rows.find((r) => r.label === 'А');
  const missing = model.columns.find((c) => c.category === 'Два');
  assert.equal(leaf.values[missing.id], null);
  const pct = pivotModel(defs.pivot, rows, fields, 'grand');
  assert.equal(pct.total.values[model.columns[2].id], 100);
  assert.equal(pct.rows.find((r) => r.label === 'А').values[model.columns[2].id], (10 / 38) * 100);
  const zero = pivotModel(defs.pivot, [{ ...data.pivot[0], value: 0 }], fields, 'row');
  assert.equal(zero.rows[0].values[zero.columns[0].id], null);
  assert.throws(() => validateRows([...rows, rows[0]], defs.pivot, catalog), /дубликаты/);
  assert.throws(
    () => validateRows([{ ...rows[0], region: null }], defs.pivot, catalog),
    /суффиксы/,
  );
  assert.throws(
    () =>
      validateRows(rows, { ...defs.pivot, pivot: { ...defs.pivot.pivot, maxCells: 2 } }, catalog),
    /лимит/,
  );
  assert.equal(heatStrength(-5, 10), 0.5);
  assert.equal(heatStrength(null, 10), 0);
});
test('pivot rejects unauthorized normalization and missing nonadditive totals; accepts source percentages', () => {
  const d = {
    ...defs.pivot,
    pivot: { ...defs.pivot.pivot, measures: ['distinct'], modes: ['absolute'] },
  };
  assert.throws(
    () => validateChart({ ...d, pivot: { ...d.pivot, modes: ['row'] } }, catalog),
    /Нормализация/,
  );
  assert.throws(
    () =>
      validateRows(
        data.pivot.map((r) => ({ ...r, distinct: 2 })),
        d,
        catalog,
      ),
    /Неаддитивный/,
  );
  const nonaddRows = [
    { region: 'Север', label: 'А', segment: 'Один', distinct: 5 },
    { region: 'Север', label: null, segment: 'Один', distinct: 5 },
    { region: 'Север', label: null, segment: null, distinct: 5 },
    { region: 'Север', label: 'А', segment: null, distinct: 5 },
    { region: null, label: null, segment: 'Один', distinct: 5 },
    { region: null, label: null, segment: null, distinct: 5 },
  ];
  validateRows(nonaddRows, d, catalog);
  assert.equal(pivotModel(d, nonaddRows, fields).total.values['[null,"distinct"]'], 5);
});
test('tree renders mixed units, ordered operators and plain-text descriptions/formulas', () => {
  const o = option('tree');
  const series = o.series[0];
  assert.equal(series.type, 'custom');
  assert.equal(series.data[1].name, 'Выручка');
  const card = series
    .renderItem({ dataIndex: 1, context: {} }, { getWidth: () => 900, getHeight: () => 600 })
    .children.find((child) => child.name === 'metric-card');
  assert.match(card.children[2].style.text, /₽\/чел/);
  assert.match(o.tooltip.formatter({ dataIndex: 0 }), /Выручка − затраты/);
  for (const patch of [
    { unit: 'html' },
    { operator: 'eval' },
    { order: -1 },
    { category: 'customCSS' },
  ])
    assert.throws(() =>
      validateRows([{ ...data.tree[0], ...patch }, ...data.tree.slice(1)], defs.tree, catalog),
    );
  assert.throws(
    () =>
      validateRows([data.tree[0], data.tree[1], { ...data.tree[2], order: 0 }], defs.tree, catalog),
    /порядок/,
  );
  assert.equal(formatValue(4, 'hours'), '4 ч');
});
test('view preferences round-trip through workspace validation without migrating old widgets', () => {
  const d = defs.table;
  const viewState = {
    sort: { field: 'value', direction: 'descending' },
    hiddenColumns: ['size'],
    search: 'А',
  };
  const widget = { instanceId: 'test', chartId: d.id, x: 0, y: 0, w: 12, h: 5, viewState };
  const raw = {
    version: 2,
    activeId: 'one',
    spaces: [{ id: 'one', title: 'Тест', widgets: [widget] }],
  };
  assert.deepEqual(
    validateWorkspace(raw, () => d, catalog).spaces[0].widgets[0].viewState,
    viewState,
  );
  assert.throws(() => validateViewState(defs.stack, { mode: 'row' }));
  assert.throws(() => validateViewState(d, { hiddenColumns: ['sql'] }));
  assert.throws(() => validateViewState(defs.bubble, { zoom: { start: 99, end: 1 } }));
  assert.throws(() => validateViewState(d, { html: 'x' }));
});
for (const name of ['stack', 'bubble', 'tree'])
  test(name + ': production ECharts option renders in SVG SSR', () => {
    const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 900, height: 600 });
    try {
      chart.setOption(option(name));
      assert.match(chart.renderToSVGString(), /<svg/);
    } finally {
      chart.dispose();
    }
  });

test('all extensions preserve empty-state results and reject nonnumeric empty strings', () => {
  for (const [name, definition] of Object.entries(defs))
    assert.deepEqual(validateRows([], definition, catalog), []);
  assert.throws(() => validateRows([{ ...data.stack[0], value: '' }], defs.stack, catalog), /тип/);
});
test('sourcePercent pivot shows source percentages without summation or normalization', () => {
  const percentFields = { ...fields, distinct: { label: 'Доля', unit: 'percent' } };
  const percentCatalog = { ...catalog, pivot: { ...catalog.pivot, fields: percentFields } };
  const d = {
    ...defs.pivot,
    pivot: {
      rows: ['region'],
      column: 'segment',
      measures: ['distinct'],
      modes: ['sourcePercent'],
    },
  };
  const rows = [{ region: 'А', segment: 'S', distinct: 42.5 }];
  validateChart(d, percentCatalog);
  validateRows(rows, d, percentCatalog);
  const model = pivotModel(d, rows, percentFields);
  assert.equal(model.rows[0].values[model.columns[0].id], 42.5);
  assert.equal(model.columns[0].unit, 'percent');
});
test('bubble analytics exclude incomplete coordinate pairs and require additive group sizes', () => {
  const rows = [...data.bubble, { ...data.bubble[0], id: 'missing', x: 900, y: null }];
  assert.equal(analyticalLines(defs.bubble, rows)[0].xAxis, 1.5);
  const d = { ...defs.bubble, bubble: { ...defs.bubble.bubble, size: 'ratio' } };
  assert.throws(() => validateChart(d, catalog), /аддитивный/);
  const signs = option('bubble', {}, data.bubble, {
    ...defs.bubble,
    bubble: { color: 'sign', colorField: 'value' },
  });
  assert.equal(signs.series.length, 4);
});
