// Browser builds and Node validators consume the same declarative SQL files.
import { parseDataset } from './view-contract.js';

function nodeViews() {
  const { readdirSync, readFileSync, lstatSync } = process.getBuiltinModule('node:fs');
  const root = new URL('./views/', import.meta.url);
  return Object.fromEntries(
    readdirSync(root).map((name) => {
      if (!/^[a-z][A-Za-z0-9]*\.sql$/.test(name)) {
        throw new Error('Invalid SQL view name: ' + name);
      }
      const file = new URL(name, root);
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.mode & 0o111 || stat.size > 100000)
        throw new Error('Invalid SQL view file: ' + name);
      return ['./views/' + name, readFileSync(file, 'utf8')];
    }),
  );
}

const views = import.meta.env
  ? import.meta.glob('./views/*.sql', { eager: true, query: '?raw', import: 'default' })
  : nodeViews();

export const datasets = Object.freeze(
  Object.fromEntries(
    Object.entries(views).map(([path, raw]) => {
      const id = /^\.\/views\/([a-z][A-Za-z0-9]*)\.sql$/.exec(path)?.[1];
      if (!id || id === 'constructor' || id === 'prototype') {
        throw new Error('Invalid SQL view name: ' + path);
      }
      return [id, parseDataset(raw)];
    }),
  ),
);
