import { loadDatasets } from './sourceLoader.js';

// Vite embeds the validated catalogue; Node tools read it from disk.
export const datasets = loadDatasets();
