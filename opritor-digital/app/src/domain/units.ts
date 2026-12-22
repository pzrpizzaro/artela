import type { Units } from './types';

export const MM_PER_INCH = 25.4;

export const mmToIn = (mm: number): number => mm / MM_PER_INCH;
export const inToMm = (inch: number): number => inch * MM_PER_INCH;

/** Round to a number of decimals avoiding binary noise (0.1+0.2 => 0.3). */
export function round(v: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round((v + Number.EPSILON * Math.sign(v)) * f) / f;
}

/** Locale-aware number formatting: Romanian uses decimal comma. */
export function formatNumber(v: number, decimals = 1, lang: string = 'ro', trimZeros = true): string {
  if (!Number.isFinite(v)) return '—';
  let s = round(v, decimals).toFixed(decimals);
  if (trimZeros && s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return lang === 'ro' ? s.replace('.', ',') : s;
}

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Format inches as a mixed fraction: 29.1875 -> 29 3/16 */
export function formatFraction(inches: number, denominator = 16): string {
  const sign = inches < 0 ? '-' : '';
  const abs = Math.abs(inches);
  let whole = Math.floor(abs);
  let num = Math.round((abs - whole) * denominator);
  let den = denominator;
  if (num === den) {
    whole += 1;
    num = 0;
  }
  if (num === 0) return `${sign}${whole}`;
  const g = gcd(num, den);
  num /= g;
  den /= g;
  return whole === 0 ? `${sign}${num}/${den}` : `${sign}${whole} ${num}/${den}`;
}

export interface FormatOpts {
  units: Units;
  lang?: string;
  decimals?: number;
  fractions?: boolean;
  denominator?: number;
  suffix?: boolean;
}

/** Format a mm value for display in the chosen unit system. */
export function formatLength(mm: number, opts: FormatOpts): string {
  const { units, lang = 'ro', suffix = false } = opts;
  if (units === 'in') {
    const inch = mmToIn(mm);
    const s = opts.fractions !== false ? formatFraction(inch, opts.denominator ?? 32) : formatNumber(inch, opts.decimals ?? 3, lang);
    return suffix ? `${s}″` : s;
  }
  const s = formatNumber(mm, opts.decimals ?? 1, lang);
  return suffix ? `${s} mm` : s;
}

/** Parse a plain number with either decimal comma or point. */
export function parseLocaleNumber(s: string): number {
  const t = s.trim().replace(/\s/g, '');
  if (t === '') return NaN;
  // "1.234,5" (RO thousands) -> 1234.5 ; "1,234.5" (EN) -> 1234.5
  if (t.includes(',') && t.includes('.')) {
    if (t.lastIndexOf(',') > t.lastIndexOf('.')) return Number(t.replace(/\./g, '').replace(',', '.'));
    return Number(t.replace(/,/g, ''));
  }
  return Number(t.replace(',', '.'));
}
