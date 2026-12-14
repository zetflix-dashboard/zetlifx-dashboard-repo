const units = ['text', 'month', 'rub', 'percent', 'number'];
const identifier = /^[a-zA-Z][a-zA-Z0-9_]*$/;
const parquet = /^[a-z][a-z0-9_]*\.parquet$/;
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const unique = (values) => new Set(values).size === values.length;

function check(condition, message) {
  if (!condition) throw new Error('SQL view: ' + message);
}

function keys(value, allowed) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => allowed.includes(key)),
    'unknown metadata field',
  );
}

export function parseDataset(raw) {
  check(typeof raw === 'string' && raw.length <= 100000, 'file too large');
  const match = /^\/\*\r?\n([\s\S]*?)\r?\n\*\/\r?\n([\s\S]+)$/.exec(raw);
  check(match, 'expected JSON metadata comment followed by SQL');
  const meta = JSON.parse(match[1]);
  const sql = match[2].trimEnd();
  keys(meta, [
    'label',
    'sources',
    'grain',
    'dateRole',
    'filters',
    'localFilters',
    'limitation',
    'fields',
  ]);
  check(
    ['label', 'grain', 'dateRole', 'limitation'].every((key) => text(meta[key])),
    'required descriptive metadata',
  );
  check(
    Array.isArray(meta.sources) &&
      meta.sources.length > 0 &&
      unique(meta.sources) &&
      meta.sources.every((name) => typeof name === 'string' && parquet.test(name)),
    'invalid Parquet sources',
  );
  check(
    Array.isArray(meta.filters) &&
      meta.filters.length <= 1 &&
      meta.filters.every((filter) => filter === 'period'),
    'unsupported global filter',
  );
  const local = meta.localFilters ?? [];
  check(Array.isArray(local) && local.length <= 4, 'invalid local filters');
  for (const filter of local) {
    keys(filter, ['id', 'label', 'options']);
    check(
      typeof filter.id === 'string' &&
        identifier.test(filter.id) &&
        text(filter.label) &&
        Array.isArray(filter.options) &&
        filter.options.length > 0,
      'invalid local filter',
    );
    for (const option of filter.options) {
      keys(option, ['value', 'label']);
      check(text(option.value) && text(option.label), 'invalid local filter option');
    }
    check(
      filter.options[0].value === 'all' && unique(filter.options.map((option) => option.value)),
      'local filter must start with all and have unique options',
    );
  }
  check(unique(local.map((filter) => filter.id)), 'duplicate local filter');
  check(
    meta.fields && typeof meta.fields === 'object' && !Array.isArray(meta.fields),
    'invalid fields',
  );
  const fields = Object.entries(meta.fields);
  check(fields.length > 0, 'missing result fields');
  for (const [name, field] of fields) {
    keys(field, ['label', 'unit']);
    check(
      identifier.test(name) && text(field.label) && units.includes(field.unit),
      'invalid result field',
    );
  }

  // Guard against accidental multi-statement queries and non-local file reads.
  // This is a conservative contract check, not a SQL security sandbox.
  const tokens = sql.match(/'(?:''|[^'])*'|--[^\n]*|\/\*[\s\S]*?\*\/|[A-Za-z_][\w]*|[^\s]/g) || [];
  const clean = tokens.filter((token) => !token.startsWith('--') && !token.startsWith('/*'));
  const words = clean.map((token) => token.toLowerCase());
  check(['select', 'with'].includes(words[0]), 'only SELECT/WITH queries');
  if (words.at(-1) === ';') words.pop();
  check(!words.includes(';'), 'multiple statements are forbidden');
  const forbidden =
    /^(attach|detach|install|load|copy|export|import|pragma|set|reset|create|drop|alter|insert|update|delete|merge|truncate|call|vacuum|checkpoint|read_csv.*|read_json.*|read_text|read_blob|glob|query|query_table|parquet_scan|sqlite_scan|postgres_scan|httpfs|http_get)$/;
  check(!words.some((word) => forbidden.test(word)), 'unsupported SQL operation');
  check(
    !words.some((word) => word === '"' || word === '$' || word === "'"),
    'unsupported quoted identifier or SQL literal',
  );
  const used = new Set();
  for (let i = 0; i < words.length; i++) {
    if (words[i] === 'read_parquet') {
      const name = clean[i + 2]?.slice(1, -1);
      check(
        words[i + 1] === '(' &&
          /^'[a-z][a-z0-9_]*\.parquet'$/.test(clean[i + 2]) &&
          words[i + 3] === ')' &&
          meta.sources.includes(name),
        'read_parquet requires one declared local file',
      );
      used.add(name);
    } else if (clean[i]?.startsWith("'") && /(?:\.parquet|https?:\/\/|file:|s3:)/i.test(clean[i])) {
      check(words[i - 2] === 'read_parquet', 'unexpected file or URL literal');
    }
  }
  check(
    meta.sources.every((name) => used.has(name)),
    'unused declared Parquet source',
  );
  check(
    words.filter((word) => word === '?').length ===
      (meta.filters.includes('period') ? 2 : 0) + local.length,
    'parameter count must match period and local filters',
  );
  return Object.freeze({ ...meta, sql });
}
