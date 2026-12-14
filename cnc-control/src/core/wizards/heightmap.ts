/**
 * Autolevel: probe-grid program, height map construction, bilinear
 * interpolation and G-code Z compensation.
 */
import { GcodeWriter, checkFinite, checkInt, checkPositive, fail, fmt } from "./common";

export interface ProbeGridParams {
  /** Rectangle to probe (work coordinates). */
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  /** Number of probe points in X and Y (>= 1; 2+ recommended). */
  cols: number;
  rows: number;
  /** Probe feed, mm/min. */
  probeFeed: number;
  /** Maximum probe travel below Z0 (positive), mm. */
  probeDepth: number;
  /** Retract height above Z0 between points (positive), mm. Default 2. */
  clearance?: number;
  /** Height for the initial approach and the final retract. Default 10. */
  safeZ?: number;
}

export interface ProbePoint {
  x: number;
  y: number;
  col: number;
  row: number;
}

export interface HeightMap {
  originX: number;
  originY: number;
  stepX: number;
  stepY: number;
  cols: number;
  rows: number;
  /** z[row][col], row along Y, col along X; relative to the first probe point. */
  z: number[][];
}

export interface ApplyHeightMapOptions {
  /** Maximum XY length of a compensated segment, mm. Default 1. */
  segmentLength?: number;
}

function validateGrid(p: ProbeGridParams): void {
  if (!p || typeof p !== "object") fail("Parameters object is required");
  for (const k of ["xMin", "yMin", "xMax", "yMax"] as const) checkFinite(k, p[k]);
  checkInt("cols", p.cols, 1);
  checkInt("rows", p.rows, 1);
  if (p.xMax < p.xMin) fail(`xMax (${p.xMax}) must be >= xMin (${p.xMin})`);
  if (p.yMax < p.yMin) fail(`yMax (${p.yMax}) must be >= yMin (${p.yMin})`);
  if (p.cols > 1 && p.xMax === p.xMin) fail("xMax must be greater than xMin when cols > 1");
  if (p.rows > 1 && p.yMax === p.yMin) fail("yMax must be greater than yMin when rows > 1");
  checkPositive("probeFeed", p.probeFeed);
  checkPositive("probeDepth", p.probeDepth);
  checkPositive("clearance", p.clearance ?? 2);
  const safe = checkFinite("safeZ", p.safeZ ?? 10);
  if (safe < (p.clearance ?? 2)) fail("safeZ must be at least the clearance height");
}

function steps(p: ProbeGridParams): { sx: number; sy: number } {
  return {
    sx: p.cols > 1 ? (p.xMax - p.xMin) / (p.cols - 1) : 0,
    sy: p.rows > 1 ? (p.yMax - p.yMin) / (p.rows - 1) : 0,
  };
}

/** Probe points in probing order (serpentine rows starting at xMin,yMin). */
export function probeGridPoints(p: ProbeGridParams): ProbePoint[] {
  validateGrid(p);
  const { sx, sy } = steps(p);
  const out: ProbePoint[] = [];
  for (let row = 0; row < p.rows; row++) {
    for (let k = 0; k < p.cols; k++) {
      const col = row % 2 === 0 ? k : p.cols - 1 - k;
      out.push({ x: p.xMin + col * sx, y: p.yMin + row * sy, col, row });
    }
  }
  return out;
}

/**
 * G-code that probes every grid point with G38.2. The first probe sets work
 * Z0 (G10 L20 P0 Z0) so later results are relative to it. Start with the tool
 * roughly above the surface and Z approximately zeroed.
 */
export function buildProbeGridProgram(p: ProbeGridParams): string {
  const pts = probeGridPoints(p);
  const clearance = p.clearance ?? 2;
  const safe = p.safeZ ?? 10;
  const w = new GcodeWriter();
  w.comment("Axion CNC - Autolevel probe grid");
  w.comment(`area: X${fmt(p.xMin)}..${fmt(p.xMax)} Y${fmt(p.yMin)}..${fmt(p.yMax)}`);
  w.comment(`grid: ${p.cols} x ${p.rows} = ${pts.length} points`);
  w.comment(`probe feed: ${fmt(p.probeFeed)} depth: ${fmt(p.probeDepth)} clearance: ${fmt(clearance)}`);
  w.comment("Attach the probe clip; the first probe zeroes Z");
  w.raw("G21 G90 G17 G94");
  w.rapid(undefined, undefined, safe);
  pts.forEach((pt, i) => {
    w.comment(`Probe ${i + 1}/${pts.length} col ${pt.col} row ${pt.row}`);
    w.rapid(pt.x, pt.y);
    if (i > 0) w.rapid(undefined, undefined, clearance);
    w.raw(`G38.2 Z${fmt(-p.probeDepth)} F${fmt(p.probeFeed, 1)}`);
    w.z = undefined; // position after probing is unknown
    if (i === 0) w.raw("G10 L20 P0 Z0");
    w.rapid(undefined, undefined, clearance);
  });
  w.rapid(undefined, undefined, safe);
  w.raw("M30");
  return w.toString();
}

/**
 * Height map from probe results given in the order of `probeGridPoints`.
 * Values are made relative to the first probe.
 */
export function heightMapFromProbes(p: ProbeGridParams, zs: number[]): HeightMap {
  const pts = probeGridPoints(p);
  if (!Array.isArray(zs) || zs.length !== pts.length) fail(`Expected ${pts.length} probe results, got ${zs?.length ?? 0}`);
  zs.forEach((z, i) => checkFinite(`probe result ${i + 1}`, z));
  const z: number[][] = Array.from({ length: p.rows }, () => new Array<number>(p.cols).fill(0));
  pts.forEach((pt, i) => (z[pt.row][pt.col] = zs[i] - zs[0]));
  const { sx, sy } = steps(p);
  return { originX: p.xMin, originY: p.yMin, stepX: sx, stepY: sy, cols: p.cols, rows: p.rows, z };
}

function axisCell(v: number, origin: number, step: number, n: number): [number, number] {
  if (n <= 1 || step <= 0) return [0, 0];
  const f = Math.min(n - 1, Math.max(0, (v - origin) / step));
  const i = Math.min(n - 2, Math.floor(f));
  return [i, f - i];
}

/** Bilinear interpolation; points outside the grid are clamped to its edge. */
export function interpolateHeight(map: HeightMap, x: number, y: number): number {
  const [i, tx] = axisCell(x, map.originX, map.stepX, map.cols);
  const [j, ty] = axisCell(y, map.originY, map.stepY, map.rows);
  const at = (r: number, c: number) => map.z[Math.min(r, map.rows - 1)][Math.min(c, map.cols - 1)];
  const z00 = at(j, i);
  const z10 = at(j, i + 1);
  const z01 = at(j + 1, i);
  const z11 = at(j + 1, i + 1);
  return (z00 * (1 - tx) + z10 * tx) * (1 - ty) + (z01 * (1 - tx) + z11 * tx) * ty;
}

/* ------------------------------------------------------------------ */
/* applyHeightMap                                                      */
/* ------------------------------------------------------------------ */

interface Word {
  letter: string;
  text: string; // numeric text as written
  value: number;
}

/** Split a line into code and comments; returns null code if unparseable. */
function splitLine(raw: string): { code: string; comments: string[] } {
  let code = "";
  const comments: string[] = [];
  let i = 0;
  while (i < raw.length) {
    const c = raw[i];
    if (c === "(") {
      const e = raw.indexOf(")", i);
      const end = e < 0 ? raw.length : e + 1;
      comments.push(raw.slice(i, end));
      i = end;
    } else if (c === ";") {
      comments.push(raw.slice(i));
      break;
    } else {
      code += c;
      i++;
    }
  }
  return { code, comments };
}

function parseWords(code: string): Word[] | null {
  const words: Word[] = [];
  const s = code.replace(/\s+/g, "");
  const re = /([A-Za-z])([-+]?(?:\d+\.?\d*|\.\d+))/y;
  let i = 0;
  while (i < s.length) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m) return null;
    words.push({ letter: m[1].toUpperCase(), text: m[2], value: parseFloat(m[2]) });
    i = re.lastIndex;
  }
  return words;
}

const UNTOUCHED_G = new Set([4, 10, 28, 30, 53, 92]);

/**
 * Rewrite a program so that every G0/G1/G2/G3 move follows the probed
 * surface. Linear feeds are split into segments no longer than
 * `segmentLength`; arcs (G17) are linearised first. G0 endpoints are
 * compensated without splitting. Non-motion lines and comments are kept.
 */
export function applyHeightMap(gcode: string, map: HeightMap, opts: ApplyHeightMapOptions = {}): string {
  const segLenMm = opts.segmentLength ?? 1;
  if (!(segLenMm > 0) || !Number.isFinite(segLenMm)) fail(`segmentLength must be > 0 (got ${segLenMm})`);
  if (!map || map.cols < 1 || map.rows < 1 || map.z.length !== map.rows) fail("Invalid height map");

  let inch = false;
  let relative = false;
  let arcAbs = false;
  let plane = 17;
  let motion = 0; // 0..3, -1 = other (G38.x, G80)
  const pos = { x: 0, y: 0, z: 0 }; // programmed position, program units
  let lastOff = 0; // compensation applied at pos (program units)
  const out: string[] = [];
  const nl = gcode.includes("\r\n") ? "\r\n" : "\n";

  const offAt = (x: number, y: number) => {
    const k = inch ? 25.4 : 1;
    return interpolateHeight(map, x * k, y * k) / k;
  };

  for (const raw of gcode.split(/\r?\n/)) {
    const { code, comments } = splitLine(raw);
    const words = code.trim() === "" || code.trim().startsWith("%") ? null : parseWords(code);
    if (!words || words.length === 0) {
      out.push(raw);
      continue;
    }
    let lineMotion: number | undefined;
    let special = false;
    for (const wd of words) {
      if (wd.letter !== "G") continue;
      const g = Math.round(wd.value * 10) / 10;
      if (g === 20) inch = true;
      else if (g === 21) inch = false;
      else if (g === 90) relative = false;
      else if (g === 91) relative = true;
      else if (g === 90.1) arcAbs = true;
      else if (g === 91.1) arcAbs = false;
      else if (g === 17 || g === 18 || g === 19) plane = g;
      else if (g === 0 || g === 1 || g === 2 || g === 3) lineMotion = g;
      else if ((g >= 38.2 && g <= 38.5) || g === 80) lineMotion = -1;
      else if (UNTOUCHED_G.has(g)) special = true;
    }
    if (lineMotion !== undefined) motion = lineMotion;
    const get = (l: string) => words.find((w) => w.letter === l);
    const X = get("X");
    const Y = get("Y");
    const Z = get("Z");
    const hasAxis = !!(X || Y || Z);

    if (special) {
      const isG92 = words.some((w) => w.letter === "G" && w.value === 92);
      if (isG92) {
        if (X) pos.x = X.value;
        if (Y) pos.y = Y.value;
        if (Z) pos.z = Z.value;
      }
      out.push(raw);
      continue;
    }
    if (!hasAxis || motion < 0) {
      if (hasAxis && motion < 0) {
        // probing: end position unknown, assume the commanded XY
        if (X) pos.x = relative ? pos.x + X.value : X.value;
        if (Y) pos.y = relative ? pos.y + Y.value : Y.value;
      }
      out.push(raw);
      continue;
    }
    const target = {
      x: X ? (relative ? pos.x + X.value : X.value) : pos.x,
      y: Y ? (relative ? pos.y + Y.value : Y.value) : pos.y,
      z: Z ? (relative ? pos.z + Z.value : Z.value) : pos.z,
    };
    if ((motion === 2 || motion === 3) && plane !== 17) {
      // arcs in other planes are passed through unchanged
      Object.assign(pos, target);
      out.push(raw);
      continue;
    }

    // Build the list of programmed points to visit.
    const pts: { x: number; y: number; z: number }[] = [];
    const segLen = segLenMm / (inch ? 25.4 : 1);
    if (motion === 0) pts.push(target);
    else if (motion === 1) {
      const n = Math.max(1, Math.ceil(Math.hypot(target.x - pos.x, target.y - pos.y) / segLen - 1e-9));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        pts.push(
          i === n
            ? target
            : { x: pos.x + (target.x - pos.x) * t, y: pos.y + (target.y - pos.y) * t, z: pos.z + (target.z - pos.z) * t },
        );
      }
    } else {
      const cw = motion === 2;
      let cx: number;
      let cy: number;
      const R = get("R");
      const I = get("I");
      const J = get("J");
      if (R && !I && !J) {
        const dx = target.x - pos.x;
        const dy = target.y - pos.y;
        const d = Math.hypot(dx, dy);
        const r = Math.abs(R.value);
        if (d === 0 || d > 2 * r + 1e-6) fail(`Invalid R arc: ${raw.trim()}`);
        const h = Math.sqrt(Math.max(0, r * r - (d * d) / 4));
        // centre on the left of the chord for CCW small arcs; R<0 = large arc
        let side = cw ? -1 : 1;
        if (R.value < 0) side = -side;
        cx = (pos.x + target.x) / 2 - (side * h * dy) / d;
        cy = (pos.y + target.y) / 2 + (side * h * dx) / d;
      } else {
        const iv = I?.value ?? 0;
        const jv = J?.value ?? 0;
        cx = arcAbs ? iv : pos.x + iv;
        cy = arcAbs ? jv : pos.y + jv;
      }
      const r0 = Math.hypot(pos.x - cx, pos.y - cy);
      const r1 = Math.hypot(target.x - cx, target.y - cy);
      const a0 = Math.atan2(pos.y - cy, pos.x - cx);
      let a1 = Math.atan2(target.y - cy, target.x - cx);
      if (cw) {
        while (a1 >= a0 - 1e-12) a1 -= 2 * Math.PI;
      } else {
        while (a1 <= a0 + 1e-12) a1 += 2 * Math.PI;
      }
      const sweep = a1 - a0;
      const n = Math.max(1, Math.ceil((Math.abs(sweep) * Math.max(r0, r1)) / segLen - 1e-9));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const a = a0 + sweep * t;
        const r = r0 + (r1 - r0) * t;
        pts.push(i === n ? target : { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), z: pos.z + (target.z - pos.z) * t });
      }
    }

    // Words kept from the original line (everything but motion + geometry).
    const dec = inch ? 4 : 3;
    const keep = words.filter((w) => {
      if ("XYZIJKR".includes(w.letter)) return false;
      if (w.letter === "P" && (motion === 2 || motion === 3)) return false;
      if (w.letter === "G" && [0, 1, 2, 3].includes(w.value)) return false;
      return true;
    });
    const nWords = keep.filter((w) => w.letter === "N").map((w) => `N${w.text}`);
    const gWords = keep.filter((w) => w.letter === "G").map((w) => `G${w.text}`);
    const rest = keep.filter((w) => w.letter !== "N" && w.letter !== "G").map((w) => `${w.letter}${w.text}`);
    const gOut = motion === 0 ? "G0" : "G1";

    let prevAct = { x: pos.x, y: pos.y, z: pos.z + lastOff };
    pts.forEach((pt, i) => {
      const off = offAt(pt.x, pt.y);
      const act = { x: pt.x, y: pt.y, z: pt.z + off };
      let coords: string[];
      if (relative) {
        const r = (v: number) => parseFloat(fmt(v, dec));
        coords = [
          `X${fmt(r(act.x) - r(prevAct.x), dec)}`,
          `Y${fmt(r(act.y) - r(prevAct.y), dec)}`,
          `Z${fmt(r(act.z) - r(prevAct.z), dec)}`,
        ];
      } else coords = [`X${fmt(act.x, dec)}`, `Y${fmt(act.y, dec)}`, `Z${fmt(act.z, dec)}`];
      const parts = i === 0 ? [...nWords, ...gWords, gOut, ...coords, ...rest] : [gOut, ...coords];
      let line = parts.join(" ");
      if (i === 0 && comments.length) line += " " + comments.join(" ");
      out.push(line);
      prevAct = act;
      lastOff = off;
    });
    Object.assign(pos, target);
  }
  return out.join(nl);
}
