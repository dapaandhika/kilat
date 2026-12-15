import { parentPort, workerData } from 'node:worker_threads';
import { walk, type WalkOptions } from './walk';

const opts = workerData as Omit<WalkOptions, 'onProgress' | 'signal'>;
walk({ ...opts, onProgress: n => parentPort?.postMessage({ type: 'progress', count: n }) })
  .then(entries => parentPort?.postMessage({ type: 'done', entries }))
  .catch(err => parentPort?.postMessage({ type: 'error', message: String(err) }));
