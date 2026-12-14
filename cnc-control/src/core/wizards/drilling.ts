import {
  BaseParams,
  GcodeWriter,
  Pt,
  checkFinite,
  checkInt,
  checkNonNegative,
  checkPositive,
  fail,
  fmt,
  validateBase,
  writeFooter,
  writeHeader,
} from "./common";

export interface DrillParams extends BaseParams {
  pattern: "grid" | "boltCircle";
  /* grid */
  /** First hole (lower-left) of the grid. */
  originX?: number;
  originY?: number;
  cols?: number;
  rows?: number;
  spacingX?: number;
  spacingY?: number;
  /* bolt circle */
  centerX?: number;
  centerY?: number;
  /** Bolt circle radius. */
  radius?: number;
  /** Number of holes on the circle. */
  count?: number;
  /** Angle of the first hole in degrees (0 = +X), holes go counter-clockwise. Default 0. */
  startAngle?: number;
  /* drilling */
  /** Hole depth below stock top (> 0). */
  depth: number;
  /** Drilling feed, mm/min. */
  drillFeed: number;
  /** Peck increment (0 / undefined = drill in one go). */
  peckDepth?: number;
  /** "full" retracts to the R plane after each peck, "chipbreak" lifts slightly. Default "full". */
  peckRetract?: "full" | "chipbreak";
  /** Lift for chip-break pecks, mm. Default 0.5. */
  chipBreakDistance?: number;
  /** Dwell at the bottom of the hole, seconds (G4 P). Default 0. */
  dwell?: number;
  /** R plane: height above stock top to rapid down to before drilling. Default 1. */
  retractHeight?: number;
  /** Informational tool diameter for the header. */
  toolDiameter?: number;
}

export function validateDrilling(p: DrillParams): void {
  validateBase(p);
  checkPositive("depth", p.depth);
  checkPositive("drillFeed", p.drillFeed);
  if (p.peckDepth !== undefined) checkNonNegative("peckDepth", p.peckDepth);
  if (p.peckRetract && p.peckRetract !== "full" && p.peckRetract !== "chipbreak") fail(`peckRetract must be "full" or "chipbreak"`);
  if (p.chipBreakDistance !== undefined) checkPositive("chipBreakDistance", p.chipBreakDistance);
  if (p.dwell !== undefined) checkNonNegative("dwell", p.dwell);
  const rh = checkPositive("retractHeight", p.retractHeight ?? 1);
  if ((p.stockTop ?? 0) + rh > p.safeZ) fail(`retractHeight (${rh}) puts the R plane above safeZ`);
  if (p.toolDiameter !== undefined) checkPositive("toolDiameter", p.toolDiameter);
  if (p.pattern === "grid") {
    checkFinite("originX", p.originX);
    checkFinite("originY", p.originY);
    const c = checkInt("cols", p.cols, 1);
    const r = checkInt("rows", p.rows, 1);
    if (c > 1) checkPositive("spacingX", p.spacingX);
    if (r > 1) checkPositive("spacingY", p.spacingY);
  } else if (p.pattern === "boltCircle") {
    checkFinite("centerX", p.centerX);
    checkFinite("centerY", p.centerY);
    checkPositive("radius", p.radius);
    checkInt("count", p.count, 1);
    checkFinite("startAngle", p.startAngle ?? 0);
  } else fail(`pattern must be "grid" or "boltCircle" (got ${String(p.pattern)})`);
}

/** Hole positions in drilling order (grid rows are serpentine to shorten travel). */
export function drillPoints(p: DrillParams): Pt[] {
  validateDrilling(p);
  const pts: Pt[] = [];
  if (p.pattern === "grid") {
    const cols = p.cols!;
    const rows = p.rows!;
    for (let j = 0; j < rows; j++) {
      for (let k = 0; k < cols; k++) {
        const i = j % 2 === 0 ? k : cols - 1 - k;
        pts.push({ x: p.originX! + i * (p.spacingX ?? 0), y: p.originY! + j * (p.spacingY ?? 0) });
      }
    }
  } else {
    const n = p.count!;
    const a0 = ((p.startAngle ?? 0) * Math.PI) / 180;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i * 2 * Math.PI) / n;
      pts.push({ x: p.centerX! + p.radius! * Math.cos(a), y: p.centerY! + p.radius! * Math.sin(a) });
    }
  }
  return pts;
}

/**
 * Drilling with explicit G0/G1 moves (no canned cycles, so it runs on GRBL,
 * Marlin, Smoothieware and g2core alike). Pecks are expanded.
 */
export function generateDrilling(p: DrillParams): string {
  const pts = drillPoints(p);
  const top = p.stockTop ?? 0;
  const rPlane = top + (p.retractHeight ?? 1);
  const bottom = top - p.depth;
  const peck = p.peckDepth ?? 0;
  const chip = p.peckRetract === "chipbreak";
  const chipLift = p.chipBreakDistance ?? 0.5;

  const w = new GcodeWriter();
  writeHeader(
    w,
    `Drilling - ${p.pattern === "grid" ? "grid" : "bolt circle"}`,
    {
      holes: pts.length,
      grid: p.pattern === "grid" ? `${p.cols} x ${p.rows} at X${p.originX} Y${p.originY} pitch ${p.spacingX ?? 0} x ${p.spacingY ?? 0}` : undefined,
      boltCircle:
        p.pattern === "boltCircle" ? `X${p.centerX} Y${p.centerY} R${p.radius} n=${p.count} start ${p.startAngle ?? 0}deg` : undefined,
      tool: p.toolDiameter !== undefined ? `D${p.toolDiameter}` : undefined,
      depth: p.depth,
      peck: peck > 0 ? `${peck} ${chip ? "chip-break" : "full retract"}` : "none",
      dwell: p.dwell || undefined,
      feed: p.drillFeed,
      rpm: p.spindleRpm,
    },
    p,
  );

  pts.forEach((pt, i) => {
    w.comment(`Hole ${i + 1} X${fmt(pt.x)} Y${fmt(pt.y)}`);
    w.rapid(undefined, undefined, p.safeZ);
    w.rapid(pt.x, pt.y);
    w.rapid(undefined, undefined, rPlane);
    if (peck > 0) {
      let cur = top;
      while (cur > bottom + 1e-9) {
        const next = Math.max(bottom, cur - peck);
        if (cur < top && !chip) w.rapid(undefined, undefined, Math.min(rPlane, cur + 0.5));
        w.linear(p.drillFeed, undefined, undefined, next);
        if (next > bottom + 1e-9) w.rapid(undefined, undefined, chip ? next + chipLift : rPlane);
        cur = next;
      }
    } else {
      w.linear(p.drillFeed, undefined, undefined, bottom);
    }
    if (p.dwell && p.dwell > 0) w.raw(`G4 P${fmt(p.dwell)}`);
    w.rapid(undefined, undefined, rPlane);
  });
  writeFooter(w, p);
  return w.toString();
}
