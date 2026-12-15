import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/renderer', { recursive: true });

const node = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], sourcemap: true };

await Promise.all([
  build({ ...node, entryPoints: { main: 'src/main/main.ts' }, outdir: 'dist/main' }),
  build({ ...node, entryPoints: { 'indexer-worker': 'src/main/indexer/worker.ts' }, outdir: 'dist/main' }),
  build({ ...node, entryPoints: { preload: 'src/preload/preload.ts' }, outdir: 'dist/preload' }),
  build({
    bundle: true, platform: 'browser', target: 'chrome130', format: 'iife', sourcemap: true,
    entryPoints: { renderer: 'src/renderer/renderer.ts' }, outdir: 'dist/renderer',
  }),
]);
cpSync('src/renderer/index.html', 'dist/renderer/index.html');
cpSync('src/renderer/styles.css', 'dist/renderer/styles.css');
console.log('build ok');
