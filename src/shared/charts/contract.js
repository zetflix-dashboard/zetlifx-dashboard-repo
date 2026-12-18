import { extensionFields, validateExtensions, validateExtensionRows } from './analyticsContract.js';
import { pivotModel } from './pivotModel.js';
import { datasets } from '../data/datasets.js';
import { availableLocalFilters } from '../filters/LocalFilters.js';
export const TEMPLATES = Object.freeze([
  'line',
  'bar',
  'stackedBar',
  'pivot',
  'combo',
  'scatter',
  'pie',
  'table',
  'tree',
  'waterfall',
  'funnel',
  'heatmap',
  'gantt',
  'indicator',
  'sankey',
]);
const extraFields = {
  tree: 'parent',
  waterfall: 'stepType',
  heatmap: 'category',
  sankey: 'target',
};
const singleSeries = ['pie', 'tree', 'waterfall', 'funnel', 'heatmap', 'sankey'];
export const isNumeric = (unit) => !['month', 'text'].includes(unit);
const text = (s, max = 160) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;
function keys(object, allowed) {
  if (
    !object ||
    typeof object !== 'object' ||
    Array.isArray(object) ||
    Object.keys(object).some((k) => !allowed.includes(k))
  )
    throw new Error('Неизвестное поле контракта');
}
export function validateChart(raw, catalog = datasets) {
  keys(raw, [
    'id',
    'title',
    'question',
    'dataset',
    'template',
    'dimension',
    'series',
    'columns',
    'columnBars',
    'detailFields',
    'pointLabel',
    'localFilters',
    'totals',
    'aggregation',
    'sourceTitle',
    'middleTitle',
    'targetTitle',
    'stack',
    'bubble',
    'tableOptions',
    'pivot',
    'dependency',
    'presentation',
    ...Object.values(extraFields),
  ]);
  if (!/^C(?:\d{2}|[1-9]\d{2})$/.test(raw.id) || !text(raw.title, 90) || !text(raw.question, 300))
    throw new Error('Нужны C-ID, заголовок и вопрос');
  if (!Object.hasOwn(catalog, raw.dataset))
    throw new Error('Источник не найден: создайте или исправьте отдельный источник данных');
  if (!TEMPLATES.includes(raw.template))
    throw new Error('Шаблон не поддерживается: предложите таблицу или отдельную ADMIN-задачу');
  if (raw.presentation !== undefined) {
    keys(raw.presentation, ['connectNulls', 'solidLines', 'wrapLegend', 'labels', 'horizontal']);
    if (!Object.values(raw.presentation).every((v) => typeof v === 'boolean'))
      throw new Error('Параметры оформления должны быть логическими');
    if (raw.presentation.horizontal && raw.template !== 'bar')
      throw new Error('Горизонтальная ориентация доступна только bar');
  }
  const fields = catalog[raw.dataset].fields;
  if (
    raw.localFilters !== undefined &&
    (!Array.isArray(raw.localFilters) ||
      new Set(raw.localFilters).size !== raw.localFilters.length ||
      raw.localFilters.length > 4 ||
      raw.localFilters.some((id) => typeof id !== 'string'))
  )
    throw new Error('Некорректные локальные фильтры');
  availableLocalFilters(raw, catalog);
  const validField = (f) => typeof f === 'string' && Object.hasOwn(fields, f);
  if (
    raw.detailFields !== undefined &&
    (!['bar', 'line', 'pie', 'gantt'].includes(raw.template) ||
      !Array.isArray(raw.detailFields) ||
      raw.detailFields.length > 24 ||
      new Set(raw.detailFields).size !== raw.detailFields.length ||
      raw.detailFields.some((field) => !validField(field)))
  )
    throw new Error('Некорректные поля детализации графика');
  const extra = extraFields[raw.template];
  if (
    Object.values(extraFields).some((field) => field !== extra && raw[field] !== undefined) ||
    (extra && !validField(raw[extra])) ||
    ((raw.template === 'tree' || raw.template === 'waterfall') &&
      fields[raw[extra]].unit !== 'text')
  )
    throw new Error('Некорректные поля шаблона');
  if (
    (raw.template !== 'sankey' &&
      (raw.sourceTitle !== undefined || raw.middleTitle !== undefined || raw.targetTitle !== undefined)) ||
    (raw.sourceTitle !== undefined && !text(raw.sourceTitle, 60)) ||
    (raw.middleTitle !== undefined && !text(raw.middleTitle, 60)) ||
    (raw.targetTitle !== undefined && !text(raw.targetTitle, 60))
  )
    throw new Error('Заголовки сторон доступны только Sankey');
  if (raw.template !== 'indicator' && raw.aggregation !== undefined)
    throw new Error('Агрегация поддерживается только индикатором');
  if (raw.template === 'indicator') {
    if (
      raw.dimension !== undefined ||
      raw.pointLabel !== undefined ||
      raw.columns !== undefined ||
      raw.totals !== undefined ||
      raw.columnBars !== undefined ||
      !Array.isArray(raw.series) ||
      raw.series.length !== 1
    )
      throw new Error('Индикатор требует одну числовую серию без измерения');
    keys(raw.series[0], ['field']);
    if (!validField(raw.series[0].field) || !isNumeric(fields[raw.series[0].field].unit))
      throw new Error('Индикатор требует числовое поле');
    if (raw.aggregation !== undefined && !['sum', 'avg', 'min', 'max'].includes(raw.aggregation))
      throw new Error('Неизвестная агрегация индикатора');
    if (raw.aggregation === 'sum' && fields[raw.series[0].field].unit === 'percent')
      throw new Error('Нельзя суммировать процентные показатели');
  } else if (raw.template === 'pivot') {
    // Validated by the same strict extension schema below.
  } else if (raw.template === 'table') {
    if (
      raw.pointLabel !== undefined ||
      raw.dimension !== undefined ||
      raw.series !== undefined ||
      !Array.isArray(raw.columns) ||
      (raw.totals !== undefined &&
        (!Array.isArray(raw.totals) ||
          new Set(raw.totals).size !== raw.totals.length ||
          raw.totals.some(
            (field) =>
              !validField(field) || !raw.columns.includes(field) || !isNumeric(fields[field].unit),
          ))) ||
      !raw.columns.length ||
      raw.columns.length > 32 ||
      raw.columns.some((f) => !validField(f)) ||
      new Set(raw.columns).size !== raw.columns.length ||
      (raw.columnBars !== undefined &&
        (!Array.isArray(raw.columnBars) ||
          new Set(raw.columnBars).size !== raw.columnBars.length ||
          raw.columnBars.some(
            (field) =>
              !validField(field) || !raw.columns.includes(field) || !isNumeric(fields[field].unit),
          )))
    )
      throw new Error('Некорректные столбцы таблицы');
  } else {
    if (
      raw.columns !== undefined ||
      raw.totals !== undefined ||
      raw.columnBars !== undefined ||
      (raw.pointLabel !== undefined &&
        (!['scatter', 'tree'].includes(raw.template) ||
          !validField(raw.pointLabel) ||
          fields[raw.pointLabel].unit !== 'text')) ||
      !validField(raw.dimension) ||
      !Array.isArray(raw.series) ||
      !raw.series.length ||
      raw.series.length > 6
    )
      throw new Error('Некорректные измерение или серии');
    const seen = new Set();
    for (const series of raw.series) {
      keys(series, ['field', 'type']);
      if (
        !validField(series.field) ||
        !isNumeric(fields[series.field].unit) ||
        seen.has(series.field)
      )
        throw new Error('Нужна уникальная числовая серия');
      seen.add(series.field);
      if (
        raw.template === 'combo'
          ? !['line', 'bar'].includes(series.type)
          : series.type !== undefined
      )
        throw new Error('Некорректный тип серии');
    }
    if (new Set(raw.series.map((s) => fields[s.field].unit)).size > 2)
      throw new Error('Допускаются максимум две единицы измерения');
    if (raw.presentation?.horizontal && new Set(raw.series.map((s) => fields[s.field].unit)).size !== 1)
      throw new Error('Горизонтальный bar требует одну единицу измерения');
    if (singleSeries.includes(raw.template) && raw.series.length !== 1)
      throw new Error('Шаблон требует одну числовую серию');
    if (
      ['pie', 'tree', 'waterfall', 'funnel', 'sankey'].includes(raw.template) &&
      fields[raw.dimension].unit !== 'text'
    )
      throw new Error('Шаблон требует текстовую категорию');
    if (
      raw.template === 'gantt' &&
      (raw.series.length !== 2 || fields[raw.dimension].unit !== 'text')
    )
      throw new Error('Гант требует этап, смещение и длительность');
    if (raw.template === 'sankey' && fields[raw.target].unit !== 'text')
      throw new Error('Sankey требует текстовое поле целевого сегмента');
    if (raw.template === 'scatter' && !isNumeric(fields[raw.dimension].unit))
      throw new Error('Точечная диаграмма требует числовую ось X');
    if (extra && new Set([raw.dimension, raw[extra], raw.series[0].field]).size !== 3)
      throw new Error('Шаблон требует разные поля категорий и показателя');
  }
  validateExtensions(raw, fields);
  return structuredClone(raw);
}
export function tableFields(definition) {
  if (definition.template === 'table')
    return [...new Set([...definition.columns, ...extensionFields(definition)])];
  if (definition.template === 'pivot') return extensionFields(definition);
  return [
    ...new Set(
      [
        definition.dimension,
        definition[extraFields[definition.template]],
        definition.pointLabel,
        ...extensionFields(definition),
        ...definition.series.map((s) => s.field),
        ...(definition.detailFields || []),
      ].filter(Boolean),
    ),
  ];
}

// In a three-column Sankey, identical intermediate labels denote one node.
export function sankeyDepths(rows, definition) {
  const edges = new Map(), incoming = new Map(), depths = new Map();
  for (const row of rows) {
    const from = String(row[definition.dimension]), to = String(row[definition.target]);
    for (const name of [from, to]) {
      if (!edges.has(name)) edges.set(name, []);
      if (!incoming.has(name)) incoming.set(name, 0);
    }
    edges.get(from).push(to);
    incoming.set(to, incoming.get(to) + 1);
  }
  const queue = [...incoming].filter(([, count]) => count === 0).map(([name]) => name);
  for (const name of queue) depths.set(name, 0);
  for (const name of queue) {
    for (const next of edges.get(name)) {
      depths.set(next, Math.max(depths.get(next) ?? 0, depths.get(name) + 1));
      incoming.set(next, incoming.get(next) - 1);
      if (incoming.get(next) === 0) queue.push(next);
    }
  }
  if (queue.length !== edges.size || [...depths.values()].some((depth) => depth > 2))
    throw new Error('Трёхэтапный Sankey: допустимы только ациклические потоки через три этапа');
  return depths;
}

function validateStructure(rows, definition, fields) {
  const { template, dimension, parent, category, stepType, target } = definition;
  if (template === 'indicator') {
    if (!definition.aggregation && rows.length > 1)
      throw new Error('Индикатор без агрегации требует ровно одну строку');
    return;
  }
  if (!['tree', 'waterfall', 'funnel', 'heatmap', 'sankey'].includes(template) || !rows.length)
    return;

  const metric = definition.series[0].field;
  const categoryValue = (value, field) =>
    isNumeric(fields[field].unit) ? Number(value) : String(value);
  const dimensions =
    template === 'heatmap'
      ? [dimension, category]
      : template === 'sankey'
        ? [dimension, target]
        : [dimension];
  const seen = new Set();
  for (const row of rows) {
    if (dimensions.some((field) => row[field] == null || row[field] === ''))
      throw new Error('В результате отсутствует категория');
    const key = JSON.stringify(dimensions.map((field) => categoryValue(row[field], field)));
    if (seen.has(key)) throw new Error('Категории графика должны быть уникальны');
    seen.add(key);
  }

  if (template === 'sankey') {
    const sources = new Set(rows.map((row) => String(row[dimension])));
    const targets = new Set(rows.map((row) => String(row[target])));
    if (rows.length > 100 || sources.size > 12 || targets.size > 12)
      throw new Error('Sankey: максимум 100 связей и 12 сегментов на каждой стороне');
    if (rows.some((row) => row[metric] == null || row[metric] === '' || Number(row[metric]) < 0))
      throw new Error('Sankey требует неотрицательные числовые значения потоков');
    if (definition.middleTitle) {
      sankeyDepths(rows, definition);
      for (const node of sources) {
        if (!targets.has(node)) continue;
        const input = rows.reduce((total, row) => total + (String(row[target]) === node ? Number(row[metric]) : 0), 0);
        const output = rows.reduce((total, row) => total + (String(row[dimension]) === node ? Number(row[metric]) : 0), 0);
        if (Math.abs(input - output) > 1e-8 * Math.max(1, input, output))
          throw new Error('Трёхэтапный Sankey: вход и выход промежуточного узла должны совпадать');
      }
    }
  }

  if (template === 'tree') {
    if (rows.length > 200) throw new Error('Дерево поддерживает до 200 узлов');
    const nodes = new Set(rows.map((row) => String(row[dimension])));
    const roots = rows.filter((row) => row[parent] === null);
    if (roots.length !== 1) throw new Error('Дерево требует ровно один корень с NULL родителем');
    const children = new Map();
    for (const row of rows) {
      if (row[parent] === null) continue;
      const id = String(row[parent]);
      if (!nodes.has(id)) throw new Error('Узел дерева ссылается на неизвестного родителя');
      if (!children.has(id)) children.set(id, []);
      children.get(id).push(String(row[dimension]));
    }
    const queue = [String(roots[0][dimension])];
    for (const id of queue) {
      for (const child of children.get(id) || []) queue.push(child);
    }
    if (queue.length !== nodes.size) throw new Error('Дерево содержит цикл');
  }
  if (
    template === 'waterfall' &&
    (rows.length < 2 ||
      rows[0][stepType] !== 'total' ||
      rows.at(-1)[stepType] !== 'total' ||
      rows.some(
        (row) =>
          !['total', 'delta'].includes(row[stepType]) || row[metric] == null || row[metric] === '',
      ))
  )
    throw new Error('Мост требует начальный и конечный итог, шаги total/delta и числовые суммы');
  if (
    template === 'funnel' &&
    rows.some((row) => row[metric] == null || row[metric] === '' || Number(row[metric]) < 0)
  )
    throw new Error('Воронка требует неотрицательные значения всех этапов');
}

export function validateRows(rows, definition, catalog = datasets) {
  const limit =
    definition.template === 'table' && definition.tableOptions?.pageSize
      ? 50000
      : definition.bubble?.group
        ? 20000
        : 5000;
  if (!Array.isArray(rows) || rows.length > limit)
    throw new Error('Нужно агрегировать данные источником: лимит ' + limit + ' строк');
  const fields = catalog[definition.dataset].fields;
  const columns = [
    ...new Set([
      ...tableFields(definition),
      ...tableFields(definition).flatMap((f) =>
        fields[f]?.ratio ? [fields[f].ratio.numerator, fields[f].ratio.denominator] : [],
      ),
    ]),
  ];
  for (const row of rows)
    for (const field of columns) {
      if (!Object.hasOwn(row, field)) throw new Error('В результате отсутствует поле ' + field);
      const value = row[field];
      const extended =
        definition.stack ||
        definition.bubble ||
        definition.pivot ||
        definition.tableOptions ||
        definition.dependency;
      if (
        extended &&
        value !== null &&
        (isNumeric(fields[field].unit)
          ? typeof value !== 'number' || !Number.isFinite(value)
          : typeof value !== 'string')
      )
        throw new Error('Некорректный тип значения в ' + field);
      if (typeof value === 'string' && value.length > 2000)
        throw new Error('Слишком длинное значение');
      if (value !== null && isNumeric(fields[field].unit) && !Number.isFinite(Number(value)))
        throw new Error('Некорректное число в ' + field);
    }
  validateStructure(rows, definition, fields);
  validateExtensionRows(rows, definition, fields);
  if (definition.template === 'pivot') pivotModel(definition, rows, fields);
  return rows;
}
