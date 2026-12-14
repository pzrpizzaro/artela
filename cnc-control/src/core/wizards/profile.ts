import {
  GcodeWriter,
  Seg,
  Shape,
  ToolParams,
  checkFinite,
  checkInt,
  checkNonNegative,
  checkPositive,
  depthLevels,
  fail,
  fmt,
  offsetShape,
  pathLength,
  segLength,
  shapePath,
  shapeStart,
  subSeg,
  validateTool,
  writeFooter,
  writeHeader,
} from "./common";

export interface ProfileTabs {
  /** Number of tabs, evenly spaced along the contour (0 = none). */
  count: number;
  /** Tab width (finished material bridge length), mm. */
  width: number;
  /** Tab height above the final depth, mm (< totalDepth). */
  height: number;
}

export interface ProfileParams extends ToolParams {
  shape: "rect" | "circle";
  centerX: number;
  centerY: number;
  /** Rectangle size (shape "rect"). */
  width?: number;
  height?: number;
  /** Rectangle corner radius (default 0). */
  cornerRadius?: number;
  /** Circle diameter (shape "circle"). */
  diameter?: number;
  /** outside = part is inside the contour; inside = cut a hole; on = tool centre on the line. */
  side: "outside" | "inside" | "on";
  /** Maximum depth per pass (> 0). */
  depthPerPass: number;
  /** Cut depth below stock top (> 0). */
  totalDepth: number;
  /** Default "climb" (assumes M3 / clockwise spindle). */
  cutDirection?: "climb" | "conventional";
  /** Optional holding tabs, applied on passes deeper than the tab top. */
  tabs?: ProfileTabs;
}

function profileShape(p: ProfileParams): Shape {
  checkFinite("centerX", p.centerX);
  checkFinite("centerY", p.centerY);
  if (p.shape === "rect") {
    const w = checkPositive("width", p.width);
    const h = checkPositive("height", p.height);
    const cr = checkNonNegative("cornerRadius", p.cornerRadius ?? 0);
    if (cr > Math.min(w, h) / 2) fail(`cornerRadius (${cr}) must not exceed half the smaller side (${Math.min(w, h) / 2})`);
    return { kind: "rect", cx: p.centerX, cy: p.centerY, hw: w / 2, hh: h / 2, cr };
  }
  if (p.shape === "circle") return { kind: "circle", cx: p.centerX, cy: p.centerY, r: checkPositive("diameter", p.diameter) / 2 };
  return fail(`shape must be "rect" or "circle" (got ${String(p.shape)})`);
}

/** Tool-centre path shape after radius compensation. */
export function compensatedProfileShape(p: ProfileParams): Shape {
  validateTool(p);
  const s = profileShape(p);
  const r = p.toolDiameter / 2;
  if (p.side === "outside") return offsetShape(s, r);
  if (p.side === "on") return s;
  if (p.side !== "inside") return fail(`side must be "outside", "inside" or "on" (got ${String(p.side)})`);
  const half = s.kind === "circle" ? s.r : Math.min(s.hw, s.hh);
  if (r >= half) fail(`Tool diameter (${p.toolDiameter}) is too large for an inside cut of this size (${fmt(half * 2)})`);
  return offsetShape(s, -r);
}

export function validateProfile(p: ProfileParams): Shape {
  const s = compensatedProfileShape(p);
  checkPositive("depthPerPass", p.depthPerPass);
  checkPositive("totalDepth", p.totalDepth);
  if (p.cutDirection && p.cutDirection !== "climb" && p.cutDirection !== "conventional")
    fail(`cutDirection must be "climb" or "conventional"`);
  if (p.tabs && p.tabs.count > 0) {
    const n = checkInt("tabs.count", p.tabs.count, 0);
    const tw = checkPositive("tabs.width", p.tabs.width);
    const th = checkPositive("tabs.height", p.tabs.height);
    if (th >= p.totalDepth) fail(`tabs.height (${th}) must be smaller than totalDepth (${p.totalDepth})`);
    const L = pathLength(shapePath(s, true));
    if (n * (tw + p.toolDiameter) >= L) fail(`${n} tabs of width ${tw} do not fit on a contour of length ${fmt(L)}`);
  }
  return s;
}

/** Rectangle / circle cut-out or hole with computed tool radius compensation. */
export function generateProfile(p: ProfileParams): string {
  const shape = validateProfile(p);
  const top = p.stockTop ?? 0;
  const climb = (p.cutDirection ?? "climb") === "climb";
  // M3 spindle: climb = clockwise around the outside, counter-clockwise inside
  const ccw = p.side === "inside" ? climb : !climb;
  const path = shapePath(shape, ccw);
  const L = pathLength(path);
  const tabs = p.tabs && p.tabs.count > 0 ? p.tabs : undefined;
  const tabZ = tabs ? top - p.totalDepth + tabs.height : -Infinity;
  const intervals: [number, number][] = [];
  if (tabs) {
    const span = tabs.width + p.toolDiameter;
    for (let i = 0; i < tabs.count; i++) {
      const c = ((i + 0.5) * L) / tabs.count;
      intervals.push([c - span / 2, c + span / 2]);
    }
  }

  const w = new GcodeWriter();
  writeHeader(
    w,
    `Profile - ${p.shape === "rect" ? "rectangle" : "circle"} ${p.side}`,
    {
      center: `X${p.centerX} Y${p.centerY}`,
      size: p.shape === "rect" ? `${p.width} x ${p.height} R${p.cornerRadius ?? 0}` : `D${p.diameter}`,
      side: p.side,
      tool: `D${p.toolDiameter}`,
      depthPerPass: p.depthPerPass,
      totalDepth: p.totalDepth,
      direction: p.cutDirection ?? "climb",
      tabs: tabs ? `${tabs.count} x W${tabs.width} H${tabs.height}` : "none",
      feed: p.feedRate,
      plunge: p.plungeRate,
      rpm: p.spindleRpm,
    },
    p,
  );

  const start = shapeStart(shape);
  const cutPath = (z: number) => {
    const useTabs = tabs && z < tabZ - 1e-9;
    if (!useTabs) return w.path(path, p.feedRate);
    let s0 = 0;
    for (const s of path) {
      const len = segLength(s);
      const cuts = [0, len];
      for (const [a, b] of intervals) {
        if (a - s0 > 0 && a - s0 < len) cuts.push(a - s0);
        if (b - s0 > 0 && b - s0 < len) cuts.push(b - s0);
      }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const d0 = cuts[i];
        const d1 = cuts[i + 1];
        if (d1 - d0 < 1e-9) continue;
        const mid = s0 + (d0 + d1) / 2;
        const inTab = intervals.some(([a, b]) => mid > a && mid < b);
        const tz = inTab ? tabZ : z;
        if (w.z !== undefined && Math.abs(w.z - tz) > 1e-9) w.linear(tz < w.z ? p.plungeRate : p.feedRate, undefined, undefined, tz);
        const piece: Seg = d0 === 0 && d1 === len ? s : subSeg(s, d0, d1);
        w.seg(piece, p.feedRate);
      }
      s0 += len;
    }
    if (w.z !== undefined && Math.abs(w.z - z) > 1e-9) w.linear(p.plungeRate, undefined, undefined, z);
  };

  w.rapid(start.x, start.y);
  w.rapid(undefined, undefined, Math.min(p.safeZ, top + 1));
  for (const z of depthLevels(top, p.totalDepth, p.depthPerPass)) {
    w.comment(`Level Z${fmt(z)}${tabs && z < tabZ - 1e-9 ? " with tabs" : ""}`);
    w.linear(p.plungeRate, undefined, undefined, z);
    if (path.length === 0) continue;
    cutPath(z);
  }
  writeFooter(w, p);
  return w.toString();
}
