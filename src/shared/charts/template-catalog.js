// Templates are data, not executable plugins. Only the protected renderer consumes them.
export const BUILTIN_TYPES = Object.freeze([
  'line',
  'bar',
  'combo',
  'scatter',
  'pie',
  'table',
  'tree',
  'waterfall',
  'funnel',
  'heatmap',
  'indicator',
  'sankey',
  'radar',
  'treemap',
]);

const range = (min, max) => (v) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const oneOf =
  (...values) =>
  (v) =>
    values.includes(v);
const commonLine = { lineWidth: range(1, 5), symbolSize: range(2, 14), areaOpacity: range(0, 0.4) };
const bar = { barMaxWidth: range(8, 60) };
const rules = {
  line: commonLine,
  combo: { ...commonLine, ...bar },
  bar,
  scatter: { symbolSize: range(3, 18) },
  pie: { innerRadius: range(0, 65), outerRadius: range(35, 85) },
  tree: { symbolSize: range(4, 16), orientation: oneOf('LR', 'RL', 'TB', 'BT') },
  funnel: { gap: range(0, 12) },
  radar: { shape: oneOf('polygon', 'circle'), radius: range(35, 75), ...commonLine },
  treemap: { gap: range(0, 8) },
};

export function validateTemplate(id, raw) {
  if (
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(id) ||
    BUILTIN_TYPES.includes(id) ||
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).some((key) => !['base', 'style'].includes(key)) ||
    !BUILTIN_TYPES.includes(raw.base)
  )
    throw new Error('Invalid template: ' + id);
  const style = raw.style ?? {};
  const allowed = Object.hasOwn(rules, raw.base) ? rules[raw.base] : {};
  if (
    !style ||
    typeof style !== 'object' ||
    Array.isArray(style) ||
    Object.entries(style).some(
      ([key, value]) => !Object.hasOwn(allowed, key) || !allowed[key](value),
    )
  )
    throw new Error('Unsupported template style: ' + id);
  if (raw.base === 'pie' && (style.innerRadius ?? 45) >= (style.outerRadius ?? 71))
    throw new Error('Pie inner radius must be smaller than outer radius');
  return Object.freeze({ base: raw.base, style: Object.freeze({ ...style }) });
}

function nodeTemplates() {
  const { readdirSync, readFileSync, lstatSync } = process.getBuiltinModule('node:fs');
  const root = new URL('./recipes/', import.meta.url);
  return Object.fromEntries(
    readdirSync(root).map((name) => {
      if (!/^[a-z][a-z0-9-]*\.json$/.test(name)) {
        throw new Error('Invalid template filename: ' + name);
      }
      const file = new URL(name, root);
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.mode & 0o111 || stat.size > 10000)
        throw new Error('Invalid template file: ' + name);
      return ['./recipes/' + name, JSON.parse(readFileSync(file, 'utf8'))];
    }),
  );
}

const imports = import.meta.env
  ? import.meta.glob('./recipes/*.json', { eager: true, import: 'default' })
  : nodeTemplates();

export const templateCatalog = Object.freeze(
  Object.fromEntries(
    Object.entries(imports).map(([path, raw]) => {
      const id = path.split('/').at(-1).slice(0, -5);
      return [id, validateTemplate(id, raw)];
    }),
  ),
);

export function resolveTemplate(id) {
  if (BUILTIN_TYPES.includes(id)) return { base: id };
  if (!Object.hasOwn(templateCatalog, id)) throw new Error('Unknown template: ' + id);
  return templateCatalog[id];
}
