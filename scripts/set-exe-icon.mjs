// Pasang ikon + info versi Kilat ke Kilat.exe tanpa Wine/rcedit (dipakai saat build Windows dari Linux).
// Pemakaian: node scripts/set-exe-icon.mjs release/win-unpacked/Kilat.exe
import fs from 'node:fs';
import * as PELibrary from 'pe-library';
import * as ResEdit from 'resedit';

const exePath = process.argv[2];
if (!exePath) { console.error('pemakaian: node scripts/set-exe-icon.mjs <path ke Kilat.exe>'); process.exit(1); }
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(new URL('../assets/icon.ico', import.meta.url)));

const exe = PELibrary.NtExecutable.from(fs.readFileSync(exePath));
const res = PELibrary.NtExecutableResource.from(exe);

const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
if (!groups.length) throw new Error('Kilat.exe tidak punya grup ikon');
for (const g of groups) {
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, ico.icons.map(i => i.data));
}

const [vi] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
if (vi) {
  const [maj, min, pat] = pkg.version.split('.').map(Number);
  for (const lang of vi.getAllLanguagesForStringValues()) {
    vi.setFileVersion(maj, min, pat, 0, lang.lang);
    vi.setProductVersion(maj, min, pat, 0, lang.lang);
    vi.setStringValues(lang, {
      FileDescription: pkg.productName, ProductName: pkg.productName, CompanyName: pkg.productName,
      InternalName: pkg.productName, OriginalFilename: `${pkg.productName}.exe`, LegalCopyright: pkg.productName,
    });
  }
  vi.outputToResourceEntries(res.entries);
}
res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log(`ikon & versi dipasang: ${exePath} (${groups.length} grup ikon, ${ico.icons.length} ukuran)`);
