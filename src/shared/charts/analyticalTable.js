import { datasets } from '../data/datasets.js';
import { aggregate, hierarchyRows, numeric } from './analyticsContract.js';
import { pivotModel, heatExtent, heatStrength } from './pivotModel.js';
import { formatValue } from '../ui/format.js';
const collator = new Intl.Collator('ru', { numeric: true });
function compare(a, b, unit, direction = 'ascending') {
  if (a == null || b == null) return Number(a == null) - Number(b == null);
  const value = ['text', 'month'].includes(unit)
    ? collator.compare(String(a), String(b))
    : Number(a) - Number(b);
  return direction === 'ascending' ? value : -value;
}
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function tableModel(d, rows, fields, state = {}) {
  const t = d.tableOptions || {};
  const sourceTotal = t.totalKind ? rows.find((r) => r[t.totalKind] === 'total') : null;
  const details = t.totalKind ? rows.filter((r) => r[t.totalKind] === 'detail') : rows;
  const term = t.search ? (state.search || '').toLocaleLowerCase('ru') : '';
  const matches = (r) =>
    !term ||
    d.columns.some(
      (field) =>
        fields[field].unit === 'text' &&
        String(r[field] ?? '')
          .toLocaleLowerCase('ru')
          .includes(term),
    );
  const sorter = (a, b) =>
    state.sort?.field && d.columns.includes(state.sort.field)
      ? compare(
          a.row[state.sort.field],
          b.row[state.sort.field],
          fields[state.sort.field].unit,
          state.sort.direction,
        )
      : 0;
  let visible,
    atoms,
    expandable = [];
  if (t.hierarchy) {
    const { roots, nodes } = hierarchyRows(details, t.hierarchy);
    expandable = [...nodes.values()].filter((n) => n.children.length).map((n) => n.id);
    const keep = new Set();
    const matched = details.filter(matches);
    for (const row of matched) {
      let node = nodes.get(row[t.hierarchy.id]);
      while (node && !keep.has(node.id)) {
        keep.add(node.id);
        node = nodes.get(node.row[t.hierarchy.parent]);
      }
    }
    atoms = matched.filter((r) => !nodes.get(r[t.hierarchy.id]).children.length);
    visible = [];
    const expanded = new Set(state.expanded || []);
    const walk = (siblings) => {
      for (const node of [...siblings].sort(sorter)) {
        if (!keep.has(node.id)) continue;
        visible.push({
          ...node,
          values: node.row,
          label: node.row[t.hierarchy.label],
          hasChildren: node.children.length > 0,
        });
        if (term || expanded.has(node.id)) walk(node.children);
      }
    };
    walk(roots);
  } else {
    atoms = details.filter(matches);
    visible = atoms.map((row, i) => ({ id: String(i), row, values: row, depth: 0 })).sort(sorter);
  }
  const totals = {};
  for (const field of d.totals || [])
    totals[field] = sourceTotal && !term ? sourceTotal[field] : aggregate(atoms, field, fields);
  return {
    rows: visible,
    count: details.filter(matches).length,
    expandable,
    totals,
    normalizationRows: details.filter(matches).map((row) => ({ values: row })),
  };
}
export function renderAnalyticalTable(
  container,
  d,
  rows,
  state = {},
  onChange = () => {},
  catalog = datasets,
) {
  const fields = catalog[d.dataset].fields,
    pivot = d.template === 'pivot',
    t = d.tableOptions || {};
  const displayValue = (value, column) => {
    const precision = pivot ? d.pivot.precision : t.precision?.[column.id];
    if (value == null || typeof value !== 'number' || precision === undefined)
      return formatValue(value, column.unit);
    const suffix = column.unit === 'rub' ? ' ₽' : column.unit === 'percent' ? '%' : column.unit === 'users' ? ' чел.' : '';
    return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: precision, maximumFractionDigits: precision }).format(value) + suffix;
  };
  if (state.hiddenColumns === undefined && t.defaultHiddenColumns)
    state.hiddenColumns = [...t.defaultHiddenColumns];
  let columns, entries, total, expandable, count, normalizationRows;
  if (pivot) {
    const model = pivotModel(d, rows, fields, state.mode);
    normalizationRows = model.rows;
    columns = [
      { id: 'label', label: d.pivot.rows.map((f) => fields[f].label).join(' / '), unit: 'text' },
      ...model.columns,
    ];
    const children = new Map();
    for (const row of model.rows) {
      if (!children.has(row.parent)) children.set(row.parent, []);
      children.get(row.parent).push(row);
    }
    expandable = model.rows.filter((r) => children.has(r.id)).map((r) => r.id);
    const expanded = new Set(state.expanded || []);
    entries = [];
    const visit = (parent) => {
      const siblings = [...(children.get(parent) || [])];
      const c = columns.find((c) => c.id === state.sort?.field);
      if (c)
        siblings.sort((a, b) =>
          compare(
            c.id === 'label' ? a.label : a.values[c.id],
            c.id === 'label' ? b.label : b.values[c.id],
            c.unit,
            state.sort.direction,
          ),
        );
      for (const row of siblings) {
        entries.push({
          ...row,
          values: { ...row.values, label: row.label },
          hasChildren: children.has(row.id),
        });
        if (expanded.has(row.id)) visit(row.id);
      }
    };
    visit(null);
    total = model.total ? { ...model.total.values, label: 'Итого' } : null;
    count = model.rows.length;
  } else {
    const model = tableModel(d, rows, fields, state);
    normalizationRows = model.normalizationRows;
    columns = d.columns.map((field) => ({ id: field, ...fields[field] }));
    entries = model.rows;
    expandable = model.expandable;
    total = d.totals?.length ? model.totals : null;
    count = model.count;
  }
  const active = document.activeElement?.dataset?.tableSearch === 'true';
  const cursor = active ? document.activeElement.selectionStart : null;
  const controls = el('div', undefined, 'analytics-controls');
  const update = (patch) => {
    Object.assign(state, patch);
    onChange(state);
    renderAnalyticalTable(container, d, rows, state, onChange, catalog);
  };
  const button = (label, action) => {
    const b = el('button', label);
    b.type = 'button';
    b.addEventListener('click', action);
    controls.append(b);
    return b;
  };
  if (expandable.length) {
    button('Раскрыть всё', () => update({ expanded: expandable, page: 0 }));
    button('Свернуть всё', () => update({ expanded: [], page: 0 }));
  }
  if (pivot && (d.pivot.modes || []).length > 1) {
    const select = el('select');
    select.setAttribute('aria-label', 'Представление сводной таблицы');
    const names = {
      absolute: 'Значения',
      row: '% строки',
      column: '% столбца',
      grand: '% общего итога',
      sourcePercent: 'Готовые проценты',
    };
    for (const mode of d.pivot.modes) {
      const o = el('option', names[mode]);
      o.value = mode;
      select.append(o);
    }
    select.value = state.mode || d.pivot.defaultMode || d.pivot.modes[0];
    select.addEventListener('change', () => update({ mode: select.value }));
    controls.append(select);
  }
  if (t.search) {
    const input = el('input');
    input.type = 'search';
    input.maxLength = 200;
    input.dataset.tableSearch = 'true';
    input.setAttribute('aria-label', 'Поиск по таблице');
    input.placeholder = 'Поиск';
    input.value = state.search || '';
    input.addEventListener('input', () => update({ search: input.value, page: 0 }));
    controls.append(input);
  }
  if (t.columnVisibility) {
    const details = el('details');
    details.open = container.querySelector('details')?.open || false;
    details.append(el('summary', 'Столбцы'));
    for (const c of columns) {
      const label = el('label'),
        input = el('input');
      input.type = 'checkbox';
      input.checked = !(state.hiddenColumns || []).includes(c.id);
      input.addEventListener('change', () => {
        const hidden = new Set(state.hiddenColumns || []);
        if (input.checked) hidden.delete(c.id);
        else hidden.add(c.id);
        if (hidden.size >= columns.length) {
          input.checked = true;
          return;
        }
        update({ hiddenColumns: [...hidden] });
      });
      label.append(input, document.createTextNode(c.label));
      details.append(label);
    }
    controls.append(details);
  }
  const visibleColumns = columns.filter((c) => !(state.hiddenColumns || []).includes(c.id));
  const pageSize = t.pageSize || (pivot ? 100 : entries.length || 1);
  const pages = Math.max(1, Math.ceil(entries.length / pageSize));
  state.page = Math.min(state.page || 0, pages - 1);
  if (pages > 1) {
    button('Предыдущая страница', () => update({ page: state.page - 1 })).disabled =
      state.page === 0;
    controls.append(el('span', `${state.page + 1} / ${pages}`));
    button('Следующая страница', () => update({ page: state.page + 1 })).disabled =
      state.page === pages - 1;
  }
  if (t.count || t.search || t.pageSize || pivot) {
    const output = el('output', 'Объектов: ' + count);
    output.setAttribute('aria-live', 'polite');
    controls.append(output);
  }
  const scroller = el('div', undefined, 'analytics-scroll');
  const table = el('table', undefined, 'data-table analytical-table');
  table.createCaption().append(document.createTextNode(d.title));
  table.caption.className = 'sr-only';
  const header = table.createTHead().insertRow();
  const sticky = pivot ? 1 : t.sticky || 0;
  function pin(cell, i) {
    if (i < sticky) {
      cell.classList.add('pinned');
      cell.style.setProperty('--pin-offset', i * 160 + 'px');
    }
  }
  for (const [i, c] of visibleColumns.entries()) {
    const th = el('th');
    th.scope = 'col';
    pin(th, i);
    const b = el('button', c.label, 'table-sort');
    b.type = 'button';
    b.title = c.label;
    if (state.sort?.field === c.id) th.setAttribute('aria-sort', state.sort.direction);
    b.addEventListener('click', () =>
      update({
        sort: {
          field: c.id,
          direction:
            state.sort?.field === c.id && state.sort.direction === 'ascending'
              ? 'descending'
              : 'ascending',
        },
        page: 0,
      }),
    );
    th.append(b);
    header.append(th);
  }
  const extent = new Map(
    visibleColumns
      .filter((c) => !['text', 'month'].includes(c.unit))
      .map((c) => [c.id, heatExtent(normalizationRows.map((r) => r.values[c.id]))]),
  );
  const tableExtent = heatExtent([...extent.values()]);
  const body = table.createTBody();
  for (const entry of entries.slice(state.page * pageSize, (state.page + 1) * pageSize)) {
    const tr = body.insertRow();
    const screening = d.ref?.startsWith('screening-');
    if (screening && entry.values.decision)
      tr.dataset.pick = entry.values.decision === 'В десятке' ? 'yes' : 'no';
    if (entry.hasChildren) tr.className = 'analytics-parent';
    const rowExtent =
      pivot && d.pivot.heat === 'row'
        ? heatExtent(Object.values(entry.values).filter((v) => typeof v === 'number'))
        : 0;
    for (const [i, c] of visibleColumns.entries()) {
      const cell = tr.insertCell(),
        value = entry.values[c.id];
      pin(cell, i);
      if (screening && c.id === 'reason') cell.classList.add('screening-reason');
      if (screening && c.id === 'decision') cell.classList.add('screening-decision');
      cell.textContent =
        value == null && t.nullText?.[c.id]
          ? entry.values[t.nullText[c.id]] || '—'
          : displayValue(value, c);
      cell.title = cell.textContent;
      if (!['text', 'month'].includes(c.unit)) cell.classList.add('numeric');
      const hierarchyLabel = pivot ? c.id === 'label' : c.id === t.hierarchy?.label;
      if (hierarchyLabel) {
        cell.style.paddingInlineStart = 10 + entry.depth * 16 + 'px';
        if (entry.hasChildren) {
          const expanded = (state.expanded || []).includes(entry.id);
          const b = el('button', (expanded ? '− ' : '+ ') + cell.textContent, 'hierarchy-toggle');
          b.type = 'button';
          b.title = cell.title;
          b.setAttribute('aria-expanded', String(expanded));
          b.addEventListener('click', () => {
            const ids = new Set(state.expanded || []);
            if (ids.has(entry.id)) ids.delete(entry.id);
            else ids.add(entry.id);
            update({ expanded: [...ids] });
          });
          cell.replaceChildren(b);
        }
      }
      const rule = t.format?.[c.id] || (d.columnBars?.includes(c.id) ? { type: 'bar' } : null);
      const heat = pivot && d.pivot.heat && c.id !== 'label';
      if (value != null && typeof value === 'number') {
        const max = heat
          ? d.pivot.heat === 'row'
            ? rowExtent
            : d.pivot.heat === 'table'
              ? tableExtent
              : extent.get(c.id)
          : t.barMax?.[c.id] ?? extent.get(c.id);
        if (heat || rule?.type === 'heat') {
          cell.classList.add('cell-heat');
          cell.style.setProperty('--heat-strength', heatStrength(value, max) * 28 + '%');
          cell.dataset.sign = value < 0 ? 'negative' : 'positive';
        }
        if (rule?.type === 'bar') {
          cell.classList.add('cell-bar');
          cell.style.setProperty('--bar-width', heatStrength(value - (t.barMin?.[c.id] || 0), max - (t.barMin?.[c.id] || 0)) * 100 + '%');
          const barIndex = Math.max(0, (d.columnBars || []).indexOf(c.id));
          cell.dataset.barIndex = String(barIndex);
          cell.dataset.barIndex = String(barIndex % 6);
        }
        if (rule?.type === 'sign' || rule?.type === 'threshold')
          cell.dataset.sign =
            rule.type === 'sign'
              ? value < 0
                ? 'negative'
                : value > 0
                  ? 'positive'
                  : 'neutral'
              : value < rule.low
                ? 'negative'
                : value > rule.high
                  ? 'positive'
                  : 'neutral';
      }
    }
  }
  if (total) {
    const footer = table.createTFoot().insertRow();
    footer.className = 'data-table-totals';
    for (const [i, c] of visibleColumns.entries()) {
      const cell = footer.insertCell();
      pin(cell, i);
      cell.textContent = i === 0 && !pivot ? 'Итого' : displayValue(total[c.id], c);
      cell.title = cell.textContent;
    }
  }
  scroller.append(table);
  container.replaceChildren(controls, scroller);
  if (active) {
    const input = container.querySelector('[data-table-search]');
    input?.focus();
    input?.setSelectionRange(cursor, cursor);
  }
}
