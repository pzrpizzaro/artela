import { describe, expect, it } from "vitest";
import type { AxisPosition, Toolpath, ToolpathSegment } from "../types";
import { initialModalState, interpret, parseProgram, PECK_CLEARANCE } from "./index";

function last(tp: Toolpath): AxisPosition {
  return tp.segments[tp.segments.length - 1].to;
}
function onLine(tp: Toolpath, n: number): ToolpathSegment[] {
  return tp.segments.filter((s) => s.lineNumber === n);
}
function expectPos(p: AxisPosition, x: number, y: number, z: number) {
  expect(p.x).toBeCloseTo(x, 6);
  expect(p.y).toBeCloseTo(y, 6);
  expect(p.z).toBeCloseTo(z, 6);
}
function segLen(s: ToolpathSegment): number {
  return Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y, s.to.z - s.from.z);
}
function pathLen(segs: ToolpathSegment[]): number {
  return segs.reduce((a, s) => a + segLen(s), 0);
}
/** All points of the given segments lie at distance r from (cu,cv) in the given plane coordinates. */
function expectOnCircle(
  segs: ToolpathSegment[],
  u: "x" | "y" | "z",
  v: "x" | "y" | "z",
  cu: number,
  cv: number,
  r: number,
) {
  for (const s of segs) {
    for (const p of [s.from, s.to]) {
      expect(Math.abs(Math.hypot(p[u] - cu, p[v] - cv) - r)).toBeLessThan(1e-6);
    }
  }
}
function expectContinuous(segs: ToolpathSegment[]) {
  for (let i = 1; i < segs.length; i++) {
    expect(segs[i].from).toEqual(segs[i - 1].to);
  }
}

describe("initialModalState", () => {
  it("returns sane power-on defaults", () => {
    expect(initialModalState()).toEqual({
      motion: "G0",
      wcs: "G54",
      plane: "G17",
      units: "G21",
      distance: "G90",
      arcDistance: "G91.1",
      feedMode: "G94",
      spindle: "M5",
      coolant: "M9",
      tool: 0,
      feed: 0,
      spindleSpeed: 0,
    });
  });
});

describe("linear moves", () => {
  it("produces rapid and feed segments with line numbers and feeds", () => {
    const tp = interpret("G0 X10 Y5\nG1 Z-1 F100\nG1 X20\n");
    expect(tp.segments).toHaveLength(3);
    expect(tp.segments.map((s) => s.kind)).toEqual(["rapid", "feed", "feed"]);
    expect(tp.segments.map((s) => s.lineNumber)).toEqual([1, 2, 3]);
    expectPos(tp.segments[0].from, 0, 0, 0);
    expectPos(tp.segments[0].to, 10, 5, 0);
    expectPos(tp.segments[1].to, 10, 5, -1);
    expectPos(last(tp), 20, 5, -1);
    expect(tp.segments[1].feed).toBe(100);
    expect(tp.segments[2].feed).toBe(100);
    expect(tp.segments[0].feed).toBe(5000);
    expectContinuous(tp.segments);
    expect(tp.stats.lineCount).toBe(3);
    expect(tp.stats.motionLineCount).toBe(3);
  });

  it("uses modal motion for axis-only lines", () => {
    const tp = interpret("G1 F200\nX5\nY5\nG0\nZ3");
    expect(tp.segments.map((s) => s.kind)).toEqual(["feed", "feed", "rapid"]);
    expectPos(last(tp), 5, 5, 3);
  });

  it("accepts input that was already parsed", () => {
    const tp = interpret(parseProgram("G1 X1 F10"));
    expectPos(last(tp), 1, 0, 0);
  });

  it("honours opts.start", () => {
    const tp = interpret("G91 G0 X1", { start: { x: 10, y: 20, z: 30 } });
    expectPos(tp.segments[0].from, 10, 20, 30);
    expectPos(last(tp), 11, 20, 30);
  });

  it("skips zero-length moves", () => {
    const tp = interpret("G0 X0 Y0 Z0\nG1 X0 F100");
    expect(tp.segments).toHaveLength(0);
    expect(tp.stats.motionLineCount).toBe(0);
  });

  it("treats G38.x probe moves as feed moves", () => {
    const tp = interpret("G38.2 Z-10 F50\nG38.4 Z0");
    expect(tp.segments.map((s) => s.kind)).toEqual(["feed", "feed"]);
    expect(tp.segments[0].feed).toBe(50);
    expect(tp.finalState.motion).toBe("G38.2");
  });
});

describe("units and distance modes", () => {
  it("converts inch programs to mm (positions and feed)", () => {
    const tp = interpret("G20\nG0 X1 Y2\nG1 Z-0.1 F10");
    expectPos(tp.segments[0].to, 25.4, 50.8, 0);
    expectPos(last(tp), 25.4, 50.8, -2.54);
    expect(tp.segments[1].feed).toBeCloseTo(254, 9);
    expect(tp.finalState.units).toBe("G20");
    expect(tp.finalState.feed).toBeCloseTo(254, 9);
  });

  it("applies G20/G21 on the same line before the move", () => {
    const tp = interpret("G20 G0 X1\nG21 G0 X1");
    expect(tp.segments[0].to.x).toBeCloseTo(25.4, 9);
    expect(tp.segments[1].to.x).toBeCloseTo(1, 9);
  });

  it("does not convert rotary axes in inch mode", () => {
    const tp = interpret("G20 G0 X1 A90");
    expect(last(tp).a).toBe(90);
  });

  it("handles incremental mode G91", () => {
    const tp = interpret("G91\nG0 X10\nG0 X10 Y5\nG1 Z-2 F100\nG90\nG0 X0");
    expectPos(tp.segments[0].to, 10, 0, 0);
    expectPos(tp.segments[1].to, 20, 5, 0);
    expectPos(tp.segments[2].to, 20, 5, -2);
    expectPos(last(tp), 0, 5, -2);
    expect(tp.finalState.distance).toBe("G90");
  });

  it("incremental inch moves", () => {
    const tp = interpret("G20 G91 G0 X1\nX1");
    expect(last(tp).x).toBeCloseTo(50.8, 9);
  });
});

describe("arcs", () => {
  it("G2 IJK semicircle in XY: endpoints, radius, direction, chord length", () => {
    const tp = interpret("G2 X10 Y0 I5 J0 F100");
    const s = tp.segments;
    expect(s.every((x) => x.kind === "arc-cw")).toBe(true);
    expectPos(s[0].from, 0, 0, 0);
    expectPos(last(tp), 10, 0, 0);
    expectOnCircle(s, "x", "y", 5, 0, 5);
    expectContinuous(s);
    // CW from (0,0) to (10,0) around (5,0) goes over the top
    expect(s[Math.floor(s.length / 2)].to.y).toBeGreaterThan(4);
    for (const seg of s) expect(segLen(seg)).toBeLessThanOrEqual(0.5 + 1e-9);
    expect(s.length).toBe(Math.ceil((Math.PI * 5) / 0.5));
    expect(pathLen(s)).toBeCloseTo(Math.PI * 5, 1);
  });

  it("G3 IJK semicircle goes the other way", () => {
    const tp = interpret("G3 X10 Y0 I5 J0 F100");
    const s = tp.segments;
    expect(s.every((x) => x.kind === "arc-ccw")).toBe(true);
    expect(s[Math.floor(s.length / 2)].to.y).toBeLessThan(-4);
    expectOnCircle(s, "x", "y", 5, 0, 5);
    expectPos(last(tp), 10, 0, 0);
  });

  it("honours arcResolution and keeps a minimum segment count", () => {
    const fine = interpret("G2 X10 Y0 I5 J0 F100", { arcResolution: 0.1 });
    expect(fine.segments.length).toBe(Math.ceil((Math.PI * 5) / 0.1));
    const coarse = interpret("G2 X10 Y0 I5 J0 F100", { arcResolution: 1000 });
    expect(coarse.segments.length).toBeGreaterThanOrEqual(6);
    const tiny = interpret("G2 X0.02 Y0 I0.01 J0 F100");
    expect(tiny.segments.length).toBeGreaterThanOrEqual(6);
    expectOnCircle(tiny.segments, "x", "y", 0.01, 0, 0.01);
  });

  it("R-format arc, short (positive R) and long (negative R)", () => {
    const shortArc = interpret("G2 X10 Y10 R10 F100");
    expectOnCircle(shortArc.segments, "x", "y", 10, 0, 10);
    expectPos(last(shortArc), 10, 10, 0);
    expect(pathLen(shortArc.segments)).toBeCloseTo((Math.PI / 2) * 10, 1);

    const longArc = interpret("G2 X10 Y10 R-10 F100");
    expectOnCircle(longArc.segments, "x", "y", 0, 10, 10);
    expectPos(last(longArc), 10, 10, 0);
    expect(pathLen(longArc.segments)).toBeCloseTo(1.5 * Math.PI * 10, 0);

    const ccw = interpret("G3 X10 Y10 R10 F100");
    expectOnCircle(ccw.segments, "x", "y", 0, 10, 10);
  });

  it("R-format arc in inches", () => {
    const tp = interpret("G20 G2 X1 Y1 R1 F10");
    expectOnCircle(tp.segments, "x", "y", 25.4, 0, 25.4);
    expectPos(last(tp), 25.4, 25.4, 0);
  });

  it("warns when R is too small for the endpoints", () => {
    const tp = interpret("G2 X10 Y0 R2 F100");
    expect(tp.stats.warnings.some((w) => /radius/i.test(w))).toBe(true);
    expectPos(last(tp), 10, 0, 0);
  });

  it("warns on R-format full circle", () => {
    const tp = interpret("G2 X0 Y0 R5 F100");
    expect(tp.segments).toHaveLength(0);
    expect(tp.stats.warnings.length).toBeGreaterThan(0);
  });

  it("full circle with IJK", () => {
    const tp = interpret("G0 X10 Y0\nG2 X10 Y0 I-10 J0 F100");
    const arc = onLine(tp, 2);
    expectOnCircle(arc, "x", "y", 0, 0, 10);
    expectPos(arc[arc.length - 1].to, 10, 0, 0);
    expect(pathLen(arc)).toBeCloseTo(2 * Math.PI * 10, 1);
    // the arc visits all four quadrants
    expect(Math.min(...arc.map((s) => s.to.x))).toBeLessThan(-9.9);
    expect(Math.min(...arc.map((s) => s.to.y))).toBeLessThan(-9.9);
    expect(Math.max(...arc.map((s) => s.to.y))).toBeGreaterThan(9.9);
    // bounds include the whole circle
    expect(tp.stats.cutBounds.min.x).toBeCloseTo(-10, 2);
    expect(tp.stats.cutBounds.max.y).toBeCloseTo(10, 2);
  });

  it("supports P turns for multiple revolutions", () => {
    const tp = interpret("G0 X5\nG3 X5 Y0 I-5 J0 Z-2 P2 F100");
    const arc = onLine(tp, 2);
    expect(pathLen(arc)).toBeGreaterThan(4 * Math.PI * 5 - 0.5);
    expect(last(tp).z).toBeCloseTo(-2, 9);
  });

  it("helical arcs interpolate the linear axis", () => {
    const tp = interpret("G0 X5\nG17 G3 X5 Y0 Z-3 I-5 J0 F100");
    const arc = onLine(tp, 2);
    expectOnCircle(arc, "x", "y", 0, 0, 5);
    expectPos(arc[arc.length - 1].to, 5, 0, -3);
    // z decreases monotonically and linearly with angle
    for (let i = 1; i < arc.length; i++) expect(arc[i].to.z).toBeLessThan(arc[i - 1].to.z);
    // z is proportional to the angle travelled
    for (const seg of arc) {
      const p = seg.to;
      let ang = Math.atan2(p.y, p.x);
      if (ang < -1e-9) ang += 2 * Math.PI;
      if (seg === arc[arc.length - 1]) ang = 2 * Math.PI;
      expect(p.z).toBeCloseTo((-3 * ang) / (2 * Math.PI), 6);
    }
  });

  it("G18 (ZX) plane arcs", () => {
    const tp = interpret("G18 G2 X10 Z0 I5 K0 F100");
    const s = tp.segments;
    expectOnCircle(s, "x", "z", 5, 0, 5);
    for (const seg of s) expect(seg.to.y).toBe(0);
    expectPos(last(tp), 10, 0, 0);
    // G2 in G18 from X0 to X10 passes through Z-5 (RS274NGC: plane axes Z,X)
    expect(s[Math.floor(s.length / 2)].to.z).toBeLessThan(-4);
    const ccw = interpret("G18 G3 X10 Z0 I5 K0 F100");
    expect(ccw.segments[Math.floor(ccw.segments.length / 2)].to.z).toBeGreaterThan(4);
    expect(tp.finalState.plane).toBe("G18");
  });

  it("G18 helix moves Y", () => {
    const tp = interpret("G18 G2 X10 Z0 Y4 I5 K0 F100");
    expectOnCircle(tp.segments, "x", "z", 5, 0, 5);
    expectPos(last(tp), 10, 4, 0);
  });

  it("G19 (YZ) plane arcs", () => {
    const tp = interpret("G19 G2 Y10 Z0 J5 K0 F100");
    const s = tp.segments;
    expectOnCircle(s, "y", "z", 5, 0, 5);
    for (const seg of s) expect(seg.to.x).toBe(0);
    expectPos(last(tp), 0, 10, 0);
    expect(s[Math.floor(s.length / 2)].to.z).toBeGreaterThan(4);
    const r = interpret("G19 G2 Y10 Z10 R10 F100");
    expectPos(last(r), 0, 10, 10);
    expectOnCircle(r.segments, "y", "z", 10, 0, 10);
  });

  it("G90.1 absolute arc centers (with work offset)", () => {
    const tp = interpret("G90.1\nG2 X10 Y0 I5 J0 F100");
    expectOnCircle(tp.segments, "x", "y", 5, 0, 5);
    const off = interpret("G10 L2 P1 X100\nG0 X0 Y0\nG90.1 G2 X10 Y0 I5 J0 F100");
    expectOnCircle(onLine(off, 3), "x", "y", 105, 0, 5);
    expectPos(last(off), 110, 0, 0);
    expect(off.finalState.arcDistance).toBe("G90.1");
  });

  it("incremental arcs", () => {
    const tp = interpret("G0 X5 Y5\nG91 G2 X10 Y0 I5 J0 F100");
    expectOnCircle(onLine(tp, 2), "x", "y", 10, 5, 5);
    expectPos(last(tp), 15, 5, 0);
  });

  it("arcs in inch mode", () => {
    const tp = interpret("G20\nG2 X1 Y0 I0.5 J0 F10");
    expectOnCircle(tp.segments, "x", "y", 12.7, 0, 12.7);
    expect(last(tp).x).toBeCloseTo(25.4, 9);
    expect(tp.segments[0].feed).toBeCloseTo(254, 9);
  });

  it("warns about radius mismatch but still ends at the endpoint", () => {
    const tp = interpret("G2 X10 Y0 I4 J0 F100");
    expect(tp.stats.warnings.some((w) => /radius mismatch/.test(w))).toBe(true);
    expectPos(last(tp), 10, 0, 0);
  });

  it("small rounding mismatches do not warn", () => {
    const tp = interpret("G2 X10.001 Y0 I5 J0 F100");
    expect(tp.stats.warnings).toEqual([]);
  });
});

describe("canned cycles", () => {
  it("G81 with G98 returns to initial Z, repeats modally, G80 cancels", () => {
    const tp = interpret("G0 Z5\nG0 X0 Y0\nG98 G81 X10 Y10 Z-2 R1 F100\nX20\nG80\nG0 X0");
    const l3 = onLine(tp, 3);
    expect(l3.map((s) => s.kind)).toEqual(["rapid", "rapid", "feed", "rapid"]);
    expectPos(l3[0].to, 10, 10, 5);
    expectPos(l3[1].to, 10, 10, 1);
    expectPos(l3[2].to, 10, 10, -2);
    expectPos(l3[3].to, 10, 10, 5);
    expect(l3[2].feed).toBe(100);
    const l4 = onLine(tp, 4);
    expect(l4.map((s) => s.kind)).toEqual(["rapid", "rapid", "feed", "rapid"]);
    expectPos(l4[2].to, 20, 10, -2);
    expectPos(l4[3].to, 20, 10, 5);
    expectPos(last(tp), 0, 10, 5);
    expect(tp.finalState.motion).toBe("G0");
  });

  it("G81 with G99 returns to R plane", () => {
    const tp = interpret("G0 Z5\nG99 G81 X10 Y10 Z-2 R1 F100\nX20");
    expectPos(onLine(tp, 2).at(-1)!.to, 10, 10, 1);
    expectPos(last(tp), 20, 10, 1);
    expect(tp.finalState.motion).toBe("G80");
    expect(tp.finalState.cannedCycle).toBe("G81");
    expect(tp.finalState.retractMode).toBe("G99");
  });

  it("moves up to R first when starting below it", () => {
    const tp = interpret("G0 Z-1\nG98 G81 X5 Z-3 R2 F100");
    const l2 = onLine(tp, 2);
    expectPos(l2[0].to, 0, 0, 2);
    expectPos(l2[1].to, 5, 0, 2);
    expectPos(l2.at(-1)!.to, 5, 0, 2); // max(initial Z, R)
  });

  it("G82 adds the dwell time", () => {
    const a = interpret("G0 Z5\nG99 G81 X0 Y0 Z-3 R0 F100");
    const b = interpret("G0 Z5\nG99 G82 X0 Y0 Z-3 R0 P1.5 F100");
    expect(b.stats.estimatedSeconds - a.stats.estimatedSeconds).toBeCloseTo(1.5, 9);
  });

  it("G83 peck drilling retracts to R between pecks", () => {
    const tp = interpret("G0 X0 Y0 Z5\nG99 G83 X0 Y0 Z-3 R0 Q1 F100");
    const l2 = onLine(tp, 2);
    const feeds = l2.filter((s) => s.kind === "feed");
    expect(feeds.map((s) => s.to.z)).toEqual([-1, -2, -3]);
    expect(feeds[1].from.z).toBeCloseTo(-1 + PECK_CLEARANCE, 9);
    // retracts to R=0 between pecks
    expect(l2.filter((s) => s.kind === "rapid" && s.to.z === 0).length).toBe(4);
    expect(last(tp).z).toBe(0);
    expect(pathLen(feeds)).toBeCloseTo(1 + 2 * (1 + PECK_CLEARANCE), 9);
  });

  it("G73 chip-break pecks retract only slightly", () => {
    const tp = interpret("G0 X0 Y0 Z5\nG99 G73 Z-3 R0 Q1 F100");
    const l2 = onLine(tp, 2);
    const feeds = l2.filter((s) => s.kind === "feed");
    expect(feeds.map((s) => s.to.z)).toEqual([-1, -2, -3]);
    const rapids = l2.filter((s) => s.kind === "rapid");
    expect(rapids.map((s) => s.to.z)).toEqual([0, -1 + PECK_CLEARANCE, -2 + PECK_CLEARANCE, 0]);
  });

  it("incremental cycles with L repeats", () => {
    const tp = interpret("G0 X0 Y0 Z5\nG91 G99 G81 X10 Z-3 R-4 L3 F100");
    const feeds = tp.segments.filter((s) => s.kind === "feed");
    expect(feeds).toHaveLength(3);
    expect(feeds.map((s) => s.to.x)).toEqual([10, 20, 30]);
    for (const f of feeds) {
      expect(f.from.z).toBeCloseTo(1, 9);
      expect(f.to.z).toBeCloseTo(-2, 9);
    }
  });

  it("canned cycles in inches", () => {
    const tp = interpret("G20 G0 Z1\nG98 G81 X1 Y0 Z-0.1 R0.1 F10");
    const feed = tp.segments.find((s) => s.kind === "feed")!;
    expect(feed.to.z).toBeCloseTo(-2.54, 9);
    expect(feed.from.z).toBeCloseTo(2.54, 9);
    expect(last(tp).z).toBeCloseTo(25.4, 9);
  });

  it("warns when depth is missing", () => {
    const tp = interpret("G81 X1 R1 F100");
    expect(tp.stats.warnings.some((w) => /Z depth/.test(w))).toBe(true);
  });
});

describe("coordinate systems and offsets", () => {
  it("G10 L2 sets a work offset", () => {
    const tp = interpret("G10 L2 P1 X10 Y20\nG54 G0 X0 Y0\nG0 X1");
    expectPos(tp.segments[0].to, 10, 20, 0);
    expectPos(last(tp), 11, 20, 0);
  });

  it("G55..G59 select other offsets", () => {
    const tp = interpret("G10 L2 P2 X100\nG10 L2 P6 Y-50\nG55 G0 X0\nG59 G0 X0 Y0\nG54 G0 X0 Y0");
    expect(tp.segments[0].to.x).toBe(100);
    expectPos(tp.segments[1].to, 0, -50, 0);
    expectPos(last(tp), 0, 0, 0);
    expect(tp.finalState.wcs).toBe("G54");
    expect(interpret("G57").finalState.wcs).toBe("G57");
  });

  it("G10 L20 sets the current position to a value", () => {
    const tp = interpret("G0 X5 Y5\nG10 L20 P1 X0 Y0\nG0 X1 Y1\nG10 L20 P0 Z-2\nG0 Z0");
    expectPos(tp.segments[1].to, 6, 6, 0);
    expectPos(last(tp), 6, 6, 2);
  });

  it("G92 offsets and G92.1/G92.2/G92.3", () => {
    const tp = interpret("G0 X5 Y5\nG92 X0 Y0\nG0 X1\nG92.2\nG0 X1\nG92.3\nG0 X2\nG92.1\nG0 X0");
    expect(onLine(tp, 3)[0].to.x).toBe(6);
    expect(onLine(tp, 5)[0].to.x).toBe(1);
    expect(onLine(tp, 7)[0].to.x).toBe(7);
    expect(last(tp).x).toBe(0);
  });

  it("G92 combined with incremental and inches", () => {
    const tp = interpret("G20\nG0 X1\nG92 X0\nG0 X1");
    expect(last(tp).x).toBeCloseTo(50.8, 9);
  });

  it("G53 moves in machine coordinates, non-modally", () => {
    const tp = interpret("G10 L2 P1 X10 Z-50\nG0 X0 Z0\nG53 G0 Z0\nG0 X1\nG53 X0");
    expectPos(tp.segments[0].to, 10, 0, -50);
    expectPos(tp.segments[1].to, 10, 0, 0);
    expectPos(tp.segments[2].to, 11, 0, 0);
    expectPos(last(tp), 0, 0, 0);
    expect(tp.finalState.motion).toBe("G0");
  });

  it("G28 moves via the intermediate point to the machine origin", () => {
    const tp = interpret("G0 X10 Y10 Z5\nG91 G28 Z5\nG90");
    const l2 = onLine(tp, 2);
    expect(l2).toHaveLength(2);
    expectPos(l2[0].to, 10, 10, 10);
    expectPos(l2[1].to, 10, 10, 0);
    const all = interpret("G0 X10 Y10 Z5\nG28");
    expectPos(last(all), 0, 0, 0);
    expect(onLine(all, 2)).toHaveLength(1);
  });

  it("G28.1 / G30.1 store positions; G30 returns there", () => {
    const tp = interpret("G0 X50 Y60\nG30.1\nG0 X0 Y0 Z3\nG30");
    expectPos(last(tp), 50, 60, 0);
    // with axis words only those axes go to the stored position
    const t1 = interpret("G0 X50 Y60 Z7\nG30.1\nG0 X0 Y0 Z3\nG30 X1");
    expectPos(last(t1), 50, 0, 3);
    const t2 = interpret("G0 X3 Y4 Z5\nG28.1\nG0 X0 Y0 Z0\nG28");
    expectPos(last(t2), 3, 4, 5);
  });
});

describe("modal state, tools, spindle, coolant", () => {
  it("tracks tool changes, spindle and coolant", () => {
    const tp = interpret("T1 M6\nS1000 M3\nM8\nG1 X1 F100\nT2 M6\nS12000 M4\nM7\nG1 X2");
    expect(tp.segments[0].tool).toBe(1);
    expect(tp.segments[1].tool).toBe(2);
    expect(tp.stats.toolsUsed).toEqual([1, 2]);
    expect(tp.stats.spindleRange).toEqual({ min: 1000, max: 12000 });
    expect(tp.finalState).toMatchObject({ tool: 2, spindle: "M4", coolant: "M7+M8", spindleSpeed: 12000 });
    expect(interpret("M8\nM9").finalState.coolant).toBe("M9");
    expect(interpret("M3\nM5").finalState.spindle).toBe("M5");
  });

  it("T without M6 only preselects", () => {
    const tp = interpret("T3\nG1 X1 F10\nM6\nG1 X2");
    expect(tp.segments[0].tool).toBe(0);
    expect(tp.segments[1].tool).toBe(3);
  });

  it("M2/M30 end the program and reset modal state", () => {
    const tp = interpret("G91 G55 M3 S100 M8\nG1 X1 F10\nM30\nG0 X100");
    expect(tp.segments).toHaveLength(1);
    expect(tp.finalState).toMatchObject({ distance: "G90", wcs: "G54", spindle: "M5", coolant: "M9", motion: "G1" });
    expect(tp.stats.warnings.some((w) => /after program end/.test(w))).toBe(true);
  });

  it("M0/M1 do not end the program", () => {
    const tp = interpret("G0 X1\nM0\nM1\nG0 X2");
    expect(last(tp).x).toBe(2);
  });

  it("G93 inverse time feed", () => {
    const tp = interpret("G93 G1 X10 F2");
    expect(tp.segments[0].feed).toBeCloseTo(20, 9);
    expect(tp.stats.estimatedSeconds).toBeCloseTo(30, 9);
    expect(tp.finalState.feedMode).toBe("G93");
    const arc = interpret("G93 G2 X10 Y0 I5 J0 F1");
    expect(arc.stats.estimatedSeconds).toBeCloseTo(60, 6);
    const bad = interpret("G93 G1 X10");
    expect(bad.stats.warnings.some((w) => /G93/.test(w))).toBe(true);
  });

  it("carries rotary axes through positions", () => {
    const tp = interpret("G0 X1 A90\nG1 B45 F100\nG1 X2 C10");
    expect(tp.segments[0].to).toEqual({ x: 1, y: 0, z: 0, a: 90, b: 0, c: 0 });
    expect(tp.segments[1].to).toMatchObject({ a: 90, b: 45 });
    expect(last(tp)).toEqual({ x: 2, y: 0, z: 0, a: 90, b: 45, c: 10 });
    // rotary only move: 45 deg at 100 deg/min = 27 s
    expect(tp.stats.feedDistance).toBeCloseTo(1, 9);
    const rapid = (1 / 5000) * 60;
    expect(tp.stats.estimatedSeconds).toBeCloseTo(rapid + 27 + (Math.hypot(1) / 100) * 60, 6);
  });

  it("rotary axes interpolate along arcs", () => {
    const tp = interpret("G2 X10 Y0 I5 J0 A180 F100");
    const mid = tp.segments[Math.floor(tp.segments.length / 2) - 1].to;
    expect(mid.a!).toBeGreaterThan(80);
    expect(mid.a!).toBeLessThan(100);
    expect(last(tp).a).toBe(180);
  });

  it("block delete option", () => {
    expect(interpret("/G0 X5").segments).toHaveLength(1);
    expect(interpret("/G0 X5", { blockDelete: true }).segments).toHaveLength(0);
  });
});

describe("stats", () => {
  it("computes distances, bounds, ranges and time", () => {
    const tp = interpret("G21 G90\nG0 X0 Y0 Z5\nG1 Z-1 F60\nG1 X100 F600\nG0 Z5\nG4 P2", { rapidRate: 6000 });
    const s = tp.stats;
    expect(s.rapidDistance).toBeCloseTo(11, 9);
    expect(s.feedDistance).toBeCloseTo(106, 9);
    expect(s.estimatedSeconds).toBeCloseTo((11 / 6000) * 60 + 6 + 10 + 2, 9);
    expect(s.bounds).toEqual({ min: { x: 0, y: 0, z: -1 }, max: { x: 100, y: 0, z: 5 } });
    expect(s.cutBounds).toEqual({ min: { x: 0, y: 0, z: -1 }, max: { x: 100, y: 0, z: 5 } });
    expect(s.feedRange).toEqual({ min: 60, max: 600 });
    expect(s.lineCount).toBe(6);
    expect(s.motionLineCount).toBe(4);
    expect(s.warnings).toEqual([]);
    expect(tp.segments[0].feed).toBe(6000);
  });

  it("cut bounds exclude rapids", () => {
    const tp = interpret("G0 X-50 Y-50 Z20\nG0 X0 Y0 Z1\nG1 Z-2 F100\nG1 X10 Y10\nG0 Z20");
    expect(tp.stats.bounds.min).toEqual({ x: -50, y: -50, z: -2 });
    expect(tp.stats.cutBounds).toEqual({ min: { x: 0, y: 0, z: -2 }, max: { x: 10, y: 10, z: 1 } });
  });

  it("empty program", () => {
    const tp = interpret("");
    expect(tp.segments).toEqual([]);
    expect(tp.stats.bounds).toEqual({ min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } });
    expect(tp.stats.feedRange).toEqual({ min: 0, max: 0 });
    expect(tp.stats.toolsUsed).toEqual([]);
    expect(tp.stats.estimatedSeconds).toBe(0);
  });

  it("dwell in seconds with G4 P", () => {
    expect(interpret("G4 P0.5\nG4 P1").stats.estimatedSeconds).toBeCloseTo(1.5, 9);
  });
});

describe("warnings", () => {
  it("warns about feed moves with F0 (once per line)", () => {
    const tp = interpret("G1 X10\nG2 X20 Y0 I5 J0");
    const f0 = tp.stats.warnings.filter((w) => /F0/.test(w));
    expect(f0).toHaveLength(2);
    expect(f0[0]).toMatch(/Line 1/);
    expect(tp.segments.length).toBeGreaterThan(2);
  });

  it("warns on unsupported codes without throwing", () => {
    const tp = interpret("G12 X1\nM62 P1\nG5.1 X2\nG41 D1\nE5\nG0 X3");
    const w = tp.stats.warnings.join("\n");
    expect(w).toMatch(/G12/);
    expect(w).toMatch(/M62/);
    expect(w).toMatch(/G5\.1/);
    expect(w).toMatch(/G41/);
    expect(w).toMatch(/word E/);
    expect(last(tp).x).toBe(3);
  });

  it("each unsupported code warns only once", () => {
    const tp = interpret("G64\nM100\nM100\nM100");
    expect(tp.stats.warnings.filter((x) => /M100/.test(x))).toHaveLength(1);
    expect(tp.stats.warnings.filter((x) => /G64/.test(x))).toHaveLength(0);
  });

  it("reports parse errors and skips the line", () => {
    const tp = interpret("G0 X1\nG0 X#5\nG0 X2");
    expect(tp.stats.warnings[0]).toMatch(/Line 2/);
    expect(tp.segments).toHaveLength(2);
  });

  it("warns on axis words with G80 active", () => {
    const tp = interpret("G80 X5");
    expect(tp.segments).toHaveLength(0);
    expect(tp.stats.warnings[0]).toMatch(/no active motion/);
  });

  it("caps the number of warnings", () => {
    const prog = Array.from({ length: 50 }, (_, i) => `G1 X${i + 1}`).join("\n");
    const tp = interpret(prog, { maxWarnings: 10 });
    expect(tp.stats.warnings).toHaveLength(11);
    expect(tp.stats.warnings[10]).toMatch(/40 more/);
  });
});

describe("realistic program", () => {
  it("interprets a typical Mach3-style program", () => {
    const prog = `%
(Test program)
O1000
N10 G90 G94 G17 G91.1
N15 G21
N20 G53 G0 Z0.
(2D Contour1)
N30 T1 M6
N35 S18000 M3
N40 G54
N45 G0 X-5. Y0.
N50 G43 Z15. H1
N55 G0 Z5.
N60 G1 Z-1. F300.
N65 X50. F1000.
N70 G3 X60. Y10. I0. J10.
N75 G1 Y50.
N80 G3 X50. Y60. R10.
N85 G1 X0.
N90 G0 Z15.
N95 M5
N100 G53 G0 Z0.
N105 M30
%`;
    const tp = interpret(prog);
    expect(tp.stats.toolsUsed).toEqual([1]);
    expect(tp.stats.cutBounds.max.x).toBeCloseTo(60, 6);
    expect(tp.stats.cutBounds.max.y).toBeCloseTo(60, 6);
    expect(tp.stats.cutBounds.min.z).toBe(-1);
    expect(tp.stats.warnings.filter((w) => !/word O/.test(w))).toEqual([]);
    const arc1 = onLine(tp, 16);
    expectOnCircle(arc1, "x", "y", 50, 10, 10);
    const arc2 = onLine(tp, 18);
    expectOnCircle(arc2, "x", "y", 50, 50, 10);
    expect(tp.stats.estimatedSeconds).toBeGreaterThan(0);
    expect(tp.finalState.spindle).toBe("M5");
  });
});

describe("performance", () => {
  it("interprets a 200k-line program quickly", () => {
    const lines: string[] = ["G21 G90 G17", "G0 Z5", "M3 S10000", "G1 F1200"];
    let x = 0;
    let y = 0;
    for (let i = 0; lines.length < 200000; i++) {
      const k = i % 10;
      if (k === 0) {
        x = i % 100;
        lines.push(`G0 X${x.toFixed(3)} Y${y.toFixed(3)}`);
      } else if (k === 1) lines.push("G1 Z-0.5");
      else if (k === 5) {
        lines.push(`G2 X${(x + 4).toFixed(3)} Y${y.toFixed(3)} I2 J0`);
        x += 4;
      } else if (k === 9) lines.push("G0 Z5");
      else {
        x = (i * 7) % 100;
        y += 0.01;
        lines.push(`${k === 6 ? "G1 " : ""}X${x.toFixed(3)} Y${y.toFixed(3)} (cut)`);
      }
    }
    const text = lines.join("\n");
    const t0 = performance.now();
    const tp = interpret(text);
    const ms = performance.now() - t0;
    expect(tp.stats.lineCount).toBe(200000);
    expect(tp.segments.length).toBeGreaterThan(200000);
    expect(tp.stats.warnings).toEqual([]);
    expect(ms).toBeLessThan(3000);
  });
});
