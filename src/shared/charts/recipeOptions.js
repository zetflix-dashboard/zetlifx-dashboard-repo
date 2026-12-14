import { formatValue } from '../ui/format.js';

export function radarOption(definition, rows, fields, theme) {
  const unit = fields[definition.series[0].field].unit;
  const max = Math.max(
    1,
    ...rows.flatMap((row) => definition.series.map((s) => Number(row[s.field]))),
  );
  return {
    legend: { bottom: 0, textStyle: { color: theme.text } },
    radar: {
      radius: '58%',
      center: ['50%', '45%'],
      axisName: { color: theme.text },
      axisLine: { lineStyle: { color: theme.border } },
      splitLine: { lineStyle: { color: theme.grid } },
      splitArea: { show: false },
      indicator: rows.map((row) => ({
        name: formatValue(row[definition.dimension], fields[definition.dimension].unit),
        max,
      })),
    },
    tooltip: {
      formatter: ({ name, value }) =>
        [
          name,
          ...rows.map(
            (row, i) => String(row[definition.dimension]) + ': ' + formatValue(value[i], unit),
          ),
        ].join('\n'),
    },
    series: [
      {
        type: 'radar',
        symbolSize: 5,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.12 },
        data: definition.series.map(({ field }) => ({
          name: fields[field].label,
          value: rows.map((row) => Number(row[field])),
        })),
      },
    ],
  };
}

export function treemapOption(definition, rows, fields, theme) {
  const metric = definition.series[0].field;
  return {
    tooltip: { valueFormatter: (value) => formatValue(value, fields[metric].unit) },
    series: [
      {
        type: 'treemap',
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        top: 8,
        bottom: 8,
        left: 8,
        right: 8,
        label: { color: theme.tooltipText, overflow: 'truncate' },
        itemStyle: { borderColor: theme.tooltip, borderWidth: 2, gapWidth: 2 },
        data: rows.map((row) => ({
          name: String(row[definition.dimension]),
          value: Number(row[metric]),
        })),
      },
    ],
  };
}

// Only geometry/opacity can be customized; theme, tooltips, events and data are protected.
export function applyRecipe(option, definition) {
  const style = definition.visualStyle;
  if (!style) return option;
  for (const series of option.series) {
    if (style.lineWidth !== undefined && ['line', 'radar'].includes(series.type))
      series.lineStyle = { ...series.lineStyle, width: style.lineWidth };
    if (
      style.symbolSize !== undefined &&
      ['line', 'scatter', 'tree', 'radar'].includes(series.type)
    )
      series.symbolSize = style.symbolSize;
    if (style.areaOpacity !== undefined && ['line', 'radar'].includes(series.type))
      series.areaStyle = { opacity: style.areaOpacity };
    if (style.barMaxWidth !== undefined && series.type === 'bar')
      series.barMaxWidth = style.barMaxWidth;
    if (series.type === 'pie')
      series.radius = [(style.innerRadius ?? 45) + '%', (style.outerRadius ?? 71) + '%'];
    if (series.type === 'tree' && style.orientation !== undefined)
      series.orient = style.orientation;
    if (series.type === 'funnel' && style.gap !== undefined) series.gap = style.gap;
    if (series.type === 'treemap' && style.gap !== undefined)
      series.itemStyle = { ...series.itemStyle, gapWidth: style.gap };
  }
  if (definition.template === 'radar') {
    if (style.shape !== undefined) option.radar.shape = style.shape;
    if (style.radius !== undefined) option.radar.radius = style.radius + '%';
  }
  return option;
}
