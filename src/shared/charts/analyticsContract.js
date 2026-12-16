// Strict declarative extensions. Only trusted dataset metadata can authorize aggregation.
export const UNITS = Object.freeze([
  'number',
  'rub',
  'percent',
  'users',
  'purchases',
  'hours',
  'rubPerUser',
  'rubPerHour',
]);
export const MODES = Object.freeze(['absolute', 'row', 'column', 'grand', 'sourcePercent']);
export const numeric = (field) => field && !['text', 'month'].includes(field.unit);
export const additive = (field) => field?.additive === true && field.unit !== 'percent';
export function objectKeys(value, allowed) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !allowed.includes(key))
  )
    throw new Error('Неизвестное поле контракта');
}
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const unique = (list, max, check) =>
  Array.isArray(list) &&
  list.length > 0 &&
  list.length <= max &&
  new Set(list).size === list.length &&
  list.every(check);
export function extensionFields(d) {
  return [
    ...new Set(
      [
        d.stack?.segment,
        ...(d.pivot?.rows || []),
        d.pivot?.column,
        ...(d.pivot?.measures || []),
        d.bubble?.size,
        d.bubble?.colorField,
        d.bubble?.id,
        ...(d.bubble?.tooltip || []),
        ...Object.values(d.tableOptions?.hierarchy || {}).filter((v) => typeof v === 'string'),
        d.tableOptions?.totalKind,
        ...Object.values(d.tableOptions?.nullText || {}),
        ...['unit', 'order', 'description', 'formula', 'operator', 'category'].map(
          (key) => d.dependency?.[key],
        ),
      ].filter(Boolean),
    ),
  ];
}
export function validateExtensions(d, fields) {
  const field = (name) => typeof name === 'string' && Object.hasOwn(fields, name);
  const numberField = (name) => field(name) && numeric(fields[name]);
  const textField = (name) => field(name) && fields[name].unit === 'text';
  const fail = (message) => {
    throw new Error(message);
  };
  for (const [option, template] of [
    ['stack', 'stackedBar'],
    ['bubble', 'scatter'],
    ['tableOptions', 'table'],
    ['pivot', 'pivot'],
    ['dependency', 'tree'],
  ]) {
    if (d[option] !== undefined && d.template !== template)
      fail('Параметры не соответствуют шаблону');
  }
  if (d.template === 'stackedBar') {
    objectKeys(d.stack, ['segment', 'modes', 'defaultMode', 'labels', 'categories']);
    const s = d.stack;
    if (
      !textField(s.segment) ||
      !field(d.dimension) ||
      numeric(fields[d.dimension]) ||
      d.series?.length !== 1 ||
      new Set([s.segment, d.dimension, d.series[0].field]).size !== 3
    )
      fail('stackedBar требует измерение, сегмент и показатель');
    if (
      s.modes !== undefined &&
      !unique(s.modes, 2, (mode) => ['absolute', 'percent'].includes(mode))
    )
      fail('Некорректные режимы накопления');
    if (s.defaultMode !== undefined && !(s.modes || ['absolute']).includes(s.defaultMode))
      fail('Некорректный начальный режим');
    if ((s.modes || ['absolute']).includes('percent') && !additive(fields[d.series[0].field]))
      fail('Процентное накопление требует аддитивный показатель');
    if (s.labels !== undefined && typeof s.labels !== 'boolean') fail('Некорректные подписи');
    if (
      s.categories !== undefined &&
      !unique(s.categories, 500, (v) => typeof v === 'string' && v.length > 0 && v.length <= 160)
    )
      fail('Некорректные категории оси');
  }
  if (d.bubble !== undefined) {
    const b = d.bubble;
    objectKeys(b, [
      'size',
      'minSize',
      'maxSize',
      'color',
      'colorField',
      'id',
      'tooltip',
      'lines',
      'group',
      'zoom',
    ]);
    if (d.series.length !== 1) fail('Расширенный scatter требует одну серию');
    if (b.size !== undefined && !numberField(b.size)) fail('Размер должен быть числовым');
    if (!integer(b.minSize ?? 6, 1, 100) || !integer(b.maxSize ?? 48, b.minSize ?? 6, 150))
      fail('Некорректный диапазон размеров');
    if (b.color !== undefined && !['category', 'sign', 'series'].includes(b.color))
      fail('Неизвестное цветовое кодирование');
    if (
      b.color === 'category'
        ? !textField(b.colorField)
        : b.color === 'sign'
          ? !numberField(b.colorField)
          : b.colorField !== undefined
    )
      fail('Некорректное поле цвета');
    if (b.id !== undefined && !textField(b.id)) fail('Идентификатор должен быть текстовым');
    if (b.tooltip !== undefined && !unique(b.tooltip, 12, field))
      fail('Некорректные поля подсказки');
    if (b.zoom !== undefined && typeof b.zoom !== 'boolean') fail('Некорректный zoom');
    if (b.lines !== undefined && (!Array.isArray(b.lines) || b.lines.length > 16))
      fail('Не более 16 линий');
    for (const line of b.lines || []) {
      objectKeys(line, ['axis', 'type', 'value', 'label']);
      if (
        !['x', 'y'].includes(line.axis) ||
        !['zero', 'median', 'mean', 'fixed'].includes(line.type) ||
        (line.type === 'fixed'
          ? typeof line.value !== 'number' || !Number.isFinite(line.value)
          : line.value !== undefined) ||
        (line.label !== undefined &&
          (typeof line.label !== 'string' || !line.label.trim() || line.label.length > 60))
      )
        fail('Некорректная аналитическая линия');
    }
    if (b.group !== undefined) {
      objectKeys(b.group, ['xStep', 'yStep', 'threshold']);
      if (
        ![b.group.xStep, b.group.yStep].every(
          (v) => typeof v === 'number' && Number.isFinite(v) && v > 0,
        ) ||
        !integer(b.group.threshold ?? 1000, 2, 20000) ||
        (b.size && !additive(fields[b.size]))
      )
        fail('Группировка требует шаг сетки и аддитивный размер');
    }
  }
  if (d.tableOptions !== undefined) {
    const t = d.tableOptions;
    objectKeys(t, [
      'pageSize',
      'search',
      'count',
      'columnVisibility',
      'sticky',
      'hierarchy',
      'totalKind',
      'format',
      'defaultHiddenColumns',
      'nullText',
      'precision',
      'barMax',
      'barMin',
    ]);
    for (const key of ['precision', 'barMax', 'barMin']) {
      if (t[key] !== undefined) {
        objectKeys(t[key], d.columns);
        for (const [field, value] of Object.entries(t[key]))
          if (!numberField(field) || (key === 'precision' ? !integer(value, 0, 6) : typeof value !== 'number' || !Number.isFinite(value) || value <= 0))
            fail('Некорректная точность или шкала столбца');
      }
    }
    for (const [field, value] of Object.entries(t.barMin || {}))
      if (value >= (t.barMax?.[field] ?? Infinity)) fail('Минимум должен быть меньше максимума');
    if (t.pageSize !== undefined && ![25, 50, 100, 200].includes(t.pageSize))
      fail('Недопустимый размер страницы');
    for (const key of ['search', 'count', 'columnVisibility'])
      if (t[key] !== undefined && typeof t[key] !== 'boolean') fail('Нужен логический параметр');
    if (t.sticky !== undefined && !integer(t.sticky, 0, Math.min(4, d.columns.length)))
      fail('Некорректное закрепление');
    if (t.totalKind !== undefined && !textField(t.totalKind))
      fail('Нужно текстовое поле типа строки');
    if (t.hierarchy !== undefined) {
      objectKeys(t.hierarchy, ['id', 'parent', 'label', 'maxDepth']);
      if (
        ![t.hierarchy.id, t.hierarchy.parent, t.hierarchy.label].every(textField) ||
        t.hierarchy.id === t.hierarchy.parent ||
        !d.columns.includes(t.hierarchy.label) ||
        !integer(t.hierarchy.maxDepth ?? 12, 1, 20)
      )
        fail('Некорректная иерархия');
    }
    if (
      t.defaultHiddenColumns !== undefined &&
      (!t.columnVisibility ||
        !Array.isArray(t.defaultHiddenColumns) ||
        new Set(t.defaultHiddenColumns).size !== t.defaultHiddenColumns.length ||
        t.defaultHiddenColumns.length >= d.columns.length ||
        t.defaultHiddenColumns.some((field) => !d.columns.includes(field)))
    )
      fail('Некорректные скрытые по умолчанию столбцы');
    if (t.nullText !== undefined) {
      objectKeys(t.nullText, d.columns);
      if (!Object.values(t.nullText).every(textField))
        fail('Текст NULL требует текстовое поле источника');
    }
    if (t.format !== undefined) {
      objectKeys(t.format, d.columns);
      for (const [name, rule] of Object.entries(t.format)) {
        objectKeys(rule, ['type', 'low', 'high']);
        if (
          !numberField(name) ||
          !['bar', 'heat', 'sign', 'threshold'].includes(rule.type) ||
          (rule.type === 'threshold'
            ? ![rule.low, rule.high].every((v) => typeof v === 'number' && Number.isFinite(v)) ||
              rule.low > rule.high
            : rule.low !== undefined || rule.high !== undefined)
        )
          fail('Некорректное условное форматирование');
      }
    }
    for (const name of d.totals || []) {
      if (!t.totalKind && !canAggregate(fields[name], fields))
        fail('Итог требует аддитивность, утверждённое отношение или итог источника');
      if (t.search && t.totalKind && !canAggregate(fields[name], fields))
        fail('Поиск с неаддитивным итогом требует утверждённые числитель и знаменатель');
    }
  }
  if (d.template === 'pivot') {
    const p = d.pivot;
    objectKeys(p, [
      'rows',
      'column',
      'measures',
      'modes',
      'defaultMode',
      'rowTotals',
      'columnTotals',
      'subtotals',
      'heat',
      'maxRows',
      'maxColumns',
      'maxCells',
      'compactHeaders',
      'precision',
    ]);
    if (p.compactHeaders !== undefined && typeof p.compactHeaders !== 'boolean') fail('Некорректные заголовки');
    if (p.precision !== undefined && !integer(p.precision, 0, 6)) fail('Некорректная точность');
    if (
      !unique(p.rows, 8, textField) ||
      !textField(p.column) ||
      !unique(p.measures, 6, numberField) ||
      new Set([...p.rows, p.column, ...p.measures]).size !== p.rows.length + 1 + p.measures.length
    )
      fail('Некорректные поля pivot');
    if (
      d.dimension !== undefined ||
      d.series !== undefined ||
      d.columns !== undefined ||
      d.pointLabel !== undefined ||
      d.totals !== undefined ||
      d.columnBars !== undefined
    )
      fail('pivot использует только поля pivot');
    const modes = p.modes || ['absolute'];
    if (!unique(modes, 5, (v) => MODES.includes(v)) || !modes.includes(p.defaultMode || modes[0]))
      fail('Некорректные режимы pivot');
    if (
      modes.some((mode) => ['row', 'column', 'grand'].includes(mode)) &&
      p.measures.some((name) => !additive(fields[name]) || fields[name].normalize !== true)
    )
      fail('Нормализация требует явно разрешённую аддитивность');
    if (
      modes.includes('sourcePercent') &&
      p.measures.some((name) => fields[name].unit !== 'percent')
    )
      fail('Готовые проценты требуют процентную единицу');
    for (const key of ['rowTotals', 'columnTotals', 'subtotals'])
      if (p[key] !== undefined && typeof p[key] !== 'boolean') fail('Некорректные итоги pivot');
    if (p.heat !== undefined && !['table', 'row', 'column'].includes(p.heat))
      fail('Некорректная тепловая шкала');
    for (const [key, min, max, fallback] of [
      ['maxRows', 1, 2000, 2000],
      ['maxColumns', 1, 100, 100],
      ['maxCells', 1, 50000, 50000],
    ])
      if (!integer(p[key] ?? fallback, min, max)) fail('Некорректный лимит pivot');
  }
  if (d.dependency !== undefined) {
    objectKeys(d.dependency, [
      'unit',
      'order',
      'description',
      'formula',
      'operator',
      'category',
      'initialDepth',
    ]);
    for (const key of ['unit', 'description', 'formula', 'operator', 'category'])
      if (d.dependency[key] !== undefined && !textField(d.dependency[key]))
        fail('Некорректное поле узла');
    if (d.dependency.order !== undefined && !numberField(d.dependency.order))
      fail('Нужен числовой порядок');
    if (!integer(d.dependency.initialDepth ?? 2, 0, 20)) fail('Некорректная глубина дерева');
  }
}
export function canAggregate(meta, fields) {
  return (
    additive(meta) ||
    (meta?.ratio &&
      numeric(fields[meta.ratio.numerator]) &&
      numeric(fields[meta.ratio.denominator]) &&
      additive(fields[meta.ratio.numerator]) &&
      additive(fields[meta.ratio.denominator]) &&
      Number.isFinite(meta.ratio.scale ?? 1))
  );
}
export function aggregate(rows, name, fields) {
  const sum = (field) => {
    const values = rows.map((r) => r[field]).filter((v) => v != null && v !== '');
    return values.length ? values.reduce((a, v) => a + Number(v), 0) : null;
  };
  const meta = fields[name];
  if (additive(meta)) return sum(name);
  if (canAggregate(meta, fields)) {
    const n = sum(meta.ratio.numerator),
      d = sum(meta.ratio.denominator);
    return n == null || d == null || d === 0 ? null : (n / d) * (meta.ratio.scale ?? 1);
  }
  return null;
}
export function hierarchyRows(rows, { id, parent, maxDepth = 12 }, singleRoot = false) {
  const nodes = new Map();
  for (const row of rows) {
    if (typeof row[id] !== 'string' || !row[id] || nodes.has(row[id]))
      throw new Error('Дубликат или некорректный ID иерархии');
    nodes.set(row[id], { row, id: row[id], children: [], depth: 0 });
  }
  const roots = [];
  for (const node of nodes.values()) {
    const p = node.row[parent];
    if (p === null) roots.push(node);
    else if (!nodes.has(p)) throw new Error('Неизвестная ссылка родителя');
    else nodes.get(p).children.push(node);
  }
  if (singleRoot && roots.length !== 1) throw new Error('Нужен единственный корень');
  const queue = [...roots];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    if (node.depth >= maxDepth) throw new Error('Превышен лимит уровней');
    for (const child of node.children) {
      child.depth = node.depth + 1;
      queue.push(child);
    }
  }
  if (queue.length !== rows.length) throw new Error('Иерархия содержит цикл');
  return { roots, nodes };
}
export function validateExtensionRows(rows, d, fields) {
  if (!rows.length) return;
  if (d.template === 'stackedBar') {
    const seen = new Set(),
      segments = new Set();
    for (const r of rows) {
      if (r[d.dimension] == null || r[d.stack.segment] == null || r[d.stack.segment] === '')
        throw new Error('Отсутствует категория накопления');
      const key = JSON.stringify([r[d.dimension], r[d.stack.segment]]);
      if (seen.has(key)) throw new Error('Неагрегированные дубликаты накопления');
      seen.add(key);
      segments.add(r[d.stack.segment]);
      if ((d.stack.modes || []).includes('percent') && r[d.series[0].field] < 0)
        throw new Error('Процентное накопление требует неотрицательные значения');
      if (d.stack.categories && !d.stack.categories.includes(String(r[d.dimension])))
        throw new Error('Категория отсутствует в оси');
    }
    if (new Set(rows.map((r) => r[d.dimension])).size > 500)
      throw new Error('Максимум 500 категорий оси');
    if (segments.size > 64) throw new Error('Максимум 64 сегмента');
  }
  if (d.bubble) {
    if (d.bubble.color === 'category' && new Set(rows.map((r) => r[d.bubble.colorField])).size > 64)
      throw new Error('Максимум 64 цветовые категории');
    const ids = new Set();
    for (const r of rows) {
      if (d.bubble.size && r[d.bubble.size] < 0) throw new Error('Отрицательный размер пузыря');
      if (d.bubble.id) {
        const id = r[d.bubble.id];
        if (typeof id !== 'string' || !id || ids.has(id))
          throw new Error('Некорректный ID объекта');
        ids.add(id);
      }
    }
  }
  if (d.tableOptions) {
    const t = d.tableOptions;
    const details = t.totalKind ? rows.filter((r) => r[t.totalKind] === 'detail') : rows;
    if (
      t.totalKind &&
      (rows.some((r) => !['detail', 'total'].includes(r[t.totalKind])) ||
        rows.filter((r) => r[t.totalKind] === 'total').length !== 1)
    )
      throw new Error('Нужен один итог источника и строки detail');
    if (t.hierarchy) {
      const model = hierarchyRows(details, t.hierarchy);
      if ([...model.nodes.values()].filter((n) => n.children.length).length > 2000)
        throw new Error('Максимум 2000 раскрываемых узлов');
    }
  }
  if (d.dependency) {
    hierarchyRows(rows, { id: d.dimension, parent: d.parent, maxDepth: 20 }, true);
    const orders = new Set();
    for (const r of rows) {
      const c = d.dependency;
      if (c.unit && !UNITS.includes(r[c.unit])) throw new Error('Неутверждённая единица узла');
      if (
        c.operator &&
        r[c.operator] !== null &&
        !['+', '-', '*', '/', '='].includes(r[c.operator])
      )
        throw new Error('Неизвестный оператор');
      if (
        c.category &&
        r[c.category] !== null &&
        !['total', 'intermediate', 'auxiliary'].includes(r[c.category])
      )
        throw new Error('Неизвестная категория узла');
      if (c.order) {
        const key = JSON.stringify([r[d.parent], r[c.order]]);
        if (!Number.isInteger(r[c.order]) || r[c.order] < 0 || orders.has(key))
          throw new Error('Некорректный или неоднозначный порядок узлов');
        orders.add(key);
      }
    }
    if (
      d.dependency.operator &&
      !d.dependency.order &&
      rows.some((r) => ['-', '/'].includes(r[d.dependency.operator]))
    )
      throw new Error('Вычитание и деление требуют порядок');
  }
}
