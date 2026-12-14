import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeWorkspace, WorkspaceConflict } from '../src/layout/SharedWorkspace.js';
import { validateWorkspace, WorkspaceCapacityError } from '../src/layout/WorkspaceStore.js';

const known = () => true;
const base = {
  version: 2,
  activeId: 'overview',
  spaces: [
    {
      id: 'overview',
      title: 'Overview',
      widgets: [
        { instanceId: 'first', chartId: 'C03', x: 0, y: 0, w: 6, h: 2 },
        { instanceId: 'second', chartId: 'C18', x: 6, y: 0, w: 6, h: 2 },
      ],
    },
  ],
};

test('a save merges changes to independent cards and can replay the same write', () => {
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.spaces[0].widgets[0].h = 3;
  remote.spaces[0].widgets[1].h = 4;
  const merged = mergeWorkspace(base, local, remote, known);
  assert.deepEqual(
    merged.spaces[0].widgets.map(({ h }) => h),
    [3, 4],
  );
  assert.deepEqual(mergeWorkspace(base, local, merged, known), merged);
});

test('a save refuses a concurrent update to the same card', () => {
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.spaces[0].widgets[0].h = 3;
  remote.spaces[0].widgets[0].h = 4;
  assert.throws(() => mergeWorkspace(base, local, remote, known), WorkspaceConflict);
});

test('a save refuses a new collision caused by two individually valid layouts', () => {
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.spaces[0].widgets[0].y = 4;
  remote.spaces[0].widgets[1].x = 0;
  remote.spaces[0].widgets[1].y = 4;
  assert.throws(() => mergeWorkspace(base, local, remote, known), WorkspaceConflict);
});

test('project deletions remove every instance and survive concurrent workspace edits', () => {
  const before = structuredClone(base);
  before.spaces.push({
    id: 'other',
    title: 'Other',
    widgets: [{ ...before.spaces[0].widgets[0], instanceId: 'another' }],
  });
  const deleting = { ...structuredClone(before), removedCharts: ['C03'] };
  const editing = structuredClone(before);
  editing.spaces[0].widgets[1].h = 4;
  editing.spaces[1].widgets[0].h = 3;
  const merged = mergeWorkspace(before, deleting, editing, known);
  assert.equal(merged.version, 3);
  assert.deepEqual(merged.removedCharts, ['C03']);
  assert.deepEqual(
    merged.spaces.map(({ widgets }) => widgets.map(({ chartId }) => chartId)),
    [['C18'], []],
  );
  assert.equal(merged.spaces[0].widgets[0].h, 4);
  assert.deepEqual(mergeWorkspace(before, editing, deleting, known), merged);
});

test('display titles are merged per chart and survive workspace edits', () => {
  const local = { ...structuredClone(base), chartTitles: { C03: 'Финансы' } };
  const remote = { ...structuredClone(base), chartTitles: { C18: 'Реклама' } };
  remote.spaces[0].widgets[1].h = 4;
  const merged = mergeWorkspace(base, local, remote, known);
  assert.equal(merged.version, 4);
  assert.deepEqual(merged.chartTitles, { C03: 'Финансы', C18: 'Реклама' });
  assert.equal(merged.spaces[0].widgets[1].h, 4);
  assert.throws(
    () => mergeWorkspace(base, local, { ...remote, chartTitles: { C03: 'Выручка' } }, known),
    WorkspaceConflict,
  );
});

test('conflicts create one gray copy per space and preserve independent changes', () => {
  const before = structuredClone(base);
  before.spaces.push({ ...structuredClone(before.spaces[0]), id: 'finance', title: 'Finance' });
  before.spaces.push({ id: 'other', title: 'Other', widgets: [] });
  const local = structuredClone(before);
  const remote = structuredClone(before);
  for (const i of [0, 1]) {
    local.spaces[i].widgets[0].h = 3;
    remote.spaces[i].widgets[0].h = 4;
  }
  local.spaces[2].title = 'Changed';
  const report = { copies: [], kept: [] };
  const result = mergeWorkspace(before, local, remote, known, 'save-1', report);
  assert.deepEqual(report.copies, ['conflict-save-1-0', 'conflict-save-1-1']);
  assert.equal(result.spaces.length, 5);
  assert.equal(result.activeId, report.copies[0]);
  for (const [i, id] of report.copies.entries()) {
    const copy = result.spaces.find((space) => space.id === id);
    assert.equal(copy.color, 'gray');
    assert.deepEqual(copy.widgets, local.spaces[i].widgets);
    assert.equal(result.spaces.find((space) => space.id === local.spaces[i].id).widgets[0].h, 4);
  }
  assert.equal(result.spaces.find((space) => space.id === 'other').title, 'Changed');
  result.spaces[1].title = 'Edited copy';
  const replay = mergeWorkspace(before, local, result, known, 'save-1');
  assert.deepEqual(replay, result);
});

test('space color and title merge independently; old files keep their shape', () => {
  assert.deepEqual(validateWorkspace(base, known), base);
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.spaces[0].color = 'blue';
  remote.spaces[0].title = 'Renamed';
  const result = mergeWorkspace(base, local, remote, known, 'save-2');
  assert.equal(result.spaces[0].color, 'blue');
  assert.equal(result.spaces[0].title, 'Renamed');
  remote.spaces[0].color = 'green';
  const conflict = mergeWorkspace(base, local, remote, known, 'save-3');
  assert.equal(conflict.spaces[1].color, 'gray');
  local.spaces[0].color = 'invalid';
  assert.throws(() => validateWorkspace(local, known));
});

test('remote deletion keeps a locally edited copy; local deletion keeps remote changes', () => {
  const local = structuredClone(base);
  local.spaces[0].title = 'Edited';
  const empty = { version: 2, activeId: null, spaces: [] };
  const result = mergeWorkspace(base, local, empty, known, 'save-4');
  assert.equal(result.spaces[0].color, 'gray');
  assert.equal(result.spaces[0].title, 'Edited · Копия');
  const report = { copies: [], kept: [] };
  assert.deepEqual(mergeWorkspace(base, empty, local, known, 'save-5', report), local);
  assert.deepEqual(report.kept, ['overview']);
});

test('capacity prevents partial saves', () => {
  const remote = structuredClone(base);
  remote.spaces[0].title = 'Remote';
  for (let i = 1; i < 40; i++)
    remote.spaces.push({ id: 'space-' + i, title: 'Space', widgets: [] });
  const local = structuredClone(base);
  local.spaces[0].title = 'Local';
  assert.throws(() => mergeWorkspace(base, local, remote, known, 'save-6'), WorkspaceCapacityError);
});
