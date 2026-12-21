import { parentPort, workerData } from 'node:worker_threads';
import { walk, type WalkOptions } from './walk';

const opts = workerData as Omit<WalkOptions, 'onProgress' | 'signal'>;
walk({ ...opts, onProgress: p => parentPort?.postMessage({ type: 'progress', progress: p }) })
  .then(entries => parentPort?.postMessage({ type: 'done', entries }))
  .catch(err => parentPort?.postMessage({ type: 'error', message: String(err) }));
