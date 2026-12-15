/** Konversi unit: "5km to mi", "100 f ke c", "2 jam in menit". */

interface Unit { names: string[]; label: string; factor: number }
interface Dimension { name: string; units: Unit[] }

const dims: Dimension[] = [
  { name: 'panjang', units: [
    { names: ['mm', 'milimeter'], label: 'mm', factor: 0.001 },
    { names: ['cm', 'sentimeter'], label: 'cm', factor: 0.01 },
    { names: ['m', 'meter'], label: 'm', factor: 1 },
    { names: ['km', 'kilometer'], label: 'km', factor: 1000 },
    { names: ['in', 'inch', 'inci'], label: 'in', factor: 0.0254 },
    { names: ['ft', 'feet', 'foot', 'kaki'], label: 'ft', factor: 0.3048 },
    { names: ['yd', 'yard'], label: 'yd', factor: 0.9144 },
    { names: ['mi', 'mile', 'miles', 'mil'], label: 'mi', factor: 1609.344 },
  ] },
  { name: 'massa', units: [
    { names: ['mg'], label: 'mg', factor: 0.000001 },
    { names: ['g', 'gram'], label: 'g', factor: 0.001 },
    { names: ['kg', 'kilogram'], label: 'kg', factor: 1 },
    { names: ['ton'], label: 'ton', factor: 1000 },
    { names: ['oz', 'ons'], label: 'oz', factor: 0.028349523125 },
    { names: ['lb', 'lbs', 'pound'], label: 'lb', factor: 0.45359237 },
  ] },
  { name: 'volume', units: [
    { names: ['ml', 'mililiter'], label: 'ml', factor: 0.001 },
    { names: ['l', 'liter', 'litre'], label: 'L', factor: 1 },
    { names: ['gal', 'gallon', 'galon'], label: 'gal', factor: 3.785411784 },
    { names: ['cup'], label: 'cup', factor: 0.2365882365 },
  ] },
  { name: 'data', units: [
    { names: ['b', 'byte'], label: 'B', factor: 1 },
    { names: ['kb'], label: 'KB', factor: 1024 },
    { names: ['mb'], label: 'MB', factor: 1024 ** 2 },
    { names: ['gb'], label: 'GB', factor: 1024 ** 3 },
    { names: ['tb'], label: 'TB', factor: 1024 ** 4 },
  ] },
  { name: 'waktu', units: [
    { names: ['ms', 'milidetik'], label: 'ms', factor: 0.001 },
    { names: ['s', 'sec', 'detik'], label: 's', factor: 1 },
    { names: ['min', 'menit'], label: 'menit', factor: 60 },
    { names: ['h', 'hr', 'jam', 'hour'], label: 'jam', factor: 3600 },
    { names: ['hari', 'day', 'days'], label: 'hari', factor: 86400 },
    { names: ['minggu', 'week'], label: 'minggu', factor: 604800 },
  ] },
  { name: 'kecepatan', units: [
    { names: ['m/s'], label: 'm/s', factor: 1 },
    { names: ['km/h', 'kmh', 'kph', 'km/jam'], label: 'km/jam', factor: 1 / 3.6 },
    { names: ['mph'], label: 'mph', factor: 0.44704 },
  ] },
];

const TEMP: Record<string, { label: string; toC: (v: number) => number; fromC: (c: number) => number }> = {
  c: { label: '°C', toC: v => v, fromC: c => c },
  celsius: { label: '°C', toC: v => v, fromC: c => c },
  f: { label: '°F', toC: v => (v - 32) * 5 / 9, fromC: c => c * 9 / 5 + 32 },
  fahrenheit: { label: '°F', toC: v => (v - 32) * 5 / 9, fromC: c => c * 9 / 5 + 32 },
  k: { label: 'K', toC: v => v - 273.15, fromC: c => c + 273.15 },
  kelvin: { label: 'K', toC: v => v - 273.15, fromC: c => c + 273.15 },
};

const lookup = new Map<string, { dim: Dimension; unit: Unit }>();
for (const dim of dims) for (const unit of dim.units) for (const n of unit.names) lookup.set(n, { dim, unit });

const RE = /^\s*(-?\d+(?:[.,]\d+)?)\s*°?\s*([a-z/]+)\s+(?:to|in|ke|->|=|=>)\s+°?\s*([a-z/]+)\s*$/i;
const RE_TIGHT = /^\s*(-?\d+(?:[.,]\d+)?)\s*°?\s*([a-z/]+)\s*(?:->|=>)\s*°?\s*([a-z/]+)\s*$/i;

export interface UnitResult { value: number; text: string; from: string; to: string }

function fmt(n: number): string {
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e12 || abs < 1e-6) return n.toExponential(6);
  return String(Number(n.toPrecision(10)));
}

export function convertUnits(input: string): UnitResult | null {
  const m = RE.exec(input) ?? RE_TIGHT.exec(input);
  if (!m) return null;
  const value = Number(m[1]!.replace(',', '.'));
  const a = m[2]!.toLowerCase();
  const b = m[3]!.toLowerCase();

  const ta = TEMP[a], tb = TEMP[b];
  if (ta && tb) {
    const out = tb.fromC(ta.toC(value));
    return { value: out, text: `${fmt(out)} ${tb.label}`, from: `${fmt(value)} ${ta.label}`, to: tb.label };
  }
  const ua = lookup.get(a), ub = lookup.get(b);
  if (!ua || !ub || ua.dim !== ub.dim) return null;
  const out = (value * ua.unit.factor) / ub.unit.factor;
  return { value: out, text: `${fmt(out)} ${ub.unit.label}`, from: `${fmt(value)} ${ua.unit.label}`, to: ub.unit.label };
}
