import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const VIEW = /^src\/shared\/data\/views\/([a-z][A-Za-z0-9]*)\.sql$/;
const RECIPE = /^src\/shared\/charts\/recipes\/([a-z][a-z0-9]*(?:-[a-z0-9]+)+)\.json$/;
const FILE = /^src\/charts\/(C\d{2})-[a-z0-9][a-z0-9-]*\/(chart\.json|README\.md)$/;
export function normalizeMode(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('ru-RU')
    .replace(/^(?:режим|mode)\s*[:=-]?\s*/u, '')
    .trim();
  const aliases = {
    chart: 'chart',
    standard: 'chart',
    'standard mode': 'chart',
    чарт: 'chart',
    график: 'chart',
    admin: 'admin',
    админ: 'admin',
    администратор: 'admin',
  };
  return Object.hasOwn(aliases, value) ? aliases[value] : null;
}
export function parseScope(body = '') {
  const blocks = [...String(body).matchAll(/<!--\s*ZETFLIX_SCOPE\s*\r?\n([\s\S]*?)\r?\n\s*-->/giu)];
  if (!blocks.length) return { mode: 'chart', charts: [], explicit: false };
  if (blocks.length !== 1) throw new Error('Exactly one ZETFLIX_SCOPE block is allowed');
  const fields = {};
  for (const line of blocks[0][1].trim().split(/\r?\n/u)) {
    const match = line.trim().match(/^(mode|charts)\s*:\s*(.*?)\s*$/iu);
    if (!match || Object.hasOwn(fields, match[1].toLowerCase()))
      throw new Error('Invalid or duplicate scope field');
    fields[match[1].toLowerCase()] = match[2];
  }
  const mode = normalizeMode(fields.mode);
  if (!mode) throw new Error('Only chart and admin modes exist; batch has been removed');
  const charts = (fields.charts || '')
    .split(/[,;\s]+/u)
    .filter(Boolean)
    .map((v) => v.toUpperCase());
  if (
    charts.some((v) => !/^C\d{2}$/.test(v)) ||
    new Set(charts).size !== charts.length ||
    (mode === 'admin' && charts.length)
  )
    throw new Error('Invalid or duplicate C-ID; admin must leave charts empty');
  return { mode, charts, explicit: true };
}
export function checkScope(paths, scope, references = {}) {
  const files = [...new Set(paths)];
  if (!files.length) throw new Error('No changed files');
  if (
    files.some(
      (p) =>
        typeof p !== 'string' ||
        !p ||
        p.startsWith('/') ||
        p.includes('\\') ||
        p.split('/').includes('..'),
    )
  )
    throw new Error('Invalid path');
  if (scope.mode === 'admin' && scope.explicit)
    return { mode: 'admin', charts: [], changed: files.length };
  if (scope.mode !== 'chart') throw new Error('Explicit admin mode required');
  const ids = new Set();
  const directories = new Map();
  for (const path of files) {
    const chart = path.match(FILE);
    const view = path.match(VIEW);
    const recipe = path.match(RECIPE);
    if (!chart && !view && !recipe)
      throw new Error('chart may change only chart declarations, isolated SQL views and recipes');
    if (chart) {
      const directory = path.split('/').slice(0, 3).join('/');
      if (directories.has(chart[1]) && directories.get(chart[1]) !== directory)
        throw new Error('Duplicate C-ID directory');
      directories.set(chart[1], directory);
      ids.add(chart[1]);
    } else {
      const key = view ? view[1] : 'template:' + recipe[1];
      const owners = Object.hasOwn(references, key) ? references[key] : null;
      if (!owners || !Array.isArray(owners.before) || !Array.isArray(owners.after))
        throw new Error('View references must be checked against base and head');
      const affected = new Set([...owners.before, ...owners.after]);
      if (affected.size > 1 && (view || owners.before.length > 0))
        throw new Error('Shared view or template is protected: ' + key);
      for (const id of affected) ids.add(id);
    }
  }
  if (
    scope.charts.length &&
    (scope.charts.length !== ids.size || scope.charts.some((id) => !ids.has(id)))
  )
    throw new Error('Declared C-IDs must match affected charts');
  return { mode: 'chart', charts: [...ids].sort(), changed: files.length };
}
export function runCli() {
  const { GITHUB_EVENT_PATH, GITHUB_BASE_SHA, GITHUB_HEAD_SHA, QUEUED_PULL_REQUEST_PATH } =
    process.env;
  if (![GITHUB_BASE_SHA, GITHUB_HEAD_SHA].every((s) => /^[0-9a-f]{40}$/.test(s || '')))
    throw new Error('Exact base/head SHAs required');
  const event = JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8'));
  const queued = Boolean(event.merge_group);
  const pull = queued
    ? JSON.parse(readFileSync(QUEUED_PULL_REQUEST_PATH, 'utf8'))
    : event.pull_request;
  if (!pull) throw new Error('PR event required');
  if (pull.head.ref.startsWith('admin/layout-'))
    throw new Error('Save workspace changes from the current dashboard tab');
  if (queued) {
    const [first, second, extra] = execFileSync(
      'git',
      ['show', '-s', '--format=%P', GITHUB_HEAD_SHA],
      { encoding: 'utf8' },
    )
      .trim()
      .split(' ');
    if (first !== GITHUB_BASE_SHA || second !== pull.head.sha || extra || pull.base.ref !== 'main')
      throw new Error('Expected a merge queue candidate with one PR on the specified base');
  }
  // --no-renames checks both the old and new path; -z handles whitespace safely.
  const paths = execFileSync(
    'git',
    [
      'diff',
      '--no-renames',
      '--name-only',
      '-z',
      queued ? GITHUB_BASE_SHA + '..' + GITHUB_HEAD_SHA : GITHUB_BASE_SHA + '...' + GITHUB_HEAD_SHA,
    ],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);
  const scope = parseScope(pull.body);
  const references = Object.create(null);
  if (scope.mode === 'chart') {
    for (const path of paths) {
      const view = path.match(VIEW);
      if (view) references[view[1]] = { before: [], after: [] };
      const recipe = path.match(RECIPE);
      if (recipe) references['template:' + recipe[1]] = { before: [], after: [] };
    }
    if (Object.keys(references).length) {
      for (const [sha, side] of [
        [GITHUB_BASE_SHA, 'before'],
        [GITHUB_HEAD_SHA, 'after'],
      ]) {
        const chartFiles = execFileSync(
          'git',
          ['ls-tree', '-r', '--name-only', '-z', sha, '--', 'src/charts'],
          { encoding: 'utf8' },
        ).split('\0');
        for (const path of chartFiles) {
          const match = path.match(FILE);
          if (!match || match[2] !== 'chart.json') continue;
          const chart = JSON.parse(
            execFileSync('git', ['show', sha + ':' + path], { encoding: 'utf8' }),
          );
          if (Object.hasOwn(references, chart.dataset))
            references[chart.dataset][side].push(match[1]);
          const templateKey = 'template:' + chart.template;
          if (Object.hasOwn(references, templateKey)) references[templateKey][side].push(match[1]);
        }
      }
    }
  }
  const result = checkScope(paths, scope, references);
  const tree = execFileSync(
    'git',
    [
      'ls-tree',
      '-r',
      '-z',
      GITHUB_HEAD_SHA,
      '--',
      'src/charts',
      'src/shared/data/views',
      'src/shared/charts/recipes',
    ],
    { encoding: 'utf8' },
  );
  if (
    tree
      .split('\0')
      .filter(Boolean)
      .some((line) => !line.startsWith('100644 blob '))
  )
    throw new Error('Chart/view symlinks, executables and submodules are forbidden');
  console.log(JSON.stringify(result));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runCli();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
