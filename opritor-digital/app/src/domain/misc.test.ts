import { describe, it, expect } from 'vitest';
import { makeKey, validateKey } from './license';
import { estimateCutSeconds, needsSharpening, sharpenProgress, summarizeStats } from './stats';

describe('license', () => {
  it('validates generated keys and rejects tampered ones', () => {
    const k = makeKey('AB23CD45');
    expect(validateKey(k)).toBe(true);
    expect(validateKey(k.toLowerCase())).toBe(true);
    expect(validateKey(k.slice(0, -1) + (k.endsWith('2') ? '3' : '2'))).toBe(false);
    expect(validateKey('nonsense')).toBe(false);
  });
});

describe('stats', () => {
  it('summarizes records', () => {
    const now = Date.parse('2026-12-22T12:00:00Z');
    const recs = [
      { id: '1', ts: now, partName: 'A', length: 500, position: 500, seconds: 6 },
      { id: '2', ts: now - 86400000, partName: 'A', length: 500, position: 500, seconds: 6 },
      { id: '3', ts: now, partName: 'B', length: 1000, position: 1000, seconds: 6 },
    ];
    const s = summarizeStats(recs, 7, now);
    expect(s.cuts).toBe(3);
    expect(s.metres).toBe(2);
    expect(s.runtimeHours).toBeCloseTo(18 / 3600);
    expect(s.byDay).toHaveLength(7);
    expect(s.byDay[6]).toMatchObject({ day: '2026-12-22', cuts: 2 });
    expect(s.topLengths[0]).toEqual({ length: 500, count: 2 });
  });
  it('blade sharpening', () => {
    const b = { id: 'b', name: 'x', diameter: 250, kerf: 3, teeth: 60, calibrationOffset: 0, usageSeconds: 3600 * 20, sharpenEveryHours: 40 };
    expect(sharpenProgress(b)).toBe(0.5);
    expect(needsSharpening(b)).toBe(false);
    expect(needsSharpening({ ...b, usageSeconds: 3600 * 40 })).toBe(true);
    expect(estimateCutSeconds(500, 50)).toBe(10);
    expect(estimateCutSeconds(10, 50)).toBe(2);
  });
});
