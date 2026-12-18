import { validateLayout, STORAGE_KEY as LEGACY_KEY } from './LayoutStorage.js';
export const WORKSPACE_KEY = 'zetflix.workspaces.v2';
export const MAX_SPACES = 40;
export const SPACE_COLORS = Object.freeze([
  'default',
  'gray',
  'blue',
  'green',
  'purple',
  'orange',
  'red',
]);

export class WorkspaceCapacityError extends Error {}

export function makeSpace(title, id, widgets = [], color = 'default', hidden = false) {
  return {
    id,
    title,
    ...(color === 'default' || color === undefined ? {} : { color }),
    ...(hidden ? { hidden: true } : {}),
    widgets: structuredClone(widgets),
  };
}
const copy = (value) => structuredClone(value);
export function omitRemovedCharts(spaces, removedCharts) {
  if (!removedCharts.length) return spaces;
  const removed = new Set(removedCharts);
  return spaces.map((space) =>
    Array.isArray(space?.widgets)
      ? { ...space, widgets: space.widgets.filter((widget) => !removed.has(widget?.chartId)) }
      : space,
  );
}
export function validateWorkspace(raw, known, catalog) {
  if (!raw || ![2, 3, 4].includes(raw.version) || !Array.isArray(raw.spaces))
    throw new Error('Неподдерживаемый файл пространств');
  if (raw.spaces.length > MAX_SPACES)
    throw new WorkspaceCapacityError('Достигнут лимит 40 пространств');
  const removed = raw.removedCharts === undefined ? [] : raw.removedCharts;
  if (
    !Array.isArray(removed) ||
    removed.length > 100 ||
    removed.some((id) => typeof id !== 'string' || !/^C(?:\d{2}|[1-9]\d{2})$/.test(id))
  )
    throw new Error('Некорректный список удалённых графиков');
  const removedCharts = [...new Set(removed)].sort();
  const titles = raw.chartTitles === undefined ? {} : raw.chartTitles;
  if (titles === null || typeof titles !== 'object' || Array.isArray(titles))
    throw new Error('Некорректные названия графиков');
  const titleEntries = Object.entries(titles).sort(([a], [b]) => a.localeCompare(b));
  if (
    titleEntries.length > 100 ||
    titleEntries.some(
      ([id, title]) =>
        !/^C(?:\d{2}|[1-9]\d{2})$/.test(id) ||
        typeof title !== 'string' ||
        !title.trim() ||
        title.trim().length > 160,
    )
  )
    throw new Error('Название графика: от 1 до 160 символов');
  const chartTitles = Object.fromEntries(titleEntries.map(([id, title]) => [id, title.trim()]));
  const ids = new Set();
  const spaces = omitRemovedCharts(raw.spaces, removedCharts).map((space) => {
    if (
      !space ||
      typeof space.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(space.id) ||
      ids.has(space.id)
    )
      throw new Error('Некорректный или повторяющийся ID пространства');
    ids.add(space.id);
    if (typeof space.title !== 'string' || !space.title.trim() || space.title.length > 80)
      throw new Error('Название: от 1 до 80 символов');
    if (space.color !== undefined && !SPACE_COLORS.includes(space.color))
      throw new Error('Недопустимый цвет пространства');
    if (space.hidden !== undefined && typeof space.hidden !== 'boolean')
      throw new Error('Некорректная видимость пространства');
    const layout = validateLayout(
      { version: 1, dashboardId: space.id, widgets: space.widgets },
      known,
      catalog,
    );
    return makeSpace(space.title.trim(), space.id, layout.widgets, space.color, space.hidden);
  });
  const visible = spaces.filter((space) => !space.hidden);
  if (visible.length ? !visible.some((space) => space.id === raw.activeId) : raw.activeId !== null)
    throw new Error('Активное пространство не найдено');
  return {
    version: Math.max(raw.version, titleEntries.length ? 4 : removedCharts.length ? 3 : 2),
    activeId: raw.activeId,
    spaces,
    ...(removedCharts.length ? { removedCharts } : {}),
    ...(titleEntries.length ? { chartTitles } : {}),
  };
}
export function createWorkspace(charts, id = 'initial') {
  return {
    version: 2,
    activeId: id,
    spaces: [
      {
        id,
        title: 'Мой дашборд',
        widgets: charts.map((chart, i) => ({
          instanceId: chart.id.toLowerCase() + '-initial',
          chartId: chart.id,
          x: (i % 2) * 6,
          y: Math.floor(i / 2) * 5,
          w: 6,
          h: 5,
        })),
      },
    ],
  };
}
export function loadWorkspace(fallback, known, storage) {
  try {
    const raw = storage.getItem(WORKSPACE_KEY);
    if (raw) return { state: validateWorkspace(JSON.parse(raw), known), warning: '' };
    const legacy = storage.getItem(LEGACY_KEY);
    if (legacy) {
      const layout = validateLayout(JSON.parse(legacy), known);
      return {
        state: {
          version: 2,
          activeId: 'imported',
          spaces: [{ id: 'imported', title: layout.title, widgets: layout.widgets }],
        },
        warning: 'Прежний макет перенесён. Исходная копия сохранена.',
      };
    }
    return { state: copy(fallback), warning: '' };
  } catch {
    return {
      state: copy(fallback),
      warning: 'Не удалось прочитать сохранённый макет. Исходная запись не изменена.',
      recovery: true,
    };
  }
}
export class WorkspaceStore {
  constructor(initial, known) {
    this.known = known;
    this.state = validateWorkspace(initial, known);
    this.past = [];
    this.future = [];
  }
  current() {
    return copy(this.state);
  }
  active() {
    return this.state.spaces.find((s) => s.id === this.state.activeId);
  }
  commit(next) {
    const validated = validateWorkspace(next, this.known);
    if (JSON.stringify(this.state) === JSON.stringify(validated)) return false;
    this.past.push(copy(this.state));
    if (this.past.length > 40) this.past.shift();
    this.state = validated;
    this.future = [];
    return true;
  }
  changeActive(patch) {
    const state = this.current();
    const space = state.spaces.find((s) => s.id === state.activeId);
    if (!space) throw new Error('Сначала создайте пространство');
    Object.assign(space, patch);
    return this.commit(state);
  }
  select(id) {
    if (!this.state.spaces.some((s) => !s.hidden && s.id === id))
      throw new Error('Пространство не найдено');
    this.state.activeId = id;
  }
  create(title, id, color = 'default') {
    const next = this.current();
    next.spaces.push(makeSpace(title, id, [], color));
    next.activeId = id;
    this.commit(next);
  }
  removeActive() {
    const next = this.current();
    next.spaces = next.spaces.filter((s) => s.id !== next.activeId);
    next.activeId = next.spaces.find((space) => !space.hidden)?.id ?? null;
    this.commit(next);
  }
  undo() {
    if (this.past.length) {
      this.future.push(copy(this.state));
      this.state = this.past.pop();
    }
  }
  redo() {
    if (this.future.length) {
      this.past.push(copy(this.state));
      this.state = this.future.pop();
    }
  }
}
