import type { CutSettings, Part, SortStrategy } from './types';
import { partCutLength, partStopPosition, travelDistance } from './cutting';

export interface CutStep {
  partId: string;
  name: string;
  /** finished length entered by the user */
  length: number;
  /** length the saw produces */
  cut: number;
  /** commanded stop position */
  position: number;
  quantity: number;
  done: number;
  priority: number;
  flip: boolean;
}

export function buildSteps(parts: Part[], s: CutSettings): CutStep[] {
  return parts
    .filter((p) => p.quantity > 0)
    .map((p) => ({
      partId: p.id,
      name: p.name,
      length: p.length,
      cut: partCutLength(p, s),
      position: partStopPosition(p, s),
      quantity: p.quantity,
      done: Math.min(p.done, p.quantity),
      priority: p.priority,
      flip: !!p.flip,
    }));
}

const byPos = (dir: 1 | -1) => (a: CutStep, b: CutStep) => dir * (a.position - b.position) || a.name.localeCompare(b.name);

/**
 * Order the cut sequence.
 * Equal positions always end up adjacent so the stop only moves once per length.
 * - longToShort (default for most operators: long parts first, offcuts reused for short ones)
 * - shortToLong
 * - minTravel: optimal on a line — sweep towards the nearer extreme first, then to the other.
 * - priority: by priority, long to short within the same priority
 * - asEntered: original order but equal lengths grouped at first occurrence
 */
export function sortSteps(steps: CutStep[], strategy: SortStrategy, from = 0): CutStep[] {
  const s = [...steps];
  switch (strategy) {
    case 'longToShort':
      return s.sort(byPos(-1));
    case 'shortToLong':
      return s.sort(byPos(1));
    case 'priority':
      return s.sort((a, b) => a.priority - b.priority || byPos(-1)(a, b));
    case 'asEntered': {
      const order: number[] = [];
      const firstIdx = new Map<number, number>();
      s.forEach((st, i) => {
        const k = Math.round(st.position * 1000);
        if (!firstIdx.has(k)) firstIdx.set(k, i);
        order[i] = firstIdx.get(k)!;
      });
      return s.map((st, i) => ({ st, o: order[i], i })).sort((a, b) => a.o - b.o || a.i - b.i).map((x) => x.st);
    }
    case 'minTravel': {
      const asc = [...s].sort(byPos(1));
      const below = asc.filter((x) => x.position < from).reverse(); // nearest first, descending
      const above = asc.filter((x) => x.position >= from); // nearest first, ascending
      const downFirst = [...below, ...above];
      const upFirst = [...above, ...below];
      const cost = (arr: CutStep[]) => travelDistance(arr.map((x) => x.position), from);
      return cost(downFirst) <= cost(upFirst) ? downFirst : upFirst;
    }
  }
}

export function sequenceTravel(steps: CutStep[], from = 0): number {
  return travelDistance(steps.map((s) => s.position), from);
}

export function totals(steps: CutStep[]) {
  let pieces = 0;
  let done = 0;
  let length = 0;
  for (const s of steps) {
    pieces += s.quantity;
    done += s.done;
    length += s.cut * s.quantity;
  }
  return { pieces, done, remaining: pieces - done, totalLength: length };
}
