import {
  loadWorkspace,
  makeSpace,
  omitRemovedCharts,
  validateWorkspace,
  WorkspaceCapacityError,
} from './WorkspaceStore.js';

export const WORKSPACE_PATH = 'src/layout/workspace.json';
export const MAX_WORKSPACE_BYTES = 1_000_000;
export const ACTIVE_KEY = 'zetflix.active-space.v1';
export const CACHE_KEY = 'zetflix.shared-workspace.v1';
export const PENDING_KEY = 'zetflix.workspace-pending.v1';
export const TOKEN_KEY = 'zetflix.workspace-token.v1';
const LEGACY_DRAFT_KEY = 'zetflix.workspace-draft.v1';

export function validateSharedWorkspace(raw, known, activeId) {
  const spaces = raw?.spaces;
  const selected = spaces?.some?.((space) => !space?.hidden && space?.id === activeId)
    ? activeId
    : (spaces?.find?.((space) => space && !space.hidden)?.id ?? null);
  return validateWorkspace(
    {
      version: raw?.version,
      activeId: selected,
      spaces,
      removedCharts: raw?.removedCharts,
      chartTitles: raw?.chartTitles,
    },
    known,
  );
}

export function serializeWorkspace(state) {
  const { activeId, ...shared } = state;
  const text = JSON.stringify(shared, null, 2) + '\n';
  if (new TextEncoder().encode(text).length > MAX_WORKSPACE_BYTES)
    throw new WorkspaceCapacityError('Файл макета больше 1 МБ');
  return text;
}

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const sameLayout = (a, b) =>
  equal(a.spaces, b.spaces) &&
  equal(a.removedCharts ?? [], b.removedCharts ?? []) &&
  equal(a.chartTitles ?? {}, b.chartTitles ?? {});

export class WorkspaceConflict extends Error {
  constructor() {
    super('Коллега изменил ту же часть макета. Скачайте свои правки и продолжите с новым макетом.');
  }
}

function mergeValue(base, local, remote) {
  if (equal(local, base)) return remote;
  if (equal(remote, base) || equal(local, remote)) return local;
  throw new WorkspaceConflict();
}

function mergeById(base, local, remote, key, merge) {
  const index = (items) => new Map(items.map((item) => [item[key], item]));
  const before = index(base);
  const wanted = index(local);
  const latest = index(remote);
  return [...new Set([...latest.keys(), ...wanted.keys()])]
    .map((id) => merge(before.get(id), wanted.get(id), latest.get(id)))
    .filter(Boolean);
}

function overlaps(a, b) {
  return a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function mergeSpace(base, local, remote) {
  if (!base || !local || !remote) return mergeValue(base, local, remote);
  const widgets = mergeById(base.widgets, local.widgets, remote.widgets, 'instanceId', mergeValue);
  const localCards = new Map(local.widgets.map((widget) => [widget.instanceId, widget]));
  const remoteCards = new Map(remote.widgets.map((widget) => [widget.instanceId, widget]));
  for (const [index, card] of widgets.entries()) {
    for (const other of widgets.slice(index + 1)) {
      if (
        overlaps(card, other) &&
        !overlaps(localCards.get(card.instanceId), localCards.get(other.instanceId)) &&
        !overlaps(remoteCards.get(card.instanceId), remoteCards.get(other.instanceId))
      )
        throw new WorkspaceConflict();
    }
  }
  return makeSpace(
    mergeValue(base.title, local.title, remote.title),
    base.id,
    widgets,
    mergeValue(base.color, local.color, remote.color),
    mergeValue(base.hidden, local.hidden, remote.hidden),
  );
}

// operationId is persisted with the pending save, not generated per retry.
export function mergeWorkspace(
  base,
  local,
  remote,
  known,
  operationId,
  report = { copies: [], kept: [] },
) {
  const removedCharts = [
    ...new Set([...(local.removedCharts ?? []), ...(remote.removedCharts ?? [])]),
  ];
  const [before, wanted, latest] = [base, local, remote].map((state) =>
    omitRemovedCharts(state.spaces, removedCharts),
  );
  const beforeById = new Map(before.map((space) => [space.id, space]));
  const wantedById = new Map(wanted.map((space) => [space.id, space]));
  const latestById = new Map(latest.map((space) => [space.id, space]));
  const spaces = [];
  let activeId = local.activeId;
  for (const id of new Set([...latestById.keys(), ...wantedById.keys()])) {
    const original = beforeById.get(id);
    const mine = wantedById.get(id);
    const theirs = latestById.get(id);
    const index = wanted.findIndex((space) => space.id === id);
    const copyId = operationId && mine ? 'conflict-' + operationId + '-' + index : null;
    // A previous PUT may have succeeded even if its response was lost. Keep the
    // existing copy (including any subsequent edits), rather than making another.
    if (copyId && latestById.has(copyId)) {
      if (theirs) spaces.push(theirs);
      report.copies.push(copyId);
      if (activeId === id) activeId = copyId;
      continue;
    }
    try {
      const merged = mergeSpace(original, mine, theirs);
      if (merged) spaces.push(merged);
    } catch (error) {
      if (!(error instanceof WorkspaceConflict) || !operationId) throw error;
      if (theirs) spaces.push(theirs);
      if (!mine) {
        report.kept.push(id);
        continue;
      }
      const suffix = ' · Копия';
      const title = mine.title.slice(0, 80 - suffix.length).trimEnd() + suffix;
      spaces.push(makeSpace(title, copyId, mine.widgets, 'gray', mine.hidden));
      report.copies.push(copyId);
      if (activeId === id) activeId = copyId;
    }
  }
  const titleIds = new Set(
    [base, local, remote].flatMap((state) => Object.keys(state.chartTitles ?? {})),
  );
  const chartTitles = Object.fromEntries(
    [...titleIds].flatMap((id) => {
      const title = mergeValue(
        base.chartTitles?.[id],
        local.chartTitles?.[id],
        remote.chartTitles?.[id],
      );
      return title === undefined ? [] : [[id, title]];
    }),
  );
  return validateSharedWorkspace(
    { version: Math.max(local.version, remote.version), spaces, removedCharts, chartTitles },
    known,
    activeId,
  );
}

export function recoverLegacyWorkspace(fallback, known, storage) {
  try {
    const draft = storage?.getItem(LEGACY_DRAFT_KEY);
    const old = draft
      ? validateWorkspace(JSON.parse(draft).state, known)
      : loadWorkspace(fallback, known, storage).state;
    return sameLayout(old, fallback) ? null : old;
  } catch {
    return null;
  }
}
