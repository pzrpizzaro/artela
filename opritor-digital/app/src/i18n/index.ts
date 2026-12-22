import { useCallback } from 'react';
import { ro, type Key } from './ro';
import { en } from './en';
import { useSettings, type Lang } from '../store/settings';
import { formatLength, formatNumber } from '../domain/units';

const dicts: Record<Lang, Record<Key, string>> = { ro, en };

export type TParams = Record<string, string | number>;
export type TFn = (k: Key, p?: TParams) => string;

export function translate(lang: Lang, k: Key, p?: TParams): string {
  let s = dicts[lang][k] ?? ro[k] ?? k;
  if (p) for (const [n, v] of Object.entries(p)) s = s.split(`{${n}}`).join(String(v));
  return s;
}

export function useT(): TFn {
  const lang = useSettings((s) => s.lang);
  return useCallback((k: Key, p?: TParams) => translate(lang, k, p), [lang]);
}

/** Length/number formatting bound to user preferences. */
export function useFmt() {
  const lang = useSettings((s) => s.lang);
  const units = useSettings((s) => s.units);
  const denom = useSettings((s) => s.fractionDenom);
  return {
    lang,
    units,
    /** length without unit suffix */
    len: (mm: number, decimals = 1) => formatLength(mm, { units, lang, decimals, denominator: denom }),
    /** length with unit suffix */
    lenU: (mm: number, decimals = 1) => formatLength(mm, { units, lang, decimals, denominator: denom, suffix: true }),
    num: (v: number, d = 1) => formatNumber(v, d, lang),
    unit: units === 'in' ? 'in' : 'mm',
    money: (v: number) => formatNumber(v, 2, lang, false),
  };
}

export type { Key };
