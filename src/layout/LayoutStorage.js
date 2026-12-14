export const LAYOUT_VERSION = 1;
export const STORAGE_KEY = 'zetflix.layout.overview.v1';
import { validateViewState } from '../shared/charts/ViewState.js';
import { validateLocalFilters } from '../shared/filters/LocalFilters.js';

function inRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function validateLayout(raw, isKnownChart, catalog) {
  if (
    !raw ||
    raw.version !== LAYOUT_VERSION ||
    typeof raw.dashboardId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(raw.dashboardId) ||
    !Array.isArray(raw.widgets)
  ) {
    throw new Error('Неподдерживаемый формат макета');
  }
  if (raw.widgets.length > 100) throw new Error('В макете слишком много графиков');
  const ids = new Set();
  const widgets = raw.widgets.map((item) => {
    if (
      !item ||
      typeof item.instanceId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(item.instanceId)
    ) {
      throw new Error('Недопустимый ID экземпляра');
    }
    if (ids.has(item.instanceId)) throw new Error('Повторяющийся ID экземпляра');
    ids.add(item.instanceId);
    const heading = item.type === 'heading';
    if (heading) {
      if (
        typeof item.title !== 'string' ||
        !item.title.trim() ||
        item.title.length > 100 ||
        item.chartId !== undefined ||
        item.localFilters !== undefined ||
        item.viewState !== undefined
      )
        throw new Error('Некорректный блок заголовка');
    } else if (item.type !== undefined && item.type !== 'chart') {
      throw new Error('Неизвестный тип блока');
    } else if (typeof item.chartId !== 'string' || !isKnownChart(item.chartId)) {
      throw new Error('Неизвестный график: ' + item.chartId);
    }
    if (
      !inRange(item.x, 0, 11) ||
      !inRange(item.y, 0, 1000) ||
      !inRange(item.w, 1, 12) ||
      !inRange(item.h, 1, 20) ||
      item.x + item.w > 12
    ) {
      throw new Error('Недопустимые координаты или размеры для ' + item.instanceId);
    }
    if (heading)
      return {
        type: 'heading',
        instanceId: item.instanceId,
        title: item.title.trim(),
        x: item.x,
        y: item.y,
        w: item.w,
        h: item.h,
      };
    const definition = isKnownChart(item.chartId);
    if (
      (item.localFilters !== undefined || item.viewState !== undefined) &&
      (typeof definition !== 'object' || !definition)
    )
      throw new Error('Нет схемы локального фильтра');
    const localFilters =
      typeof definition === 'object' && definition
        ? validateLocalFilters(definition, item.localFilters || {}, catalog)
        : {};
    return {
      instanceId: item.instanceId,
      chartId: item.chartId,
      ...(Object.keys(localFilters).length ? { localFilters } : {}),
      ...(item.viewState !== undefined
        ? { viewState: validateViewState(definition, item.viewState) }
        : {}),
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
    };
  });
  return {
    version: LAYOUT_VERSION,
    dashboardId: raw.dashboardId,
    title: typeof raw.title === 'string' ? raw.title.slice(0, 80) : 'Пространство',
    widgets,
  };
}
