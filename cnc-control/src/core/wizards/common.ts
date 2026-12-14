/**
 * Shared helpers for the G-code wizards: number formatting, validation,
 * a tiny G-code writer and 2D path geometry (lines + arcs).
 */

/* ------------------------------------------------------------------ */
/* Common parameter blocks                                             */
/* ------------------------------------------------------------------ */

/** Machine/spindle parameters shared by every generator. All lengths in mm. */
export interface BaseParams {
  /** Spindle speed, rpm (0 = do not start the spindle, e.g. laser/drag knife). */
  spindleRpm: number;
  /** Spindle direction, default "cw" (M3). */
  spindleDir?: "cw" | "ccw";
  /** Seconds to wait after starting the spindle (G4). Default 0. */
  spinUpSeconds?: number;
  /** Retract height for rapid moves, absolute work Z. Must be above stockTop. */
  safeZ: number;
  /** Work Z of the stock top surface. Default 0. */
  stockTop?: number;
  /** Coolant, default "off". */
  coolant?: "off" | "flood" | "mist";
}

/** Parameters for generators that use an end mill. */
export interface ToolParams extends BaseParams {
  /** Cutter diameter, mm. */
  toolDiameter: number;
  /** Cutting feed, mm/min. */
  feedRate: number;
  /** Plunge (Z down) feed, mm/min. */
  plungeRate: number;
}

/* ------------------------------------------------------------------ */
/* Formatting / validation                                             */
/* ------------------------------------------------------------------ */

/** Format a number with at most `decimals` decimals and no trailing zeros. */
export function fmt(n: number, decimals = 3): string {
  const f = Math.pow(10, decimals);
  let r = Math.round(n * f) / f;
  if (Object.is(r, -0) || Math.abs(r) < 0.5 / f) r = 0;
  let s = r.toFixed(decimals);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
}

export function fail(msg: string): never {
  throw new Error(msg);
}

export function checkFinite(name: string, v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(`${name} must be a finite number (got ${String(v)})`);
  return v;
}

export function checkPositive(name: string, v: unknown): number {
  const n = checkFinite(name, v);
  if (n <= 0) fail(`${name} must be greater than 0 (got ${n})`);
  return n;
}

export function checkNonNegative(name: string, v: unknown): number {
  const n = checkFinite(name, v);
  if (n < 0) fail(`${name} must not be negative (got ${n})`);
  return n;
}

export function checkInt(name: string, v: unknown, min: number): number {
  const n = checkFinite(name, v);
  if (!Number.isInteger(n) || n < min) fail(`${name} must be an integer >= ${min} (got ${n})`);
  return n;
}

export function checkPercent(name: string, v: unknown): number {
  const n = checkFinite(name, v);
  if (n <= 0 || n > 100) fail(`${name} must be in the range (0, 100] % (got ${n})`);
  return n;
}

export function validateBase(p: BaseParams): void {
  if (!p || typeof p !== "object") fail("Parameters object is required");
  checkNonNegative("spindleRpm", p.spindleRpm);
  if (p.spinUpSeconds !== undefined) checkNonNegative("spinUpSeconds", p.spinUpSeconds);
  checkFinite("safeZ", p.safeZ);
  const top = checkFinite("stockTop", p.stockTop ?? 0);
  if (p.safeZ <= top) fail(`safeZ (${p.safeZ}) must be above the stock top (${top})`);
  if (p.spindleDir && p.spindleDir !== "cw" && p.spindleDir !== "ccw") fail(`spindleDir must be "cw" or "ccw"`);
  if (p.coolant && !["off", "flood", "mist"].includes(p.coolant)) fail(`coolant must be "off", "flood" or "mist"`);
}

export function validateTool(p: ToolParams): void {
  validateBase(p);
  checkPositive("toolDiameter", p.toolDiameter);
  checkPositive("feedRate", p.feedRate);
  checkPositive("plungeRate", p.plungeRate);
}

/**
 * Z levels for depth passes from `top` down `total`, each pass at most
 * `perPass` deep (passes are equalised). Returns absolute Z values.
 */
export function depthLevels(top: number, total: number, perPass: number): number[] {
  if (total <= 0) return [];
  const n = Math.max(1, Math.ceil(total / perPass - 1e-9));
  const out: number[] = [];
  for (let k = 1; k <= n; k++) out.push(k === n ? top - total : top - (total * k) / n);
  return out;
}

/* ------------------------------------------------------------------ */
/* 2D geometry                                                         */
/* ------------------------------------------------------------------ */

export interface Pt {
  x: number;
  y: number;
}

export type Seg =
  | { kind: "line"; from: Pt; to: Pt }
  | { kind: "arc"; from: Pt; to: Pt; c: Pt; cw: boolean };

const TAU = Math.PI * 2;

export function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Signed sweep angle of an arc segment (negative for CW). */
export function arcSweep(s: { from: Pt; to: Pt; c: Pt; cw: boolean }): number {
  const a0 = Math.atan2(s.from.y - s.c.y, s.from.x - s.c.x);
  const a1 = Math.atan2(s.to.y - s.c.y, s.to.x - s.c.x);
  let d = a1 - a0;
  if (s.cw) {
    while (d >= -1e-12) d -= TAU;
    while (d < -TAU - 1e-12) d += TAU;
  } else {
    while (d <= 1e-12) d += TAU;
    while (d > TAU + 1e-12) d -= TAU;
  }
  return d;
}

export function segLength(s: Seg): number {
  if (s.kind === "line") return dist(s.from, s.to);
  return Math.abs(arcSweep(s)) * dist(s.from, s.c);
}

export function pathLength(segs: Seg[]): number {
  return segs.reduce((a, s) => a + segLength(s), 0);
}

/** Point at distance d along a segment. */
export function pointOnSeg(s: Seg, d: number): Pt {
  const L = segLength(s);
  if (L === 0) return { ...s.from };
  const t = Math.min(1, Math.max(0, d / L));
  if (t === 1) return { ...s.to };
  if (s.kind === "line") return { x: s.from.x + (s.to.x - s.from.x) * t, y: s.from.y + (s.to.y - s.from.y) * t };
  const r = dist(s.from, s.c);
  const a = Math.atan2(s.from.y - s.c.y, s.from.x - s.c.x) + arcSweep(s) * t;
  return { x: s.c.x + r * Math.cos(a), y: s.c.y + r * Math.sin(a) };
}

/** Sub-segment between distances d0 < d1 along s. */
export function subSeg(s: Seg, d0: number, d1: number): Seg {
  const from = pointOnSeg(s, d0);
  const to = pointOnSeg(s, d1);
  return s.kind === "line" ? { kind: "line", from, to } : { kind: "arc", from, to, c: s.c, cw: s.cw };
}

export function reversePath(segs: Seg[]): Seg[] {
  return segs
    .slice()
    .reverse()
    .map((s) => (s.kind === "line" ? { kind: "line", from: s.to, to: s.from } : { kind: "arc", from: s.to, to: s.from, c: s.c, cw: !s.cw }));
}

/** A rounded rectangle (or a circle) described by its centre and half sizes. */
export type Shape =
  | { kind: "rect"; cx: number; cy: number; hw: number; hh: number; cr: number }
  | { kind: "circle"; cx: number; cy: number; r: number };

const EPS = 1e-9;

/** Offset a convex shape: positive d grows it, negative d shrinks it. */
export function offsetShape(s: Shape, d: number): Shape {
  if (s.kind === "circle") return { ...s, r: Math.max(0, s.r + d) };
  const hw = Math.max(0, s.hw + d);
  const hh = Math.max(0, s.hh + d);
  const cr = Math.min(Math.max(0, s.cr + d), hw, hh);
  return { ...s, hw, hh, cr };
}

/** Starting point of `shapePath` (right-most point on the centre line). */
export function shapeStart(s: Shape): Pt {
  return s.kind === "circle" ? { x: s.cx + s.r, y: s.cy } : { x: s.cx + s.hw, y: s.cy };
}

/** Half width (in X) of the shape at height y (absolute); -1 if outside. */
export function halfWidthAt(s: Shape, y: number): number {
  const dy = Math.abs(y - s.cy);
  if (s.kind === "circle") return dy > s.r + EPS ? -1 : Math.sqrt(Math.max(0, s.r * s.r - dy * dy));
  if (dy > s.hh + EPS) return -1;
  const straight = s.hh - s.cr;
  if (dy <= straight) return s.hw;
  const e = dy - straight;
  return s.hw - s.cr + Math.sqrt(Math.max(0, s.cr * s.cr - e * e));
}

/**
 * Closed contour of a shape as segments, counter-clockwise when `ccw`,
 * starting and ending at `shapeStart(s)`. Degenerate shapes become a
 * back-and-forth line or an empty path (a point).
 */
export function shapePath(s: Shape, ccw: boolean): Seg[] {
  const segs: Seg[] = [];
  const line = (a: Pt, b: Pt) => {
    if (dist(a, b) > EPS) segs.push({ kind: "line", from: a, to: b });
  };
  if (s.kind === "circle") {
    if (s.r <= EPS) return [];
    const c = { x: s.cx, y: s.cy };
    const a = { x: s.cx + s.r, y: s.cy };
    const b = { x: s.cx - s.r, y: s.cy };
    segs.push({ kind: "arc", from: a, to: b, c, cw: false }, { kind: "arc", from: b, to: a, c, cw: false });
  } else {
    const { cx, cy, hw, hh, cr } = s;
    if (hw <= EPS && hh <= EPS) return [];
    if (hh <= EPS || hw <= EPS) {
      const st = { x: cx + hw, y: cy };
      const p1 = hh <= EPS ? { x: cx - hw, y: cy } : { x: cx, y: cy + hh };
      const p2 = hh <= EPS ? st : { x: cx, y: cy - hh };
      line(st, p1);
      line(p1, p2);
      if (hw <= EPS) line(p2, st);
      return segs;
    }
    const start = { x: cx + hw, y: cy };
    // corners CCW from top-right; each: [corner centre, entry point, exit point]
    const corners: [Pt, Pt, Pt][] = [
      [{ x: cx + hw - cr, y: cy + hh - cr }, { x: cx + hw, y: cy + hh - cr }, { x: cx + hw - cr, y: cy + hh }],
      [{ x: cx - hw + cr, y: cy + hh - cr }, { x: cx - hw + cr, y: cy + hh }, { x: cx - hw, y: cy + hh - cr }],
      [{ x: cx - hw + cr, y: cy - hh + cr }, { x: cx - hw, y: cy - hh + cr }, { x: cx - hw + cr, y: cy - hh }],
      [{ x: cx + hw - cr, y: cy - hh + cr }, { x: cx + hw - cr, y: cy - hh }, { x: cx + hw, y: cy - hh + cr }],
    ];
    let cur = start;
    for (const [c, a, b] of corners) {
      line(cur, a);
      if (cr > EPS) segs.push({ kind: "arc", from: a, to: b, c, cw: false });
      cur = cr > EPS ? b : a;
    }
    line(cur, start);
  }
  return ccw ? segs : reversePath(segs);
}

/* ------------------------------------------------------------------ */
/* G-code writer                                                       */
/* ------------------------------------------------------------------ */

/** Make text safe for a ( ) comment. */
export function commentText(t: string): string {
  return t.replace(/[()]/g, (c) => (c === "(" ? "[" : "]")).replace(/[\r\n]+/g, " ");
}

export class GcodeWriter {
  readonly lines: string[] = [];
  x?: number;
  y?: number;
  z?: number;
  private feed?: number;

  comment(text: string): void {
    this.lines.push(`(${commentText(text)})`);
  }

  raw(line: string): void {
    this.lines.push(line);
  }

  private axes(x?: number, y?: number, z?: number): string[] {
    const w: string[] = [];
    if (x !== undefined && (this.x === undefined || fmt(x) !== fmt(this.x))) w.push(`X${fmt(x)}`);
    if (y !== undefined && (this.y === undefined || fmt(y) !== fmt(this.y))) w.push(`Y${fmt(y)}`);
    if (z !== undefined && (this.z === undefined || fmt(z) !== fmt(this.z))) w.push(`Z${fmt(z)}`);
    return w;
  }

  private setPos(x?: number, y?: number, z?: number): void {
    if (x !== undefined) this.x = x;
    if (y !== undefined) this.y = y;
    if (z !== undefined) this.z = z;
  }

  private feedWord(f: number): string[] {
    if (this.feed !== undefined && fmt(this.feed, 1) === fmt(f, 1)) return [];
    this.feed = f;
    return [`F${fmt(f, 1)}`];
  }

  rapid(x?: number, y?: number, z?: number): void {
    const w = this.axes(x, y, z);
    this.setPos(x, y, z);
    if (w.length) this.lines.push(["G0", ...w].join(" "));
  }

  linear(f: number, x?: number, y?: number, z?: number): void {
    const w = this.axes(x, y, z);
    this.setPos(x, y, z);
    if (w.length) this.lines.push(["G1", ...w, ...this.feedWord(f)].join(" "));
  }

  /** Emit one path segment at the current Z (or helically to z). */
  seg(s: Seg, f: number, z?: number): void {
    if (s.kind === "line") return this.linear(f, s.to.x, s.to.y, z);
    const fx = this.x ?? s.from.x;
    const fy = this.y ?? s.from.y;
    const w = [`${s.cw ? "G2" : "G3"}`, `X${fmt(s.to.x)}`, `Y${fmt(s.to.y)}`];
    if (z !== undefined && (this.z === undefined || fmt(z) !== fmt(this.z))) w.push(`Z${fmt(z)}`);
    w.push(`I${fmt(s.c.x - fx)}`, `J${fmt(s.c.y - fy)}`, ...this.feedWord(f));
    this.setPos(s.to.x, s.to.y, z);
    this.lines.push(w.join(" "));
  }

  path(segs: Seg[], f: number): void {
    for (const s of segs) this.seg(s, f);
  }

  toString(): string {
    return this.lines.join("\n") + "\n";
  }
}

/** Program header: parameter comments, modal setup, safe Z, spindle and coolant. */
export function writeHeader(w: GcodeWriter, title: string, params: object, p: BaseParams): void {
  w.comment(`Axion CNC - ${title}`);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    const val = typeof v === "number" ? fmt(v) : typeof v === "object" ? JSON.stringify(v) : String(v);
    w.comment(`${k}: ${val}`);
  }
  w.raw("G21 G90 G17 G94");
  w.rapid(undefined, undefined, p.safeZ);
  if (p.spindleRpm > 0) {
    w.raw(`${p.spindleDir === "ccw" ? "M4" : "M3"} S${fmt(p.spindleRpm, 0)}`);
    if (p.spinUpSeconds && p.spinUpSeconds > 0) w.raw(`G4 P${fmt(p.spinUpSeconds)}`);
  }
  if (p.coolant === "flood") w.raw("M8");
  else if (p.coolant === "mist") w.raw("M7");
}

/** Program footer: retract, spindle/coolant off, end. */
export function writeFooter(w: GcodeWriter, p: BaseParams): void {
  w.rapid(undefined, undefined, p.safeZ);
  if (p.spindleRpm > 0) w.raw("M5");
  if (p.coolant && p.coolant !== "off") w.raw("M9");
  w.raw("M30");
}
