// Scenario rules use stable economic IDs, never labels, depth, or a fixed node count.
const up = `net svod_net svod_gross avod tvod partner arpu_period arpu_month avg_paid_months
arpu_pl1 arpu_pl2 arpu_pl2_month arpu_pl2_annual pl1_contribution pl2_contribution
pl2_month_contribution pl2_annual_contribution unique_paying existing new returned first_trial
first_no_trial react_rate ecpm_unit sold_impressions available_impressions fill_rate pl1_viewers
impressions_per_viewer ad_load hours_per_viewer rent_aov rentals_count rentals_per_buyer
unique_rental_buyers partner_arpu partner_units unique_partner_subs avg_billed_months`.split(/\s+/);
const down = `refunds_total refund_count refund_avg costs cor content_cost rental_licensor_cost
licensor_rate content_amort amort_licensed amort_original cdn cdn_capacity cdn_unit_cost store_comm
apple_comm google_comm apple_rate google_rate payment_fees acquiring_rate opex support
support_capacity support_unit_cost marketing_spend development admin`.split(/\s+/);
const shareGroups = [
  ['share_pl1', 'share_pl2'],
  ['share_pl2_month', 'share_pl2_annual'],
  ['apple_share', 'google_share', 'card_share'],
];
const shareDirections = {
  share_pl1: -1,
  share_pl2: 1,
  share_pl2_month: 1,
  share_pl2_annual: -1,
  apple_share: -1,
  google_share: -1,
  card_share: 1,
};
const channelShares = {
  apple_sales: 'apple_share',
  google_sales: 'google_share',
  card_sales: 'card_share',
};
const excluded = {
  op: 'Базовый результат; отдельный сценарий не применяется.',
  inactive_base: 'Историческая неактивная база; самостоятельный сценарий улучшения не применяется.',
  retail_volume:
    'Нет модели связи признанной выручки SVOD с платёжным оборотом; самостоятельный рычаг не определён.',
};
export const scenarioRules = Object.freeze({
  ...Object.fromEntries(up.map((id) => [id, 1])),
  ...Object.fromEntries(down.map((id) => [id, -1])),
  ...shareDirections,
  apple_sales: -1,
  google_sales: -1,
  card_sales: 1,
});
export const metricId = (id) =>
  id === 'tvod_cost'
    ? 'tvod'
    : /^retail_volume_(apple|google|card)$/.test(id)
      ? 'retail_volume'
      : id;
const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const close = (a, b) => Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
const commonNote =
  'Независимый сценарий при прочих равных; эффекты не суммируются. Неизвестные поведенческие связи, отток и стоимость инициатив не моделируются; CDN и Support не зависят автоматически от аудитории.';
const savingIds = new Set(
  `costs cor content_cost content_amort amort_licensed amort_original cdn
cdn_capacity opex support support_capacity marketing_spend development`.split(/\s+/),
);

// The visual tree supplies all arithmetic and ordering. Aliases add economic edges.
export function buildProfitModel(rows) {
  const nodes = new Map(),
    children = new Map();
  for (const row of rows) {
    if (!row.node || nodes.has(row.node)) throw new Error('Duplicate or missing profit node');
    if (row.value !== null && !finite(row.value)) throw new Error('Invalid baseline value');
    nodes.set(row.node, row);
    if (!children.has(row.parent)) children.set(row.parent, []);
    children.get(row.parent).push(row);
  }
  if (children.get(null)?.length !== 1 || children.get(null)[0].node !== 'op')
    throw new Error('Profit model requires op as its only root');
  for (const row of rows) {
    if (row.parent !== null && !nodes.has(row.parent)) throw new Error('Unknown profit parent');
    const path = new Set();
    let node = row;
    while (node) {
      if (path.has(node.node)) throw new Error('Profit tree cycle');
      path.add(node.node);
      node = nodes.get(node.parent);
    }
  }
  for (const list of children.values()) list.sort((a, b) => a.node_order - b.node_order);
  const baseline = new Map();
  for (const row of rows) {
    const id = metricId(row.node);
    if (baseline.has(id) && baseline.get(id) !== row.value)
      throw new Error('Conflicting economic aliases: ' + id);
    baseline.set(id, row.value);
  }
  for (const row of rows) {
    if (children.has(row.node) && !['+', '-', '*'].includes(row.operator))
      throw new Error('Unsupported profit operator: ' + row.node);
  }
  return { nodes, children, baseline, rows };
}

function redistribute(model, overrides, target, value, notes) {
  const group = shareGroups.find((g) => g.includes(target));
  const values = group.map((id) => model.baseline.get(id));
  if (
    values.some((v) => !finite(v) || v < 0 || v > 100) ||
    !close(
      values.reduce((a, b) => a + b, 0),
      100,
    )
  )
    return false;
  const old = model.baseline.get(target),
    rest = 100 - old;
  let next = Math.max(0, Math.min(100, value));
  if (rest <= 1e-12 && next < old) {
    next = old;
    notes.push('Другие доли равны нулю: пропорциональное перераспределение не определено.');
  }
  overrides.set(target, next);
  for (const id of group)
    if (id !== target)
      overrides.set(id, rest > 1e-12 ? (model.baseline.get(id) * (100 - next)) / rest : 0);
  return true;
}

// Evaluate only descendants of changed inputs in the computational DAG. An overridden
// intermediate is a fixed intervention: its children are neither altered nor rebalanced.
export function evaluateProfit(model, overrides = new Map()) {
  const memo = new Map(),
    active = new Set();
  const evaluate = (raw) => {
    const id = metricId(raw);
    if (memo.has(id)) return memo.get(id);
    if (active.has(id)) throw new Error('Computational profit cycle: ' + id);
    active.add(id);
    const baseline = model.baseline.get(id) ?? null;
    let value = baseline;
    if (overrides.has(id)) value = overrides.get(id);
    else if (id === 'retail_volume' && model.baseline.has('tvod')) {
      const tvod = evaluate('tvod');
      if (tvod.changed)
        value =
          tvod.value === null || baseline === null || model.baseline.get('tvod') === null
            ? null
            : baseline + tvod.value - model.baseline.get('tvod');
    } else {
      const row = model.nodes.get(id);
      const children = model.children.get(id) || [];
      if (children.length) {
        const inputs = children.map((child) => ({ ...evaluate(child.node), unit: child.unit }));
        if (inputs.some((input) => input.changed)) {
          if (inputs.some((input) => input.value === null)) value = null;
          else if (row.operator === '+')
            value = inputs.reduce((sum, input) => sum + input.value, 0);
          else if (row.operator === '-')
            value = inputs[0].value - inputs.slice(1).reduce((sum, input) => sum + input.value, 0);
          else
            value = inputs.reduce(
              (product, input) => (product * input.value) / (input.unit === 'percent' ? 100 : 1),
              1,
            );
        }
      }
    }
    if (value !== null && !finite(value)) value = null;
    const result = { value, changed: value !== baseline };
    active.delete(id);
    memo.set(id, result);
    return result;
  };
  const profit = evaluate('op').value;
  // Expose full scenario state for acceptance tests and constraint checks.
  for (const id of model.baseline.keys()) evaluate(id);
  return { profit, values: new Map([...memo].map(([id, result]) => [id, result.value])) };
}

export function calculateScenario(model, id, changePct, filters) {
  const base = model.baseline.get(id),
    notes = [];
  const missing = () => ({
    value: null,
    profit: null,
    actual: null,
    status: 'Нет данных',
    note: 'Недостаточно исходных значений для сценария.',
    values: new Map(),
  });
  if (!finite(base) || !finite(model.baseline.get('op'))) return missing();
  const overrides = new Map();
  const requested = base * (1 + changePct / 100);
  // Net revenue can be signed after refunds; physical volumes and costs cannot.
  let value = ['net', 'svod_net'].includes(id) ? requested : Math.max(0, requested);
  const share = channelShares[id] || (shareDirections[id] ? id : null);
  if (share) {
    const shareBase = model.baseline.get(share);
    if (
      !finite(shareBase) ||
      !redistribute(model, overrides, share, shareBase * (1 + changePct / 100), notes)
    )
      return missing();
    notes.push('Сумма долей сохранена: остаток перераспределён пропорционально фактическим долям.');
    if (channelShares[id] || ['apple_share', 'google_share', 'card_share'].includes(id))
      notes.push('Общий платёжный оборот сохранён; комиссии пересчитаны по всем каналам.');
  } else {
    const row = model.nodes.get(id);
    let ceiling = row?.unit === 'percent' ? 100 : Infinity;
    if (id === 'returned') {
      const inactive = model.baseline.get('inactive_base');
      if (!finite(inactive)) return missing();
      ceiling = Math.min(ceiling, inactive);
    }
    if (id === 'sold_impressions') {
      const available = model.baseline.get('available_impressions');
      if (!finite(available)) return missing();
      ceiling = Math.min(ceiling, available);
    }
    if (id === 'avg_billed_months') {
      const [fy, fm] = filters.periodFrom.split('-').map(Number),
        [ty, tm] = filters.periodTo.split('-').map(Number);
      ceiling = Math.min(ceiling, (ty - fy) * 12 + tm - fm + 1);
      notes.push('Среднее число оплаченных месяцев PL3 ограничено длительностью периода.');
    }
    value = Math.min(value, ceiling);
    overrides.set(id, value);
  }
  const result = evaluateProfit(model, overrides);
  value = result.values.get(id);
  if (!finite(value) || !finite(result.profit)) return missing();
  // Null operands only invalidate a scenario when they are on its changed dependency path.
  const actual = base === 0 ? 0 : ((value - base) / base) * 100;
  const limited = !close(actual, changePct);
  if (limited)
    notes.push(
      'Полные 20% недостижимы: показано фактическое изменение с учётом границ или нулевой базы.',
    );
  if (id === 'avg_paid_months')
    notes.push(
      'M/N — единицы признания оплат, включая пересечения; ограничение календарными месяцами не применяется.',
    );
  if (savingIds.has(id))
    notes.push('Условная экономия без оценки ухудшения продукта, привлечения и удержания.');
  if (result.values.get('tvod') !== model.baseline.get('tvod'))
    notes.push(
      'TVOD изменяет выручку, выплаты правообладателям и платёжный оборот аренды при прежних долях каналов.',
    );
  else
    notes.push(
      'Платёжный оборот SVOD и рекламная аудитория зафиксированы: их связь с изменённой метрикой не определена.',
    );
  return {
    value,
    profit: result.profit,
    actual,
    status: limited ? 'Ограничено' : 'Рассчитано',
    note: notes.join(' '),
    values: result.values,
  };
}

export function profitTreeSensitivity([rows], filters) {
  if (!rows.length) return [];
  const model = buildProfitModel(rows),
    results = new Map();
  const ordered = [];
  const walk = (parent) => {
    for (const row of model.children.get(parent) || []) {
      ordered.push(row);
      walk(row.node);
    }
  };
  walk(null);
  const scenarios = ordered.map((row) => {
    const id = metricId(row.node),
      rule = scenarioRules[id];
    if (!results.has(id)) {
      let direction = rule,
        result;
      if (excluded[id] || !rule)
        result = {
          value: null,
          profit: null,
          actual: null,
          status: 'Не применяется',
          note: excluded[id] || 'Для новой метрики не утверждено сценарное правило.',
        };
      else {
        result = calculateScenario(model, id, rule * 20, filters);
        if (['share_pl1', 'share_pl2', 'share_pl2_month', 'share_pl2_annual'].includes(id)) {
          const other = calculateScenario(model, id, -rule * 20, filters);
          if (finite(other.profit) && (!finite(result.profit) || other.profit > result.profit)) {
            direction = -rule;
            result = other;
          }
          result.note +=
            ' Направление выбрано сравнением эффектов +20% и −20% за выбранный период.';
        }
      }
      results.set(id, { ...result, direction });
    }
    const result = results.get(id),
      baselineProfit = model.baseline.get('op'),
      baselineRevenue = model.baseline.get('net');
    const delta =
      finite(result.profit) && finite(baselineProfit) ? result.profit - baselineProfit : null;
    const repeated = rows.filter((r) => metricId(r.node) === id).length > 1;
    return {
      node: row.node,
      parent: row.parent,
      metric_id: id,
      label: row.label,
      node_order: row.node_order,
      unit: row.unit,
      unit_label: row.description?.split('. ')[0] || row.unit,
      baseline_value: row.value,
      direction: result.direction ? (result.direction > 0 ? 'Рост' : 'Снижение') : 'Не применяется',
      requested_change_pct: result.direction ? result.direction * 20 : null,
      actual_change_pct: result.actual,
      scenario_value: result.value,
      baseline_profit: baselineProfit,
      scenario_profit: result.profit,
      profit_delta: delta,
      profit_delta_pct:
        delta === null || !finite(baselineRevenue) || baselineRevenue === 0
          ? null
          : (delta / baselineRevenue) * 100,
      formula: row.formula,
      scenario_status: result.status,
      relative_effect_note:
        baselineRevenue === 0 && delta !== null
          ? 'Не определяется: базовая выручка равна нулю'
          : result.status,
      scenario_note: [
        commonNote,
        result.note,
        repeated ? 'Повтор экономической метрики: во всех экземплярах один сценарный эффект.' : '',
      ]
        .filter(Boolean)
        .join(' '),
    };
  });
  return scenarios.sort((a, b) =>
    a.profit_delta === null || b.profit_delta === null
      ? Number(a.profit_delta === null) - Number(b.profit_delta === null)
      : b.profit_delta - a.profit_delta,
  );
}
