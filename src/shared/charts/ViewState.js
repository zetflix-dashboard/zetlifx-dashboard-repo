import { objectKeys } from './analyticsContract.js';
export function validateViewState(d, raw = {}) {
  objectKeys(raw, [
    'mode',
    'sort',
    'hiddenColumns',
    'expanded',
    'search',
    'legend',
    'zoom',
    'treeDepth',
  ]);
  if (raw.mode !== undefined && !(d.stack?.modes || d.pivot?.modes || []).includes(raw.mode))
    throw new Error('Недопустимый режим представления');
  if (raw.sort !== undefined) {
    objectKeys(raw.sort, ['field', 'direction']);
    if (
      typeof raw.sort.field !== 'string' ||
      raw.sort.field.length > 4096 ||
      !['ascending', 'descending'].includes(raw.sort.direction) ||
      (d.template !== 'pivot' && !d.columns?.includes(raw.sort.field))
    )
      throw new Error('Некорректная сортировка');
  }
  for (const key of ['hiddenColumns', 'expanded'])
    if (
      raw[key] !== undefined &&
      (!Array.isArray(raw[key]) ||
        raw[key].length > (key === 'expanded' ? 2000 : 32) ||
        new Set(raw[key]).size !== raw[key].length ||
        raw[key].some((v) => typeof v !== 'string' || v.length > 16000))
    )
      throw new Error('Некорректное состояние таблицы');
  if (
    raw.hiddenColumns !== undefined &&
    (!d.tableOptions?.columnVisibility ||
      raw.hiddenColumns.some((f) => !d.columns.includes(f)) ||
      raw.hiddenColumns.length >= d.columns.length)
  )
    throw new Error('Некорректная видимость столбцов');
  if (
    raw.expanded !== undefined &&
    !(d.template === 'pivot' || d.template === 'tree' || d.tableOptions?.hierarchy)
  )
    throw new Error('Нет иерархии');
  if (
    raw.search !== undefined &&
    (!d.tableOptions?.search || typeof raw.search !== 'string' || raw.search.length > 200)
  )
    throw new Error('Некорректный поиск');
  if (raw.legend !== undefined) {
    if (
      !raw.legend ||
      typeof raw.legend !== 'object' ||
      Array.isArray(raw.legend) ||
      Object.entries(raw.legend).length > 64 ||
      Object.entries(raw.legend).some(
        ([name, v]) => name.length > 2000 || typeof v !== 'boolean',
      ) ||
      !(d.stack || d.bubble)
    )
      throw new Error('Некорректная легенда');
  }
  if (
    raw.treeDepth !== undefined &&
    (d.template !== 'tree' ||
      !Number.isInteger(raw.treeDepth) ||
      raw.treeDepth < 0 ||
      raw.treeDepth > 20)
  )
    throw new Error('Некорректная глубина');
  if (raw.zoom !== undefined) {
    objectKeys(raw.zoom, ['start', 'end', 'startY', 'endY', 'zoom', 'center']);
    if (!(d.bubble?.zoom || d.template === 'tree')) throw new Error('Масштабирование не включено');
    for (const key of ['start', 'end', 'startY', 'endY'])
      if (
        raw.zoom[key] !== undefined &&
        (!Number.isFinite(raw.zoom[key]) || raw.zoom[key] < 0 || raw.zoom[key] > 100)
      )
        throw new Error('Некорректный масштаб');
    if (
      (raw.zoom.start ?? 0) > (raw.zoom.end ?? 100) ||
      (raw.zoom.startY ?? 0) > (raw.zoom.endY ?? 100) ||
      (raw.zoom.zoom !== undefined &&
        (!Number.isFinite(raw.zoom.zoom) || raw.zoom.zoom < 0.1 || raw.zoom.zoom > 10)) ||
      (raw.zoom.center !== undefined &&
        (!Array.isArray(raw.zoom.center) ||
          raw.zoom.center.length !== 2 ||
          raw.zoom.center.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7)))
    )
      throw new Error('Некорректная область масштаба');
  }
  return structuredClone(raw);
}
