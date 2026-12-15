/**
 * Pencocok cepat untuk nama file: tanpa alokasi per entri, hanya indexOf.
 * Skor 0..1: awalan > substring di awal kata > substring > subsequence di awal kata.
 */

const BOUNDARY = new Set([' ', '-', '_', '.', '(', ')', '[', ']', ',', '+', '&', '\'', '"', '/', '\\', '@', '#'].map(c => c.charCodeAt(0)));

function isBoundary(orig: string, i: number): boolean {
  if (i === 0) return true;
  const prev = orig.charCodeAt(i - 1);
  if (BOUNDARY.has(prev)) return true;
  const cur = orig.charCodeAt(i);
  // camelCase: huruf kapital setelah huruf kecil; angka setelah huruf
  const prevLower = prev >= 97 && prev <= 122;
  const curUpper = cur >= 65 && cur <= 90;
  const curDigit = cur >= 48 && cur <= 57;
  const prevDigit = prev >= 48 && prev <= 57;
  return (prevLower && curUpper) || (curDigit && !prevDigit);
}

/** Skor satu kata kueri (sudah huruf kecil) terhadap satu nama. -1 = tidak cocok. */
export function scoreTerm(q: string, lower: string, orig: string): number {
  const qn = q.length;
  if (qn === 0) return 1;
  if (qn > lower.length) return -1;

  let idx = lower.indexOf(q);
  if (idx === 0) return 1;
  if (idx > 0) {
    let first = idx;
    while (idx >= 0) {
      if (isBoundary(orig, idx)) return 0.9;
      idx = lower.indexOf(q, idx + 1);
    }
    // Kueri 1–2 huruf di tengah kata terlalu "berisik": abaikan.
    if (qn <= 2) return -1;
    return 0.72 - Math.min(0.1, first * 0.003);
  }
  if (qn <= 2) return -1;

  // Subsequence: utamakan posisi di awal kata; huruf pertama wajib di awal kata.
  const pos = subsequence(q, lower, orig, true) ?? subsequence(q, lower, orig, false);
  if (!pos || !isBoundary(orig, pos[0]!)) return -1;
  // Pecah posisi jadi "potongan" berurutan. Ideal: sedikit potongan, masing-masing di awal kata
  // ("lap"+"keu" untuk "Laporan Keuangan"; "v"+"s"+"c" untuk "Visual Studio Code").
  let runs = 0, boundaryRuns = 0;
  for (let i = 0; i < pos.length; i++) {
    if (i === 0 || pos[i] !== pos[i - 1]! + 1) {
      runs++;
      if (isBoundary(orig, pos[i]!)) boundaryRuns++;
    }
  }
  return Math.min(0.7, 0.3 + 0.25 * (boundaryRuns / runs) + 0.15 * (1 - (runs - 1) / (qn - 1)));
}

function subsequence(q: string, lower: string, orig: string, preferStarts: boolean): number[] | null {
  const pos: number[] = [];
  let from = 0;
  for (let k = 0; k < q.length; k++) {
    const ch = q[k]!;
    let at = lower.indexOf(ch, from);
    if (at < 0) return null;
    if (preferStarts) {
      // Cari kemunculan berikutnya yang ada di awal kata; kalau tidak ada, pakai yang terdekat.
      let b = at;
      while (b >= 0 && !isBoundary(orig, b)) b = lower.indexOf(ch, b + 1);
      if (b >= 0) at = b;
    }
    pos.push(at);
    from = at + 1;
  }
  return pos;
}

/** Skor kueri multi-kata (dipisah spasi): semua kata harus cocok. */
export function scoreQuery(terms: string[], lower: string, orig: string): number {
  let sum = 0;
  for (const t of terms) {
    const s = scoreTerm(t, lower, orig);
    if (s < 0) return -1;
    sum += s;
  }
  // Nama yang lebih pendek sedikit lebih relevan.
  return sum / terms.length - Math.min(0.06, lower.length * 0.0006);
}

export function splitTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Wadah top-K sederhana (K kecil): sisipan terurut. */
export class TopK<T> {
  readonly items: Array<{ score: number; value: T }> = [];
  constructor(private k: number) {}
  get min(): number { return this.items.length < this.k ? -Infinity : this.items[this.items.length - 1]!.score; }
  push(score: number, value: T): void {
    if (score <= this.min) return;
    let i = this.items.length;
    while (i > 0 && this.items[i - 1]!.score < score) i--;
    this.items.splice(i, 0, { score, value });
    if (this.items.length > this.k) this.items.pop();
  }
}

/** Skor terbaik atas beberapa alias (judul + kata kunci). */
export function scoreAliases(terms: string[], aliases: string[]): number {
  let best = -1;
  for (const a of aliases) best = Math.max(best, scoreQuery(terms, a.toLowerCase(), a));
  return best;
}
