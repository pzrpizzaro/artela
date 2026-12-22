import { describe, it, expect } from 'vitest';
import { formatFraction, formatLength, formatNumber, inToMm, mmToIn, parseLocaleNumber, round } from './units';

describe('units', () => {
  it('converts mm <-> inch', () => {
    expect(inToMm(1)).toBe(25.4);
    expect(mmToIn(254)).toBeCloseTo(10);
    expect(mmToIn(inToMm(3.375))).toBeCloseTo(3.375);
  });
  it('rounds without binary noise', () => {
    expect(round(0.1 + 0.2, 2)).toBe(0.3);
    expect(round(742.45, 1)).toBe(742.5);
    expect(round(-1.005, 2)).toBe(-1.01);
  });
  it('formats numbers with RO decimal comma', () => {
    expect(formatNumber(742.5, 1, 'ro')).toBe('742,5');
    expect(formatNumber(742.5, 1, 'en')).toBe('742.5');
    expect(formatNumber(600, 1, 'ro')).toBe('600');
    expect(formatNumber(600, 1, 'ro', false)).toBe('600,0');
    expect(formatNumber(-0.01, 1)).toBe('0');
    expect(formatNumber(NaN)).toBe('—');
  });
  it('formats fractions', () => {
    expect(formatFraction(29.1875, 16)).toBe('29 3/16');
    expect(formatFraction(0.5, 16)).toBe('1/2');
    expect(formatFraction(2, 16)).toBe('2');
    expect(formatFraction(1.999, 16)).toBe('2');
    expect(formatFraction(-1.25, 16)).toBe('-1 1/4');
  });
  it('formats lengths in both systems', () => {
    expect(formatLength(742.5, { units: 'mm', suffix: true })).toBe('742,5 mm');
    expect(formatLength(25.4 * 3.5, { units: 'in', suffix: true })).toBe('3 1/2″');
    expect(formatLength(25.4 * 3.5, { units: 'in', fractions: false, lang: 'en' })).toBe('3.5');
  });
  it('parses locale numbers', () => {
    expect(parseLocaleNumber('742,5')).toBe(742.5);
    expect(parseLocaleNumber('742.5')).toBe(742.5);
    expect(parseLocaleNumber('1.234,5')).toBe(1234.5);
    expect(parseLocaleNumber('1,234.5')).toBe(1234.5);
    expect(parseLocaleNumber(' 12 ')).toBe(12);
    expect(parseLocaleNumber('')).toBeNaN();
    expect(parseLocaleNumber('abc')).toBeNaN();
  });
});
