/**
 * Small arithmetic expression evaluator for length entry.
 *
 * Supports: + - * / × ÷ x, parentheses, unary minus, decimal point or comma,
 * mixed fractions ("3 1/2"), and per-number unit suffixes
 * (mm, cm, m, in, ", ft, '). Result is returned in millimetres.
 * Numbers without a suffix are interpreted in `defaultUnit`.
 */
import type { Units } from './types';

type Tok =
  | { k: 'num'; v: number; unit?: string; ws: boolean }
  | { k: 'op'; v: string }
  | { k: 'lp' }
  | { k: 'rp' };

const UNIT_MM: Record<string, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  '"': 25.4,
  '″': 25.4,
  ft: 304.8,
  "'": 304.8,
  '′': 304.8,
};

export class ExprError extends Error {}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let sawWs = false;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t') {
      sawWs = true;
      i++;
      continue;
    }
    if (/[0-9.,]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.,]/.test(src[j])) j++;
      const raw = src.slice(i, j);
      const v = Number(raw.replace(',', '.'));
      if (!Number.isFinite(v) || (raw.match(/[.,]/g) || []).length > 1) throw new ExprError(`Număr invalid: ${raw}`);
      i = j;
      // unit suffix
      let unit: string | undefined;
      const rest = src.slice(i);
      const m = /^\s*(mm|cm|ft|in|m(?![a-z])|"|″|'|′)/i.exec(rest);
      if (m) {
        unit = m[1].toLowerCase();
        i += m[0].length;
      }
      out.push({ k: 'num', v, unit, ws: sawWs });
      sawWs = false;
      continue;
    }
    sawWs = false;
    if ('+-*/×÷xX'.includes(c)) {
      const op = c === '×' || c === 'x' || c === 'X' ? '*' : c === '÷' ? '/' : c;
      out.push({ k: 'op', v: op });
      i++;
      continue;
    }
    if (c === '(') {
      out.push({ k: 'lp' });
      i++;
      continue;
    }
    if (c === ')') {
      out.push({ k: 'rp' });
      i++;
      continue;
    }
    throw new ExprError(`Caracter neașteptat: ${c}`);
  }
  return out;
}

export function evaluate(src: string, defaultUnit: Units = 'mm'): number {
  const toks = tokenize(src);
  if (toks.length === 0) throw new ExprError('Expresie goală');
  let p = 0;
  const defFactor = defaultUnit === 'in' ? 25.4 : 1;

  const peek = () => toks[p];
  const numVal = (t: { v: number; unit?: string }) => {
    if (t.unit) {
      return t.v * UNIT_MM[t.unit];
    }
    return t.v * defFactor;
  };

  // Expressions are evaluated on "length" values (in mm). Multiplying or
  // dividing by a plain number keeps the unit; e.g. 600-2*18 => 564 mm.
  // To achieve that, factors on the right of * and / that have no unit are
  // treated as dimensionless scalars.
  function parseExpr(): number {
    let v = parseTerm(false);
    while (peek() && peek().k === 'op' && ((peek() as { v: string }).v === '+' || (peek() as { v: string }).v === '-')) {
      const op = (toks[p++] as { v: string }).v;
      const r = parseTerm(false);
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }

  function parseTerm(scalar: boolean): number {
    let v = parseUnary(scalar);
    while (peek() && peek().k === 'op' && ((peek() as { v: string }).v === '*' || (peek() as { v: string }).v === '/')) {
      const op = (toks[p++] as { v: string }).v;
      const r = parseUnary(true);
      if (op === '*') v = v * r;
      else {
        if (r === 0) throw new ExprError('Împărțire la zero');
        v = v / r;
      }
    }
    return v;
  }

  function parseUnary(scalar: boolean): number {
    const t = peek();
    if (t && t.k === 'op' && (t.v === '-' || t.v === '+')) {
      p++;
      const v = parseUnary(scalar);
      return t.v === '-' ? -v : v;
    }
    return parsePrimary(scalar);
  }

  function parsePrimary(scalar: boolean): number {
    const t = toks[p++];
    if (!t) throw new ExprError('Expresie incompletă');
    if (t.k === 'lp') {
      const v = scalar ? parseScalarExpr() : parseExpr();
      if (!toks[p] || toks[p].k !== 'rp') throw new ExprError('Lipsește „)”');
      p++;
      return v;
    }
    if (t.k === 'num') {
      // mixed fraction: "3 1/2" -> number, (ws) number '/' number
      const n1 = toks[p];
      const sl = toks[p + 1];
      const n2 = toks[p + 2];
      if (
        !t.unit &&
        n1 && n1.k === 'num' && n1.ws && !n1.unit &&
        sl && sl.k === 'op' && sl.v === '/' &&
        n2 && n2.k === 'num' && Number.isInteger(n1.v) && Number.isInteger(n2.v) && Number.isInteger(t.v)
      ) {
        p += 3;
        if (n2.v === 0) throw new ExprError('Împărțire la zero');
        const whole = t.v + n1.v / n2.v;
        const unit = n2.unit;
        return scalar && !unit ? whole : numVal({ v: whole, unit });
      }
      if (scalar && !t.unit) return t.v;
      return numVal(t);
    }
    throw new ExprError('Expresie invalidă');
  }

  function parseScalarExpr(): number {
    let v = parseTerm(true);
    while (peek() && peek().k === 'op' && ((peek() as { v: string }).v === '+' || (peek() as { v: string }).v === '-')) {
      const op = (toks[p++] as { v: string }).v;
      const r = parseTerm(true);
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }

  const res = parseExpr();
  if (p < toks.length) throw new ExprError('Expresie invalidă');
  if (!Number.isFinite(res)) throw new ExprError('Rezultat invalid');
  return res;
}

/** Safe variant: returns null when the expression is invalid. */
export function tryEvaluate(src: string, defaultUnit: Units = 'mm'): number | null {
  try {
    return evaluate(src, defaultUnit);
  } catch {
    return null;
  }
}
