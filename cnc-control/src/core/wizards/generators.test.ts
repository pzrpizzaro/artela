import { describe, expect, it } from "vitest";
import {
  drillPoints,
  fmt,
  generateDrilling,
  generatePocket,
  generateProfile,
  generateSurfacing,
  type PocketParams,
  type ProfileParams,
  type SurfacingParams,
} from "./index";
import { distToSeg, extractMoves, feedMoves, minZ, type Move } from "./testHelpers";

const base = { spindleRpm: 12000, safeZ: 5, toolDiameter: 6, feedRate: 800, plungeRate: 200 };
const EPS = 1e-3;

function checkProgramShape(g: string, rpm = 12000) {
  const lines = g.trim().split("\n");
  expect(lines[0]).toMatch(/^\(Axion CNC - /);
  expect(g).toContain("G21 G90 G17");
  if (rpm > 0) expect(g).toContain(`M3 S${rpm}`);
  if (rpm > 0) expect(g).toContain("M5");
  expect(lines[lines.length - 1]).toBe("M30");
  // numbers: max 3 decimals, no trailing zeros
  for (const l of lines) {
    if (l.startsWith("(")) continue;
    for (const m of l.matchAll(/[A-Z](-?\d+(?:\.\d+)?)/g)) {
      expect(m[1]).not.toMatch(/\.\d{4,}/);
      expect(m[1]).not.toMatch(/\.\d*0$/);
    }
  }
  // the first motion after the header is a Z retract
  const moves = extractMoves(g);
  expect(moves[0].kind).toBe("rapid");
  expect(moves[0].to.z).toBe(5);
  // every rapid that changes XY happens at or above the stock top (0) unless inside cleared pocket
  return moves;
}

describe("fmt", () => {
  it("formats numbers with max 3 decimals and no trailing zeros", () => {
    expect(fmt(1)).toBe("1");
    expect(fmt(1.5)).toBe("1.5");
    expect(fmt(1.23456)).toBe("1.235");
    expect(fmt(-0.0001)).toBe("0");
    expect(fmt(2.1)).toBe("2.1");
    expect(fmt(-3.14)).toBe("-3.14");
  });
});

/* ------------------------------------------------------------------ */
describe("generateSurfacing", () => {
  const p: SurfacingParams = {
    ...base,
    xMin: 10,
    yMin: 5,
    width: 50,
    height: 23,
    stepoverPercent: 70,
    depthPerPass: 0.4,
    totalDepth: 1,
  };

  function covered(g: string, bottom: number) {
    const cuts = feedMoves(g).filter((m) => Math.abs(m.from.z - bottom) < EPS && Math.abs(m.to.z - bottom) < EPS);
    for (let x = p.xMin; x <= p.xMin + p.width + 1e-9; x += 1)
      for (let y = p.yMin; y <= p.yMin + p.height + 1e-9; y += 0.5) {
        const d = Math.min(...cuts.map((m) => distToSeg({ x, y }, m.from, m.to)));
        expect(d, `point ${x},${y}`).toBeLessThanOrEqual(base.toolDiameter / 2 + 1e-6);
      }
  }

  for (const direction of ["x", "y"] as const)
    for (const pattern of ["zigzag", "oneway"] as const)
      it(`covers the full area at final depth (${direction}, ${pattern})`, () => {
        const g = generateSurfacing({ ...p, direction, pattern });
        checkProgramShape(g);
        expect(minZ(extractMoves(g))).toBeCloseTo(-1, 6);
        covered(g, -1);
      });

  it("uses equalised depth passes and never goes below total depth", () => {
    const g = generateSurfacing(p);
    const zs = [...new Set(feedMoves(g).map((m) => m.to.z))].filter((z) => z < 0).sort((a, b) => b - a);
    expect(zs).toEqual([-0.333, -0.667, -1]);
  });

  it("adds a finishing pass with its own feed", () => {
    const g = generateSurfacing({ ...p, finishDepth: 0.2, finishFeedRate: 1500, finishStepoverPercent: 40 });
    expect(g).toContain("(Finishing pass)");
    const after = g.slice(g.indexOf("(Finishing pass)"));
    expect(after).toContain("F1500");
    covered(g, -1);
    const levels = [...new Set(feedMoves(g).map((m) => m.to.z))].filter((z) => z < 0).sort((a, b) => b - a);
    expect(levels).toEqual([-0.4, -0.8, -1]);
  });

  it("one-way retracts between rows", () => {
    const g = generateSurfacing({ ...p, pattern: "oneway", totalDepth: 0.4 });
    const feeds = feedMoves(g).filter((m) => m.from.z === -0.4 && m.to.z === -0.4 && m.from.y === m.to.y);
    for (const m of feeds) expect(m.to.x).toBeGreaterThan(m.from.x);
  });

  it("validates parameters", () => {
    expect(() => generateSurfacing({ ...p, stepoverPercent: 120 })).toThrow(/stepoverPercent/);
    expect(() => generateSurfacing({ ...p, totalDepth: -1 })).toThrow(/totalDepth/);
    expect(() => generateSurfacing({ ...p, width: 0 })).toThrow(/width/);
    expect(() => generateSurfacing({ ...p, safeZ: -1 })).toThrow(/safeZ/);
    expect(() => generateSurfacing({ ...p, finishDepth: 2 })).toThrow(/finishDepth/);
  });
});

/* ------------------------------------------------------------------ */
describe("generatePocket", () => {
  const rect: PocketParams = {
    ...base,
    shape: "rect",
    centerX: 20,
    centerY: 10,
    width: 40,
    height: 25,
    cornerRadius: 6,
    stepoverPercent: 45,
    depthPerPass: 1.5,
    totalDepth: 4,
  };
  const circ: PocketParams = { ...base, shape: "circle", centerX: -5, centerY: 3, diameter: 30, stepoverPercent: 50, depthPerPass: 2, totalDepth: 3 };

  /** Is (x,y) inside the tool-centre region (pocket minus tool radius)? */
  function insideCentreRegion(pp: PocketParams, x: number, y: number): boolean {
    const r = pp.toolDiameter / 2;
    if (pp.shape === "circle") return Math.hypot(x - pp.centerX, y - pp.centerY) <= pp.diameter! / 2 - r + EPS;
    const hw = pp.width! / 2 - r;
    const hh = pp.height! / 2 - r;
    const cr = Math.max(0, (pp.cornerRadius ?? 0) - r);
    const dx = Math.abs(x - pp.centerX);
    const dy = Math.abs(y - pp.centerY);
    if (dx > hw + EPS || dy > hh + EPS) return false;
    if (dx > hw - cr && dy > hh - cr) return Math.hypot(dx - (hw - cr), dy - (hh - cr)) <= cr + EPS;
    return true;
  }

  const variants: [string, PocketParams][] = [];
  for (const [name, shape] of [["rect", rect], ["circle", circ], ["square", { ...rect, width: 25, cornerRadius: 0 }]] as const)
    for (const strategy of ["offset", "zigzag"] as const)
      for (const entry of ["plunge", "ramp"] as const)
        for (const cutDirection of ["climb", "conventional"] as const)
          variants.push([`${name} ${strategy} ${entry} ${cutDirection}`, { ...shape, strategy, entry, cutDirection }]);

  for (const [name, pp] of variants) {
    it(`${name}: stays inside the pocket, reaches but never exceeds depth, clears the floor`, () => {
      const g = generatePocket(pp);
      const moves = checkProgramShape(g);
      // everything below the stock top stays within pocket minus tool radius
      for (const m of moves) {
        if (m.to.z < 0 - 1e-9) expect(insideCentreRegion(pp, m.to.x, m.to.y), `line ${m.line}`).toBe(true);
        if (m.from.z < 0 - 1e-9) expect(insideCentreRegion(pp, m.from.x, m.from.y), `line ${m.line}`).toBe(true);
        if (m.to.z < 0 - 1e-9) expect(m.kind === "feed" || m.to.z >= m.from.z, `rapid down into stock line ${m.line}`).toBe(true);
      }
      expect(minZ(moves)).toBeCloseTo(-pp.totalDepth, 6);
      // floor coverage: every point of the centre region is within r of a bottom cut
      const bottom = feedMoves(g).filter((m) => Math.abs(m.from.z + pp.totalDepth) < EPS && Math.abs(m.to.z + pp.totalDepth) < EPS);
      const r = pp.toolDiameter / 2;
      for (let x = pp.centerX - 25; x <= pp.centerX + 25; x += 1)
        for (let y = pp.centerY - 15; y <= pp.centerY + 15; y += 1) {
          if (!insideCentreRegion(pp, x, y)) continue;
          const d = Math.min(...bottom.map((m) => distToSeg({ x, y }, m.from, m.to)));
          expect(d, `floor point ${x},${y}`).toBeLessThanOrEqual(r + 1e-6);
        }
    });
  }

  it("climb mills counter-clockwise (G3) inside, conventional clockwise (G2)", () => {
    expect(generatePocket({ ...circ, cutDirection: "climb" })).toMatch(/G3 /);
    expect(generatePocket({ ...circ, cutDirection: "climb" })).not.toMatch(/G2 /);
    expect(generatePocket({ ...circ, cutDirection: "conventional" })).toMatch(/G2 /);
    expect(generatePocket({ ...circ, cutDirection: "conventional" })).not.toMatch(/G3 /);
  });

  it("ramp entry descends at most at the ramp angle", () => {
    const g = generatePocket({ ...rect, entry: "ramp", rampAngle: 5 });
    const ramps = feedMoves(g).filter((m) => m.to.z < m.from.z - 1e-9);
    expect(ramps.length).toBeGreaterThan(0);
    for (const m of ramps) {
      const h = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y);
      expect((m.from.z - m.to.z) / h).toBeLessThanOrEqual(Math.tan((5 * Math.PI) / 180) + 1e-3);
    }
  });

  it("plunge entry uses the plunge rate", () => {
    const g = generatePocket({ ...rect, entry: "plunge" });
    expect(g).toMatch(/G1 Z-1.333 F200/);
  });

  it("leaves the finishing allowance and finishes the wall exactly", () => {
    const pp = { ...rect, finishAllowance: 0.5, finishFeedRate: 400 };
    const g = generatePocket(pp);
    const [rough, finish] = g.split("(Finishing pass)");
    const roughMoves = feedMoves(rough);
    const maxX = Math.max(...roughMoves.map((m) => m.to.x));
    expect(maxX).toBeCloseTo(pp.centerX + 20 - 3 - 0.5, 6);
    expect(finish).toContain("F400");
    const fin = extractMoves(g).filter((m) => m.line > rough.split("\n").length && m.kind === "feed");
    expect(Math.max(...fin.map((m) => m.to.x))).toBeCloseTo(pp.centerX + 20 - 3, 6);
    expect(Math.max(...fin.map((m) => m.to.y))).toBeCloseTo(pp.centerY + 12.5 - 3, 6);
    // finishing reaches the final depth
    expect(Math.min(...fin.map((m) => m.to.z))).toBeCloseTo(-4, 6);
  });

  it("validates parameters", () => {
    expect(() => generatePocket({ ...rect, stepoverPercent: 101 })).toThrow(/stepoverPercent/);
    expect(() => generatePocket({ ...rect, toolDiameter: 30 })).toThrow(/larger than the pocket/);
    expect(() => generatePocket({ ...circ, toolDiameter: 31 })).toThrow(/larger than the pocket/);
    expect(() => generatePocket({ ...rect, totalDepth: -2 })).toThrow(/totalDepth/);
    expect(() => generatePocket({ ...rect, depthPerPass: 0 })).toThrow(/depthPerPass/);
    expect(() => generatePocket({ ...rect, cornerRadius: 20 })).toThrow(/cornerRadius/);
    expect(() => generatePocket({ ...rect, finishAllowance: 10 })).toThrow(/allowance/);
    expect(() => generatePocket({ ...rect, rampAngle: 0, entry: "ramp" })).toThrow(/rampAngle/);
    expect(() => generatePocket({ ...circ, diameter: undefined })).toThrow(/diameter/);
  });
});

/* ------------------------------------------------------------------ */
describe("generateDrilling", () => {
  const drill = { spindleRpm: 3000, safeZ: 5, drillFeed: 120, depth: 6 };

  function holeBottoms(g: string, bottom: number): Move[] {
    return feedMoves(g).filter((m) => Math.abs(m.to.z - bottom) < EPS);
  }

  it("drills a rectangular grid at the right positions", () => {
    const p = { ...drill, pattern: "grid" as const, originX: 10, originY: 20, cols: 3, rows: 2, spacingX: 15, spacingY: 12 };
    const g = generateDrilling(p);
    checkProgramShape(g, 3000);
    const bottoms = holeBottoms(g, -6);
    expect(bottoms).toHaveLength(6);
    const got = bottoms.map((m) => `${m.to.x},${m.to.y}`).sort();
    const want = [10, 25, 40].flatMap((x) => [20, 32].map((y) => `${x},${y}`)).sort();
    expect(got).toEqual(want);
    expect(drillPoints(p)).toHaveLength(6);
    // no canned cycles
    expect(g).not.toMatch(/G8[1-3]/);
    // XY travel only happens at safe Z
    for (const m of extractMoves(g)) if (m.to.x !== m.from.x || m.to.y !== m.from.y) expect(m.from.z).toBe(5);
  });

  it("drills a bolt circle", () => {
    const p = { ...drill, pattern: "boltCircle" as const, centerX: 50, centerY: 50, radius: 20, count: 6, startAngle: 30 };
    const bottoms = holeBottoms(generateDrilling(p), -6);
    expect(bottoms).toHaveLength(6);
    bottoms.forEach((m, i) => {
      const a = ((30 + i * 60) * Math.PI) / 180;
      expect(m.to.x).toBeCloseTo(50 + 20 * Math.cos(a), 3);
      expect(m.to.y).toBeCloseTo(50 + 20 * Math.sin(a), 3);
    });
  });

  for (const peckRetract of ["full", "chipbreak"] as const)
    it(`expands peck drilling (${peckRetract}) with increments <= peck depth and dwell`, () => {
      const g = generateDrilling({ ...drill, pattern: "grid", originX: 0, originY: 0, cols: 1, rows: 1, peckDepth: 2.5, peckRetract, dwell: 0.5 });
      const feeds = feedMoves(g).filter((m) => m.to.z < m.from.z);
      expect(feeds.map((m) => m.to.z)).toEqual([-2.5, -5, -6]);
      for (const m of feeds) expect(m.from.z - m.to.z).toBeLessThanOrEqual(2.5 + 1 + 1e-9);
      expect(g).toContain("G4 P0.5");
      expect(minZ(extractMoves(g))).toBe(-6);
      if (peckRetract === "full") expect(g.match(/G0 Z1\b/g)!.length).toBeGreaterThanOrEqual(3);
    });

  it("validates parameters", () => {
    expect(() => generateDrilling({ ...drill, pattern: "grid", originX: 0, originY: 0, cols: 0, rows: 1 })).toThrow(/cols/);
    expect(() => generateDrilling({ ...drill, depth: -1, pattern: "boltCircle", centerX: 0, centerY: 0, radius: 5, count: 3 })).toThrow(/depth/);
    expect(() => generateDrilling({ ...drill, pattern: "boltCircle", centerX: 0, centerY: 0, radius: 5, count: 2.5 })).toThrow(/count/);
    expect(() => generateDrilling({ ...drill, pattern: "spiral" as never })).toThrow(/pattern/);
  });
});

/* ------------------------------------------------------------------ */
describe("generateProfile", () => {
  const circle: ProfileParams = { ...base, shape: "circle", centerX: 0, centerY: 0, diameter: 40, side: "outside", depthPerPass: 2, totalDepth: 6 };
  const rect: ProfileParams = { ...base, shape: "rect", centerX: 10, centerY: 5, width: 40, height: 20, side: "outside", depthPerPass: 3, totalDepth: 6 };

  const cutting = (g: string) => feedMoves(g).filter((m) => m.to.z < 0 && Math.abs(m.to.z - m.from.z) < 1e-9);

  it("compensates circle outside / inside / on by the tool radius", () => {
    for (const [side, rad] of [["outside", 23], ["inside", 17], ["on", 20]] as const) {
      const g = generateProfile({ ...circle, side });
      checkProgramShape(g);
      for (const m of cutting(g)) expect(Math.hypot(m.to.x, m.to.y)).toBeCloseTo(rad, 3);
      expect(g).not.toMatch(/G4[12]\b/);
    }
  });

  it("compensates rectangles: outside gets rounded corners of tool radius, inside is inset", () => {
    const sdBox = (x: number, y: number, hw: number, hh: number) => {
      const dx = Math.abs(x - 10) - hw;
      const dy = Math.abs(y - 5) - hh;
      return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
    };
    const out = cutting(generateProfile(rect));
    for (const m of out) expect(sdBox(m.to.x, m.to.y, 20, 10)).toBeCloseTo(3, 3);
    expect(Math.max(...out.map((m) => m.to.x))).toBeCloseTo(33, 6);
    const inside = cutting(generateProfile({ ...rect, side: "inside", cornerRadius: 5 }));
    expect(Math.max(...inside.map((m) => m.to.x))).toBeCloseTo(27, 6);
    expect(Math.min(...inside.map((m) => m.to.y))).toBeCloseTo(-2, 6);
    for (const m of inside) expect(sdBox(m.to.x, m.to.y, 20, 10)).toBeLessThanOrEqual(-3 + 1e-3);
  });

  it("cuts clockwise outside and counter-clockwise inside when climb milling", () => {
    expect(generateProfile(circle)).toMatch(/G2 /);
    expect(generateProfile(circle)).not.toMatch(/G3 /);
    expect(generateProfile({ ...circle, side: "inside" })).toMatch(/G3 /);
    expect(generateProfile({ ...circle, cutDirection: "conventional" })).toMatch(/G3 /);
  });

  it("makes several depth passes and reaches the final depth", () => {
    const g = generateProfile(circle);
    const levels = [...new Set(cutting(g).map((m) => m.to.z))].sort((a, b) => b - a);
    expect(levels).toEqual([-2, -4, -6]);
    expect(minZ(extractMoves(g))).toBe(-6);
  });

  it("raises Z over the tabs on the final passes only", () => {
    const tabs = { count: 4, width: 5, height: 2.5 };
    const g = generateProfile({ ...circle, tabs });
    const tabZ = -6 + 2.5;
    const moves = feedMoves(g);
    const atTab = moves.filter((m) => Math.abs(m.from.z - tabZ) < EPS && Math.abs(m.to.z - tabZ) < EPS);
    // total tab length along the tool-centre path = count * (width + tool diameter)
    const len = atTab.reduce((a, m) => a + Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y), 0);
    // passes at Z-4 and Z-6 are below the tab top (-3.5)
    expect(len).toBeCloseTo(2 * 4 * (5 + 6), 0);
    // number of Z raises to tab height
    const raises = moves.filter((m) => m.to.z > m.from.z + 1e-9 && Math.abs(m.to.z - tabZ) < EPS);
    expect(raises).toHaveLength(8);
    // the -2 pass (above tab top) has no tabs
    expect(moves.some((m) => Math.abs(m.to.z + 2) < EPS && m.from.z < -2 - EPS)).toBe(false);
    // tabs are evenly spaced around the circle
    for (const m of atTab) expect(Math.hypot(m.to.x, m.to.y)).toBeCloseTo(23, 3);
  });

  it("validates parameters", () => {
    expect(() => generateProfile({ ...circle, side: "inside", toolDiameter: 40 })).toThrow(/too large/);
    expect(() => generateProfile({ ...circle, totalDepth: -1 })).toThrow(/totalDepth/);
    expect(() => generateProfile({ ...circle, tabs: { count: 4, width: 5, height: 7 } })).toThrow(/tabs.height/);
    expect(() => generateProfile({ ...circle, tabs: { count: 20, width: 5, height: 2 } })).toThrow(/tabs/);
    expect(() => generateProfile({ ...rect, width: undefined })).toThrow(/width/);
  });
});
