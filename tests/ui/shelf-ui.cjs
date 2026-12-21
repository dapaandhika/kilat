// Uji tampilan Dynalit (rak file) dengan API kilatShelf tiruan. Jalankan setelah npm run build.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 500, height: 340 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type()==='error' && errs.push(m.text()));
  await p.addInitScript(() => {
    let itemsCb, toggleCb; window.__calls = [];
    window.kilatShelf = {
      onItems: cb => { itemsCb = cb; }, onToggle: cb => { toggleCb = cb; },
      size: big => __calls.push(['size', big]), mouse: () => {}, addFiles: async f => f.length,
      remove: ids => __calls.push(['remove', ids]), clear: () => __calls.push(['clear']), prune: () => {},
      open: () => {}, drag: () => {}, transfer: async () => ({ done: 1, failed: [], dest: 'D:\\Tugas' }), icon: async () => null,
    };
    window.__push = p => itemsCb(p); window.__toggle = () => toggleCb();
  });
  await p.goto('file://' + path.resolve('dist/shelf/shelf.html'));
  await p.evaluate(() => __push({ animations: true, name: 'Dynalit', items: [] }));
  await p.waitForTimeout(400); await p.screenshot({ path: path.resolve('screenshots/shelf-idle.png') });
  await p.evaluate(() => __push({ animations: true, name: 'Dynalit', items: [
    { id: 'a', name: 'Laporan UTS.pdf', dir: 'C:\\Users\\Dapa\\Downloads', isDir: false, size: 1200000 },
    { id: 'b', name: 'Foto KKN', dir: 'C:\\Users\\Dapa\\Pictures', isDir: true, size: 0 },
    { id: 'c', name: 'slide-presentasi.pptx', dir: 'D:\\Kuliah', isDir: false, size: 5400000 },
  ] }));
  await p.evaluate(() => __toggle());
  await p.waitForTimeout(900); await p.screenshot({ path: path.resolve('screenshots/shelf-open.png') });
  const tiles = await p.locator('li').count();
  const calls = await p.evaluate(() => __calls);
  if (tiles !== 3) throw new Error('jumlah ubin ' + tiles);
  if (!calls.some(c => c[0] === 'size' && c[1] === true)) throw new Error('jendela tidak diperbesar sebelum mengembang');
  if (errs.length) throw new Error(errs.join('\n'));
  console.log('Dynalit UI OK');
  await b.close();
})();
