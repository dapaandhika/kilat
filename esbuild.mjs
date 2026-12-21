import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
for (const d of ['renderer/fonts', 'settings', 'banner', 'shelf']) mkdirSync(`dist/${d}`, { recursive: true });

const node = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], sourcemap: true, loader: { '.ps1': 'text', '.cs': 'text' } };
const web = { bundle: true, platform: 'browser', target: 'chrome130', format: 'iife', sourcemap: true };

await Promise.all([
  build({ ...node, entryPoints: { main: 'src/main/main.ts' }, outdir: 'dist/main' }),
  build({ ...node, entryPoints: { 'indexer-worker': 'src/main/indexer/worker.ts' }, outdir: 'dist/main' }),
  build({ ...node, entryPoints: {
    preload: 'src/preload/preload.ts',
    'settings-preload': 'src/preload/settings-preload.ts',
    'banner-preload': 'src/preload/banner-preload.ts',
    'shelf-preload': 'src/preload/shelf-preload.ts',
  }, outdir: 'dist/preload' }),
  build({ ...web, entryPoints: { renderer: 'src/renderer/renderer.ts' }, outdir: 'dist/renderer' }),
  build({ ...web, entryPoints: { settings: 'src/settings/settings.ts' }, outdir: 'dist/settings' }),
  build({ ...web, entryPoints: { banner: 'src/banner/banner.ts' }, outdir: 'dist/banner' }),
  build({ ...web, entryPoints: { shelf: 'src/shelf/shelf.ts' }, outdir: 'dist/shelf' }),
]);
for (const f of ['renderer/index.html', 'renderer/styles.css', 'renderer/fonts/PatrickHand-latin.woff2', 'renderer/fonts/OFL-PatrickHand.txt', 'settings/settings.html', 'settings/settings.css', 'banner/banner.html', 'banner/banner.css', 'shelf/shelf.html', 'shelf/shelf.css']) {
  cpSync(`src/${f}`, `dist/${f}`);
}
cpSync('assets/icon.png', 'dist/settings/icon.png');
console.log('build ok');
