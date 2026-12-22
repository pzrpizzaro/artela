/**
 * 1D cutting-stock optimizer.
 *
 * Model: a bar of length L has usable capacity C = L - trimStart - trimEnd
 * (each trim already includes its own saw cut). Pieces placed in the bar are
 * separated by one kerf each, so a bar holding pieces l1..ln requires
 *     sum(li) + (n - 1) * kerf <= C
 *
 * Objective (lexicographic): minimise total cost (if prices are given), else
 * total stock length; then number of bars; then prefer one large offcut.
 *
 * Algorithm: for small instances an exact branch-and-bound; otherwise
 * First-Fit-Decreasing per stock choice followed by an improvement pass
 * (bar downsizing + re-packing of the two emptiest bars).
 */

export interface OptPiece {
  id: string; // part id
  label: string;
  length: number;
}

export interface OptStock {
  id: string;
  length: number;
  quantity: number | null; // null = unlimited
  price: number;
  label?: string;
}

export interface OptOptions {
  kerf: number;
  trimStart: number;
  trimEnd: number;
  /** max pieces for exact search */
  exactLimit?: number;
  /** node budget for exact search */
  nodeLimit?: number;
}

export interface BarPlacement {
  pieceIndex: number;
  id: string;
  label: string;
  length: number;
  /** start offset from bar start (after trim) */
  offset: number;
}

export interface Bar {
  stockId: string;
  stockLength: number;
  price: number;
  pieces: BarPlacement[];
  used: number; // sum of piece lengths
  kerfLoss: number;
  offcut: number; // remaining usable length at the end
}

export interface OptResult {
  bars: Bar[];
  unplaced: OptPiece[];
  totalStock: number;
  totalPieces: number;
  totalCost: number;
  waste: number; // stock - pieces
  wastePct: number;
  exact: boolean;
  method: 'exact' | 'ffd';
}

const EPS = 1e-6;

export function capacity(stockLength: number, o: OptOptions): number {
  return stockLength - o.trimStart - o.trimEnd;
}

/** Space required in a bar for given piece lengths. */
export function required(lengths: number[], kerf: number): number {
  if (lengths.length === 0) return 0;
  return lengths.reduce((a, b) => a + b, 0) + (lengths.length - 1) * kerf;
}

export function fits(lengths: number[], stockLength: number, o: OptOptions): boolean {
  return required(lengths, o.kerf) <= capacity(stockLength, o) + EPS;
}

function stockScore(s: OptStock, anyPrice: boolean): number {
  return anyPrice ? s.price : s.length;
}

interface WorkBin {
  stock: OptStock;
  items: number[]; // piece indices
  load: number; // sum lengths + kerf between
}

function makeBars(bins: WorkBin[], pieces: OptPiece[], o: OptOptions): Bar[] {
  return bins.map((b) => {
    const sorted = [...b.items].sort((x, y) => pieces[y].length - pieces[x].length);
    let off = 0;
    const placements: BarPlacement[] = sorted.map((pi) => {
      const pl = { pieceIndex: pi, id: pieces[pi].id, label: pieces[pi].label, length: pieces[pi].length, offset: off };
      off += pieces[pi].length + o.kerf;
      return pl;
    });
    const used = sorted.reduce((a, pi) => a + pieces[pi].length, 0);
    const kerfLoss = Math.max(0, sorted.length - 1) * o.kerf;
    return {
      stockId: b.stock.id,
      stockLength: b.stock.length,
      price: b.stock.price,
      pieces: placements,
      used,
      kerfLoss,
      offcut: Math.max(0, capacity(b.stock.length, o) - used - kerfLoss),
    };
  });
}

function summarize(bars: Bar[], unplaced: OptPiece[], exact: boolean): OptResult {
  const totalStock = bars.reduce((a, b) => a + b.stockLength, 0);
  const totalPieces = bars.reduce((a, b) => a + b.used, 0);
  const totalCost = bars.reduce((a, b) => a + b.price, 0);
  const waste = totalStock - totalPieces;
  return {
    bars,
    unplaced,
    totalStock,
    totalPieces,
    totalCost: Math.round(totalCost * 100) / 100,
    waste,
    wastePct: totalStock > 0 ? (waste / totalStock) * 100 : 0,
    exact,
    method: exact ? 'exact' : 'ffd',
  };
}

function binCost(bins: WorkBin[], anyPrice: boolean): number {
  return bins.reduce((a, b) => a + stockScore(b.stock, anyPrice), 0);
}

/** Pieces that cannot fit any stock length at all. */
function splitUnfittable(pieces: OptPiece[], stock: OptStock[], o: OptOptions) {
  const maxCap = Math.max(-Infinity, ...stock.filter((s) => s.quantity === null || s.quantity > 0).map((s) => capacity(s.length, o)));
  const ok: number[] = [];
  const bad: OptPiece[] = [];
  pieces.forEach((p, i) => (p.length <= maxCap + EPS && p.length > 0 ? ok.push(i) : bad.push(p)));
  return { ok, bad };
}

/** FFD for a fixed "open new bar" policy. */
function ffd(pieces: OptPiece[], order: number[], stock: OptStock[], o: OptOptions, anyPrice: boolean, policy: 'largest' | 'cheapestFit' | OptStock) {
  const remainingQty = new Map(stock.map((s) => [s.id, s.quantity]));
  const bins: WorkBin[] = [];
  const unplaced: number[] = [];
  for (const pi of order) {
    const len = pieces[pi].length;
    let placed = false;
    for (const b of bins) {
      const add = b.items.length === 0 ? len : len + o.kerf;
      if (b.load + add <= capacity(b.stock.length, o) + EPS) {
        b.items.push(pi);
        b.load += add;
        placed = true;
        break;
      }
    }
    if (placed) continue;
    const avail = stock.filter((s) => {
      const q = remainingQty.get(s.id);
      return (q === null || (q as number) > 0) && capacity(s.length, o) + EPS >= len;
    });
    if (avail.length === 0) {
      unplaced.push(pi);
      continue;
    }
    let chosen: OptStock;
    if (typeof policy === 'object') chosen = avail.find((s) => s.id === policy.id) ?? avail.sort((a, b) => b.length - a.length)[0];
    else if (policy === 'largest') chosen = [...avail].sort((a, b) => b.length - a.length || a.price - b.price)[0];
    else chosen = [...avail].sort((a, b) => stockScore(a, anyPrice) / a.length - stockScore(b, anyPrice) / b.length || b.length - a.length)[0];
    const q = remainingQty.get(chosen.id);
    if (q !== null && q !== undefined) remainingQty.set(chosen.id, q - 1);
    bins.push({ stock: chosen, items: [pi], load: len });
  }
  return { bins, unplaced, remainingQty };
}

/** Improvement: move each bar to the cheapest stock that still holds its content. */
function downsize(bins: WorkBin[], stock: OptStock[], o: OptOptions, anyPrice: boolean, pieces: OptPiece[]) {
  const usedQty = new Map<string, number>();
  for (const b of bins) usedQty.set(b.stock.id, (usedQty.get(b.stock.id) ?? 0) + 1);
  // emptiest bars first get the chance to downsize
  const order = [...bins].sort((a, b) => a.load - b.load);
  for (const b of order) {
    const lens = b.items.map((i) => pieces[i].length);
    const candidates = stock
      .filter((s) => s.id !== b.stock.id && fits(lens, s.length, o))
      .filter((s) => s.quantity === null || (usedQty.get(s.id) ?? 0) < s.quantity)
      .filter((s) => stockScore(s, anyPrice) < stockScore(b.stock, anyPrice) - EPS)
      .sort((x, y) => stockScore(x, anyPrice) - stockScore(y, anyPrice));
    if (candidates.length) {
      usedQty.set(b.stock.id, (usedQty.get(b.stock.id) ?? 1) - 1);
      b.stock = candidates[0];
      usedQty.set(b.stock.id, (usedQty.get(b.stock.id) ?? 0) + 1);
    }
  }
}

/** Exact branch and bound (small instances). Returns null if node budget exceeded. */
function exactSearch(pieces: OptPiece[], idx: number[], stock: OptStock[], o: OptOptions, anyPrice: boolean, nodeLimit: number, upper: number): { aborted: boolean; best: WorkBin[] | null } {
  const order = [...idx].sort((a, b) => pieces[b].length - pieces[a].length);
  const lens = order.map((i) => pieces[i].length);
  const stocks = [...stock].filter((s) => s.quantity === null || s.quantity > 0).sort((a, b) => stockScore(a, anyPrice) - stockScore(b, anyPrice));
  // cheapest cost per usable mm: lower bound of remaining cost
  const bestRate = Math.min(...stocks.map((s) => stockScore(s, anyPrice) / Math.max(EPS, capacity(s.length, o) + o.kerf)));
  const suffix: number[] = new Array(lens.length + 1).fill(0);
  for (let i = lens.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + lens[i] + o.kerf;

  let best: WorkBin[] | null = null;
  let bestCost = upper + EPS; // only accept strictly better than heuristic (or equal handled by caller)
  let nodes = 0;
  let aborted = false;
  const bins: { stock: OptStock; items: number[]; load: number; cap: number }[] = [];
  const qty = new Map<string, number | null>(stocks.map((s) => [s.id, s.quantity]));

  function rec(k: number, cost: number) {
    if (aborted) return;
    if (++nodes > nodeLimit) {
      aborted = true;
      return;
    }
    // lower bound: remaining length must be paid at least at best rate minus free space in open bins
    const free = bins.reduce((a, b) => a + Math.max(0, b.cap - b.load), 0);
    const lb = cost + Math.max(0, suffix[k] - free) * bestRate;
    if (lb >= bestCost - EPS) return;
    if (k === lens.length) {
      bestCost = cost;
      best = bins.map((b) => ({ stock: b.stock, items: b.items.map((j) => order[j]), load: b.load }));
      return;
    }
    const len = lens[k];
    const seenLoads = new Set<string>();
    // try existing bins (skip bins with identical state = symmetry)
    for (const b of bins) {
      const add = b.items.length === 0 ? len : len + o.kerf;
      if (b.load + add > b.cap + EPS) continue;
      const key = `${b.stock.id}:${b.load.toFixed(3)}`;
      if (seenLoads.has(key)) continue;
      seenLoads.add(key);
      b.items.push(k);
      b.load += add;
      rec(k + 1, cost);
      b.load -= add;
      b.items.pop();
      if (aborted) return;
    }
    for (const s of stocks) {
      const q = qty.get(s.id);
      if (q !== null && (q as number) <= 0) continue;
      const cap = capacity(s.length, o);
      if (len > cap + EPS) continue;
      if (q !== null) qty.set(s.id, (q as number) - 1);
      bins.push({ stock: s, items: [k], load: len, cap });
      rec(k + 1, cost + stockScore(s, anyPrice));
      bins.pop();
      if (q !== null && q !== undefined) qty.set(s.id, q);
      if (aborted) return;
    }
  }
  rec(0, 0);
  return { aborted, best };
}

export function optimize(pieces: OptPiece[], stock: OptStock[], o: OptOptions): OptResult {
  const exactLimit = o.exactLimit ?? 14;
  const nodeLimit = o.nodeLimit ?? 400_000;
  const usable = stock.filter((s) => s.length > 0);
  if (usable.length === 0 || pieces.length === 0) return summarize([], [...pieces], true);
  const anyPrice = usable.some((s) => s.price > 0) && usable.every((s) => s.price > 0);
  const { ok, bad } = splitUnfittable(pieces, usable, o);
  const order = [...ok].sort((a, b) => pieces[b].length - pieces[a].length);

  // heuristic candidates
  const policies: ('largest' | 'cheapestFit' | OptStock)[] = ['largest', 'cheapestFit', ...usable];
  let bestBins: WorkBin[] | null = null;
  let bestUnplaced: number[] = [];
  let bestKey = [Infinity, Infinity, Infinity, Infinity];
  for (const pol of policies) {
    const r = ffd(pieces, order, usable, o, anyPrice, pol);
    downsize(r.bins, usable, o, anyPrice, pieces);
    const key = [r.unplaced.length, binCost(r.bins, anyPrice), r.bins.length, -maxOffcut(r.bins, o)];
    if (lexLess(key, bestKey)) {
      bestKey = key;
      bestBins = r.bins;
      bestUnplaced = r.unplaced;
    }
  }
  let exact = false;
  if (bestBins && bestUnplaced.length === 0 && ok.length <= exactLimit) {
    const ex = exactSearch(pieces, ok, usable, o, anyPrice, nodeLimit, binCost(bestBins, anyPrice));
    if (!ex.aborted) {
      exact = true; // search completed: heuristic is proven optimal or replaced
      const found = ex.best as WorkBin[] | null;
      if (found && binCost(found, anyPrice) < binCost(bestBins, anyPrice) - EPS) bestBins = found;
    }
  }
  const unplaced = [...bad, ...bestUnplaced.map((i) => pieces[i])];
  const bars = makeBars(bestBins ?? [], pieces, o).sort((a, b) => b.stockLength - a.stockLength || a.offcut - b.offcut);
  return summarize(bars, unplaced, exact);
}

function maxOffcut(bins: WorkBin[], o: OptOptions) {
  return Math.max(0, ...bins.map((b) => capacity(b.stock.length, o) - b.load));
}

function lexLess(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i] - EPS) return true;
    if (a[i] > b[i] + EPS) return false;
  }
  return false;
}

/** Expand parts × quantity into individual pieces. */
export function expandPieces(parts: { id: string; name: string; cut: number; quantity: number }[]): OptPiece[] {
  const out: OptPiece[] = [];
  for (const p of parts) for (let i = 0; i < p.quantity; i++) out.push({ id: p.id, label: p.name, length: p.cut });
  return out;
}
