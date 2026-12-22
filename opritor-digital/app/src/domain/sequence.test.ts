import { describe, it, expect } from 'vitest';
import { buildSteps, sequenceTravel, sortSteps, totals, type CutStep } from './sequence';
import type { Part } from './types';

const settings = { kerf: 3, dimensionMode: 'cut' as const, allowance: 0, calibrationOffset: 0, flipOffset: 0 };
const mk = (name: string, length: number, quantity = 1, priority = 3): Part => ({ id: name, name, length, quantity, bandA: 0, bandB: 0, priority, done: 0 });
const parts = [mk('A', 500), mk('B', 1200), mk('C', 300), mk('D', 1200, 2, 1), mk('E', 500, 1, 2), mk('F', 800)];
const steps = buildSteps(parts, settings);

function permutations<T>(a: T[]): T[][] {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
}
const adjacentEqual = (s: CutStep[]) => {
  const seen = new Set<number>();
  let prev: number | null = null;
  for (const x of s) {
    if (x.position !== prev) {
      if (seen.has(x.position)) return false;
      seen.add(x.position);
    }
    prev = x.position;
  }
  return true;
};

describe('sequence sorting', () => {
  it('long to short', () => {
    expect(sortSteps(steps, 'longToShort').map((s) => s.position)).toEqual([1200, 1200, 800, 500, 500, 300]);
  });
  it('short to long', () => {
    expect(sortSteps(steps, 'shortToLong').map((s) => s.position)).toEqual([300, 500, 500, 800, 1200, 1200]);
  });
  it('priority then long to short', () => {
    expect(sortSteps(steps, 'priority').map((s) => s.name)).toEqual(['D', 'E', 'B', 'F', 'A', 'C']);
  });
  it('as entered groups equal lengths at first occurrence', () => {
    expect(sortSteps(steps, 'asEntered').map((s) => s.name)).toEqual(['A', 'E', 'B', 'D', 'C', 'F']);
  });
  it('all strategies keep equal lengths adjacent', () => {
    for (const st of ['longToShort', 'shortToLong', 'asEntered', 'minTravel'] as const) expect(adjacentEqual(sortSteps(steps, st, 700))).toBe(true);
  });
  it('minTravel is optimal (brute force) for several start positions', () => {
    const small = steps.slice(0, 6);
    for (const from of [0, 400, 700, 1000, 2000]) {
      const best = Math.min(...permutations(small).map((p) => sequenceTravel(p, from)));
      expect(sequenceTravel(sortSteps(small, 'minTravel', from), from)).toBeCloseTo(best);
    }
  });
  it('does not mutate input and keeps all steps', () => {
    const copy = JSON.stringify(steps);
    const r = sortSteps(steps, 'minTravel', 600);
    expect(JSON.stringify(steps)).toBe(copy);
    expect(r).toHaveLength(steps.length);
  });
  it('totals', () => {
    const t = totals(steps);
    expect(t.pieces).toBe(7);
    expect(t.totalLength).toBe(500 + 1200 + 300 + 2400 + 500 + 800);
  });
  it('skips zero-quantity parts and clamps done', () => {
    const s = buildSteps([mk('Z', 100, 0), { ...mk('Y', 100, 2), done: 5 }], settings);
    expect(s).toHaveLength(1);
    expect(s[0].done).toBe(2);
  });
});
