import { formatValue } from '../ui/format.js';
import { share, sumPresent } from './pivotModel.js';

// A category's color depends only on its name, including across different cards.
export function categoryColor(name, theme) {
  let hash = 2166136261;
  for (const char of String(name)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
  return theme.palette[hash % theme.palette.length];
}
export function stackData(d, rows) {
  const metric = d.series[0].field,
    segment = d.stack.segment;
  const categories =
    d.stack.categories || [...new Set(rows.map((r) => String(r[d.dimension])))].sort();
  const segments = [...new Set(rows.map((r) => r[segment]))].sort((a, b) =>
    a.localeCompare(b, 'ru', { numeric: true }),
  );
  const cells = new Map(
    rows.map((r) => [
      JSON.stringify([String(r[d.dimension]), r[segment]]),
      r[metric] == null ? null : Number(r[metric]),
    ]),
  );
  const totals = categories.map((x) =>
    sumPresent(segments.map((s) => cells.get(JSON.stringify([x, s])) ?? null)),
  );
  return { categories, segments, cells, totals };
}
export function stackedOption(base, d, rows, fields, theme, view = {}) {
  const data = stackData(d, rows),
    metric = d.series[0].field,
    unit = fields[metric].unit;
  const mode = view.mode || d.stack.defaultMode || d.stack.modes?.[0] || 'absolute';
  base.xAxis.data = data.categories.map((x) => formatValue(x, fields[d.dimension].unit));
  if (mode === 'percent')
    base.yAxis = [
      {
        ...base.yAxis[0],
        min: 0,
        max: 100,
        name: '%',
        axisLabel: { color: theme.axis, formatter: (v) => formatValue(v, 'percent', true) },
      },
    ];
  base.legend.selected = view.legend || {};
  base.series = data.segments.map((name) => ({
    ...base.series[0],
    name,
    type: 'bar',
    stack: 'total',
    stackStrategy: 'samesign',
    itemStyle: { color: categoryColor(name, theme) },
    label: {
      show: d.stack.labels === true,
      formatter: (p) => formatValue(p.value, mode === 'percent' ? 'percent' : unit, true),
    },
    data: data.categories.map((x, i) => {
      const absolute = data.cells.get(JSON.stringify([x, name])) ?? null;
      return {
        value: mode === 'percent' ? share(absolute, data.totals[i]) : absolute,
        absolute,
        total: data.totals[i],
        share: share(absolute, data.totals[i]),
        category: x,
        segment: name,
      };
    }),
    tooltip: {
      formatter: ({ data: cell }) =>
        [
          cell.category,
          cell.segment,
          formatValue(cell.absolute, unit),
          'Доля: ' + formatValue(cell.share, 'percent'),
          'Итого: ' + formatValue(cell.total, unit),
        ].join('\n'),
    },
  }));
  base.tooltip.trigger = 'item';
  return base;
}
export function bubblePoints(d, rows) {
  const b = d.bubble,
    y = d.series[0].field;
  const points = rows
    .filter((r) => r[d.dimension] != null && r[d.dimension] !== '' && r[y] != null && r[y] !== '')
    .map((r) => ({
      row: r,
      x: Number(r[d.dimension]),
      y: Number(r[y]),
      size: b.size && r[b.size] != null ? Number(r[b.size]) : null,
      category:
        b.color === 'category'
          ? String(r[b.colorField] ?? 'Нет категории')
          : b.color === 'sign'
            ? r[b.colorField] == null
              ? 'Нет значения'
              : r[b.colorField] > 0
                ? 'Положительные'
                : r[b.colorField] < 0
                  ? 'Отрицательные'
                  : 'Нулевые'
            : '',
      count: 1,
    }));
  if (!b.group || points.length < (b.group.threshold ?? 1000)) return points;
  const groups = new Map();
  for (const p of points) {
    const id = JSON.stringify([
      p.category,
      Math.floor(p.x / b.group.xStep),
      Math.floor(p.y / b.group.yStep),
    ]);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(p);
  }
  return [...groups.values()].map((group) =>
    group.length === 1
      ? group[0]
      : {
          row: null,
          x: group.reduce((a, p) => a + p.x, 0) / group.length,
          y: group.reduce((a, p) => a + p.y, 0) / group.length,
          size: sumPresent(group.map((p) => p.size)),
          category: group[0].category,
          count: group.length,
        },
  );
}
export function analyticalLines(d, rows) {
  return (d.bubble.lines || [])
    .map((line) => {
      const field = line.axis === 'x' ? d.dimension : d.series[0].field;
      const values = rows
        .filter(
          (r) =>
            r[d.dimension] != null &&
            r[d.dimension] !== '' &&
            r[d.series[0].field] != null &&
            r[d.series[0].field] !== '',
        )
        .map((r) => r[field])
        .filter((v) => v != null && v !== '')
        .map(Number)
        .sort((a, b) => a - b);
      let value = line.type === 'zero' ? 0 : line.value;
      if (line.type === 'mean')
        value = values.length ? values.reduce((a, v) => a + v, 0) / values.length : null;
      if (line.type === 'median')
        value = values.length
          ? (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) /
            2
          : null;
      const names = { zero: 'Ноль', median: 'Медиана', mean: 'Среднее', fixed: 'Значение' };
      return value == null
        ? null
        : {
            type: line.type,
            name: line.label || names[line.type] + ' ' + line.axis.toUpperCase(),
            [line.axis + 'Axis']: value,
            label: { formatter: '{b}: {c}' },
          };
    })
    .filter(Boolean);
}
export function bubbleDiameter(value, max, minSize = 6, maxSize = 48) {
  if (value == null || max <= 0) return minSize;
  return Math.sqrt(minSize ** 2 + (Math.max(0, value) / max) * (maxSize ** 2 - minSize ** 2));
}
export function bubbleOption(base, d, rows, fields, theme, view = {}) {
  const b = d.bubble,
    points = bubblePoints(d, rows),
    metric = d.series[0].field;
  const maximum = Math.max(0, ...points.map((p) => p.size ?? 0));
  const categories = [...new Set(points.map((p) => p.category))].sort();
  base.legend.selected = view.legend || {};
  base.series = categories.map((name) => ({
    ...base.series[0],
    name: name || fields[metric].label,
    itemStyle:
      b.color && b.color !== 'series'
        ? {
            color:
              b.color === 'sign'
                ? theme.palette[name === 'Отрицательные' ? 4 : name === 'Положительные' ? 1 : 0]
                : categoryColor(name, theme),
          }
        : undefined,
    symbolSize: (value, { data }) =>
      b.size ? bubbleDiameter(data.size, maximum, b.minSize, b.maxSize) : 9,
    data: points
      .filter((p) => p.category === name)
      .map((p) => ({
        value: [p.x, p.y],
        size: p.size,
        count: p.count,
        row: p.row,
        name: p.row ? String(p.row[d.pointLabel || b.id] ?? '') : 'Группа',
        symbol: p.count > 1 ? 'diamond' : 'circle',
        itemStyle:
          p.size === null && b.size
            ? { opacity: 0.35, borderWidth: 1, borderColor: theme.text }
            : undefined,
      })),
    tooltip: {
      formatter: ({ data: p }) =>
        [
          p.name,
          name,
          fields[d.dimension].label + ': ' + formatValue(p.value[0], fields[d.dimension].unit),
          fields[metric].label + ': ' + formatValue(p.value[1], fields[metric].unit),
          ...(b.size
            ? [fields[b.size].label + ': ' + formatValue(p.size, fields[b.size].unit)]
            : []),
          'Объектов: ' + p.count,
          ...(b.tooltip || []).map(
            (field) =>
              fields[field].label +
              ': ' +
              (p.row ? formatValue(p.row[field], fields[field].unit) : 'разные значения'),
          ),
        ]
          .filter((v) => v !== '')
          .join('\n'),
    },
  }));
  const lines = analyticalLines(d, rows);
  if (lines.length) {
    const bounds = (axis) => {
      const key = axis + 'Axis';
      const values = points.map((p) => p[axis]);
      const center = lines.find((line) => line.type === 'median' && line[key] != null)?.[key];
      if (Number.isFinite(center)) {
        // Keep the median centered without stretching a narrow slice to include zero.
        const spread = values.reduce((r, v) => Math.max(r, Math.abs(v - center)), 0);
        const radius = spread * 1.15 || Math.abs(center) * 0.1 || 1;
        return [center - radius, center + radius];
      }
      const extent = values.concat(lines.filter((l) => l[key] != null).map((l) => l[key]));
      return [Math.min(0, ...extent), Math.max(0, ...extent) || 1];
    };
    const [minX, maxX] = bounds('x');
    const [minY, maxY] = bounds('y');
    const visibleLines = lines.filter((line) =>
      line.xAxis != null
        ? line.xAxis >= minX && line.xAxis <= maxX
        : line.yAxis >= minY && line.yAxis <= maxY,
    );
    base.xAxis.min = minX;
    base.xAxis.max = maxX;
    base.yAxis[0].min = minY;
    base.yAxis[0].max = maxY;
    base.legend.data = categories.map((name) => name || fields[metric].label);
    base.series.push({
      id: 'analytics-lines',
      type: 'scatter',
      data: [],
      silent: true,
      tooltip: { show: false },
      markLine: {
        symbol: 'none',
        silent: true,
        lineStyle: { color: theme.axis },
        label: { position: 'insideEndTop', color: theme.text, textBorderWidth: 0 },
        data: visibleLines.map((line) => [
          {
            name: line.name,
            coord: line.xAxis !== undefined ? [line.xAxis, minY] : [minX, line.yAxis],
            label: {
              formatter:
                line.name +
                ': ' +
                formatValue(
                  line.xAxis ?? line.yAxis,
                  fields[line.xAxis !== undefined ? d.dimension : metric].unit,
                ),
            },
          },
          { coord: line.xAxis !== undefined ? [line.xAxis, maxY] : [maxX, line.yAxis] },
        ]),
      },
    });
  }
  if (b.zoom) {
    base.dataZoom = [
      {
        type: 'inside',
        xAxisIndex: 0,
        filterMode: 'none',
        start: view.zoom?.start ?? 0,
        end: view.zoom?.end ?? 100,
      },
      {
        type: 'inside',
        yAxisIndex: 0,
        filterMode: 'none',
        start: view.zoom?.startY ?? 0,
        end: view.zoom?.endY ?? 100,
      },
    ];
  }
  return base;
}
