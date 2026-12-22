import { describe, it, expect } from 'vitest';
import { detectSeparator, exportParts, importParts, parseCsv } from './csv';
import type { Part } from './types';

describe('csv', () => {
  it('detects separators', () => {
    expect(detectSeparator('a;b;c\n1;2;3')).toBe(';');
    expect(detectSeparator('a,b,c')).toBe(',');
    expect(detectSeparator('a\tb')).toBe('\t');
    expect(detectSeparator('"a;b",c,d')).toBe(',');
  });
  it('parses quotes, CRLF and BOM', () => {
    expect(parseCsv('\uFEFFa;"b;""x""";c\r\n1;2;3\r\n')).toEqual([['a', 'b;"x"', 'c'], ['1', '2', '3']]);
  });
  it('imports Excel RO export with decimal comma', () => {
    const txt = 'Nume;Lungime;Lățime;Cantitate;Cant A;Cant B\nRaft;742,5;300;4;2;0,4\nUșă;1.234,5;400;2;;\n';
    const r = importParts(txt);
    expect(r.errors).toEqual([]);
    expect(r.parts).toHaveLength(2);
    expect(r.parts[0]).toMatchObject({ name: 'Raft', length: 742.5, width: 300, quantity: 4, bandA: 2, bandB: 0.4 });
    expect(r.parts[1].length).toBe(1234.5);
  });
  it('imports comma-separated english file', () => {
    const r = importParts('name,length,qty,edge\nShelf,742.5,3,1\n');
    expect(r.parts[0]).toMatchObject({ name: 'Shelf', length: 742.5, quantity: 3, bandA: 1, bandB: 1 });
  });
  it('imports headerless rows and reports bad lines', () => {
    const r = importParts('A;500;200;2\nB;x;1;1\n');
    expect(r.parts).toHaveLength(1);
    expect(r.errors).toHaveLength(1);
  });
  it('round-trips export -> import', () => {
    const parts: Part[] = [{ id: '1', name: 'Raft; lung', length: 742.5, width: 300, quantity: 4, bandA: 2, bandB: 0.4, priority: 2, done: 0, material: 'PAL' }];
    for (const lang of ['ro', 'en'] as const) {
      const r = importParts(exportParts(parts, lang));
      expect(r.parts[0]).toMatchObject({ name: 'Raft; lung', length: 742.5, width: 300, quantity: 4, bandA: 2, bandB: 0.4, priority: 2, material: 'PAL' });
    }
  });
});
