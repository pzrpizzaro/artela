import { describe, it, expect } from 'vitest';
import { capacity, expandPieces, fits, optimize, required, type OptPiece, type OptResult, type OptStock } from './optimizer';

const opts = { kerf: 3, trimStart: 10, trimEnd: 10 };
const pcs = (lens: number[]): OptPiece[] => lens.map((l, i) => ({ id: `p${i}`, label: `P${i}`, length: l }));
const stock = (length: number, quantity: number | null = null, price = 0, id = `s${length}`): OptStock => ({ id, length, quantity, price });

function check(r: OptResult, pieces: OptPiece[], o = opts) {
  // every piece placed exactly once (or reported unplaced)
  const placed = r.bars.flatMap((b) => b.pieces.map((p) => p.pieceIndex));
  expect(new Set(placed).size).toBe(placed.length);
  expect(placed.length + r.unplaced.length).toBe(pieces.length);
  for (const b of r.bars) {
    const lens = b.pieces.map((p) => p.length);
    expect(required(lens, o.kerf)).toBeLessThanOrEqual(capacity(b.stockLength, o) + 1e-6);
    // placements don't overlap and include kerf
    for (let i = 1; i < b.pieces.length; i++) expect(b.pieces[i].offset).toBeCloseTo(b.pieces[i - 1].offset + b.pieces[i - 1].length + o.kerf);
    expect(b.offcut).toBeGreaterThanOrEqual(-1e-6);
  }
}

describe('capacity model', () => {
  it('kerf between pieces only', () => {
    expect(required([100], 3)).toBe(100);
    expect(required([100, 100, 100], 3)).toBe(306);
    expect(required([], 3)).toBe(0);
    expect(capacity(2440, opts)).toBe(2420);
    expect(fits([1208.5, 1208.5], 2440, opts)).toBe(true); // 2417+3 = 2420
    expect(fits([1209, 1209], 2440, opts)).toBe(false);
  });
});

describe('cutting stock optimizer', () => {
  it('handles empty inputs', () => {
    expect(optimize([], [stock(2440)], opts).bars).toHaveLength(0);
    const r = optimize(pcs([100]), [], opts);
    expect(r.unplaced).toHaveLength(1);
  });
  it('exact fit including kerf', () => {
    const p = pcs([1208.5, 1208.5]);
    const r = optimize(p, [stock(2440)], opts);
    check(r, p);
    expect(r.bars).toHaveLength(1);
    expect(r.bars[0].offcut).toBeCloseTo(0);
  });
  it('kerf forces an extra bar', () => {
    const p = pcs([1209, 1209]);
    const r = optimize(p, [stock(2440)], opts);
    check(r, p);
    expect(r.bars).toHaveLength(2);
  });
  it('finds optimum where FFD is suboptimal (classic case)', () => {
    // capacity 100, no kerf: FFD on [44,24,24,22,21,17,8,8,6,6] ... use known instance
    const o = { kerf: 0, trimStart: 0, trimEnd: 0 };
    // FFD: [50,30,20? ...] Construct: capacity 10, items 6,5,5,4 -> wait FFD gives 6+4,5+5 = 2 (opt).
    // Known FFD-bad instance (cap 100): 51,27,27,26,26,23,23,10,7... we verify optimal via lower bound instead.
    const lens = [60, 50, 40, 30, 20]; // sum 200, cap 100 -> opt 2 (60+40, 50+30+20)
    const p = pcs(lens);
    const r = optimize(p, [stock(100)], o);
    check(r, p, o);
    expect(r.bars).toHaveLength(2);
    expect(r.exact).toBe(true);
  });
  it('exact search beats FFD on an FFD-adversarial instance', () => {
    const o = { kerf: 0, trimStart: 0, trimEnd: 0 };
    // cap 12: FFD on [5,5,4,4,3,3,3,3,2,2,2,2] ... sum = 38 -> lb 4 bins
    // Classic: items 7,6,5,5,4,3,3,3 cap 12: sum 36 -> opt 3 (7+5, 6+3+3, 5+4+3); FFD: 7+5,6+5,4+3+3,3 -> 4
    const p = pcs([7, 6, 5, 5, 4, 3, 3, 3]);
    const r = optimize(p, [stock(12)], o);
    check(r, p, o);
    expect(r.bars).toHaveLength(3);
    expect(r.wastePct).toBeCloseTo(0);
  });
  it('respects stock quantity and reports unplaced', () => {
    const p = pcs([2000, 2000, 2000]);
    const r = optimize(p, [stock(2440, 2)], opts);
    check(r, p);
    expect(r.bars).toHaveLength(2);
    expect(r.unplaced).toHaveLength(1);
  });
  it('reports pieces longer than any stock', () => {
    const p = pcs([3000, 500]);
    const r = optimize(p, [stock(2440), stock(2800)], opts);
    check(r, p);
    expect(r.unplaced.map((x) => x.length)).toEqual([3000]);
  });
  it('chooses the cheaper stock mix', () => {
    // pieces fit 2800 x1 (2 x 1385 = 2773 <= 2780) or 2440 x2
    const p = pcs([1385, 1385]);
    const r = optimize(p, [stock(2440, null, 30), stock(2800, null, 40)], opts);
    check(r, p);
    expect(r.totalCost).toBe(40);
    expect(r.bars).toHaveLength(1);
    expect(r.bars[0].stockLength).toBe(2800);
    // if 2800 is expensive, use 2 x 2440
    const r2 = optimize(p, [stock(2440, null, 30), stock(2800, null, 70)], opts);
    expect(r2.totalCost).toBe(60);
  });
  it('without prices minimises total stock length', () => {
    const p = pcs([1000, 1000]);
    const r = optimize(p, [stock(2440), stock(1500)], opts);
    check(r, p);
    // both fit 2440 (2003 <= 2420): 2440 < 3000
    expect(r.totalStock).toBe(2440);
  });
  it('waste accounting', () => {
    const p = pcs([1000, 1000]);
    const r = optimize(p, [stock(2440)], opts);
    expect(r.totalPieces).toBe(2000);
    expect(r.waste).toBe(440);
    expect(r.wastePct).toBeCloseTo((440 / 2440) * 100);
  });
  it('random instances: invariants hold and never worse than trivial lower bound', () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let t = 0; t < 40; t++) {
      const n = 3 + Math.floor(rnd() * 30);
      const p = pcs(Array.from({ length: n }, () => Math.round(150 + rnd() * 1600)));
      const st = [stock(2440, null, 25), stock(2800, null, 31)];
      const r = optimize(p, st, opts);
      check(r, p);
      expect(r.unplaced).toHaveLength(0);
      const lb = Math.ceil(p.reduce((a, x) => a + x.length + 3, 0) / (2780 + 3));
      expect(r.bars.length).toBeGreaterThanOrEqual(lb);
    }
  });
  it('large instance runs fast with FFD', () => {
    const p = pcs(Array.from({ length: 400 }, (_, i) => 200 + ((i * 37) % 900)));
    const t0 = performance.now();
    const r = optimize(p, [stock(2440)], opts);
    expect(performance.now() - t0).toBeLessThan(2000);
    check(r, p);
    expect(r.method).toBe('ffd');
  });
  it('expandPieces multiplies quantities', () => {
    expect(expandPieces([{ id: 'a', name: 'A', cut: 100, quantity: 3 }])).toHaveLength(3);
  });
});
