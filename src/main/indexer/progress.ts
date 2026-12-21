/**
 * Progres indeks ulang. Jumlah file total tidak diketahui sebelum selesai, jadi persen diperkirakan:
 * dibandingkan dengan ukuran indeks sebelumnya bila ada, selain itu dari jumlah folder utama yang selesai.
 * Modul murni, dipakai main (hitung) dan renderer/pengaturan (tampilkan).
 */

/** Dilaporkan walk() selagi menelusuri. */
export interface WalkProgress {
  count: number;
  /** Folder utama ke-berapa (mulai 0) dan jumlahnya. */
  root: number;
  roots: number;
  /** Folder yang sedang dibaca. */
  dir: string;
}

/** Dikirim ke tampilan. pct null = belum bisa diperkirakan. */
export interface IndexProgress {
  count: number;
  pct: number | null;
  dir: string;
  root: number;
  roots: number;
}

export function estimate(p: WalkProgress, previousTotal: number): IndexProgress {
  let pct: number | null = null;
  if (previousTotal >= 500) pct = (p.count / previousTotal) * 100;
  else if (p.roots > 0) pct = (p.root / p.roots) * 100;
  // Tidak pernah 100 sebelum benar-benar selesai; perkiraan bisa meleset bila banyak file baru.
  if (pct !== null) pct = Math.max(0, Math.min(99, Math.floor(pct)));
  return { count: p.count, pct, dir: p.dir, root: p.root, roots: p.roots };
}

/** Potong path panjang dari kiri supaya bagian akhirnya (nama folder) tetap terbaca. */
export function shortDir(dir: string, max = 48): string {
  if (dir.length <= max) return dir;
  const sep = dir.includes('\\') ? '\\' : '/';
  const parts = dir.split(sep);
  let out = parts.pop() ?? '';
  while (parts.length) {
    const next = parts[parts.length - 1] + sep + out;
    if (next.length + 2 > max) break;
    out = next;
    parts.pop();
  }
  return '…' + sep + out;
}

/** Teks singkat: "Mengindeks 42% · 12.340 item · …\Documents\Kuliah". */
export function progressText(p: IndexProgress | null | undefined, max = 48): string {
  if (!p) return 'Mengindeks…';
  const head = p.pct === null ? 'Mengindeks' : `Mengindeks ${p.pct}%`;
  const parts = [head, `${p.count.toLocaleString('id-ID')} item`];
  if (p.dir) parts.push(shortDir(p.dir, max));
  return parts.join(' · ');
}
