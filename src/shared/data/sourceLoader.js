import { transformContracts } from './transformContracts.js';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceRoot = fileURLToPath(new URL('./sources/', import.meta.url));
const parquetRoot = fileURLToPath(new URL('../../../public/data/', import.meta.url));
const idPattern = /^[a-z][a-zA-Z0-9_]*$/;
const filePattern = /^[a-z][a-z0-9_]*\.parquet$/;
const units = [
  'text',
  'month',
  'number',
  'rub',
  'percent',
  'users',
  'purchases',
  'hours',
  'rubPerUser',
  'rubPerHour',
];
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value, key);
const validId = (id) => typeof id === 'string' && idPattern.test(id) && !own(Object.prototype, id);

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function checkKeys(object, allowed) {
  check(isRecord(object), 'Expected a source metadata object');
  const known = Object.keys(object).every((key) => allowed.includes(key));
  check(known, 'Unknown source metadata field');
}

export function parseSource(content, availableFiles) {
  // Read as text, never import or execute a contributor's JS module.
  const match = content.trim().match(/^export default\s+(\{[\s\S]*\})\s*;?$/);
  check(match, 'Source must contain only export default followed by a JSON object');
  const source = JSON.parse(match[1]);
  checkKeys(source, [
    'label',
    'sources',
    'sql',
    'grain',
    'dateRole',
    'filters',
    'localFilters',
    'limitation',
    'fields',
    'dependencies',
    'transform',
  ]);
  for (const key of ['label', 'grain', 'dateRole', 'limitation'])
    check(isText(source[key]), 'Missing source ' + key);
  const derived = own(source, 'dependencies') || own(source, 'transform');
  if (derived) {
    check(
      !own(source, 'sql') && !own(source, 'sources'),
      'Derived sources cannot contain SQL or Parquet',
    );
    const contract = transformContracts[source.transform];
    check(own(transformContracts, source.transform) && contract, 'Unknown trusted transform');
    check(
      Array.isArray(source.dependencies) &&
        source.dependencies.length === contract.inputs &&
        new Set(source.dependencies).size === source.dependencies.length &&
        source.dependencies.every(validId),
      'Invalid source dependencies',
    );
    check(
      !source.localFilters?.length,
      'Derived local filters require an explicit mapping contract',
    );
  } else {
    check(
      Array.isArray(source.sources) &&
        source.sources.length > 0 &&
        new Set(source.sources).size === source.sources.length &&
        source.sources.every((file) => filePattern.test(file) && availableFiles.has(file)),
      'Unknown or duplicate Parquet source',
    );
  }
  check(Array.isArray(source.filters), 'Expected global source filters');
  const noPeriod = source.filters.length === 0;
  const onlyPeriod = source.filters.length === 1 && source.filters[0] === 'period';
  check(noPeriod || onlyPeriod, 'Unknown global source filter');
  const filters = source.localFilters ?? [];
  check(Array.isArray(filters) && filters.length <= 4, 'Invalid source local filters');
  const filterIds = new Set();
  for (const filter of filters) {
    checkKeys(filter, ['id', 'label', 'options']);
    check(
      validId(filter.id) && isText(filter.label) && !filterIds.has(filter.id),
      'Invalid or duplicate local filter',
    );
    filterIds.add(filter.id);
    check(
      Array.isArray(filter.options) &&
        filter.options.length > 0 &&
        filter.options[0]?.value === 'all',
      'Local filter requires all as first option',
    );
    const options = new Set();
    for (const option of filter.options) {
      checkKeys(option, ['value', 'label']);
      check(
        isText(option.value) && isText(option.label) && !options.has(option.value),
        'Invalid or duplicate filter option',
      );
      options.add(option.value);
    }
  }
  check(isRecord(source.fields) && Object.keys(source.fields).length > 0, 'Missing source fields');
  for (const [id, field] of Object.entries(source.fields)) {
    checkKeys(field, ['label', 'unit', 'additive', 'normalize', 'ratio']);
    check(validId(id) && isText(field.label) && units.includes(field.unit), 'Invalid source field');
    const numeric = !['text', 'month'].includes(field.unit);
    for (const key of ['additive', 'normalize'])
      if (own(field, key)) check(typeof field[key] === 'boolean', 'Invalid field flag');
    check(
      !field.additive || (numeric && field.unit !== 'percent'),
      'Only additive numeric fields may be summed',
    );
    check(!field.normalize || field.additive, 'Normalization requires an additive field');
    if (own(field, 'ratio')) {
      checkKeys(field.ratio, ['numerator', 'denominator', 'scale']);
      check(
        numeric &&
          !field.additive &&
          ['numerator', 'denominator'].every(
            (key) =>
              own(source.fields, field.ratio[key]) && source.fields[field.ratio[key]].additive,
          ) &&
          (!own(field.ratio, 'scale') || Number.isFinite(field.ratio.scale)),
        'Invalid source ratio',
      );
    }
  }
  if (derived) return source;
  check(
    typeof source.sql === 'string' ||
      (Array.isArray(source.sql) && source.sql.every((line) => typeof line === 'string')),
    'SQL must be text or an array of lines',
  );
  const sql = Array.isArray(source.sql) ? source.sql.join('\n') : source.sql;
  // Conservative statement guard, not a SQL security sandbox.
  const bare = sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
  check(
    /^\s*(SELECT|WITH)\b/i.test(bare) &&
      !/;|\b(?:INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|COPY|ATTACH|DETACH|INSTALL|LOAD|CALL|EXPORT|IMPORT|PRAGMA|SET|RESET|VACUUM|TRUNCATE|MERGE)\b/i.test(
        bare,
      ),
    'Only one read-only SELECT/WITH query is supported',
  );
  const expectedParams = (source.filters.includes('period') ? 2 : 0) + filters.length;
  const actualParams = (bare.match(/\?/g) || []).length;
  check(actualParams === expectedParams, 'SQL parameter count must match period and local filters');
  return { ...source, sql };
}

export function loadDatasets(root = sourceRoot, dataRoot = parquetRoot) {
  const availableFiles = new Set(readdirSync(dataRoot).filter((name) => filePattern.test(name)));
  const entries = [];
  for (const name of readdirSync(root).sort()) {
    const id = name.slice(0, -3);
    const path = join(root, name);
    const stat = lstatSync(path);
    check(
      name.endsWith('.js') && validId(id) && stat.isFile() && !(stat.mode & 0o111),
      'Invalid source file: ' + name,
    );
    try {
      entries.push([id, parseSource(readFileSync(path, 'utf8'), availableFiles)]);
    } catch (error) {
      throw new Error(name + ': ' + error.message);
    }
  }
  const catalog = Object.fromEntries(entries);
  validateDependencies(catalog);
  return Object.freeze(catalog);
}

// Validate the whole graph after discovery, so filename ordering cannot affect resolution.
export function validateDependencies(catalog) {
  const active = new Set(),
    done = new Set();
  const visit = (id) => {
    check(own(catalog, id), 'Unknown source dependency: ' + id);
    check(!active.has(id), 'Source dependency cycle: ' + [...active, id].join(' -> '));
    if (done.has(id)) return;
    active.add(id);
    const source = catalog[id];
    for (const dependency of source.dependencies || []) {
      visit(dependency);
      const input = catalog[dependency];
      check(
        JSON.stringify(input.filters) === JSON.stringify(source.filters),
        'Dependency filters must match',
      );
      check(
        !input.localFilters?.length,
        'Dependency local filters need an explicit mapping contract',
      );
      for (const [field, unit] of Object.entries(transformContracts[source.transform].fields)) {
        const actual = input.fields[field]?.unit;
        check(
          unit === 'number' ? actual && !['text', 'month'].includes(actual) : actual === unit,
          'Transform input missing or incompatible field: ' + dependency + '.' + field,
        );
      }
    }
    active.delete(id);
    done.add(id);
  };
  for (const id of Object.keys(catalog)) visit(id);
}
