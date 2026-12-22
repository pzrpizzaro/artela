/**
 * Cutting physics.
 *
 * Convention (see PROTOCOL.md): the stop position is the distance from the
 * blade's NEAR tooth face (the face towards the stop) to the stop face. The
 * piece trapped between stop and blade is therefore exactly `position` long;
 * the kerf is taken from the waste side of the board, never from the piece.
 */
import type { CutSettings, DimensionMode, Part } from './types';
import { round } from './units';

export interface CutLengthInput {
  length: number;
  bandA?: number;
  bandB?: number;
  dimensionMode: DimensionMode;
  allowance?: number;
}

/**
 * Length the saw must produce for a part.
 *  - "final" mode: the entered length is the finished size incl. edge banding,
 *    so banding on both ends is subtracted.
 *  - "cut" mode: the entered length is already the raw cut size.
 * Machining allowance (for later jointing/trimming) is always added.
 */
export function cutLength(i: CutLengthInput): number {
  const band = i.dimensionMode === 'final' ? (i.bandA ?? 0) + (i.bandB ?? 0) : 0;
  return round(i.length - band + (i.allowance ?? 0), 3);
}

/**
 * Commanded stop position for a desired cut length.
 * calibrationOffset: per-blade correction measured with a test cut
 *   (positive if pieces came out short).
 * flipOffset: when the flip stop is used, its face sits `flipOffset` mm
 *   further from the blade than the main face, so the carriage goes that much closer.
 */
export function stopPosition(cut: number, s: Pick<CutSettings, 'calibrationOffset' | 'flipOffset'>, useFlip = false): number {
  return round(cut + s.calibrationOffset - (useFlip ? s.flipOffset : 0), 3);
}

export function partCutLength(p: Part, s: Pick<CutSettings, 'dimensionMode' | 'allowance'>): number {
  return cutLength({ length: p.length, bandA: p.bandA, bandB: p.bandB, dimensionMode: s.dimensionMode, allowance: s.allowance });
}

export function partStopPosition(p: Part, s: CutSettings): number {
  return stopPosition(partCutLength(p, s), s, !!p.flip);
}

export interface SequentialCut {
  index: number;
  length: number;
  position: number;
  /** offset of this piece's far end from the board start (mark position) */
  boardOffset: number;
  /** board left after this cut */
  remaining: number;
  /** true if this piece is the exact remainder and needs no kerf */
  lastWithoutKerf: boolean;
}

export interface SequentialPlan {
  cuts: SequentialCut[];
  consumed: number;
  remaining: number;
  fits: boolean;
  /** how many pieces fit before the board runs out */
  fitCount: number;
}

/**
 * Plan cutting several pieces one after another from a single board.
 * First the board end is trimmed (trim + kerf), then each piece consumes
 * its length plus one kerf. If the last piece equals the remainder
 * (within tolerance) no kerf is needed.
 */
export function planSequential(
  boardLength: number,
  lengths: number[],
  kerf: number,
  trim: number,
  s: Pick<CutSettings, 'calibrationOffset' | 'flipOffset'> = { calibrationOffset: 0, flipOffset: 0 },
  tolerance = 0.5,
): SequentialPlan {
  let used = trim > 0 ? trim + kerf : 0;
  const cuts: SequentialCut[] = [];
  let fitCount = 0;
  let fits = true;
  lengths.forEach((len, i) => {
    const remainingBefore = boardLength - used;
    let lastWithoutKerf = false;
    let need = len + kerf;
    if (Math.abs(remainingBefore - len) <= tolerance) {
      need = remainingBefore;
      lastWithoutKerf = true;
    }
    if (need > remainingBefore + 1e-9) fits = false;
    else fitCount++;
    used += need;
    cuts.push({
      index: i,
      length: len,
      position: stopPosition(len, s),
      boardOffset: round(used - (lastWithoutKerf ? 0 : kerf), 3),
      remaining: round(boardLength - used, 3),
      lastWithoutKerf,
    });
  });
  return { cuts, consumed: round(used, 3), remaining: round(boardLength - used, 3), fits, fitCount };
}

/** Total stop travel distance of a sequence of positions starting at `from`. */
export function travelDistance(positions: number[], from = 0): number {
  let d = 0;
  let cur = from;
  for (const p of positions) {
    d += Math.abs(p - cur);
    cur = p;
  }
  return round(d, 3);
}
