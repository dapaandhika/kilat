// Hook afterPack electron-builder: tulis resources/kilat-files.txt berisi semua file
// di folder aplikasi (relatif, dipisah "\"). "Copot Kilat" untuk versi ZIP hanya
// menghapus file yang tercantum di sini, sehingga file lain milik pengguna aman.
const fs = require('node:fs');
const path = require('node:path');

const MANIFEST = path.join('resources', 'kilat-files.txt');

function walk(root, dir = '', out = []) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = dir ? path.join(dir, e.name) : e.name;
    if (e.isDirectory()) walk(root, rel, out);
    else out.push(rel);
  }
  return out;
}

function writeManifest(appOutDir) {
  const files = walk(appOutDir).filter(f => f !== MANIFEST);
  files.push(MANIFEST); // manifest ikut terhapus
  const text = files.map(f => f.split(path.sep).join('\\')).sort().join('\r\n') + '\r\n';
  fs.mkdirSync(path.join(appOutDir, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(appOutDir, MANIFEST), text, 'utf8');
  return files.length;
}

module.exports = async function afterPack(context) {
  const n = writeManifest(context.appOutDir);
  console.log(`[after-pack] ${MANIFEST}: ${n} file`);
};
module.exports.writeManifest = writeManifest;
