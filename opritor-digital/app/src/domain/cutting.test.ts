import { describe, it, expect } from 'vitest';
import { cutLength, partCutLength, partStopPosition, planSequential, stopPosition, travelDistance } from './cutting';
import type { Part } from './types';

const part = (o: Partial<Part> = {}): Part => ({ id: 'p', name: 'Raft', length: 742.5, quantity: 4, bandA: 0, bandB: 0, priority: 3, done: 0, ...o });

describe('cut length', () => {
  it('cut mode keeps entered length', () => {
    expect(cutLength({ length: 600, bandA: 2, bandB: 2, dimensionMode: 'cut' })).toBe(600);
  });
  it('final mode subtracts edge banding from both ends', () => {
    expect(cutLength({ length: 600, bandA: 2, bandB: 0.4, dimensionMode: 'final' })).toBe(597.6);
    expect(cutLength({ length: 600, bandA: 1, bandB: 1, dimensionMode: 'final', allowance: 0 })).toBe(598);
  });
  it('adds machining allowance', () => {
    expect(cutLength({ length: 600, dimensionMode: 'cut', allowance: 1.5 })).toBe(601.5);
    expect(cutLength({ length: 600, bandA: 2, bandB: 2, dimensionMode: 'final', allowance: 1 })).toBe(597);
  });
});

describe('stop position', () => {
  const s = { kerf: 3.2, dimensionMode: 'final' as const, allowance: 0, calibrationOffset: 0, flipOffset: 0 };
  it('position equals piece length — kerf never subtracted from piece', () => {
    expect(partStopPosition(part(), s)).toBe(742.5);
    expect(partStopPosition(part(), { ...s, kerf: 5 })).toBe(742.5);
  });
  it('applies calibration offset', () => {
    expect(stopPosition(500, { calibrationOffset: 0.3, flipOffset: 0 })).toBe(500.3);
    expect(stopPosition(500, { calibrationOffset: -0.25, flipOffset: 0 })).toBe(499.75);
  });
  it('applies flip-stop offset only when flip is used', () => {
    expect(stopPosition(500, { calibrationOffset: 0, flipOffset: 50 }, true)).toBe(450);
    expect(stopPosition(500, { calibrationOffset: 0, flipOffset: 50 }, false)).toBe(500);
    expect(partStopPosition(part({ flip: true }), { ...s, flipOffset: 20 })).toBe(722.5);
  });
  it('combines banding, allowance and calibration', () => {
    const p = part({ length: 800, bandA: 2, bandB: 2 });
    expect(partCutLength(p, { dimensionMode: 'final', allowance: 0.5 })).toBe(796.5);
    expect(partStopPosition(p, { ...s, allowance: 0.5, calibrationOffset: 0.1 })).toBe(796.6);
  });
});

describe('sequential cutting from one board', () => {
  it('each cut consumes length + kerf, trim first', () => {
    const p = planSequential(2440, [600, 600, 600], 3, 10);
    expect(p.cuts.map((c) => c.position)).toEqual([600, 600, 600]);
    // trim 10 + kerf 3, then 3 x (600+3)
    expect(p.consumed).toBe(13 + 3 * 603);
    expect(p.remaining).toBe(2440 - 13 - 1809);
    expect(p.fits).toBe(true);
    expect(p.cuts[0].boardOffset).toBe(613);
    expect(p.cuts[1].boardOffset).toBe(1216);
  });
  it('detects when the board runs out', () => {
    const p = planSequential(1000, [400, 400, 400], 3, 0);
    expect(p.fits).toBe(false);
    expect(p.fitCount).toBe(2);
  });
  it('last piece equal to remainder needs no kerf', () => {
    const p = planSequential(1206, [600, 603], 3, 0);
    // 600+3 = 603 used, remaining 603 = last piece exactly
    expect(p.cuts[1].lastWithoutKerf).toBe(true);
    expect(p.fits).toBe(true);
    expect(p.remaining).toBe(0);
  });
  it('uses calibration in positions', () => {
    const p = planSequential(1000, [300], 3, 0, { calibrationOffset: 0.2, flipOffset: 0 });
    expect(p.cuts[0].position).toBe(300.2);
  });
});

describe('travel', () => {
  it('sums absolute moves', () => {
    expect(travelDistance([100, 50, 300], 0)).toBe(100 + 50 + 250);
    expect(travelDistance([], 10)).toBe(0);
  });
});
