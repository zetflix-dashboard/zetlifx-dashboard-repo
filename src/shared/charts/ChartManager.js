import { attachScreening } from './screening.js';
import './screening.css';
import * as echarts from 'echarts/core';
import './template-styles.css';
import {
  LineChart,
  BarChart,
  ScatterChart,
  PieChart,
  CustomChart,
  FunnelChart,
  HeatmapChart,
  SankeyChart,
} from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  AriaComponent,
  VisualMapComponent,
  MarkLineComponent,
  DataZoomComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { ChartRegistry } from './ChartRegistry.js';
import { SourceExecutor } from '../data/SourceExecutor.js';
import { datasets } from '../data/datasets.js';
import { validateLocalFilters } from '../filters/LocalFilters.js';
import { validateViewState } from './ViewState.js';
import { bindFittedTree } from './fittedTree.js';
import { validateRows } from './contract.js';
import { buildOption, chartTheme, renderIndicator, renderTable } from './templates.js';
echarts.use([
  LineChart,
  BarChart,
  ScatterChart,
  PieChart,
  CustomChart,
  FunnelChart,
  HeatmapChart,
  SankeyChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  AriaComponent,
  VisualMapComponent,
  MarkLineComponent,
  DataZoomComponent,
  CanvasRenderer,
]);
export class ChartManager {
  constructor(data, filters, { registry = ChartRegistry, catalog = datasets } = {}) {
    this.registry = registry;
    this.catalog = catalog;
    this.data = data;
    this.sources = new SourceExecutor(data, catalog);
    this.filters = filters;
    this.sessions = new Map();
    this.unsubscribe = filters.subscribe(() => this.refreshAll());
  }
  mount(
    instanceId,
    chartId,
    container,
    localFilters = {},
    viewState = {},
    onViewChange = () => {},
  ) {
    const definition = this.registry.get(chartId);
    if (!definition) throw new Error('Неизвестный график');
    const node = document.createElement('div');
    node.className = 'widget-chart';
    const overlay = document.createElement('div');
    overlay.className = 'widget-overlay';
    overlay.setAttribute('role', 'status');
    container.append(node, overlay);
    const screening = attachScreening(container, definition);
    if (screening && definition.id === 'C80') node.classList.add('screening-steps');
    const session = {
      screening,
      definition,
      localFilters: validateLocalFilters(definition, localFilters, this.catalog),
      node,
      overlay,
      chart: null,
      request: 0,
      tableSort: {},
      view: validateViewState(definition, viewState),
      onViewChange,
      focusSource: null,
      table: ['table', 'pivot'].includes(definition.template),
    };
    session.observer = new ResizeObserver(() => session.chart?.resize());
    session.observer.observe(node);
    this.sessions.set(instanceId, session);
    void this.refreshOne(instanceId);
  }
  draw(session) {
    session.treeCleanup?.();
    session.treeCleanup = null;
    session.chart?.dispose();
    session.chart = null;
    session.node.replaceChildren();
    const enhanced = Boolean(
      session.definition.stack ||
        session.definition.bubble ||
        session.definition.tableOptions ||
        session.definition.pivot ||
        session.definition.template === 'tree',
    );
    session.node.classList.toggle('table-view', session.table);
    session.node.classList.toggle('analytics-view', enhanced);
    session.node.classList.toggle(
      'indicator-view',
      !session.table && session.definition.template === 'indicator',
    );
    session.node.classList.toggle(
      'sankey-view',
      !session.table && session.definition.template === 'sankey',
    );
    if (session.table) {
      renderTable(
        session.node,
        session.definition,
        session.rows,
        session.definition.tableOptions || session.definition.pivot
          ? session.view
          : session.tableSort,
        () => this.saveView(session),
        this.catalog,
      );
    } else if (session.definition.template === 'indicator') {
      renderIndicator(session.node, session.definition, session.rows, this.catalog);
    } else {
      let plot = session.node;
      if (enhanced) {
        const controls = document.createElement('div');
        controls.className = 'analytics-controls';
        const action = (label, run) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.addEventListener('click', run);
          controls.append(b);
          return b;
        };
        plot = document.createElement('div');
        plot.className = 'analytics-plot';
        session.node.append(controls, plot);
        const d = session.definition;
        if (d.template === 'tree') {
          session.chart = echarts.init(plot, null, { renderer: 'canvas' });
          // Keep the same canvas and series across changes so ECharts can interpolate them.
          const update = (animate = true) => {
            const reduced = !animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
            session.chart.setOption(
              buildOption(d, session.rows, reduced, chartTheme(), null, session.view, this.catalog),
            );
          };
          update();
          session.treeCleanup = bindFittedTree(
            session,
            action,
            () => this.saveView(session),
            update,
          );
          return;
        }
        if (d.stack && (d.stack.modes || []).length > 1)
          for (const mode of d.stack.modes) {
            const b = action(mode === 'absolute' ? 'Значения' : 'Проценты', () => {
              session.view.mode = mode;
              this.saveView(session);
              this.draw(session);
            });
            b.setAttribute(
              'aria-pressed',
              String(mode === (session.view.mode || d.stack.defaultMode || d.stack.modes[0])),
            );
          }
        if (d.bubble?.zoom)
          action('Сбросить масштаб', () => {
            delete session.view.zoom;
            this.saveView(session);
            this.draw(session);
          });
      }
      if (session.definition.template === 'sankey') {
        const controls = document.createElement('div');
        controls.className = 'sankey-filters';
        controls.setAttribute('role', 'group');
        controls.setAttribute('aria-label', 'Выделить исходный сегмент');
        const sources = [
          ...new Set(session.rows.map((row) => String(row[session.definition.dimension]))),
        ];
        for (const source of [null, ...sources]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = source === null ? 'Все' : source;
          button.setAttribute('aria-pressed', String(session.focusSource === source));
          button.addEventListener('click', () => {
            if (session.focusSource === source) return;
            session.focusSource = source;
            this.draw(session);
          });
          controls.append(button);
        }
        const stageLabels = document.createElement('div');
        stageLabels.className = 'sankey-stage-labels';
        const sourceTitle = document.createElement('span');
        sourceTitle.textContent =
          session.definition.sourceTitle ||
          this.catalog[session.definition.dataset].fields[session.definition.dimension].label;
        const targetTitle = document.createElement('span');
        targetTitle.textContent =
          session.definition.targetTitle ||
          this.catalog[session.definition.dataset].fields[session.definition.target].label;
        stageLabels.append(sourceTitle);
        if (session.definition.middleTitle) {
          const middleTitle = document.createElement('span');
          middleTitle.textContent = session.definition.middleTitle;
          stageLabels.append(middleTitle);
        }
        stageLabels.append(targetTitle);
        plot = document.createElement('div');
        plot.className = 'sankey-plot';
        session.node.append(controls, stageLabels, plot);
      }
      session.chart = echarts.init(plot, null, { renderer: 'canvas' });
      session.chart.setOption(
        buildOption(
          session.definition,
          session.rows,
          matchMedia('(prefers-reduced-motion: reduce)').matches,
          chartTheme(),
          session.focusSource,
          session.view,
          this.catalog,
        ),
      );
      if (enhanced) {
        if (
          session.definition.stack ||
          session.definition.bubble?.color === 'category' ||
          session.definition.bubble?.color === 'sign'
        ) {
          const select = document.createElement('select');
          select.setAttribute('aria-label', 'Выделить категорию');
          const all = document.createElement('option');
          all.value = '';
          all.textContent = 'Все категории';
          select.append(all);
          const names = session.chart
            .getOption()
            .series.filter((series) => series.id !== 'analytics-lines')
            .map((series) => series.name);
          for (const name of names) {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            select.append(option);
          }
          select.addEventListener('change', () => {
            session.chart.dispatchAction({ type: 'downplay' });
            if (select.value)
              session.chart.dispatchAction({ type: 'highlight', seriesName: select.value });
          });
          session.node.querySelector('.analytics-controls').append(select);
        }
        session.chart.on('legendselectchanged', (event) => {
          session.view.legend = event.selected;
          this.saveView(session);
        });
        session.chart.on('datazoom', () => {
          const axes = session.chart.getOption().dataZoom;
          session.view.zoom = {
            start: axes[0].start,
            end: axes[0].end,
            startY: axes[1].start,
            endY: axes[1].end,
          };
          this.saveView(session);
        });
      }
    }
  }
  saveView(session) {
    const { page, ...persistent } = session.view;
    session.onViewChange(validateViewState(session.definition, persistent));
  }
  setLocalFilters(id, next) {
    const session = this.sessions.get(id);
    if (!session) return;
    const normalized = validateLocalFilters(session.definition, next, this.catalog);
    if (JSON.stringify(normalized) === JSON.stringify(session.localFilters)) return;
    session.localFilters = normalized;
    void this.refreshOne(id);
  }
  toggleTable(id) {
    const s = this.sessions.get(id);
    if (!s || ['table', 'pivot'].includes(s.definition.template)) return false;
    s.table = !s.table;
    if (s.rows?.length) this.draw(s);
    return s.table;
  }
  async refreshOne(id, force = false) {
    const s = this.sessions.get(id);
    if (!s) return;
    s.controller?.abort();
    const controller = (s.controller = new AbortController());
    const request = ++s.request;
    s.node.setAttribute('aria-busy', 'true');
    s.overlay.hidden = false;
    s.overlay.replaceChildren('Загрузка данных…');
    // Never leave stale values exposed while the period is changing.
    s.treeCleanup?.();
    s.treeCleanup = null;
    s.chart?.dispose();
    s.chart = null;
    s.node.replaceChildren();
    s.rows = null;
    s.screening?.([]);
    try {
      const rows = validateRows(
        await this.sources.query(s.definition.dataset, this.filters.get(), s.localFilters, {
          signal: controller.signal,
          force,
        }),
        s.definition,
        this.catalog,
      );
      if (this.sessions.get(id) !== s || request !== s.request) return;
      s.rows = s.screening ? s.screening(rows) : rows;
      if (
        s.definition.template === 'sankey' &&
        s.focusSource !== null &&
        !rows.some((row) => String(row[s.definition.dimension]) === s.focusSource)
      )
        s.focusSource = null;
      if (!rows.length) {
        s.overlay.textContent = 'За выбранный период нет данных';
        return;
      }
      this.draw(s);
      s.overlay.hidden = true;
    } catch (error) {
      if (this.sessions.get(id) !== s || request !== s.request || error.name === 'AbortError')
        return;
      s.overlay.replaceChildren('Не удалось загрузить данные. ');
      const retry = document.createElement('button');
      retry.textContent = 'Повторить';
      retry.type = 'button';
      retry.addEventListener('click', () => this.refreshOne(id));
      s.overlay.append(retry);
      console.error('Chart ' + s.definition.id, error);
    } finally {
      if (this.sessions.get(id) === s && request === s.request)
        s.node.setAttribute('aria-busy', 'false');
    }
  }
  applyTheme() {
    for (const session of this.sessions.values()) {
      if (session.chart && session.rows?.length) {
        session.chart.setOption(
          buildOption(
            session.definition,
            session.rows,
            matchMedia('(prefers-reduced-motion: reduce)').matches,
            chartTheme(),
            session.focusSource,
            session.view,
            this.catalog,
          ),
          { notMerge: true },
        );
      }
    }
  }
  refreshAll() {
    for (const [id, session] of this.sessions) {
      if (this.catalog[session.definition.dataset].filters.includes('period'))
        void this.refreshOne(id);
    }
  }
  async reloadAll() {
    const clearing = this.data.clearCache();
    const refreshing = [...this.sessions.keys()].map((id) => this.refreshOne(id));
    await Promise.all([clearing, ...refreshing]);
  }
  resizeAll() {
    for (const s of this.sessions.values()) s.chart?.resize();
  }
  disposeOne(id) {
    const s = this.sessions.get(id);
    if (!s) return;
    s.controller?.abort();
    s.observer.disconnect();
    s.treeCleanup?.();
    s.treeCleanup = null;
    s.chart?.dispose();
    this.sessions.delete(id);
  }
  dispose() {
    this.unsubscribe();
    for (const id of [...this.sessions.keys()]) this.disposeOne(id);
  }
}
