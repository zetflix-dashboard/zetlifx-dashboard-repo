import '../../src/style.css';
import { ChartManager } from '../../src/shared/charts/ChartManager.js';
import { FilterStore } from '../../src/shared/filters/FilterStore.js';
import { validateChart } from '../../src/shared/charts/contract.js';
import { validateViewState } from '../../src/shared/charts/ViewState.js';
import { validateWorkspace } from '../../src/layout/WorkspaceStore.js';
import { definitions, catalog, data } from './analytics.js';
const definitionsById = new Map(
  Object.values(definitions).map((d) => [d.id, validateChart(d, catalog)]),
);
const filters = new FilterStore();
const requests = [];
const manager = new ChartManager(
  {
    query: async (sources, sql, params, signal, { definition, validate }) => {
      requests.push({ name: sql, params });
      let rows = data[sql];
      if (sql === 'stack')
        rows = rows.filter((r) => r.period >= params[0] && r.period <= params[1]);
      if (params.at(-1) === 'first') rows = rows.slice(0, 1);
      return validate(rows);
    },
  },
  filters,
  { registry: { get: (id) => definitionsById.get(id) }, catalog },
);
let workspace;
try {
  workspace = validateWorkspace(
    JSON.parse(localStorage.getItem('analytics-workspace')),
    (id) => definitionsById.get(id),
    catalog,
  );
} catch {
  workspace = {
    version: 2,
    activeId: 'test',
    spaces: [
      {
        id: 'test',
        title: 'Проверка',
        widgets: Object.entries(definitions).map(([name, d], i) => ({
          instanceId: name,
          chartId: d.id,
          x: 0,
          y: i * 5,
          w: 12,
          h: 5,
        })),
      },
    ],
  };
}
const root = document.querySelector('#fixtures');
root.style.cssText =
  'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,550px),1fr));gap:12px;padding:12px;max-width:100%;';
for (const widget of workspace.spaces[0].widgets) {
  const card = document.createElement('section');
  card.id = widget.instanceId;
  card.style.cssText =
    'height:460px;min-width:0;position:relative;display:flex;flex-direction:column;border:1px solid var(--line);overflow:hidden;background:var(--surface);';
  const heading = document.createElement('h2');
  heading.textContent = widget.instanceId;
  const plot = document.createElement('div');
  plot.style.cssText = 'position:relative;flex:1;min-height:0;min-width:0;display:flex;';
  card.append(heading, plot);
  root.append(card);
  manager.mount(widget.instanceId, widget.chartId, plot, {}, widget.viewState, (state) => {
    const stored = workspace.spaces[0].widgets.find((w) => w.instanceId === widget.instanceId);
    stored.viewState = validateViewState(definitionsById.get(widget.chartId), state);
    workspace = validateWorkspace(workspace, (id) => definitionsById.get(id), catalog);
    localStorage.setItem('analytics-workspace', JSON.stringify(workspace));
  });
}
window.analytics = { manager, filters, requests, data, definitions, catalog };

// Exercise the real, changing project catalogue in addition to isolated renderer fixtures.
window.checkProjectCatalog = async () => {
  const [
    { DataClient },
    { datasets },
    { ChartRegistry },
    { validateRows },
    renderer,
    { SourceExecutor },
  ] = await Promise.all([
    import('../../src/shared/data/DataClient.js'),
    import('../../src/shared/data/datasets.js'),
    import('../../src/shared/charts/ChartRegistry.js'),
    import('../../src/shared/charts/contract.js'),
    import('../../src/shared/charts/templates.js'),
    import('../../src/shared/data/SourceExecutor.js'),
  ]);
  const client = new DataClient();
  const cached = new Map();
  const executor = new SourceExecutor(client, datasets);
  const results = [];
  try {
    for (const definition of ChartRegistry.list()) {
      const source = datasets[definition.dataset];
      try {
        if (!cached.has(definition.dataset)) {
          console.info('[catalog-smoke] ' + definition.dataset);
          const rows = await executor.query(definition.dataset, filters.get(), {}, { force: true });
          cached.set(definition.dataset, rows);
        }
        const rows = cached.get(definition.dataset);
        validateRows(rows, definition);
        const container = document.createElement('div');
        if (['table', 'pivot'].includes(definition.template))
          renderer.renderTable(container, definition, rows);
        else if (definition.template === 'indicator')
          renderer.renderIndicator(container, definition, rows);
        else renderer.buildOption(definition, rows, true);
        results.push({ id: definition.id, rows: rows.length, error: null });
      } catch (error) {
        results.push({ id: definition.id, error: String(error.message || error) });
      }
    }
    return results;
  } finally {
    await client.dispose();
  }
};

window.checkProfitSensitivity = async () => {
  const [{ DataClient }, { SourceExecutor }, { datasets }, model, { ChartRegistry }] =
    await Promise.all([
      import('../../src/shared/data/DataClient.js'),
      import('../../src/shared/data/SourceExecutor.js'),
      import('../../src/shared/data/datasets.js'),
      import('../../src/shared/data/models/profitTreeSensitivity.js'),
      import('../../src/shared/charts/ChartRegistry.js'),
    ]);
  const client = new DataClient(),
    executor = new SourceExecutor(client, datasets);
  const summaries = [];
  try {
    for (const [from, to] of [
      ['2025-03', '2025-03'],
      ['2025-01', '2025-03'],
      ['2025-01', '2025-12'],
      ['2024-01', '2025-12'],
    ]) {
      const period = { periodFrom: from, periodTo: to };
      const baseline = await executor.query('profitTreeFull', period);
      const before = JSON.stringify(baseline);
      const rows = await executor.query('profitTreeSensitivity', period);
      const graph = model.buildProfitModel(baseline);
      const selection = await executor.query('profitMetricSelection', period);
      const issues = [];
      const near = (a, b) => Math.abs(a - b) < 0.01;
      const check = (condition, message) => {
        if (!condition) issues.push(message);
      };
      check(rows.length === baseline.length, 'node count');
      for (const row of rows) {
        const original = baseline.find((r) => r.node === row.node);
        check(
          row.baseline_value === original.value &&
            row.parent === original.parent &&
            row.label === original.label &&
            row.unit === original.unit,
          'baseline ' + row.node,
        );
        const revenue = graph.baseline.get('net');
        check(
          row.profit_delta === null || revenue === 0 || revenue === null
            ? row.profit_delta_pct === null
            : near(row.profit_delta_pct, (row.profit_delta / revenue) * 100),
          'revenue normalization ' + row.node,
        );
        const copies = rows.filter((r) => r.metric_id === row.metric_id);
        check(
          copies.every((r) => r.profit_delta === row.profit_delta),
          'aliases ' + row.node,
        );
        if (!model.scenarioRules[row.metric_id]) continue;
        const zero = model.calculateScenario(graph, row.metric_id, 0, period);
        check(near(zero.profit, graph.baseline.get('op')), 'zero ' + row.node);
        const scenario = model.calculateScenario(
          graph,
          row.metric_id,
          row.requested_change_pct,
          period,
        );
        check(near(scenario.profit, row.scenario_profit), 'independence ' + row.node);
        for (const group of [
          ['share_pl1', 'share_pl2'],
          ['share_pl2_month', 'share_pl2_annual'],
          ['apple_share', 'google_share', 'card_share'],
        ]) {
          const values = group.map((id) => scenario.values.get(id));
          check(
            values.every((v) => v >= 0 && v <= 100) &&
              near(
                values.reduce((a, b) => a + b, 0),
                100,
              ),
            'shares ' + row.node,
          );
        }
        check(
          scenario.values.get('sold_impressions') <=
            scenario.values.get('available_impressions') + 0.001,
          'inventory ' + row.node,
        );
        check(
          scenario.values.get('returned') <= scenario.values.get('inactive_base') + 0.001,
          'reactivation ' + row.node,
        );
      }
      const aggregateIds = new Set(
        rows
          .filter((row) => row.parent !== null)
          .map((row) => rows.find((parent) => parent.node === row.parent)?.metric_id),
      );
      check(
        selection.every((row) => !aggregateIds.has(row.metric_id)),
        'no economic aggregates',
      );
      check(
        new Set(selection.map((row) => row.metric_id)).size === selection.length,
        'unique selected metrics',
      );
      check(
        selection.every(
          (row) =>
            row.profit_delta ===
            rows.find((original) => original.metric_id === row.metric_id)?.profit_delta,
        ),
        'selection reuses C60 effects',
      );
      const tvod = model.calculateScenario(graph, 'tvod', 20, period);
      const tvodDelta = tvod.value - graph.baseline.get('tvod');
      check(
        near(tvod.values.get('retail_volume'), graph.baseline.get('retail_volume') + tvodDelta),
        'TVOD turnover',
      );
      check(
        near(
          tvod.values.get('rental_licensor_cost'),
          (tvod.value * graph.baseline.get('licensor_rate')) / 100,
        ),
        'TVOD licensor',
      );
      check(JSON.stringify(baseline) === before, 'immutable facts');
      summaries.push({
        from,
        to,
        count: rows.length,
        profit: graph.baseline.get('op'),
        issues,
        labels: rows.map((row) => row.label),
      });
    }
    const card = document.createElement('section');
    card.id = 'sensitivity';
    card.style.cssText =
      'height:700px;position:relative;display:flex;flex-direction:column;min-width:0;';
    document.body.prepend(card);
    const liveFilters = new FilterStore();
    const liveManager = new ChartManager(client, liveFilters, {
      registry: ChartRegistry,
      catalog: datasets,
    });
    liveManager.mount('sensitivity', 'C60', card);
    window.sensitivity = { manager: liveManager, filters: liveFilters, executor };
    return summaries;
  } catch (error) {
    await client.dispose();
    throw error;
  }
};
