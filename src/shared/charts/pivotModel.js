import { aggregate, canAggregate } from './analyticsContract.js';
const key = (values) => JSON.stringify(values);
const sum = (values) => {
  const present = values.filter((v) => v != null);
  return present.length ? present.reduce((a, v) => a + v, 0) : null;
};
export const share = (value, total) =>
  value == null || total == null || total === 0 ? null : (value / total) * 100;

// NULL suffixes denote source subtotals; NULL column denotes a source row total.
// Leaf atoms alone feed aggregates, never parent/subtotal records.
export function pivotModel(definition, rows, fields, mode) {
  const p = definition.pivot;
  mode ||= p.defaultMode || p.modes?.[0] || 'absolute';
  const columns = [...new Set(rows.map((r) => r[p.column]).filter((v) => v != null))].sort((a, b) =>
    String(a).localeCompare(String(b), 'ru', { numeric: true }),
  );
  const supplied = new Map(),
    leaves = [],
    nodes = new Map();
  for (const r of rows) {
    const path = p.rows.map((field) => r[field]);
    const depth = path.findIndex((v) => v === null);
    if (
      path.some((v) => v !== null && (typeof v !== 'string' || !v)) ||
      (depth >= 0 && path.slice(depth).some((v) => v !== null))
    )
      throw new Error('pivot требует категории и NULL-суффиксы итогов');
    if (r[p.column] !== null && (typeof r[p.column] !== 'string' || !r[p.column]))
      throw new Error('Некорректная категория столбца');
    const prefix = depth < 0 ? path : path.slice(0, depth);
    const id = key([prefix, r[p.column]]);
    if (supplied.has(id)) throw new Error('Неагрегированные дубликаты pivot');
    supplied.set(id, r);
    if (depth < 0 && r[p.column] !== null) leaves.push(r);
    for (let n = 1; n <= prefix.length; n++) {
      const part = prefix.slice(0, n),
        id = key(part);
      if (!nodes.has(id))
        nodes.set(id, {
          id,
          parent: n === 1 ? null : key(part.slice(0, -1)),
          path: part,
          label: part.at(-1),
          depth: n - 1,
        });
    }
  }
  const displayColumns = columns.flatMap((category) =>
    p.measures.map((measure) => ({
      id: key([category, measure]),
      category,
      measure,
      label: p.compactHeaders ? String(category).split(' — ')[0] : category + ' · ' + fields[measure].label,
      unit: fields[measure].unit,
    })),
  );
  if (p.rowTotals)
    for (const measure of p.measures)
      displayColumns.push({
        id: key([null, measure]),
        category: null,
        measure,
        label: 'Итого · ' + fields[measure].label,
        unit: fields[measure].unit,
      });
  if (
    nodes.size > (p.maxRows || 2000) ||
    columns.length > (p.maxColumns || 100) ||
    (nodes.size + 1) * displayColumns.length > (p.maxCells || 50000)
  )
    throw new Error('Превышен лимит строк, столбцов или ячеек pivot');
  // Index leaf atoms by every ancestor once. Bounded by maxRows/maxCells above.
  const atoms = new Map([['[]', leaves]]);
  for (const leaf of leaves)
    for (let depth = 1; depth <= p.rows.length; depth++) {
      const id = key(p.rows.slice(0, depth).map((field) => leaf[field]));
      if (!atoms.has(id)) atoms.set(id, []);
      atoms.get(id).push(leaf);
    }
  const cache = new Map();
  const value = (path, category, measure, required = false) => {
    const id = key([path, category, measure]);
    if (cache.has(id)) return cache.get(id);
    const source = supplied.get(key([path, category]));
    const matches = (atoms.get(key(path)) || []).filter(
      (r) => category === null || r[p.column] === category,
    );
    let v;
    if (source) v = source[measure] == null ? null : Number(source[measure]);
    else if (!matches.length) v = null;
    else if (canAggregate(fields[measure], fields)) v = aggregate(matches, measure, fields);
    else if (required) throw new Error('Неаддитивный итог pivot должен предоставить источник');
    else v = null;
    cache.set(id, v);
    return v;
  };
  const makeRow = (node) => {
    const values = {};
    for (const c of displayColumns) {
      const total =
        node.path.length === 0 ||
        c.category === null ||
        (node.path.length < p.rows.length && p.subtotals);
      let v =
        node.path.length > 0 && node.path.length < p.rows.length && !p.subtotals
          ? null
          : value(node.path, c.category, c.measure, total);
      if (['row', 'column', 'grand'].includes(mode)) {
        const denominator =
          mode === 'row'
            ? value(node.path, null, c.measure)
            : mode === 'column'
              ? value([], c.category, c.measure)
              : value([], null, c.measure);
        v = share(v, denominator);
      }
      values[c.id] = v;
    }
    return { ...node, values };
  };
  const result = [...nodes.values()].map(makeRow);
  const total = p.columnTotals
    ? makeRow({ id: 'total', path: [], label: 'Итого', depth: 0 })
    : null;
  return {
    columns: displayColumns.map((c) => ({ ...c, unit: mode === 'absolute' ? c.unit : 'percent' })),
    rows: result,
    total,
  };
}

export function heatExtent(values) {
  return Math.max(0, ...values.filter((v) => v != null).map(Math.abs));
}
export function heatStrength(value, max) {
  return value == null || !max ? 0 : Math.min(1, Math.abs(value) / max);
}
export { sum as sumPresent };
