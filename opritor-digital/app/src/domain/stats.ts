import type { Blade } from './types';

export interface CutRecord {
  id: string;
  ts: number;
  projectId?: string;
  partName: string;
  length: number; // mm
  position: number;
  bladeId?: string;
  /** seconds spent from arrival to completion (blade engaged estimate) */
  seconds: number;
}

export interface StatsSummary {
  cuts: number;
  metres: number;
  runtimeHours: number;
  byDay: { day: string; cuts: number; metres: number }[];
  topLengths: { length: number; count: number }[];
}

export function summarizeStats(records: CutRecord[], days = 14, now = Date.now()): StatsSummary {
  const cuts = records.length;
  const metres = records.reduce((a, r) => a + r.length, 0) / 1000;
  const runtimeHours = records.reduce((a, r) => a + r.seconds, 0) / 3600;
  const byDayMap = new Map<string, { cuts: number; metres: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now - i * 86400000).toISOString().slice(0, 10);
    byDayMap.set(d, { cuts: 0, metres: 0 });
  }
  for (const r of records) {
    const d = new Date(r.ts).toISOString().slice(0, 10);
    const e = byDayMap.get(d);
    if (e) {
      e.cuts++;
      e.metres += r.length / 1000;
    }
  }
  const lenCount = new Map<number, number>();
  for (const r of records) lenCount.set(r.length, (lenCount.get(r.length) ?? 0) + 1);
  const topLengths = [...lenCount.entries()]
    .map(([length, count]) => ({ length, count }))
    .sort((a, b) => b.count - a.count || b.length - a.length)
    .slice(0, 5);
  return { cuts, metres, runtimeHours, byDay: [...byDayMap.entries()].map(([day, v]) => ({ day, ...v })), topLengths };
}

export function bladeHours(b: Blade): number {
  return b.usageSeconds / 3600;
}

/** 0..1+ fraction of the sharpening interval used */
export function sharpenProgress(b: Blade): number {
  return b.sharpenEveryHours > 0 ? bladeHours(b) / b.sharpenEveryHours : 0;
}

export function needsSharpening(b: Blade): boolean {
  return sharpenProgress(b) >= 1;
}

/** Estimated blade engagement time for one cut (s) given piece width and feed (mm/s). */
export function estimateCutSeconds(widthMm: number | undefined, feed = 50): number {
  return Math.max(2, (widthMm ?? 300) / feed);
}
