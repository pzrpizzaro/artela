import {
  GcodeWriter,
  ToolParams,
  checkFinite,
  checkNonNegative,
  checkPercent,
  checkPositive,
  depthLevels,
  fail,
  fmt,
  validateTool,
  writeFooter,
  writeHeader,
} from "./common";

export interface SurfacingParams extends ToolParams {
  /** Lower-left corner of the area to face (work coordinates). */
  xMin: number;
  yMin: number;
  /** Size of the area in X. */
  width: number;
  /** Size of the area in Y. */
  height: number;
  /** Stepover between passes, % of tool diameter (0, 100]. */
  stepoverPercent: number;
  /** Maximum depth per pass (> 0). */
  depthPerPass: number;
  /** Total material to remove (> 0). */
  totalDepth: number;
  /** Axis the cutting passes run along. Default "x". */
  direction?: "x" | "y";
  /** zigzag = cut both ways; oneway = always cut in + direction, retract to return. Default "zigzag". */
  pattern?: "zigzag" | "oneway";
  /** Depth of a separate finishing pass included in totalDepth (0 = none). */
  finishDepth?: number;
  /** Feed for the finishing pass (default feedRate). */
  finishFeedRate?: number;
  /** Stepover for the finishing pass, % (default stepoverPercent). */
  finishStepoverPercent?: number;
}

export function validateSurfacing(p: SurfacingParams): void {
  validateTool(p);
  checkFinite("xMin", p.xMin);
  checkFinite("yMin", p.yMin);
  checkPositive("width", p.width);
  checkPositive("height", p.height);
  checkPercent("stepoverPercent", p.stepoverPercent);
  checkPositive("depthPerPass", p.depthPerPass);
  checkPositive("totalDepth", p.totalDepth);
  if (p.direction && p.direction !== "x" && p.direction !== "y") fail(`direction must be "x" or "y"`);
  if (p.pattern && p.pattern !== "zigzag" && p.pattern !== "oneway") fail(`pattern must be "zigzag" or "oneway"`);
  const fd = checkNonNegative("finishDepth", p.finishDepth ?? 0);
  if (fd >= p.totalDepth) fail(`finishDepth (${fd}) must be smaller than totalDepth (${p.totalDepth})`);
  if (p.finishFeedRate !== undefined) checkPositive("finishFeedRate", p.finishFeedRate);
  if (p.finishStepoverPercent !== undefined) checkPercent("finishStepoverPercent", p.finishStepoverPercent);
}

/** Rectangular facing (surfacing) of the stock top. */
export function generateSurfacing(p: SurfacingParams): string {
  validateSurfacing(p);
  const top = p.stockTop ?? 0;
  const r = p.toolDiameter / 2;
  const dirX = (p.direction ?? "x") === "x";
  const zigzag = (p.pattern ?? "zigzag") === "zigzag";
  const finishDepth = p.finishDepth ?? 0;

  // u = along the pass, v = across (stepover direction)
  const uMin = dirX ? p.xMin : p.yMin;
  const uMax = uMin + (dirX ? p.width : p.height);
  const vMin = dirX ? p.yMin : p.xMin;
  const vMax = vMin + (dirX ? p.height : p.width);
  const uStart = uMin - r - 1; // tool fully outside the stock
  const uEnd = uMax + r + 1;

  const w = new GcodeWriter();
  writeHeader(
    w,
    "Surfacing",
    {
      area: `X${p.xMin} Y${p.yMin} W${p.width} H${p.height}`,
      tool: `D${p.toolDiameter}`,
      stepover: `${p.stepoverPercent}%`,
      depthPerPass: p.depthPerPass,
      totalDepth: p.totalDepth,
      direction: p.direction ?? "x",
      pattern: p.pattern ?? "zigzag",
      finishDepth: finishDepth || undefined,
      feed: p.feedRate,
      plunge: p.plungeRate,
      rpm: p.spindleRpm,
    },
    p,
  );

  const move = (rapid: boolean, f: number, u?: number, v?: number, z?: number) => {
    const x = dirX ? u : v;
    const y = dirX ? v : u;
    if (rapid) w.rapid(x, y, z);
    else w.linear(f, x, y, z);
  };

  const rowsFor = (pct: number): number[] => {
    const step = (p.toolDiameter * pct) / 100;
    const span = vMax - vMin;
    const n = Math.max(1, Math.ceil(span / step - 1e-9));
    return Array.from({ length: n + 1 }, (_, i) => vMin + (span * i) / n);
  };

  const cutLevel = (z: number, above: number, pct: number, feed: number) => {
    const approach = Math.min(p.safeZ, above + 1);
    const rows = rowsFor(pct);
    w.comment(`Level Z${fmt(z)}`);
    move(true, 0, undefined, undefined, p.safeZ);
    rows.forEach((v, i) => {
      const forward = !zigzag || i % 2 === 0;
      const a = forward ? uStart : uEnd;
      const b = forward ? uEnd : uStart;
      if (i === 0 || !zigzag) {
        if (i > 0) move(true, 0, undefined, undefined, p.safeZ);
        move(true, 0, a, v);
        move(true, 0, undefined, undefined, approach);
        move(false, p.plungeRate, undefined, undefined, z);
      } else {
        move(false, feed, a, v); // step over outside the stock
      }
      move(false, feed, b, v);
    });
  };

  const roughTotal = p.totalDepth - finishDepth;
  let above = top;
  for (const z of depthLevels(top, roughTotal, p.depthPerPass)) {
    cutLevel(z, above, p.stepoverPercent, p.feedRate);
    above = z;
  }
  if (finishDepth > 0) {
    w.comment("Finishing pass");
    cutLevel(top - p.totalDepth, above, p.finishStepoverPercent ?? p.stepoverPercent, p.finishFeedRate ?? p.feedRate);
  }
  writeFooter(w, p);
  return w.toString();
}
