import fs from 'node:fs';
import path from 'node:path';

export const RATES_URL = 'https://open.er-api.com/v6/latest/USD';
const REFRESH_MS = 12 * 3600_000;
const RETRY_MS = 5 * 60_000;

const ALIASES: Record<string, string> = {
  rp: 'IDR', rupiah: 'IDR', $: 'USD', us$: 'USD', usd$: 'USD', dolar: 'USD', dollar: 'USD',
  '€': 'EUR', euro: 'EUR', '£': 'GBP', pound: 'GBP', poundsterling: 'GBP', '¥': 'JPY', yen: 'JPY',
  rm: 'MYR', ringgit: 'MYR', s$: 'SGD', won: 'KRW', yuan: 'CNY', rmb: 'CNY', riyal: 'SAR',
  baht: 'THB', peso: 'PHP', rupee: 'INR',
};

const MULT: Record<string, number> = { rb: 1e3, ribu: 1e3, k: 1e3, jt: 1e6, juta: 1e6, m: 1e6, miliar: 1e9, b: 1e9, t: 1e12, triliun: 1e12 };

/** "1.000.000", "1,5", "2.5", "1,234.56", "50rb", "1,5jt" → angka; null bila bukan angka. */
export function parseAmount(raw: string): number | null {
  const m = /^(\d[\d.,]*)\s*([a-z]*)$/i.exec(raw.trim());
  if (!m) return null;
  let num = m[1]!;
  const suffix = m[2]!.toLowerCase();
  let mult = 1;
  if (suffix) { const v = MULT[suffix]; if (v === undefined) return null; mult = v; }
  const dots = (num.match(/\./g) ?? []).length, commas = (num.match(/,/g) ?? []).length;
  if (dots && commas) {
    // Pemisah yang muncul terakhir adalah desimal.
    const dec = num.lastIndexOf('.') > num.lastIndexOf(',') ? '.' : ',';
    num = num.split(dec === '.' ? ',' : '.').join('').replace(dec, '.');
  } else if (commas) {
    num = commas === 1 && !/,\d{3}$/.test(num) ? num.replace(',', '.') : num.replace(/,/g, '');
  } else if (dots) {
    // "1.000" dan "1.000.000" = ribuan (gaya Indonesia); "2.5" = desimal.
    num = dots > 1 || /\.\d{3}$/.test(num) ? num.replace(/\./g, '') : num;
  }
  const v = Number(num) * mult;
  return Number.isFinite(v) ? v : null;
}

function currencyCode(raw: string, known: (c: string) => boolean): string | null {
  const s = raw.toLowerCase().replace(/\.$/, '');
  if (!s) return null;
  const alias = ALIASES[s];
  if (alias) return alias;
  const up = s.toUpperCase();
  return /^[A-Z]{3}$/.test(up) && known(up) ? up : null;
}

export interface CurrencyQuery { amount: number; from: string; to: string }

/**
 * "100 usd ke idr", "$100 to eur", "rp50rb ke usd", "usd idr", "100 usd" (→ mata uang utama).
 * `known` memeriksa kode ISO yang ada di tabel kurs.
 */
export function parseCurrencyQuery(input: string, base: string, known: (c: string) => boolean): CurrencyQuery | null {
  const q = input.trim().toLowerCase().replace(/\s*(?:->|→|=)\s*/g, ' ke ');
  const split = /^(.*?)\s+(?:ke|to|in|dalam|jadi)\s+(\S+)$/.exec(q);
  const left = (split ? split[1]! : q).trim();
  let to = split ? currencyCode(split[2]!, known) : null;
  if (split && !to) return null;

  let amount: number | null = null;
  let from: string | null = null;
  // Kode/simbol sebelum atau sesudah angka: "usd 100", "$100", "100usd", "100 rb idr", "rp 50rb".
  const m = /^([^\d\s]*)\s*(\d[\d.,]*\s*(?:rb|ribu|k|jt|juta|miliar)?)\s*([^\d\s]*)$/i.exec(left);
  if (m) {
    amount = parseAmount(m[2]!);
    const pre = m[1]!, post = m[3]!;
    if (pre && post) return null;
    from = currencyCode(pre || post, known);
  } else if (split) {
    // "usd ke idr" → 1 USD
    const pair = /^(\S+)$/.exec(left);
    if (pair) { amount = 1; from = currencyCode(pair[1]!, known); }
  } else {
    // "usd idr"
    const pair = /^(\S+)\s+(\S+)$/.exec(left);
    if (pair) { amount = 1; from = currencyCode(pair[1]!, known); to = currencyCode(pair[2]!, known); if (!to) return null; }
  }
  if (amount === null || !from || amount <= 0) return null;
  if (!to) to = from === base ? (base === 'USD' ? 'IDR' : 'USD') : base;
  if (to === from) return null;
  return { amount, from, to };
}

export interface RatesData { base: string; updated: number; rates: Record<string, number> }

export class RatesStore {
  data: RatesData | null = null;
  private loading: Promise<void> | null = null;
  /** Waktu kegagalan terakhir; saat offline, jangan coba lagi tiap kali Kilat dibuka. */
  private failedAt = -Infinity;

  constructor(private file: string | null, private now: () => number = Date.now) {}

  load(): void {
    if (!this.file) return;
    try { this.data = validRates(JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { /* belum ada */ }
  }

  has(code: string): boolean { return !!this.data?.rates[code]; }

  get stale(): boolean { return !this.data || this.now() - this.data.updated > REFRESH_MS; }

  convert(amount: number, from: string, to: string): number | null {
    const r = this.data?.rates;
    const a = r?.[from], b = r?.[to];
    if (!a || !b) return null;
    return amount / a * b;
  }

  /** Ambil kurs terbaru (bila sudah basi); kegagalan jaringan diabaikan, kurs lama tetap dipakai. */
  refresh(fetchJson: (url: string) => Promise<unknown>, force = false): Promise<void> {
    if (!force && (!this.stale || this.now() - this.failedAt < RETRY_MS)) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = (async () => {
      let ok = false;
      try {
        const raw = await fetchJson(RATES_URL) as { result?: string; time_last_update_unix?: number; rates?: unknown };
        if (raw?.result !== 'success') return;
        const data = validRates({ base: 'USD', updated: this.now(), rates: raw.rates });
        if (!data) return;
        this.data = data;
        ok = true;
        if (this.file) {
          fs.mkdirSync(path.dirname(this.file), { recursive: true });
          fs.writeFileSync(this.file, JSON.stringify(data));
        }
      } catch { /* offline */ } finally {
        this.loading = null;
        this.failedAt = ok ? -Infinity : this.now();
      }
    })();
    return this.loading;
  }
}

function validRates(x: unknown): RatesData | null {
  const d = x as RatesData;
  if (!d || typeof d.updated !== 'number' || !d.rates || typeof d.rates !== 'object') return null;
  const rates: Record<string, number> = {};
  for (const [k, v] of Object.entries(d.rates)) {
    if (/^[A-Z]{3}$/.test(k) && typeof v === 'number' && v > 0 && Number.isFinite(v)) rates[k] = v;
  }
  return Object.keys(rates).length ? { base: 'USD', updated: d.updated, rates } : null;
}

export function formatMoney(value: number, code: string): string {
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 0 : abs >= 1 ? 2 : 4;
  try {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: code, minimumFractionDigits: 0, maximumFractionDigits: digits }).format(value);
  } catch {
    return `${value.toLocaleString('id-ID', { maximumFractionDigits: digits })} ${code}`;
  }
}

/** Angka tanpa simbol mata uang, untuk disalin. */
export function formatPlain(value: number): string {
  const abs = Math.abs(value);
  return value.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: abs >= 1000 ? 0 : abs >= 1 ? 2 : 4 });
}
