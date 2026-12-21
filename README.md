# Kilat ⚡(under development)

Pencari dan peluncur ala Spotlight untuk Windows. Cukup pakai keyboard: tekan **Alt+Space**, ketik, lalu tekan **Enter**.

Yang bisa dicari dan dibuka:
- **Aplikasi**: semua yang ada di Start Menu, termasuk aplikasi Microsoft Store.
- **File & folder**: Desktop, Documents, Downloads, Pictures, Music, Videos, dan isi folder pengguna.
- **Kalkulator**: `12*8`, `(1+2)^3`, `200*10%`, `sqrt(16)`, `2pi`.
- **Konversi unit**: `5 km to mi`, `100 c ke f`, `2 gb in mb`, `3 jam ke menit`.
- **Web**: `g kata kunci`, atau ketik alamat seperti `github.com`.
- **Perintah sistem**: kunci layar, tidur, restart, matikan, keluar akun, kosongkan Recycle Bin, Pengaturan, Task Manager.
- **Pindah jendela**: ketik judul jendela yang sedang terbuka, misalnya `youtube`, lalu Enter untuk langsung pindah ke sana.
- **Riwayat clipboard**: `c resi` mencari teks yang pernah Anda salin. Enter menempelkannya kembali.
- **Kurs mata uang**: `100 usd ke idr`, `50rb ke usd`, `€20 to rp`. Kurs diperbarui dari internet setiap 12 jam dan tetap bisa dipakai saat offline.
- **Emoji**: `:api`, `:senyum`, `:fire`. Enter menempelkan emoji ke aplikasi yang sedang Anda pakai.
- **Pintasan web**: `yt lagu`, `maps monas`, `wiki borobudur`, `tr good morning`, `kbbi`, `img`, `gh`. Bisa ditambah sendiri.
- **Tutup aplikasi macet**: `kill chrome` lalu Enter dua kali.
- **Catatan cepat**: `note beli susu` menyimpan catatan; `note` saja menampilkan semuanya.
- **Timer**: `timer 10m`, `timer 1h30m`, `timer 10 menit rebus telur`. Pengingat muncul di pojok kanan bawah layar.

## Pasang

### Cara 1 – ZIP portabel (paling cepat)
1. Ekstrak `Kilat-0.3.1-win-x64.zip` ke folder mana saja, misalnya `C:\Users\<nama>\Apps\Kilat`.
2. Buka folder `Kilat` hasil ekstrak, lalu jalankan `Kilat.exe`. Ikon petir muncul di tray (pojok kanan bawah).
3. Tekan **Alt+Space**.

Windows SmartScreen mungkin menampilkan peringatan karena aplikasi ini belum ditandatangani secara digital. Klik **More info → Run anyway**.

Supaya Kilat otomatis jalan saat Windows menyala, buka **Pengaturan** (lihat di bawah) lalu nyalakan **Jalankan saat login**.

Memperbarui dari versi lama: tutup Kilat lewat menu tray (**Keluar**), lalu timpa folder lama dengan folder `Kilat` yang baru. Pengaturan dan riwayat Anda tetap aman karena disimpan terpisah.

### Cara 2 – Buat installer sendiri di Windows
Butuh [Node.js 22](https://nodejs.org). Buka PowerShell di folder kode sumber:

```powershell
npm install
npm run dist
```

Hasilnya ada di folder `release\`:
- `Kilat-Setup-0.3.1.exe` (installer)
- `Kilat-0.3.1-portable.exe` (satu file portabel)

Untuk mencoba tanpa membuat installer: `npm start`.

### Mencopot Kilat
Tidak perlu menghapus folder sendiri. Pilih salah satu:
- klik kanan ikon petir di tray → **Copot Kilat…**,
- **Pengaturan → Data & privasi → Copot Kilat…**, atau
- buka Kilat lalu ketik `copot` dan tekan Enter.

Kilat menanyakan konfirmasi dulu. Centang **Hapus juga data saya** (sudah tercentang) ikut menghapus pengaturan, catatan, riwayat clipboard, timer, dan indeks; hapus centangnya bila ingin menyimpannya. Setelah Kilat tertutup, aplikasinya dihapus, "Jalankan saat login" dimatikan, dan muncul pesan "Kilat sudah dicopot". Untuk versi ZIP, yang dihapus hanya file bawaan Kilat (tercatat di `resources\kilat-files.txt`); file lain yang Anda taruh di folder itu tidak disentuh. Catatan proses ada di `%TEMP%\kilat-uninstall.log`.

## Pintasan keyboard

| Tombol | Fungsi |
|---|---|
| `Alt+Space` | Buka / tutup Kilat (bisa diganti) |
| `↑` `↓` atau `Ctrl+J` `Ctrl+K` | Pindah pilihan |
| `Enter` | Buka item terpilih |
| `Ctrl+Enter` | Tampilkan file di File Explorer |
| `Alt+1` … `Alt+9` | Langsung buka hasil ke-1 … ke-9 |
| `Ctrl+C` | Salin path file, atau hasil hitungan |
| `Ctrl+Delete` | Hapus item dari riwayat clipboard, catatan, atau batalkan timer |
| `PageUp` / `PageDown` | Lompat 4 hasil |
| `Tab` / `Shift+Tab` | Ganti kategori satu per satu: Semua → Aplikasi → File → Jendela → Clipboard → Perintah |
| Tahan `Tab` + `1` … `5` | Langsung ke kategori: 1 Aplikasi, 2 File, 3 Jendela, 4 Clipboard, 5 Perintah (urutan bisa diatur) |
| Tahan `Tab` + `0` | Kembali ke Semua |
| `Backspace` di kotak kosong | Keluar dari kategori, kembali ke Semua |
| `Ctrl+,` | Buka Pengaturan |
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
| `w word` | jendela yang sedang terbuka |
| `c alamat` | riwayat clipboard (`c` lalu spasi saja untuk melihat semuanya) |
| `:senyum` | emoji |
| `kill notepad` | aplikasi yang bisa ditutup paksa |
| `note …` / `catatan …` | catatan cepat |
| `timer 25m fokus` | timer |
| `yt`, `maps`, `wiki`, `tr`, `img`, `kbbi`, `gh` | pintasan web |

### Tips pencarian
- Huruf awal kata pun cukup: `lapkeu` → *Laporan Keuangan 2024.xlsx*, `vsc` → *Visual Studio Code*.
- Beberapa kata boleh diketik dalam urutan bebas: `keu 2024`.
- Item yang sering dibuka akan naik ke atas.
- Saat dibuka, Kilat hanya menampilkan kotak pencarian. Pilih kategori (mis. `Tab`+`1`) tanpa mengetik untuk melihat isinya: semua aplikasi, file yang terakhir dibuka, jendela yang terbuka, riwayat clipboard, atau daftar perintah.

## Tampilan

Pilih gaya di **Pengaturan → Tampilan** atau klik kanan ikon petir di tray → **Gaya tampilan**:

| Gaya | Ciri |
|---|---|
| **Klasik** (bawaan) | Kapsul pencarian ala Spotlight, rapi dan cepat |
| **Liquid Glass** | Kaca bening yang memburamkan apa pun di belakang Kilat; kenyal seperti jelly saat mengetik dan berganti kategori |
| **Aurora Kilat** | Gelap dengan pinggiran aurora yang mengalir, cahaya mengikuti kursor, percikan saat membuka |
| **Terminal Retro** | Layar CRT hijau dengan garis scan dan huruf monospace |
| **Kertas Sketsa** | Kertas bergaris, garis seperti digambar tangan, sorotan stabilo |

Untuk Liquid Glass ada slider **Transparansi** (makin tinggi makin bening). Gerakannya diatur di **Pengaturan → Animasi**: kecepatan, kekenyalan (0% halus seperti Spotlight, 100% kenyal seperti air), cara muncul dan menutup, gerak saat pindah kategori dan saat mengetik, serta efek kecil seperti keterangan tombol. Agar kacanya bisa memburamkan isi layar, Kilat mengambil gambar area di belakangnya sesaat sebelum muncul, jadi membuka sekitar 0,1–0,2 detik lebih lambat di gaya ini saja. Gambar itu hanya disimpan di memori dan dibuang begitu Kilat ditutup.

Di bagian yang sama, **Urutan kategori** menentukan angka untuk `Tab`+angka dan urutan putaran `Tab`.

## Pengaturan

Buka dengan `Ctrl+,` di kotak Kilat, ketik `pengaturan`, atau klik kanan ikon tray lalu pilih **Pengaturan…**. Semua perubahan tersimpan otomatis.

- **Umum**: hotkey (tekan kombinasi tombol baru langsung di kotaknya), hotkey cadangan, tema terang/gelap/sistem, animasi, jalankan saat login.
- **Tampilan**: gaya, pengaturan kaca (Liquid Glass), dan urutan kategori untuk `Tab`+angka.
- **Pencarian**: mesin pencari web, folder yang diindeks beserta kedalamannya, folder yang dilewati.
- **Fitur**: nyalakan atau matikan tiap fitur (clipboard, jendela, kurs, emoji, tutup aplikasi, catatan, timer), mata uang utama, dan apakah Enter langsung menempelkan.
- **Pintasan web**: tambah, ubah, atau hapus pintasan seperti `yt`. Alamatnya harus `https://` dan memuat `{q}` untuk kata yang dicari.
- **Data & privasi**: hapus riwayat clipboard, catatan, atau riwayat pemakaian; buka folder data.

Pengaturan disimpan di `%APPDATA%\Kilat\config.json`. File itu masih boleh diedit manual; setelahnya pilih **Muat ulang konfigurasi** di menu tray.

## Privasi

- Semua data (indeks file, riwayat clipboard, catatan, timer, pemakaian) disimpan hanya di komputer Anda, di `%APPDATA%\Kilat`.
- Riwayat clipboard bawaannya **hanya di memori** dan hilang saat Kilat ditutup. Simpan ke disk hanya bila Anda menyalakannya di Pengaturan.
- Teks yang disalin dari pengelola password (yang menandai isinya rahasia untuk Windows) tidak dicatat.
- Gaya Liquid Glass mengambil gambar layar di belakang Kilat agar bisa memburamkannya. Gambar itu hanya ada di memori selama Kilat terbuka; tidak pernah disimpan ke disk atau dikirim ke mana pun.
- Satu-satunya akses internet bawaan adalah mengambil kurs mata uang dari open.er-api.com, tanpa data pribadi apa pun. Matikan fitur kurs bila tidak ingin.

## Masalah umum

- **Alt+Space tidak bereaksi.** Kemungkinan dipakai aplikasi lain, misalnya PowerToys Run yang memakai Alt+Space secara bawaan. Kilat lalu otomatis memakai `Ctrl+Space`. Hotkey yang aktif terlihat di menu tray. Ganti `hotkey` di config bila perlu.
- **Ada file yang tidak ketemu.** Pastikan foldernya ada di `roots` dan tidak masuk `exclude`. Folder tersembunyi (berawalan titik) dilewati bila `skipHidden` bernilai `true`. Indeks diperbarui otomatis saat file berubah, dan dipindai ulang penuh setiap 30 menit.
- **Emoji atau clipboard tidak tertempel otomatis.** Beberapa aplikasi yang berjalan sebagai administrator menolak tempel dari aplikasi biasa. Isinya tetap ada di clipboard, jadi tekan `Ctrl+V` sendiri. Bisa juga mematikan **Enter langsung menempel** di Pengaturan → Fitur.
- **Kurs tidak muncul.** Kurs perlu diunduh sekali saat online. Setelah itu tetap tersedia saat offline.
- **"Tidur" malah hibernasi.** Ini perilaku Windows bila hibernasi aktif. Matikan dengan `powercfg /hibernate off` (PowerShell admin).

## Untuk pengembang

```bash
npm install
npm test           # unit test (kalkulator, unit, kurs, timer, pencocok, indeks, watcher, config, helper)
npm run test:ui    # UI + keyboard di Chromium (Playwright)
npm run test:e2e   # aplikasi Electron sungguhan (di Linux: xvfb-run -a npm run test:e2e)
node tests/ui/morph-overlap.cjs   # cek per-frame: ikon tidak bertumpuk saat morph kategori, di semua gaya
npm start          # jalankan dari kode sumber
```

Struktur:
- `src/main/`: proses utama (jendela, tray, hotkey, IPC, pencarian, pengindeks)
- `src/main/providers/`: aplikasi, file, kalkulator, unit, web, perintah sistem
- `src/main/indexer/`: penelusuran folder (worker thread), cache, watcher
- `src/preload/`: jembatan aman ke renderer (contextIsolation + sandbox)
- `src/main/features/`: clipboard & catatan, timer, emoji, kurs, jendela & proses
- `src/main/win/`: helper Windows (C# lewat PowerShell) untuk daftar jendela, fokus, tempel, dan logo aplikasi Store
- `src/renderer/`: tampilan peluncur
- `src/settings/`: jendela Pengaturan
- `src/banner/`: pemberitahuan timer
