import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { loadDatasets } from './src/shared/data/sourceLoader.js';

function parquetVersions() {
  const moduleId = '\0zetflix-parquet-versions';
  const root = resolve('public/data');
  return {
    name: 'zetflix-parquet-versions',
    resolveId: (source) => (source === 'virtual:parquet-versions' ? moduleId : undefined),
    load(id) {
      if (id !== moduleId) return undefined;
      const versions = {};
      this.addWatchFile(root);
      for (const name of readdirSync(root).filter((file) => file.endsWith('.parquet'))) {
        const path = resolve(root, name);
        this.addWatchFile(path);
        versions[name] = createHash('sha256').update(readFileSync(path)).digest('hex');
      }
      return 'export default ' + JSON.stringify(versions);
    },
  };
}

function datasetCatalog() {
  const entry = resolve('src/shared/data/datasets.js');
  const root = resolve('src/shared/data/sources');
  const data = resolve('public/data');
  return {
    name: 'zetflix-dataset-catalog',
    enforce: 'pre',
    load(id) {
      if (id !== entry) return undefined;
      this.addWatchFile(root);
      for (const name of readdirSync(root)) this.addWatchFile(resolve(root, name));
      return (
        'export const datasets = Object.freeze(' + JSON.stringify(loadDatasets(root, data)) + ');'
      );
    },
    configureServer(server) {
      server.watcher.add(root);
      const reload = (path) => {
        if (!path.startsWith(root + '/')) return;
        const module = server.moduleGraph.getModuleById(entry);
        if (module) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', reload).on('unlink', reload).on('change', reload);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [datasetCatalog(), parquetVersions()],
  resolve: {
    alias: [
      {
        find: /^@initial-workspace(?=\?|$)/,
        replacement: resolve(
          mode === 'test' ? 'tests/fixtures/workspace.json' : 'src/layout/workspace.json',
        ),
      },
    ],
  },
  server: { host: '127.0.0.1' },
  build: {
    target: 'es2022',
    ...(mode === 'test'
      ? {
          rollupOptions: {
            input: {
              main: resolve('index.html'),
              analytics: resolve('tests/fixtures/analytics.html'),
            },
          },
        }
      : {}),
  },
}));
