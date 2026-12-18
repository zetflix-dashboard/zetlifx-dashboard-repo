import { transformContracts } from './transformContracts.js';
import { datasetQueryParams } from '../filters/LocalFilters.js';
import {
  trialConversionFunnel,
  trialViewingBinary,
  trialViewingHours,
  trialViewingMix,
  trialViewingChannels,
  trialRetryTree,
  trialRetryFlows,
  trialRetryForecast,
} from './models/trialPeriod.js';
import { profitTreeSensitivity } from './models/profitTreeSensitivity.js';

const transforms = Object.freeze({
  profitTreeSensitivityV1: profitTreeSensitivity,
  trialConversionFunnelV1: trialConversionFunnel,
  trialViewingBinaryV1: trialViewingBinary,
  trialViewingHoursV1: trialViewingHours,
  trialViewingMixV1: trialViewingMix,
  trialViewingChannelsV1: trialViewingChannels,
  trialRetryTreeV1: trialRetryTree,
  trialRetryFlowsV1: trialRetryFlows,
  trialRetryForecastV1: trialRetryForecast,
});
const current = (signal) => {
  if (signal?.aborted) throw new DOMException('Query superseded', 'AbortError');
};

// A request owns its DAG memo and immutable filter snapshot. Nothing from an earlier
// period is retained here; SQL cache identity is the source, not a consuming chart.
export class SourceExecutor {
  constructor(data, catalog) {
    this.data = data;
    this.catalog = catalog;
  }
  async query(id, globalFilters, localFilters = {}, { signal, force = false } = {}) {
    const snapshot = structuredClone(globalFilters);
    const memo = new Map();
    const resolve = async (name, local, path = []) => {
      current(signal);
      if (path.includes(name))
        throw new Error('Source dependency cycle: ' + [...path, name].join(' -> '));
      if (!Object.hasOwn(this.catalog, name)) throw new Error('Unknown source: ' + name);
      if (memo.has(name)) return memo.get(name);
      const source = this.catalog[name];
      const promise = (async () => {
        let rows;
        if (source.dependencies) {
          if (!Object.hasOwn(transforms, source.transform))
            throw new Error('Unknown trusted transform');
          const inputs = [];
          for (const dependency of source.dependencies)
            inputs.push(
              validateSourceRows(
                await resolve(dependency, {}, [...path, name]),
                Object.fromEntries(
                  Object.keys(transformContracts[source.transform].fields).map((field) => [
                    field,
                    this.catalog[dependency].fields[field],
                  ]),
                ),
              ),
            );
          current(signal);
          // Transforms cannot mutate cached facts or another branch of the DAG.
          rows = transforms[source.transform](structuredClone(inputs), snapshot);
        } else {
          rows = await this.data.query(
            source.sources,
            source.sql,
            datasetQueryParams(
              { dataset: name, localFilters: (source.localFilters || []).map((f) => f.id) },
              snapshot,
              local,
              this.catalog,
            ),
            signal,
            { definition: name, force, validate: (rows) => rows },
          );
        }
        current(signal);
        return validateSourceRows(rows, source.fields, Boolean(source.dependencies));
      })();
      memo.set(name, promise);
      return promise;
    };
    return structuredClone(await resolve(id, structuredClone(localFilters)));
  }
}

export function validateSourceRows(rows, fields, required = true) {
  if (!Array.isArray(rows) || rows.length > 50000) throw new Error('Invalid source row count');
  for (const row of rows) {
    if (!row || typeof row !== 'object') throw new Error('Invalid source row');
    for (const [field, metadata] of Object.entries(fields)) {
      if (!Object.hasOwn(row, field)) {
        if (required) throw new Error('Source result missing field: ' + field);
        continue;
      }
      const value = row[field];
      if (value === null) continue;
      if (
        ['text', 'month'].includes(metadata.unit)
          ? typeof value !== 'string' || value.length > 2000
          : typeof value !== 'number' || !Number.isFinite(value)
      )
        throw new Error('Invalid source value: ' + field);
    }
  }
  return rows;
}
