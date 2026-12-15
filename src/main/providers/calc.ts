/**
 * Kalkulator tanpa eval: recursive-descent parser.
 * Mendukung + - * / x × ÷ ^ %, kurung, minus unary, konstanta pi/e, dan fungsi umum.
 */

type Tok =
  | { t: 'num'; v: number }
  | { t: 'op'; v: string }
  | { t: 'id'; v: string }
  | { t: 'lp' }
  | { t: 'rp' }
  | { t: 'comma' };

const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp,
  min: Math.min, max: Math.max, pow: Math.pow,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

class CalcError extends Error {}

function tokenize(src: string): Tok[] {
  const s = src
    .replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, ' pi ')
    .replace(/ /g, ' ');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === ' ' || c === '\t') { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
      // "2e" bukan notasi ilmiah (itu 2 * e); regex di atas hanya cocok bila eksponen lengkap.
      if (!m) throw new CalcError('angka tidak valid');
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if ((c === 'x' || c === 'X') && !/[a-z]/i.test(s[i + 1] ?? '')) {
      // "x" yang berdiri sendiri dianggap kali: 3x4, 3 x 4
      out.push({ t: 'op', v: '*' });
      i++;
      continue;
    }
    if (/[a-z]/i.test(c)) {
      const m = /^[a-z][a-z0-9]*/i.exec(s.slice(i))!;
      out.push({ t: 'id', v: m[0].toLowerCase() });
      i += m[0].length;
      continue;
    }
    if ('+-*/^%'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    if (c === '(') { out.push({ t: 'lp' }); i++; continue; }
    if (c === ')') { out.push({ t: 'rp' }); i++; continue; }
    if (c === ',' ) { out.push({ t: 'comma' }); i++; continue; }
    throw new CalcError(`karakter tidak dikenal: ${c}`);
  }
  return out;
}

class Parser {
  private p = 0;
  /** true bila ada operator/fungsi/kurung: "42" saja bukan perhitungan. */
  sawOperation = false;
  constructor(private toks: Tok[]) {}

  private peek(): Tok | undefined { return this.toks[this.p]; }
  private next(): Tok | undefined { return this.toks[this.p++]; }
  private isOp(v: string): boolean { const k = this.peek(); return !!k && k.t === 'op' && k.v === v; }

  parse(): number {
    const v = this.expr();
    if (this.p < this.toks.length) throw new CalcError('sisa token');
    return v;
  }

  private expr(): number {
    let v = this.term();
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.next() as { v: string }).v;
      this.sawOperation = true;
      const r = this.term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }

  private startsOperand(k: Tok | undefined): boolean {
    return !!k && (k.t === 'num' || k.t === 'id' || k.t === 'lp' || (k.t === 'op' && (k.v === '-' || k.v === '+')));
  }

  private term(): number {
    let v = this.unary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/')) {
        const op = (this.next() as { v: string }).v;
        this.sawOperation = true;
        const r = this.unary();
        v = op === '*' ? v * r : v / r;
      } else if (this.isOp('%') && this.startsOperand(this.toks[this.p + 1])) {
        // "10 % 3" = modulo
        this.next();
        this.sawOperation = true;
        v = v % this.unary();
      } else if (this.peek()?.t === 'lp' || this.peek()?.t === 'id') {
        // perkalian implisit: 2(3+4), 2pi
        this.sawOperation = true;
        v = v * this.unary();
      } else break;
    }
    return v;
  }

  private unary(): number {
    if (this.isOp('-')) { this.next(); this.sawOperation = true; return -this.unary(); }
    if (this.isOp('+')) { this.next(); return this.unary(); }
    return this.power();
  }

  private power(): number {
    const base = this.postfix();
    if (this.isOp('^')) {
      this.next();
      this.sawOperation = true;
      return Math.pow(base, this.unary()); // right-assoc
    }
    return base;
  }

  private postfix(): number {
    let v = this.primary();
    // "50%" = 0.5 bila % tidak diikuti operand
    while (this.isOp('%') && !this.startsOperand(this.toks[this.p + 1])) {
      this.next();
      this.sawOperation = true;
      v = v / 100;
    }
    return v;
  }

  private primary(): number {
    const k = this.next();
    if (!k) throw new CalcError('ekspresi tidak lengkap');
    if (k.t === 'num') return k.v;
    if (k.t === 'lp') {
      const v = this.expr();
      if (this.next()?.t !== 'rp') throw new CalcError('kurung tidak ditutup');
      this.sawOperation = true;
      return v;
    }
    if (k.t === 'id') {
      if (k.v in CONSTS) return CONSTS[k.v]!;
      const fn = FUNCS[k.v];
      if (!fn) throw new CalcError(`tidak dikenal: ${k.v}`);
      if (this.next()?.t !== 'lp') throw new CalcError('fungsi butuh kurung');
      const args: number[] = [];
      if (this.peek()?.t !== 'rp') {
        args.push(this.expr());
        while (this.peek()?.t === 'comma') { this.next(); args.push(this.expr()); }
      }
      if (this.next()?.t !== 'rp') throw new CalcError('kurung tidak ditutup');
      this.sawOperation = true;
      return fn(...args);
    }
    throw new CalcError('token tidak terduga');
  }
}

export function formatNumber(n: number): string {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return n.toLocaleString('en-US').replace(/,/g, ' ');
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e15 || abs < 1e-6)) return n.toExponential(8).replace(/\.?0+e/, 'e');
  const rounded = Number(n.toPrecision(12));
  const [int, frac] = String(rounded).split('.');
  const intFmt = Number(int).toLocaleString('en-US').replace(/,/g, ' ');
  const sign = rounded < 0 && Number(int) === 0 ? '-' : '';
  return frac ? `${sign}${intFmt}.${frac}` : `${sign}${intFmt}`;
}

export interface CalcResult { value: number; text: string }

/** Mengembalikan null bila input bukan ekspresi hitung yang valid. */
export function calculate(input: string): CalcResult | null {
  const src = input.trim().replace(/=\s*$/, '');
  if (!src || src.length > 200) return null;
  if (!/[0-9]/.test(src) && !/\b(pi|e)\b|π/i.test(src)) return null;
  try {
    const parser = new Parser(tokenize(src));
    const value = parser.parse();
    if (!parser.sawOperation) return null;
    if (!Number.isFinite(value)) return null;
    return { value, text: formatNumber(value) };
  } catch (e) {
    if (e instanceof CalcError) return null;
    throw e;
  }
}
