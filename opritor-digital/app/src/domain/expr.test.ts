import { describe, it, expect } from 'vitest';
import { evaluate, tryEvaluate, ExprError } from './expr';

describe('expression parser', () => {
  it('evaluates basic arithmetic in mm', () => {
    expect(evaluate('600-2*18')).toBe(564);
    expect(evaluate('600 - 2 × 18')).toBe(564);
    expect(evaluate('(800+18)/2')).toBe(409);
    expect(evaluate('1/2')).toBe(0.5);
    expect(evaluate('742,5')).toBe(742.5);
    expect(evaluate('10*3+2')).toBe(32);
    expect(evaluate('-5+10')).toBe(5);
    expect(evaluate('2*(3+4)')).toBe(14);
    expect(evaluate('100÷4')).toBe(25);
  });
  it('supports unit suffixes', () => {
    expect(evaluate('1in')).toBeCloseTo(25.4);
    expect(evaluate('2"')).toBeCloseTo(50.8);
    expect(evaluate('1ft')).toBeCloseTo(304.8);
    expect(evaluate('60cm')).toBe(600);
    expect(evaluate('1,2m')).toBe(1200);
    expect(evaluate('1m - 18mm')).toBe(982);
    expect(evaluate('600mm - 1in')).toBeCloseTo(574.6);
  });
  it('supports mixed fractions in inch mode', () => {
    expect(evaluate('3 1/2', 'in')).toBeCloseTo(88.9);
    expect(evaluate('29 3/16', 'in')).toBeCloseTo(29.1875 * 25.4);
    expect(evaluate('1/2', 'in')).toBeCloseTo(12.7);
    expect(evaluate('-3 1/2', 'in')).toBeCloseTo(-88.9);
    expect(evaluate('3 1/2"')).toBeCloseTo(88.9);
    expect(evaluate('10 - 1/4', 'in')).toBeCloseTo(9.75 * 25.4);
  });
  it('scalars keep unit in multiplication', () => {
    expect(evaluate('2*18', 'in')).toBeCloseTo(36 * 25.4);
    expect(evaluate('10in/2')).toBeCloseTo(127);
  });
  it('rejects invalid input', () => {
    expect(() => evaluate('')).toThrow(ExprError);
    expect(() => evaluate('2+')).toThrow(ExprError);
    expect(() => evaluate('(2+3')).toThrow(ExprError);
    expect(() => evaluate('5/0')).toThrow(ExprError);
    expect(() => evaluate('1.2.3')).toThrow(ExprError);
    expect(() => evaluate('abc')).toThrow(ExprError);
    expect(tryEvaluate('2**')).toBeNull();
    expect(tryEvaluate('12')).toBe(12);
  });
});
