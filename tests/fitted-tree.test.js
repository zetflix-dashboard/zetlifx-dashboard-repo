import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateChart } from '../src/shared/charts/contract.js';
import { buildOption, chartTheme } from '../src/shared/charts/templates.js';
import { arrangeTree, treeViewport, treeWheelZoom } from '../src/shared/charts/fittedTree.js';
import source from '../src/shared/data/sources/profitTreeFull.js';

const chart = (dir) => JSON.parse(readFileSync('src/charts/' + dir + '/chart.json', 'utf8'));
const fitted = chart('C59-profit-tree-fit');
const catalog = { profitTreeFull: source };

test('C59 uses the fitted renderer and preserves the dependency contract', () => {
  validateChart(fitted, catalog);
  const invalid = structuredClone(fitted);
  invalid.dependency.autoFit = 'true';
  assert.throws(() => validateChart(invalid, catalog), /Неизвестное поле/);
  const rows = [
    { node: 'profit', parent: null, label: 'Операционная прибыль', operator: '-', node_order: 0 },
    { node: 'opex', parent: 'profit', label: 'Операционные расходы', operator: '+', node_order: 1 },
    { node: 'gross', parent: 'profit', label: 'Валовая прибыль', operator: '-', node_order: 0 },
  ].map((row) => ({ ...row, unit: 'rub', value: null }));
  const option = (d, reduce) => buildOption(d, rows, reduce, chartTheme(), null, {}, catalog);
  assert.equal(option(fitted, true).animation, false);
  const animated = option(fitted, false);
  assert.ok(animated.animation && animated.animationDurationUpdate > 0);
  const series = animated.series[0];
  assert.equal(series.type, 'custom');
  assert.deepEqual(
    series.data.map((item) => item.id),
    ['profit', 'gross', 'opex'],
  );
  const graphics = series.data.map((_, dataIndex) =>
    series.renderItem({ dataIndex, context: {} }, { getWidth: () => 800, getHeight: () => 500 }),
  );
  const cards = graphics.map((group) =>
    group.children.find((child) => child.name === 'metric-card'),
  );
  const operator = graphics[2].children.find((child) => child.name === 'operand-operator');
  assert.equal(operator.children[1].style.text, '−');
  assert.equal(operator.x, (cards[1].x + cards[2].x) / 2);
  assert.equal(operator.y, cards[1].y);
  assert.ok(cards[1].y > cards[0].y);
  assert.ok(cards[1].x < cards[2].x);
  assert.ok(
    cards.every((card) => card.children.every((child) => child.name !== 'operand-operator')),
  );
  assert.equal(cards[2].children[1].style.text.replace('\n', ' '), 'Операционные расходы');
  assert.deepEqual(cards[2].transition, ['x', 'y', 'scaleX', 'scaleY']);
});

test('visible cards at each depth stay apart and inside the plot as adjacent branches open', () => {
  const branch = (id, ...children) => ({ id, children, row: {} });
  const root = branch(
    'root',
    branch('a', branch('a1'), branch('a2', branch('a21'), branch('a22'))),
    branch('b', branch('b1'), branch('b2')),
    branch('c'),
  );
  const keys = ['root', 'a', 'a2', 'b'];
  const { width: w, height: h } = arrangeTree(root, {}, { treeDepth: 0 });
  for (let mask = 0; mask < 2 ** keys.length; mask++) {
    const expanded = keys.filter((_, i) => mask & (1 << i));
    const layout = arrangeTree(root, {}, { expanded });
    const visible = layout.items.filter((node) => !node.hidden);
    assert.equal(layout.items.length, 10);
    if (!expanded.includes('root')) assert.equal(visible.length, 1);
    for (const [width, height] of [
      [320, 600],
      [1440, 800],
      [540, 250],
    ]) {
      const { scale, x, y } = treeViewport(layout, width, height);
      for (const node of visible) {
        assert.ok(x + (node.x - w / 2) * scale >= 0 && x + (node.x + w / 2) * scale <= width);
        assert.ok(y + (node.y - h / 2) * scale >= 0 && y + (node.y + h / 2) * scale <= height);
        for (const other of visible)
          if (node !== other)
            assert.ok(Math.abs(node.x - other.x) > w || Math.abs(node.y - other.y) > h);
      }
    }
  }
});

test('tree wheel zoom is responsive, reversible, bounded and consistent across wheel delta units', () => {
  const enlarged = treeWheelZoom(1, -100);
  assert.ok(enlarged > 1.5 && enlarged < 2);
  assert.ok(Math.abs(treeWheelZoom(enlarged, 100) - 1) < 1e-12);
  assert.equal(treeWheelZoom(1, -1, 1), treeWheelZoom(1, -16));
  assert.equal(treeWheelZoom(1, -1, 2, 600), treeWheelZoom(1, -600));
  assert.equal(treeWheelZoom(1, -100000), 10);
  assert.equal(treeWheelZoom(1, 100000), 0.2);
});
