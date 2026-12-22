import type { Part } from './types';
import { parseLocaleNumber } from './units';

export function detectSeparator(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim() !== '') ?? '';
  const count = (c: string) => {
    let n = 0;
    let q = false;
    for (const ch of first) {
      if (ch === '"') q = !q;
      else if (!q && ch === c) n++;
    }
    return n;
  };
  const cands = [';', '\t', ','].map((c) => [c, count(c)] as const).sort((a, b) => b[1] - a[1]);
  return cands[0][1] > 0 ? cands[0][0] : ';';
}

/** RFC4180-ish parser with configurable separator; tolerant to CRLF and BOM. */
export function parseCsv(text: string, sep?: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const s = sep ?? detectSeparator(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
      continue;
    }
    if (c === '"') q = true;
    else if (c === s) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

const HEADER_MAP: Record<string, keyof Part | 'bandBoth'> = {
  nume: 'name', denumire: 'name', name: 'name', piesa: 'name', label: 'name', eticheta: 'name', part: 'name',
  lungime: 'length', length: 'length', l: 'length', lung: 'length', lungimemm: 'length', lengthmm: 'length',
  latime: 'width', width: 'width', w: 'width', latimemm: 'width', widthmm: 'width',
  cantitate: 'quantity', buc: 'quantity', bucati: 'quantity', qty: 'quantity', quantity: 'quantity', nr: 'quantity', count: 'quantity',
  material: 'material',
  canta: 'bandA', cant1: 'bandA', banda: 'bandA', banding1: 'bandA', banda1: 'bandA', edgea: 'bandA',
  cantb: 'bandB', cant2: 'bandB', bandb: 'bandB', banding2: 'bandB', banda2: 'bandB', edgeb: 'bandB',
  cant: 'bandBoth', banding: 'bandBoth', edge: 'bandBoth',
  fibra: 'grain', grain: 'grain', directiefibra: 'grain',
  prioritate: 'priority', priority: 'priority',
  note: 'notes', notes: 'notes', observatii: 'notes', obs: 'notes',
};

export interface CsvImportResult {
  parts: Omit<Part, 'id'>[];
  errors: { line: number; msg: string }[];
}

export function importParts(text: string): CsvImportResult {
  const rows = parseCsv(text);
  const errors: { line: number; msg: string }[] = [];
  if (rows.length === 0) return { parts: [], errors: [{ line: 0, msg: 'empty' }] };
  let header = rows[0].map((h) => HEADER_MAP[norm(h)]);
  let start = 1;
  if (!header.includes('length')) {
    // no header: assume name;length;width;quantity
    header = ['name', 'length', 'width', 'quantity'];
    start = 0;
  }
  const parts: Omit<Part, 'id'>[] = [];
  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    const get = (k: string) => {
      const i = header.indexOf(k as never);
      return i >= 0 ? (row[i] ?? '').trim() : '';
    };
    const length = parseLocaleNumber(get('length'));
    if (!Number.isFinite(length) || length <= 0) {
      errors.push({ line: r + 1, msg: `length "${get('length')}"` });
      continue;
    }
    const num = (k: string, d: number) => {
      const v = parseLocaleNumber(get(k));
      return Number.isFinite(v) ? v : d;
    };
    const both = num('bandBoth', 0);
    const qty = Math.max(1, Math.round(num('quantity', 1)));
    parts.push({
      name: get('name') || `P${parts.length + 1}`,
      length,
      width: Number.isFinite(parseLocaleNumber(get('width'))) ? parseLocaleNumber(get('width')) : undefined,
      quantity: qty,
      material: get('material') || undefined,
      bandA: num('bandA', both),
      bandB: num('bandB', both),
      grain: get('grain') || undefined,
      priority: Math.max(1, Math.round(num('priority', 3))),
      done: 0,
      notes: get('notes') || undefined,
    });
  }
  return { parts, errors };
}

function cell(v: string | number | undefined, sep: string, decComma: boolean): string {
  if (v === undefined || v === null) return '';
  let s = typeof v === 'number' ? String(v) : v;
  if (typeof v === 'number' && decComma) s = s.replace('.', ',');
  if (s.includes(sep) || s.includes('"') || s.includes('\n')) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportParts(parts: Part[], lang: 'ro' | 'en' = 'ro', extra?: (p: Part) => Record<string, number>): string {
  const sep = lang === 'ro' ? ';' : ',';
  const dc = lang === 'ro';
  const head =
    lang === 'ro'
      ? ['Nume', 'Lungime', 'Latime', 'Cantitate', 'Material', 'Cant A', 'Cant B', 'Fibra', 'Prioritate', 'Note']
      : ['Name', 'Length', 'Width', 'Quantity', 'Material', 'Edge A', 'Edge B', 'Grain', 'Priority', 'Notes'];
  const extraKeys = parts.length && extra ? Object.keys(extra(parts[0])) : [];
  const lines = [[...head, ...extraKeys].map((h) => cell(h, sep, false)).join(sep)];
  for (const p of parts) {
    const ex = extra ? extra(p) : {};
    lines.push(
      [p.name, p.length, p.width, p.quantity, p.material, p.bandA, p.bandB, p.grain, p.priority, p.notes, ...extraKeys.map((k) => ex[k])]
        .map((v) => cell(v as string | number | undefined, sep, dc))
        .join(sep),
    );
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
