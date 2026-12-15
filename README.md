# Kilat ⚡

Pencari dan peluncur ala Spotlight untuk Windows. Cukup pakai keyboard: tekan **Alt+Space**, ketik, lalu tekan **Enter**.

Yang bisa dicari dan dibuka:
- **Aplikasi**: semua yang ada di Start Menu, termasuk aplikasi Microsoft Store.
- **File & folder**: Desktop, Documents, Downloads, Pictures, Music, Videos, dan isi folder pengguna.
- **Kalkulator**: `12*8`, `(1+2)^3`, `200*10%`, `sqrt(16)`, `2pi`.
- **Konversi unit**: `5 km to mi`, `100 c ke f`, `2 gb in mb`, `3 jam ke menit`.
- **Web**: `g kata kunci`, atau ketik alamat seperti `github.com`.
- **Perintah sistem**: kunci layar, tidur, restart, matikan, keluar akun, kosongkan Recycle Bin, Pengaturan, Task Manager.

## Pasang

### Cara 1 – ZIP portabel (paling cepat)
1. Ekstrak `Kilat-0.1.0-win-x64.zip` ke folder mana saja, misalnya `C:\Users\<nama>\Apps\Kilat`.
2. Jalankan `Kilat.exe`. Ikon petir muncul di tray (pojok kanan bawah).
3. Tekan **Alt+Space**.

Windows SmartScreen mungkin menampilkan peringatan karena aplikasi ini belum ditandatangani secara digital. Klik **More info → Run anyway**.

Supaya Kilat otomatis jalan saat Windows menyala: klik kanan ikon tray, lalu centang **Jalankan saat login**.

### Cara 2 – Buat installer sendiri di Windows
Butuh [Node.js 22](https://nodejs.org). Buka PowerShell di folder kode sumber:

```powershell
npm install
npm run dist
```

Hasilnya ada di folder `release\`:
- `Kilat-Setup-0.1.0.exe` (installer)
- `Kilat-0.1.0-portable.exe` (satu file portabel)

Untuk mencoba tanpa membuat installer: `npm start`.

## Pintasan keyboard

| Tombol | Fungsi |
|---|---|
| `Alt+Space` | Buka / tutup Kilat (bisa diganti) |
| `↑` `↓` atau `Ctrl+J` `Ctrl+K` | Pindah pilihan |
| `Enter` | Buka item terpilih |
| `Ctrl+Enter` | Tampilkan file di File Explorer |
| `Alt+1` … `Alt+9` | Langsung buka hasil ke-1 … ke-9 |
| `Ctrl+C` | Salin path file, atau hasil hitungan |
| `Tab` / `Shift+Tab` | Ganti filter: Semua → Aplikasi → File → Perintah |
| `Esc` | Tutup |

Perintah yang berbahaya (restart, matikan, keluar akun, kosongkan Recycle Bin, tidur) **butuh Enter dua kali**. Ini supaya tidak terjadi karena salah tekan.

### Awalan cepat
| Ketik | Hanya mencari |
|---|---|
| `a chrome` | aplikasi |
| `f laporan` | file & folder |
| `> restart` | perintah sistem (`>` saja untuk melihat semuanya) |
| `= 12*8` | kalkulator |
| `g resep rendang` | web |

### Tips pencarian
- Huruf awal kata pun cukup: `lapkeu` → *Laporan Keuangan 2024.xlsx*, `vsc` → *Visual Studio Code*.
- Beberapa kata boleh diketik dalam urutan bebas: `keu 2024`.
- Item yang sering dibuka akan naik ke atas. Kotak kosong menampilkan item yang terakhir dipakai.

## Konfigurasi

Klik kanan ikon tray, lalu pilih **Buka file konfigurasi**. File ini ada di `%APPDATA%\Kilat\config.json`. Setelah menyimpan perubahan, pilih **Muat ulang konfigurasi & indeks** di menu tray.

```json
{
  "hotkey": "Alt+Space",
  "fallbackHotkey": "Control+Space",
  "searchEngine": "https://www.google.com/search?q={q}",
  "roots": [
    { "path": "C:\\Users\\nama\\Documents", "depth": 8 },
    { "path": "D:\\Kuliah", "depth": 8 }
  ],
  "exclude": ["node_modules", ".git", "AppData"],
  "skipHidden": true
}
```

- **hotkey**: kombinasi tombol untuk membuka Kilat, misalnya `Control+Alt+Space` atau `Alt+K`. Kalau gagal didaftarkan, `fallbackHotkey` yang dipakai.
- **roots**: folder yang diindeks. `depth` adalah kedalaman subfolder yang ditelusuri. Tambahkan drive lain di sini, misalnya `D:\`.
- **exclude**: nama folder atau file yang dilewati.
- **searchEngine**: `{q}` akan diganti dengan kata yang dicari. Contoh lain: `https://duckduckgo.com/?q={q}`.

## Masalah umum

- **Alt+Space tidak bereaksi.** Kemungkinan dipakai aplikasi lain, misalnya PowerToys Run yang memakai Alt+Space secara bawaan. Kilat lalu otomatis memakai `Ctrl+Space`. Hotkey yang aktif terlihat di menu tray. Ganti `hotkey` di config bila perlu.
- **Ada file yang tidak ketemu.** Pastikan foldernya ada di `roots` dan tidak masuk `exclude`. Folder tersembunyi (berawalan titik) dilewati bila `skipHidden` bernilai `true`. Indeks diperbarui otomatis saat file berubah, dan dipindai ulang penuh setiap 30 menit.
- **"Tidur" malah hibernasi.** Ini perilaku Windows bila hibernasi aktif. Matikan dengan `powercfg /hibernate off` (PowerShell admin).

## Untuk pengembang

```bash
npm install
npm test           # unit test (kalkulator, unit, pencocok, indeks, watcher, config)
npm run test:ui    # UI + keyboard di Chromium (Playwright)
npm run test:e2e   # aplikasi Electron sungguhan (di Linux: xvfb-run -a npm run test:e2e)
npm start          # jalankan dari kode sumber
```

Struktur:
- `src/main/`: proses utama (jendela, tray, hotkey, IPC, pencarian, pengindeks)
- `src/main/providers/`: aplikasi, file, kalkulator, unit, web, perintah sistem
- `src/main/indexer/`: penelusuran folder (worker thread), cache, watcher
- `src/preload/`: jembatan aman ke renderer (contextIsolation + sandbox)
- `src/renderer/`: tampilan
