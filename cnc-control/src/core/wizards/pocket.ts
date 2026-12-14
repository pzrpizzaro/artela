import {
  GcodeWriter,
  Pt,
  Shape,
  ToolParams,
  checkFinite,
  checkNonNegative,
  checkPercent,
  checkPositive,
  depthLevels,
  dist,
  fail,
  fmt,
  halfWidthAt,
  offsetShape,
  shapePath,
  shapeStart,
  validateTool,
  writeFooter,
  writeHeader,
} from "./common";

export interface PocketParams extends ToolParams {
  shape: "rect" | "circle";
  /** Pocket centre. */
  centerX: number;
  centerY: number;
  /** Rectangular pocket size (shape "rect"). */
  width?: number;
  height?: number;
  /** Corner radius of a rectangular pocket (default 0 = tool radius corners). */
  cornerRadius?: number;
  /** Circular pocket diameter (shape "circle"). */
  diameter?: number;
  /** Stepover, % of tool diameter (0, 100]. */
  stepoverPercent: number;
  /** Maximum depth per pass (> 0). */
  depthPerPass: number;
  /** Final pocket depth below stock top (> 0). */
  totalDepth: number;
  /** offset = contour-parallel rings from centre outwards; zigzag = raster + wall contour. Default "offset". */
  strategy?: "offset" | "zigzag";
  /** Entry move per depth level. Default "plunge". */
  entry?: "plunge" | "ramp";
  /** Ramp angle in degrees (0, 90], default 3. */
  rampAngle?: number;
  /** Material left on the walls by roughing (default 0). */
  finishAllowance?: number;
  /** Run a wall finishing pass at every depth level. Default: true when finishAllowance > 0. */
  finishPass?: boolean;
  /** Feed for the finishing pass (default feedRate). */
  finishFeedRate?: number;
  /** Cutting direction (assuming M3 / clockwise spindle). Default "climb". */
  cutDirection?: "climb" | "conventional";
}

function pocketShape(p: PocketParams): Shape {
  checkFinite("centerX", p.centerX);
  checkFinite("centerY", p.centerY);
  if (p.shape === "rect") {
    const w = checkPositive("width", p.width);
    const h = checkPositive("height", p.height);
    const cr = checkNonNegative("cornerRadius", p.cornerRadius ?? 0);
    if (cr > Math.min(w, h) / 2) fail(`cornerRadius (${cr}) must not exceed half the smaller pocket side (${Math.min(w, h) / 2})`);
    return { kind: "rect", cx: p.centerX, cy: p.centerY, hw: w / 2, hh: h / 2, cr };
  }
  if (p.shape === "circle") {
    const d = checkPositive("diameter", p.diameter);
    return { kind: "circle", cx: p.centerX, cy: p.centerY, r: d / 2 };
  }
  return fail(`shape must be "rect" or "circle" (got ${String(p.shape)})`);
}

function minHalf(s: Shape): number {
  return s.kind === "circle" ? s.r : Math.min(s.hw, s.hh);
}

export function validatePocket(p: PocketParams): Shape {
  validateTool(p);
  const shape = pocketShape(p);
  checkPercent("stepoverPercent", p.stepoverPercent);
  checkPositive("depthPerPass", p.depthPerPass);
  checkPositive("totalDepth", p.totalDepth);
  if (p.strategy && p.strategy !== "offset" && p.strategy !== "zigzag") fail(`strategy must be "offset" or "zigzag"`);
  if (p.entry && p.entry !== "plunge" && p.entry !== "ramp") fail(`entry must be "plunge" or "ramp"`);
  const ang = checkFinite("rampAngle", p.rampAngle ?? 3);
  if (ang <= 0 || ang > 90) fail(`rampAngle must be in (0, 90] degrees (got ${ang})`);
  const allowance = checkNonNegative("finishAllowance", p.finishAllowance ?? 0);
  if (p.finishFeedRate !== undefined) checkPositive("finishFeedRate", p.finishFeedRate);
  if (p.cutDirection && p.cutDirection !== "climb" && p.cutDirection !== "conventional")
    fail(`cutDirection must be "climb" or "conventional"`);
  const r = p.toolDiameter / 2;
  if (r > minHalf(shape) + 1e-9)
    fail(`Tool diameter (${p.toolDiameter}) is larger than the pocket (${fmt(minHalf(shape) * 2)})`);
  if (r + allowance > minHalf(shape) + 1e-9)
    fail(`Tool diameter plus finishing allowance (${fmt(p.toolDiameter + 2 * allowance)}) does not fit in the pocket`);
  return shape;
}

/** Rectangular / circular pocket with offset or zig-zag clearing. */
export function generatePocket(p: PocketParams): string {
  const shape = validatePocket(p);
  const top = p.stockTop ?? 0;
  const r = p.toolDiameter / 2;
  const allowance = p.finishAllowance ?? 0;
  const step = (p.toolDiameter * p.stepoverPercent) / 100;
  const ccw = (p.cutDirection ?? "climb") === "climb"; // inside walls: climb = CCW with M3
  const strategy = p.strategy ?? "offset";
  const doFinish = p.finishPass ?? allowance > 0;
  const finishFeed = p.finishFeedRate ?? p.feedRate;
  const rampTan = Math.tan(((p.rampAngle ?? 3) * Math.PI) / 180);

  // Region the tool centre may visit while roughing (convex).
  const rough = offsetShape(shape, -(r + allowance));
  const wall = offsetShape(shape, -r);

  const w = new GcodeWriter();
  writeHeader(
    w,
    `${p.shape === "rect" ? "Rectangular" : "Circular"} pocket`,
    {
      center: `X${p.centerX} Y${p.centerY}`,
      size: p.shape === "rect" ? `${p.width} x ${p.height} R${p.cornerRadius ?? 0}` : `D${p.diameter}`,
      tool: `D${p.toolDiameter}`,
      stepover: `${p.stepoverPercent}%`,
      depthPerPass: p.depthPerPass,
      totalDepth: p.totalDepth,
      strategy,
      entry: p.entry ?? "plunge",
      rampAngle: p.entry === "ramp" ? (p.rampAngle ?? 3) : undefined,
      finishAllowance: allowance || undefined,
      finishPass: doFinish,
      direction: p.cutDirection ?? "climb",
      feed: p.feedRate,
      plunge: p.plungeRate,
      rpm: p.spindleRpm,
    },
    p,
  );

  /** Descend from `fromZ` to `z` and end at P, using plunge or ramp. */
  const enter = (P: Pt, fromZ: number, z: number) => {
    const ext = halfWidthAt(rough, rough.cy);
    if ((p.entry ?? "plunge") === "ramp" && ext > 0.05) {
      const A = { x: rough.cx + ext, y: rough.cy };
      const B = { x: rough.cx - ext, y: rough.cy };
      w.rapid(A.x, A.y);
      w.rapid(undefined, undefined, fromZ);
      let cz = fromZ;
      let toB = true;
      const len = dist(A, B);
      while (cz > z + 1e-9) {
        cz = Math.max(z, cz - len * rampTan);
        const T = toB ? B : A;
        w.linear(p.feedRate, T.x, T.y, cz);
        toB = !toB;
      }
      w.linear(p.feedRate, P.x, P.y);
    } else {
      w.rapid(P.x, P.y);
      w.rapid(undefined, undefined, fromZ);
      w.linear(p.plungeRate, undefined, undefined, z);
    }
  };

  // Offset rings: insets from the outer roughing contour towards the centre.
  const m = minHalf(rough);
  const nRings = m > 1e-9 ? Math.ceil(m / step - 1e-9) : 0;
  const rings: Shape[] = [];
  for (let k = nRings; k >= 0; k--) rings.push(k === 0 ? rough : offsetShape(rough, -(m * k) / nRings));

  const levels = depthLevels(top, p.totalDepth, p.depthPerPass);
  let above = top;
  for (const z of levels) {
    w.comment(`Level Z${fmt(z)}`);
    const lift = Math.min(p.safeZ, above + 1);
    if (above !== top) w.rapid(undefined, undefined, lift); // stays inside the cleared pocket
    if (strategy === "offset") {
      enter(shapeStart(rings[0]), lift, z);
      for (const ring of rings) {
        const s = shapeStart(ring);
        w.linear(p.feedRate, s.x, s.y);
        w.path(shapePath(ring, ccw), p.feedRate);
      }
    } else {
      const b = rough.kind === "circle" ? rough.r : rough.hh;
      const n = b > 1e-9 ? Math.ceil((2 * b) / step - 1e-9) : 0;
      const ys = n === 0 ? [rough.cy] : Array.from({ length: n + 1 }, (_, i) => rough.cy - b + (2 * b * i) / n);
      ys.forEach((y, i) => {
        const hwid = Math.max(0, halfWidthAt(rough, y));
        const fwd = i % 2 === 0;
        const a = rough.cx + (fwd ? -hwid : hwid);
        const e = rough.cx + (fwd ? hwid : -hwid);
        if (i === 0) enter({ x: a, y }, lift, z);
        else w.linear(p.feedRate, a, y);
        w.linear(p.feedRate, e, y);
      });
      // clean-up contour along the roughing boundary
      const s = shapeStart(rough);
      w.linear(p.feedRate, s.x, s.y);
      w.path(shapePath(rough, ccw), p.feedRate);
    }
    above = z;
  }

  if (doFinish) {
    w.comment("Finishing pass");
    const inner = shapeStart(rough);
    const fs = shapeStart(wall);
    w.rapid(undefined, undefined, Math.min(p.safeZ, above + 1));
    w.rapid(inner.x, inner.y);
    for (const z of levels) {
      w.linear(p.plungeRate, undefined, undefined, z);
      w.linear(finishFeed, fs.x, fs.y);
      w.path(shapePath(wall, ccw), finishFeed);
      w.linear(finishFeed, inner.x, inner.y);
    }
  }

  writeFooter(w, p);
  return w.toString();
}
