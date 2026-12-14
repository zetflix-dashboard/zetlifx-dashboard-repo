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
