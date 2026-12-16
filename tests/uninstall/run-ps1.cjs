// Uji skrip Copot Kilat (src/main/win/uninstall.ps1) dengan pwsh pada folder tiruan.
// Jalankan: node tests/uninstall/run-ps1.cjs   (butuh pwsh di PATH atau /usr/local/bin/pwsh)
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const PWSH = fs.existsSync('/usr/local/bin/pwsh') ? '/usr/local/bin/pwsh' : 'pwsh';
const SCRIPT = path.join(__dirname, '../../src/main/win/uninstall.ps1');

function mk(root, rel, text = 'x') {
  const f = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  return f;
}

function fixture({ manifest = true, extraInApp = false } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-un-'));
  const parent = path.join(base, 'Kilat-0.3.1-win-x64');
  const app = path.join(parent, 'Kilat');
  const files = ['Kilat.exe', 'ffmpeg.dll', 'locales/id.pak', 'locales/en-US.pak', 'resources/app.asar', 'resources/app.asar.unpacked/dist/main/indexer-worker.js'];
  for (const f of files) mk(app, f);
  if (manifest) mk(app, 'resources/kilat-files.txt', [...files, 'resources/kilat-files.txt'].map(f => f.replace(/\//g, '\\')).join('\r\n') + '\r\n');
  const userFile = mk(parent, 'catatan-saya.txt', 'jangan dihapus');
  const extra = extraInApp ? mk(app, 'locales/milik-saya.txt', 'punya pengguna') : null;
  const data = path.join(base, 'AppData', 'Kilat');
  mk(data, 'config.json', '{}'); mk(data, 'notes.json', '[]');
  const startMenu = path.join(base, 'StartMenu');
  mk(startMenu, 'Kilat.lnk'); mk(startMenu, 'Lain.lnk');
  return { base, parent, app, data, startMenu, userFile, extra };
}

function run(fx, extraArgs = [], parentPid = 0) {
  const script = path.join(fx.base, 'kilat-uninstall-test.ps1');
  fs.copyFileSync(SCRIPT, script);
  const args = ['-NoProfile', '-NonInteractive', '-File', script, '-ParentPid', String(parentPid), '-Kind', 'folder',
    '-AppDir', fx.app, '-Manifest', path.join(fx.app, 'resources', 'kilat-files.txt'),
    '-DataDir', fx.data, '-StartMenuDir', fx.startMenu, '-LogFile', path.join(fx.base, 'log.txt'), '-Quiet', ...extraArgs];
  const r = spawnSync(PWSH, args, { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.ok(!fs.existsSync(script), 'skrip menghapus dirinya sendiri');
  return fs.readFileSync(path.join(fx.base, 'log.txt'), 'utf8');
}

const ex = p => fs.existsSync(p);
let n = 0;
const ok = m => { n++; console.log('  ✓ ' + m); };

(async () => {
  // 1. Normal: semua file di manifest hilang, folder app & induk kosong ikut hilang
  //    hanya bila kosong; file pengguna di induk tetap ada; data dihapus.
  let fx = fixture();
  let log = run(fx, ['-RemoveAppDir', '-RemoveParentDir', '-DeleteData']);
  assert.ok(!ex(fx.app), 'folder app terhapus');
  assert.ok(ex(fx.parent) && ex(fx.userFile), 'induk berisi file pengguna tetap ada');
  assert.ok(!ex(fx.data), 'data dihapus');
  assert.ok(!ex(path.join(fx.startMenu, 'Kilat.lnk')) && ex(path.join(fx.startMenu, 'Lain.lnk')), 'hanya pintasan Kilat dihapus');
  assert.match(log, /selesai/);
  ok('folder ZIP: file manifest + folder kosong dihapus, file pengguna & pintasan lain aman, data dihapus');

  // 2. Tanpa -DeleteData: data tetap ada.
  fx = fixture();
  run(fx, ['-RemoveAppDir']);
  assert.ok(!ex(fx.app) && ex(fx.data), 'data tetap ada tanpa -DeleteData');
  ok('tanpa centang "hapus data": data tetap ada');

  // 3. File pengguna di dalam folder app: tidak tersentuh, folder app tidak dihapus.
  fx = fixture({ extraInApp: true });
  run(fx, ['-RemoveAppDir', '-RemoveParentDir']);
  assert.ok(ex(fx.extra), 'file pengguna di dalam folder app aman');
  assert.ok(!ex(path.join(fx.app, 'Kilat.exe')) && !ex(path.join(fx.app, 'resources')), 'file app terhapus');
  ok('file tak dikenal di dalam folder app tidak dihapus');

  // 4. Tanpa manifest: tidak ada file aplikasi yang dihapus.
  fx = fixture({ manifest: false });
  log = run(fx, ['-RemoveAppDir', '-RemoveParentDir']);
  assert.ok(ex(path.join(fx.app, 'Kilat.exe')) && ex(path.join(fx.app, 'locales', 'id.pak')));
  assert.match(log, /manifest tidak ada/);
  ok('tanpa manifest: aplikasi tidak disentuh');

  // 5. Manifest berbahaya (keluar folder): tidak ada yang dihapus.
  fx = fixture();
  const victim = mk(fx.base, 'Documents/penting.txt');
  fs.appendFileSync(path.join(fx.app, 'resources', 'kilat-files.txt'), '..\\..\\Documents\\penting.txt\r\n');
  log = run(fx, ['-RemoveAppDir']);
  assert.ok(ex(victim) && ex(path.join(fx.app, 'Kilat.exe')));
  assert.match(log, /manifest ditolak/);
  ok('manifest berisi ".." ditolak seluruhnya');

  // 6. Folder data bernama lain tidak pernah dihapus.
  fx = fixture();
  const other = path.join(fx.base, 'AppData', 'Lain'); mk(other, 'a.txt');
  const script = path.join(fx.base, 's.ps1'); fs.copyFileSync(SCRIPT, script);
  spawnSync(PWSH, ['-NoProfile', '-File', script, '-Kind', 'folder', '-DataDir', other, '-DeleteData', '-LogFile', path.join(fx.base, 'l.txt'), '-Quiet'], { encoding: 'utf8' });
  assert.ok(ex(path.join(other, 'a.txt')));
  ok('folder data selain "Kilat" ditolak');

  // 7. Menunggu proses induk keluar sebelum menghapus.
  fx = fixture();
  const child = spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 1500)']);
  const t0 = Date.now();
  run(fx, ['-RemoveAppDir'], child.pid);
  assert.ok(Date.now() - t0 >= 1400, 'skrip menunggu proses induk');
  assert.ok(!ex(fx.app));
  ok('menunggu Kilat tertutup dulu');

  console.log(`UNINSTALL PS1 OK (${n} skenario)`);
})().catch(e => { console.error(e); process.exit(1); });
