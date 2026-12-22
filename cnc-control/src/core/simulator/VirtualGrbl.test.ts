import { afterEach, describe, expect, it } from "vitest";
import { VirtualGrbl, type VirtualGrblOptions } from "./VirtualGrbl";

/** Small harness: collects output lines and waits for responses. */
function harness(opts: VirtualGrblOptions = {}) {
  const m = new VirtualGrbl({ speedFactor: 200, bootDelayMs: 0, tickMs: 5, ...opts });
  const lines: string[] = [];
  let buf = "";
  const waiters: { pred: (l: string) => boolean; resolve: (l: string) => void }[] = [];
  m.onOutput((t) => {
    buf += t;
    const parts = buf.split("\r\n");
    buf = parts.pop()!;
    for (const l of parts) {
      if (!l) continue;
      lines.push(l);
      const i = waiters.findIndex((w) => w.pred(l));
      if (i >= 0) waiters.splice(i, 1)[0].resolve(l);
    }
  });
  const waitLine = (pred: (l: string) => boolean, ms = 3000) =>
    new Promise<string>((resolve, reject) => {
      const existing = lines.find(pred);
      if (existing) return resolve(existing);
      const t = setTimeout(() => reject(new Error("timeout waiting for line; got: " + lines.slice(-8).join(" | "))), ms);
      waiters.push({
        pred,
        resolve: (l) => {
          clearTimeout(t);
          resolve(l);
        },
      });
    });
  /** Send a line and resolve with the lines produced up to its ok/error. */
  const cmd = async (line: string) => {
    const start = lines.length;
    m.write(line + "\n");
    const resp = await new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout on ${line}; got: ${lines.slice(start).join(" | ")}`)), 5000);
      waiters.push({
        pred: (l) => l === "ok" || l.startsWith("error:"),
        resolve: (l) => {
          clearTimeout(t);
          resolve(l);
        },
      });
    });
    return { resp, out: lines.slice(start) };
  };
  const status = async () => {
    const n = lines.length;
    m.write("?");
    return waitLine((l) => l.startsWith("<") && lines.indexOf(l, n) >= n);
  };
  const waitIdle = async (ms = 5000) => {
    const end = Date.now() + ms;
    for (;;) {
      if (m.status === "Idle" && m.plannerDepth === 0) return;
      if (Date.now() > end) throw new Error("not idle: " + m.status);
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  return { m, lines, cmd, waitLine, status, waitIdle };
}

let h: ReturnType<typeof harness> | undefined;
afterEach(() => {
  h?.m.destroy();
  h = undefined;
});

describe("VirtualGrbl", () => {
  it("prints the banner on power-on and starts in Alarm when homing is enabled", async () => {
    h = harness();
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl 1.1h"));
    await h.waitLine((l) => l.includes("'$H'|'$X' to unlock"));
    expect(h.m.status).toBe("Alarm");
    const { resp } = await h.cmd("G0 X1");
    expect(resp).toBe("error:9");
  });

  it("starts Idle when homing is disabled", async () => {
    h = harness({ homingEnabled: false });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    expect(h.m.status).toBe("Idle");
    const st = await h.status();
    expect(st).toMatch(/^<Idle\|MPos:0\.000,0\.000,0\.000\|Bf:15,128\|FS:0,0\|WCO:0\.000,0\.000,0\.000>$/);
  });

  it("$X unlocks, $H homes to -pulloff", async () => {
    h = harness();
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    const x = await h.cmd("$X");
    expect(x.out).toContain("[MSG:Caution: Unlocked]");
    expect(h.m.status).toBe("Idle");
    const r = await h.cmd("$H");
    expect(r.resp).toBe("ok");
    expect(h.m.position).toEqual({ x: -1, y: -1, z: -1 });
    expect(h.m.status).toBe("Idle");
  });

  it("executes G0/G1/G2 moves in work coordinates and reports WCO", async () => {
    h = harness({ homingEnabled: false, softLimits: false });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    await h.cmd("G10 L2 P1 X-100 Y-50 Z-20");
    await h.cmd("G21 G90 G0 X10 Y5");
    await h.cmd("G1 Z-2 F600");
    await h.cmd("G2 X20 Y5 I5 J0 F1200");
    await h.waitIdle();
    expect(h.m.position.x).toBeCloseTo(-80, 6);
    expect(h.m.position.y).toBeCloseTo(-45, 6);
    expect(h.m.position.z).toBeCloseTo(-22, 6);
    expect(h.m.workPosition).toEqual({ x: 20, y: 5, z: -2 });
    // G91 + inches
    await h.cmd("G20 G91 G0 X1");
    await h.waitIdle();
    expect(h.m.workPosition.x).toBeCloseTo(45.4, 6);
    const { out } = await h.cmd("$G");
    expect(out[0]).toMatch(/^\[GC:G0 G54 G17 G20 G91 G94 M5 M9 T0 F\d+ S0\]$/);
  });

  it("G92 and $# parameters", async () => {
    h = harness({ homingEnabled: false, softLimits: false });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    await h.cmd("G0 X-10");
    await h.cmd("G92 X0");
    await h.waitIdle();
    expect(h.m.workPosition.x).toBeCloseTo(0, 6);
    const { out } = await h.cmd("$#");
    expect(out).toContain("[G92:-10.000,0.000,0.000]");
    expect(out).toContain("[G54:0.000,0.000,0.000]");
    expect(out.find((l) => l.startsWith("[PRB:"))).toBe("[PRB:0.000,0.000,0.000:0]");
  });

  it("reports settings with $$ and validates writes", async () => {
    h = harness();
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    const { out } = await h.cmd("$$");
    expect(out).toContain("$22=1");
    expect(out).toContain("$130=300.000");
    expect(out).toContain("$132=80.000");
    expect((await h.cmd("$110=4000")).resp).toBe("ok");
    expect(h.m.settings.get(110)).toBe(4000);
    expect((await h.cmd("$999=1")).resp).toBe("error:3");
    expect((await h.cmd("$0=2")).resp).toBe("error:6");
    expect((await h.cmd("$I")).out).toContain("[OPT:V,15,128]");
  });

  it("returns GRBL error codes for bad g-code", async () => {
    h = harness({ homingEnabled: false });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    expect((await h.cmd("G1 X-1")).resp).toBe("error:22"); // no feed
    expect((await h.cmd("G0 G1 X-1")).resp).toBe("error:21");
    expect((await h.cmd("G99")).resp).toBe("error:20");
    expect((await h.cmd("X")).resp).toBe("error:2");
    expect((await h.cmd("G0 X-1 X-2")).resp).toBe("error:25");
    expect((await h.cmd("$Q")).resp).toBe("error:3");
    expect((await h.cmd("")).resp).toBe("ok");
  });

  it("soft limits raise a critical ALARM:2 until reset", async () => {
    h = harness();
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    await h.cmd("$H");
    h.m.write("G0 X10\n"); // outside [-300, 0]
    await h.waitLine((l) => l === "ALARM:2");
    expect(h.m.status).toBe("Alarm");
    h.m.write("G0 X-5\n"); // ignored until reset
    await new Promise((r) => setTimeout(r, 20));
    expect(h.lines.filter((l) => l === "ok").length).toBeGreaterThan(0);
    const okBefore = h.lines.filter((l) => l === "ok").length;
    await new Promise((r) => setTimeout(r, 20));
    expect(h.lines.filter((l) => l === "ok").length).toBe(okBefore);
    h.m.write("\x18");
    await h.waitLine((l) => l.includes("to unlock"));
    expect(h.m.status).toBe("Alarm");
    expect((await h.cmd("$X")).resp).toBe("ok");
  });

  it("jogs with $J=, rejects jogs beyond travel, cancels with 0x85", async () => {
    h = harness({ speedFactor: 1, tickMs: 5 });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    await h.cmd("$X");
    expect((await h.cmd("$J=G91 X10 F1000")).resp).toBe("error:15");
    expect((await h.cmd("$J=G91 X-100 F600")).resp).toBe("ok");
    expect(h.m.status).toBe("Jog");
    await new Promise((r) => setTimeout(r, 60));
    h.m.write(new Uint8Array([0x85]));
    expect(h.m.status).toBe("Idle");
    const x = h.m.position.x;
    expect(x).toBeLessThan(0);
    expect(x).toBeGreaterThan(-100);
    expect((await h.cmd("$J=X1")).resp).toBe("error:22");
    expect((await h.cmd("$J=G91 M3 X-1 F100")).resp).toBe("error:16");
  });

  it("feed hold, resume and overrides", async () => {
    h = harness({ homingEnabled: false, softLimits: false, speedFactor: 1, tickMs: 5 });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    await h.cmd("G1 X-200 F3000");
    expect(h.m.status).toBe("Run");
    h.m.write("!");
    expect(h.m.status).toBe("Hold");
    await new Promise((r) => setTimeout(r, 150));
    const held = h.m.position.x;
    await new Promise((r) => setTimeout(r, 30));
    expect(h.m.position.x).toBe(held);
    expect(await h.status()).toMatch(/^<Hold:0\|/);
    h.m.write(new Uint8Array([0x91, 0x91, 0x93, 0x96, 0x9b]));
    expect(h.m.overrides).toEqual({ feed: 121, rapid: 50, spindle: 90 });
    const st = await h.status();
    expect(st).toContain("Ov:121,50,90");
    h.m.write("~");
    expect(h.m.status).toBe("Run");
    h.m.write("\x18"); // reset while moving → ALARM:3
    await h.waitLine((l) => l === "ALARM:3");
    expect(h.m.status).toBe("Alarm");
    expect(h.m.overrides).toEqual({ feed: 100, rapid: 100, spindle: 100 });
  });

  it("spindle/coolant are synchronised and shown in the A: field", async () => {
    h = harness({ homingEnabled: false });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    await h.cmd("M3 S12000");
    await h.cmd("M8");
    expect(h.m.spindle).toEqual({ state: 3, speed: 12000 });
    let st = "";
    for (let i = 0; i < 12 && !st.includes("Ov:"); i++) st = await h.status();
    expect(st).toContain("A:SF");
    expect(st).toContain("FS:0,12000");
    await h.cmd("M5 M9");
    expect(h.m.coolant).toEqual({ flood: false, mist: false });
  });

  it("probes with G38.2 and reports PRB; fails with ALARM:5 or ALARM:4", async () => {
    h = harness({ probeSurfaceZ: -30 });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    await h.cmd("$H");
    const r = await h.cmd("G38.2 Z-60 F200");
    expect(r.resp).toBe("ok");
    expect(r.out).toContain("[PRB:-1.000,-1.000,-30.000:1]");
    expect(h.m.position.z).toBeCloseTo(-30, 6);
    expect(h.m.status).toBe("Idle");
    // already touching → ALARM:4
    const r2 = await h.cmd("G38.2 Z-40 F200");
    expect(r2.out).toContain("ALARM:4");
    expect(h.m.status).toBe("Alarm");
    await h.cmd("$X");
    await h.cmd("G0 Z-10");
    // no contact within travel → ALARM:5 + PRB:..:0
    const r3 = await h.cmd("G91 G38.2 X-10 F500");
    expect(r3.out).toContain("ALARM:5");
    expect(r3.out.find((l) => l.startsWith("[PRB:"))).toMatch(/:0\]$/);
  });

  it("G4 dwell and M0 pause", async () => {
    h = harness({ homingEnabled: false, softLimits: false });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    const t0 = Date.now();
    await h.cmd("G4 P10"); // 10 s at 200x = 50 ms
    expect(Date.now() - t0).toBeGreaterThanOrEqual(30);
    await h.cmd("M0");
    expect(h.m.status).toBe("Hold");
    h.m.write("~");
    expect(h.m.status).toBe("Idle");
    const { out } = await h.cmd("M30");
    expect(out).toContain("[MSG:Pgm End]");
  });

  it("detects RX buffer overflow", async () => {
    h = harness({ homingEnabled: false, softLimits: false, speedFactor: 1 });
    h.m.powerOn();
    await h.waitLine((l) => l.startsWith("Grbl"));
    // fill planner with long moves so the parser stalls, then flood
    let s = "";
    for (let i = 0; i < 40; i++) s += `G1 X-${i + 1} F10\n`;
    h.m.write(s);
    expect(h.m.overflowCount).toBeGreaterThan(0);
  });
});
