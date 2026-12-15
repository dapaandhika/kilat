// Uji UI renderer di Chromium dengan API preload tiruan: node tests/ui/run-ui.cjs [folderScreenshot]
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const outDir = process.argv[2] || path.join(__dirname, '..', '..', 'screenshots');
const page_url = 'file://' + path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html');

function mock() {
  const DATA = [
    { id: 'app:1', category: 'app', title: 'Google Chrome', subtitle: 'Aplikasi', hasIcon: false },
    { id: 'app:2', category: 'app', title: 'Visual Studio Code', subtitle: 'Aplikasi', hasIcon: false },
    { id: 'file:1', category: 'file', title: 'Chrome Notes.md', subtitle: 'C:\\Users\\nama\\Documents\\Catatan\\Chrome Notes.md', hasIcon: false, canReveal: true, canCopy: true },
    { id: 'file:2', category: 'file', title: 'Laporan Keuangan 2024.xlsx', subtitle: 'C:\\Users\\nama\\Documents\\Kantor\\Keuangan\\2024\\Laporan Keuangan 2024.xlsx', hasIcon: false, canReveal: true, canCopy: true },
    { id: 'cmd:restart', category: 'command', title: 'Mulai ulang', subtitle: 'Restart komputer', confirm: true },
    { id: 'cmd:lock', category: 'command', title: 'Kunci layar', subtitle: 'Lock' },
    { id: 'web:1', category: 'web', title: 'Cari di web: chrome', subtitle: 'Mesin pencari' },
  ];
  const norm = r => ({ confirm: false, canReveal: false, canCopy: false, hasIcon: false, ...r });
  window.__calls = [];
  let showCb = null;
  window.kilat = {
    async search(query, filter, seq) {
      window.__calls.push(['search', query, filter]);
      const q = query.trim().toLowerCase();
      let res;
      if (!q) res = DATA.slice(0, 2);
      else if (q === '12*8') res = [{ id: 'calc:1', category: 'calc', title: '96', subtitle: '12*8 · Enter untuk menyalin', canCopy: true }];
      else if (q.startsWith('>')) res = DATA.filter(d => d.category === 'command');
      else res = DATA.filter(d => d.title.toLowerCase().includes(q) || d.category === 'web');
      if (filter !== 'all') res = res.filter(d => d.category === filter);
      return { seq, results: res.map(norm) };
    },
    async activate(id, mode, confirmed) { window.__calls.push(['activate', id, mode, confirmed]); return { ok: true }; },
    async icon() { return null; },
    resize(h) { window.__calls.push(['resize', h]); },
    hide() { window.__calls.push(['hide']); },
    onShow(cb) { showCb = cb; window.__show = () => showCb(); },
    onStatus(cb) { cb({ indexing: false, files: 128421, apps: 94 }); },
  };
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  for (const scheme of ['dark', 'light']) {
    const ctx = await browser.newContext({ viewport: { width: 680, height: 560 }, deviceScaleFactor: 2, colorScheme: scheme });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(mock);
    await page.goto(page_url);
    const calls = () => page.evaluate(() => window.__calls);
    const last = async type => (await calls()).filter(c => c[0] === type).pop();
    const titles = () => page.$$eval('.row .title', els => els.map(e => e.textContent));
    const selected = () => page.$eval('.row.sel .title', e => e.textContent);
    const shot = async name => {
      const h = await page.$eval('#card', e => e.getBoundingClientRect().height + 20);
      await page.screenshot({ path: path.join(outDir, name), clip: { x: 0, y: 0, width: 680, height: h } });
    };
    const reset = () => page.evaluate(() => { window.__calls = []; });

    // Fokus otomatis di input; kotak kosong menampilkan item terakhir.
    await page.waitForSelector('.row');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'q');
    assert.deepEqual(await titles(), ['Google Chrome', 'Visual Studio Code']);

    // Ketik → hasil; panah dan Ctrl+J/K memindah pilihan (berputar).
    await page.keyboard.type('chrome');
    await page.waitForFunction(() => document.querySelectorAll('.row').length === 3);
    assert.equal(await selected(), 'Google Chrome');
    await page.keyboard.press('ArrowDown');
    assert.equal(await selected(), 'Chrome Notes.md');
    await page.keyboard.press('Control+J');
    assert.equal(await selected(), 'Cari di web: chrome');
    await page.keyboard.press('ArrowDown');
    assert.equal(await selected(), 'Google Chrome', 'pilihan berputar ke atas');
    await page.keyboard.press('Control+K');
    assert.equal(await selected(), 'Cari di web: chrome');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    assert.equal(await selected(), 'Google Chrome');
    await page.keyboard.press('ArrowDown');
    await shot(scheme === 'dark' ? 'kilat-hasil-gelap.png' : 'kilat-hasil-terang.png');

    // Enter membuka; Ctrl+Enter tampilkan lokasi; Ctrl+C salin path.
    await reset();
    await page.keyboard.press('Enter');
    assert.deepEqual(await last('activate'), ['activate', 'file:1', 'open', false]);
    await page.keyboard.press('Control+Enter');
    assert.deepEqual(await last('activate'), ['activate', 'file:1', 'reveal', false]);
    await page.keyboard.press('Control+C');
    assert.deepEqual(await last('activate'), ['activate', 'file:1', 'copy', false]);

    // Alt+angka membuka hasil ke-N.
    await page.keyboard.press('Alt+3');
    assert.deepEqual(await last('activate'), ['activate', 'web:1', 'open', false]);

    // Tab mengganti filter.
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.querySelector('.chip.on')?.textContent === 'Aplikasi');
    assert.deepEqual(await last('search'), ['search', 'chrome', 'app']);
    await page.waitForFunction(() => document.querySelectorAll('.row').length === 1);
    await page.keyboard.press('Shift+Tab');
    await page.waitForFunction(() => document.querySelector('.chip.on')?.textContent === 'Semua');

    // Perintah destruktif butuh Enter kedua.
    await page.fill('#q', '> restart');
    await page.waitForFunction(() => document.querySelector('.row.sel .title')?.textContent === 'Mulai ulang');
    await reset();
    await page.keyboard.press('Enter');
    assert.equal(await last('activate'), undefined, 'Enter pertama tidak menjalankan restart');
    assert.match(await page.$eval('.row.sel .sub', e => e.textContent), /Enter sekali lagi/);
    const [subColor, danger] = await page.$eval('.row.sel .sub', e => {
      const probe = document.createElement('i'); probe.style.color = 'var(--danger)'; document.body.append(probe);
      const d = getComputedStyle(probe).color; probe.remove();
      return [getComputedStyle(e).color, d];
    });
    assert.equal(subColor, danger, 'peringatan berwarna merah');
    if (scheme === 'dark') await shot('kilat-konfirmasi.png');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    assert.equal(await last('activate'), undefined, 'berpindah pilihan membatalkan konfirmasi');
    await page.keyboard.press('Enter');
    assert.deepEqual(await last('activate'), ['activate', 'cmd:restart', 'open', true]);

    // Kalkulator.
    await page.fill('#q', '12*8');
    await page.waitForFunction(() => document.querySelector('.row.calc .title')?.textContent === '96');
    if (scheme === 'dark') await shot('kilat-kalkulator.png');

    // Tinggi jendela dilaporkan sesuai isi.
    const h = (await last('resize'))[1];
    const cardH = await page.$eval('#card', e => e.getBoundingClientRect().height);
    assert.equal(h, cardH + 20);

    // Esc menutup; event show mengosongkan kotak dan reset filter.
    await page.keyboard.press('Escape');
    assert.deepEqual(await last('hide'), ['hide']);
    await page.evaluate(() => window.__show());
    assert.equal(await page.inputValue('#q'), '');
    await page.waitForFunction(() => document.querySelectorAll('.row').length === 2);

    // Teks dari hasil tidak pernah ditafsirkan sebagai HTML.
    await page.evaluate(() => {
      const orig = window.kilat.search;
      window.kilat.search = async (q, f, seq) => ({ seq, results: [{ id: 'x', category: 'file', title: '<img src=x onerror="window.__xss=1">', subtitle: '<b>y</b>', confirm: false, canReveal: false, canCopy: false, hasIcon: false }] });
      window.__restore = () => { window.kilat.search = orig; };
    });
    await page.fill('#q', 'xss');
    await page.waitForFunction(() => document.querySelector('.row .title')?.textContent.startsWith('<img'));
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.$$eval('.row img', els => els.length), 0);

    assert.deepEqual(errors, [], 'tidak ada error di konsol');
    results.push(scheme);
    await ctx.close();
  }
  await browser.close();
  console.log(`UI OK (${results.join(', ')}); screenshot di ${outDir}`);
})().catch(e => { console.error(e); process.exit(1); });
