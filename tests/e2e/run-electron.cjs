// Smoke test aplikasi Electron sungguhan (Linux + xvfb): xvfb-run -a node tests/e2e/run-electron.cjs
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { _electron: electron } = require('playwright');

const root = path.join(__dirname, '..', '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-home-'));
const mk = (rel, body = 'x') => { const p = path.join(home, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };
mk('Documents/Kantor/Laporan Keuangan 2024.xlsx');
mk('Documents/Kuliah/Tugas Akhir Final.docx');
mk('Downloads/foto-liburan.jpg');
mk('Documents/node_modules/abaikan-saya.js');
mk('.rahasia/abaikan-juga.txt');

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const app = await electron.launch({
    // KILAT_EXE: uji hasil paket (mis. release/linux-unpacked/kilat) alih-alih kode sumber.
    executablePath: process.env.KILAT_EXE || require(path.join(root, 'node_modules', 'electron')),
    args: process.env.KILAT_EXE ? ['--no-sandbox'] : [root, '--no-sandbox'],
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config') },
  });
  const logs = [];
  app.on('console', m => logs.push(m.text()));
  try {
    const win = await app.firstWindow();
    await win.waitForLoadState('domcontentloaded');
    const errors = [];
    win.on('pageerror', e => errors.push(String(e)));

    // Jendela tersembunyi saat start (hidup di tray).
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false);

    // Tunggu pengindeksan awal selesai.
    const userData = await app.evaluate(({ app }) => app.getPath('userData'));
    const cacheFile = path.join(userData, 'index-cache.json');
    for (let i = 0; i < 100 && !fs.existsSync(cacheFile); i++) await sleep(100);
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    assert.ok(cached.some(e => e.name === 'Laporan Keuangan 2024.xlsx'), 'indeks berisi file contoh');
    assert.ok(cached.every(e => !e.path.includes('node_modules') && !e.path.includes('.rahasia')), 'pengecualian dihormati');
    await sleep(300); // beri waktu watcher terpasang

    // Buka seperti instance kedua / hotkey.
    await app.evaluate(({ app }) => app.emit('second-instance'));
    await sleep(300);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true);
    assert.equal(await win.evaluate(() => document.activeElement.id), 'q');

    // Keamanan renderer: tanpa Node.
    assert.equal(await win.evaluate(() => typeof require), 'undefined');
    assert.equal(await win.evaluate(() => typeof process), 'undefined');

    // Cari file dari indeks nyata (fuzzy akronim).
    await win.keyboard.type('lapkeu');
    await win.waitForSelector('.row .title');
    assert.equal(await win.$eval('.row.sel .title', e => e.textContent), 'Laporan Keuangan 2024.xlsx');
    const sub = await win.$eval('.row.sel .sub', e => e.textContent);
    assert.equal(sub, path.join(home, 'Documents/Kantor/Laporan Keuangan 2024.xlsx'));

    // Folder yang dikecualikan dan tersembunyi tidak muncul.
    await win.fill('#q', 'abaikan');
    await sleep(200);
    const t = await win.$$eval('.row.file .title', els => els.map(e => e.textContent));
    assert.ok(t.every(x => !x.includes('abaikan')), 'node_modules/.rahasia tidak diindeks: ' + t);

    // Tinggi jendela mengikuti isi.
    await win.fill('#q', 'tugas');
    await win.waitForFunction(() => document.querySelector('.row .title')?.textContent === 'Tugas Akhir Final.docx');
    await sleep(150);
    const bounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
    const cardH = await win.$eval('#card', e => e.getBoundingClientRect().height);
    assert.equal(bounds.height, Math.round(cardH + 20));
    assert.equal(bounds.width, 680);

    // Watcher: file baru langsung bisa dicari.
    const baru = mk('Documents/Proposal Skripsi Baru.pdf');
    let found = false;
    for (let i = 0; i < 30 && !found; i++) {
      await sleep(150);
      await win.fill('#q', '');
      await win.fill('#q', 'proposal skripsi');
      await sleep(80);
      found = (await win.$$eval('.row .title', els => els.map(e => e.textContent))).includes('Proposal Skripsi Baru.pdf');
    }
    assert.ok(found, 'file baru terdeteksi watcher');
    void baru;

    // Kalkulator → Enter menyalin ke clipboard dan menyembunyikan jendela.
    await win.fill('#q', '(12+8)*3');
    await win.waitForFunction(() => document.querySelector('.row.calc .title')?.textContent === '60');
    await win.keyboard.press('Enter');
    await sleep(300);
    assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), '60');
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false);

    // Konversi unit, lalu Ctrl+W tidak boleh menutup/merusak jendela, Esc menyembunyikan.
    await app.evaluate(({ app }) => app.emit('second-instance'));
    await sleep(200);
    assert.equal(await win.inputValue('#q'), '', 'kotak dikosongkan saat dibuka');
    await win.fill('#q', '100 c to f');
    await win.waitForFunction(() => document.querySelector('.row.calc .title')?.textContent === '212 °F');
    await win.keyboard.press('Control+W');
    await sleep(200);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
    await win.keyboard.press('Escape');
    await sleep(200);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false);

    // Konfigurasi default dan cache indeks tertulis di folder userData.
    assert.ok(fs.existsSync(path.join(userData, 'config.json')), 'config.json dibuat');
    assert.ok(fs.existsSync(path.join(userData, 'index-cache.json')), 'cache indeks dibuat');

    assert.deepEqual(errors, []);
    console.log(`ELECTRON OK (indeks: ${cached.length} entri)`);
    console.log(logs.filter(l => l.includes('[kilat]')).join('\n'));
  } finally {
    await app.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
