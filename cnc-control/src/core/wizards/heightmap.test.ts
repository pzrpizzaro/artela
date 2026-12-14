import { describe, expect, it } from "vitest";
import {
  applyHeightMap,
  buildProbeGridProgram,
  heightMapFromProbes,
  interpolateHeight,
  probeGridPoints,
  type HeightMap,
  type ProbeGridParams,
} from "./index";
import { extractMoves } from "./testHelpers";

/** Output is rounded to 3 decimals: allow 0.001 of rounding error. */
const near = (a: number, b: number, tol = 1e-3) => expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(tol);

const grid: ProbeGridParams = { xMin: 0, yMin: 0, xMax: 100, yMax: 60, cols: 5, rows: 4, probeFeed: 50, probeDepth: 5, clearance: 2 };
// tilted plane, zero at the first probe point (0,0)
const plane = (x: number, y: number) => 0.01 * x - 0.02 * y;
const planeMap = (): HeightMap => heightMapFromProbes(grid, probeGridPoints(grid).map((p) => plane(p.x, p.y) + 7));

describe("probe grid", () => {
  it("lists points in serpentine order covering the grid", () => {
    const pts = probeGridPoints(grid);
    expect(pts).toHaveLength(20);
    expect(pts[0]).toEqual({ x: 0, y: 0, col: 0, row: 0 });
    expect(pts[4]).toEqual({ x: 100, y: 0, col: 4, row: 0 });
    expect(pts[5]).toEqual({ x: 100, y: 20, col: 4, row: 1 });
    expect(pts[19]).toEqual({ x: 0, y: 60, col: 0, row: 3 });
    expect(new Set(pts.map((p) => `${p.col},${p.row}`)).size).toBe(20);
  });

  it("builds a G38.2 program with retracts; the first probe zeroes Z", () => {
    const g = buildProbeGridProgram(grid);
    const lines = g.trim().split("\n");
    expect(g).toContain("G21 G90 G17");
    const probes = lines.map((l, i) => [l, i] as const).filter(([l]) => l.startsWith("G38.2"));
    expect(probes).toHaveLength(20);
    expect(lines[probes[0][1] + 1]).toBe("G10 L20 P0 Z0");
    expect(g.match(/G10 L20/g)).toHaveLength(1);
    expect(probes[0][0]).toBe("G38.2 Z-5 F50");
    // every probe is followed by a retract to clearance
    for (const [, i] of probes) expect(lines.slice(i + 1, i + 3).some((l) => /^G0 Z2$/.test(l))).toBe(true);
    // probes happen at the listed XY, in order
    const xy: string[] = [];
    let x = 0;
    let y = 0;
    for (const l of lines) {
      const mx = /X(-?[\d.]+)/.exec(l);
      const my = /Y(-?[\d.]+)/.exec(l);
      if (l.startsWith("G0") && mx) x = +mx[1];
      if (l.startsWith("G0") && my) y = +my[1];
      if (l.startsWith("G38.2")) xy.push(`${x},${y}`);
    }
    expect(xy).toEqual(probeGridPoints(grid).map((p) => `${p.x},${p.y}`));
    expect(lines[lines.length - 1]).toBe("M30");
    // XY moves never happen below the clearance height
    for (const m of extractMoves(g)) if (m.to.x !== m.from.x || m.to.y !== m.from.y) expect(m.from.z).toBeGreaterThanOrEqual(2);
  });

  it("validates", () => {
    expect(() => probeGridPoints({ ...grid, cols: 0 })).toThrow(/cols/);
    expect(() => probeGridPoints({ ...grid, xMax: -1 })).toThrow(/xMax/);
    expect(() => heightMapFromProbes(grid, [1, 2, 3])).toThrow(/Expected 20/);
  });
});

describe("height map interpolation", () => {
  it("maps probe results to z[row][col] relative to the first probe", () => {
    const m = planeMap();
    expect(m).toMatchObject({ originX: 0, originY: 0, stepX: 25, stepY: 20, cols: 5, rows: 4 });
    expect(m.z[0][0]).toBe(0);
    expect(m.z[1][4]).toBeCloseTo(plane(100, 20), 12);
    expect(m.z[3][2]).toBeCloseTo(plane(50, 60), 12);
  });

  it("is exact on a tilted plane (bilinear) and on grid nodes", () => {
    const m = planeMap();
    for (let i = 0; i < 200; i++) {
      const x = (i * 37.3) % 100;
      const y = (i * 13.7) % 60;
      expect(interpolateHeight(m, x, y)).toBeCloseTo(plane(x, y), 10);
    }
    expect(interpolateHeight(m, 100, 60)).toBeCloseTo(plane(100, 60), 10);
  });

  it("is exact for a bilinear (saddle) surface within a cell", () => {
    const m: HeightMap = { originX: 10, originY: 20, stepX: 10, stepY: 5, cols: 2, rows: 2, z: [[0, 1], [2, 5]] };
    // f = x' + 2y' + 2x'y' in normalised coordinates
    expect(interpolateHeight(m, 15, 22.5)).toBeCloseTo(0.5 + 1 + 0.5, 12);
    expect(interpolateHeight(m, 12, 21)).toBeCloseTo(0.2 + 0.4 + 2 * 0.2 * 0.2, 12);
  });

  it("clamps outside the grid", () => {
    const m = planeMap();
    expect(interpolateHeight(m, -50, -50)).toBeCloseTo(plane(0, 0), 12);
    expect(interpolateHeight(m, 500, 30)).toBeCloseTo(plane(100, 30), 12);
    expect(interpolateHeight(m, 50, 1000)).toBeCloseTo(plane(50, 60), 12);
  });

  it("handles single-row / single-point maps", () => {
    expect(interpolateHeight({ originX: 0, originY: 0, stepX: 0, stepY: 0, cols: 1, rows: 1, z: [[0.3]] }, 5, 5)).toBe(0.3);
    const row: HeightMap = { originX: 0, originY: 0, stepX: 10, stepY: 0, cols: 2, rows: 1, z: [[0, 1]] };
    expect(interpolateHeight(row, 5, 99)).toBeCloseTo(0.5, 12);
  });
});

describe("applyHeightMap", () => {
  const map = planeMap();
  const prog = ["(test job)", "G21 G90", "M3 S10000", "G0 Z5", "G0 X10 Y10", "G1 Z-1 F300", "G1 X60.5 Y35", "X80 ; modal G1 without G word", "Y50", "G0 Z5", "M5", "M30"].join("\n");

  it("adds exactly the plane offset to every point, splits segments, keeps non-motion lines", () => {
    const out = applyHeightMap(prog, map, { segmentLength: 2 });
    const lines = out.split("\n");
    expect(lines[0]).toBe("(test job)");
    expect(lines).toContain("M3 S10000");
    expect(lines).toContain("M5");
    expect(lines[lines.length - 1]).toBe("M30");
    expect(out).toContain("; modal G1 without G word");
    expect(out).toContain("F300");
    const moves = extractMoves(out);
    const feeds = moves.filter((m) => m.kind === "feed");
    for (const m of feeds) {
      // programmed depth -1 everywhere after the plunge
      near(m.to.z, -1 + plane(m.to.x, m.to.y));
      expect(Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y)).toBeLessThanOrEqual(2 + 1e-3);
    }
    // segment counts: 60.5-10,35-10 => len 56.3 => 29 segments; then 19.5 => 10; then 15 => 8
    expect(feeds.length).toBe(1 + 29 + 10 + 8);
    // end points preserved
    expect(feeds[feeds.length - 1].to.x).toBeCloseTo(80, 6);
    expect(feeds[feeds.length - 1].to.y).toBeCloseTo(50, 6);
    // rapids are compensated at their endpoint
    const lastRapid = moves[moves.length - 1];
    near(lastRapid.to.z, 5 + plane(80, 50));
  });

  it("handles G91 (incremental) programs identically", () => {
    const rel = ["G21 G90", "G0 Z5", "G0 X10 Y10", "G1 Z-1 F300", "G91", "G1 X50.5 Y25", "X19.5", "Y15", "G90", "G0 Z5"].join("\n");
    const absOut = extractMoves(applyHeightMap(prog, map, { segmentLength: 2 }), undefined).filter((m) => m.kind === "feed");
    const relOut = applyHeightMap(rel, map, { segmentLength: 2 });
    expect(relOut).toContain("G91");
    const relMoves = extractMoves(relOut).filter((m) => m.kind === "feed");
    expect(relMoves.length).toBe(absOut.length);
    relMoves.forEach((m, i) => {
      expect(m.to.x).toBeCloseTo(absOut[i].to.x, 2);
      expect(m.to.y).toBeCloseTo(absOut[i].to.y, 2);
      expect(m.to.z).toBeCloseTo(absOut[i].to.z, 2);
    });
  });

  it("linearises arcs, then compensates", () => {
    const g = ["G21 G90 G17", "G0 X70 Y30", "G1 Z-2 F200", "G2 X30 Y30 I-20 J0", "G3 X70 Y30 R20", "G0 Z5"].join("\n");
    const out = applyHeightMap(g, map, { segmentLength: 1 });
    expect(out).not.toMatch(/G[23] /);
    const feeds = extractMoves(out).filter((m) => m.kind === "feed" && m.from.z < 0 && m.to.z < 0);
    const arcPts = feeds.slice(1);
    expect(arcPts.length).toBeGreaterThan(100);
    for (const m of arcPts) {
      near(Math.hypot(m.to.x - 50, m.to.y - 30), 20);
      near(m.to.z, -2 + plane(m.to.x, m.to.y));
      expect(Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y)).toBeLessThanOrEqual(1 + 1e-3);
    }
    // G2 from (70,30) around (50,30) clockwise goes through y < 30 first
    expect(arcPts[5].to.y).toBeLessThan(30);
    // G3 R20 back goes through y < 30 as well (CCW from the left point)
    const half = arcPts.findIndex((m) => Math.abs(m.to.x - 30) < 1e-6);
    expect(arcPts[half + 5].to.y).toBeLessThan(30);
  });

  it("converts the offset for inch programs", () => {
    const g = ["G20 G90", "G0 X1 Y1", "G1 Z-0.1 F10", "G1 X2"].join("\n");
    const out = applyHeightMap(g, map, { segmentLength: 25.4 });
    const feeds = extractMoves(out).filter((m) => m.kind === "feed");
    expect(feeds).toHaveLength(2);
    const last = feeds[1].to;
    expect(last.x).toBe(2);
    expect(last.z).toBeCloseTo(-0.1 + plane(50.8, 25.4) / 25.4, 4);
  });

  it("leaves lines without motion and special moves untouched", () => {
    const g = ["%", "G21 G90", "G4 P1", "G53 G0 Z-1", "G10 L20 P0 X0", "T1 M6", "G1 F500", ""].join("\n");
    expect(applyHeightMap(g, map)).toBe(g);
  });

  it("rejects a bad segment length", () => {
    expect(() => applyHeightMap("G1 X1", map, { segmentLength: 0 })).toThrow(/segmentLength/);
  });
});
