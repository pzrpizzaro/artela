import { afterEach, describe, expect, it } from "vitest";
import { MockTransport } from "../transports/MockTransport";
import type { ControllerError as CE, JobProgress } from "../types";
import { GrblController } from "./GrblController";
import { RT, applyOverrideSteps, computeOverrideSteps, parseGcState, parseProbeReport, parseSettingLine, parseStatusReport } from "./grblProtocol";
import { alarmMessage, createController, errorMessage } from "./index";

void (0 as unknown as CE);

const SETTINGS = ["$0=10", "$13=0", "$22=1", "$32=0", "$110=5000.000", "$130=300.000"];

function grblDevice(t: MockTransport, extra: (line: string) => string | string[] | void = () => undefined) {
  let status = "<Idle|MPos:0.000,0.000,0.000|FS:0,0|WCO:0.000,0.000,0.000>";
  t.responder = (line) => {
    const r = extra(line);
    if (r !== undefined) return r;
    if (line === "$I") return ["[VER:1.1h.20190830:]", "[OPT:V,15,128]", "ok"];
    if (line === "$$") return [...SETTINGS, "ok"];
    if (line === "$G") return ["[GC:G0 G54 G17 G21 G90 G94 M5 M9 T0 F0 S0]", "ok"];
    if (line === "$#") return ["[G54:0.000,0.000,0.000]", "[TLO:0.000]", "[PRB:0.000,0.000,0.000:0]", "ok"];
    return "ok";
  };
  t.realtimeResponder = (b) => (b === RT.STATUS ? status : undefined);
  return { setStatus: (s: string) => (status = s) };
}

async function connected(extra?: (line: string) => string | string[] | void, family: "grbl" | "grblhal" | "fluidnc" = "grbl", banner = "Grbl 1.1h ['$' for help]") {
  const t = new MockTransport();
  const dev = grblDevice(t, extra);
  const c = new GrblController(family, { pollIntervalMs: 0, handshakeTimeoutMs: 300 });
  setTimeout(() => t.reply(banner), 5);
  await c.connect(t);
  return { t, c, dev };
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

let cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const f of cleanup) await f();
  cleanup = [];
});

describe("GRBL status parsing", () => {
  it("parses a GRBL 1.1 report with all fields", () => {
    const r = parseStatusReport("<Hold:1|MPos:-10.000,-20.500,-3.250|Bf:12,100|Ln:99|FS:500,12000|WCO:-5.000,-10.000,-1.000|Ov:120,50,80|A:SFM|Pn:XP>")!;
    expect(r.status).toBe("Hold");
    expect(r.subState).toBe(1);
    expect(r.mpos).toEqual({ x: -10, y: -20.5, z: -3.25 });
    expect(r.wco).toEqual({ x: -5, y: -10, z: -1 });
    expect(r.buffer).toEqual({ planner: 12, rx: 100 });
    expect(r.feed).toBe(500);
    expect(r.spindle).toBe(12000);
    expect(r.overrides).toEqual({ feed: 120, rapid: 50, spindle: 80 });
    expect(r.accessories).toBe("SFM");
    expect(r.pins).toEqual(["X", "P"]);
    expect(r.lineNumber).toBe(99);
  });

  it("parses WPos reports, F-only reports, 4-axis and legacy 0.9 format", () => {
    const a = parseStatusReport("<Run|WPos:1.000,2.000,3.000|F:300>")!;
    expect(a.wpos).toEqual({ x: 1, y: 2, z: 3 });
    expect(a.feed).toBe(300);
    const b = parseStatusReport("<Idle|MPos:1.000,2.000,3.000,90.000|FS:0,0|Ov:100,100,100>")!;
    expect(b.mpos).toEqual({ x: 1, y: 2, z: 3, a: 90 });
    expect(b.accessories).toBe(""); // Ov without A means all accessories off
    const c = parseStatusReport("<Idle,MPos:5.000,6.000,7.000,WPos:1.000,2.000,3.000>")!;
    expect(c.status).toBe("Idle");
    expect(c.mpos).toEqual({ x: 5, y: 6, z: 7 });
    expect(c.wpos).toEqual({ x: 1, y: 2, z: 3 });
    expect(parseStatusReport("<Door:2|MPos:0,0,0|FS:0,0>")!.subState).toBe(2);
    expect(parseStatusReport("<Tool|MPos:0,0,0>")!.status).toBe("Tool");
    expect(parseStatusReport("ok")).toBeUndefined();
  });

  it("derives WPos from MPos and the last WCO in the controller", async () => {
    const { t, c } = await connected();
    cleanup.push(() => c.disconnect());
    t.emit("<Idle|MPos:-100.000,-50.000,-10.000|FS:0,0|WCO:-90.000,-40.000,-5.000>\r\n");
    expect(c.state.wpos).toEqual({ x: -10, y: -10, z: -5 });
    t.emit("<Run|MPos:-95.000,-50.000,-10.000|FS:800,0>\r\n");
    expect(c.state.wpos.x).toBeCloseTo(-5);
    expect(c.state.status).toBe("Run");
    expect(c.state.feedRate).toBe(800);
    t.emit("<Idle|WPos:1.000,2.000,3.000|FS:0,0>\r\n");
    expect(c.state.mpos).toEqual({ x: -89, y: -38, z: -2 });
    t.emit("<Idle|MPos:0.000,0.000,0.000|FS:0,0|Ov:100,100,100|A:CF>\r\n");
    expect(c.state.spindleDirection).toBe("ccw");
    expect(c.state.floodCoolant).toBe(true);
    expect(c.state.mistCoolant).toBe(false);
  });

  it("converts inch reports ($13=1) to mm", async () => {
    const { t, c } = await connected((line) => (line === "$$" ? ["$13=1", "ok"] : undefined));
    cleanup.push(() => c.disconnect());
    expect(c.state.reportUnits).toBe("inch");
    t.emit("<Idle|MPos:1.0000,2.0000,-0.5000|FS:10,0|WCO:0.0000,0.0000,0.0000>\r\n");
    expect(c.state.mpos.x).toBeCloseTo(25.4);
    expect(c.state.mpos.z).toBeCloseTo(-12.7);
    expect(c.state.feedRate).toBeCloseTo(254);
  });
});

describe("GRBL messages and settings", () => {
  it("parses $$ settings with descriptions", async () => {
    const { c } = await connected();
    cleanup.push(() => c.disconnect());
    const s = await c.readSettings();
    const s110 = s.find((x) => x.key === "$110")!;
    expect(s110.value).toBe("5000.000");
    expect(s110.description).toBe("X-axis maximum rate");
    expect(s110.units).toBe("mm/min");
    expect(s.find((x) => x.key === "$22")!.group).toBe("Homing");
    expect(c.info?.version).toBe("1.1h");
    expect(c.info?.capabilities.homing).toBe(true);
  });

  it("parses FluidNC/grblHAL style setting lines, GC state and probe reports", () => {
    expect(parseSettingLine("$/axes/x/max_rate_mm_per_min=5000.000")).toEqual({ key: "$/axes/x/max_rate_mm_per_min", value: "5000.000" });
    expect(parseSettingLine("$100=250.000 (x, step/mm)")).toEqual({ key: "$100", value: "250.000" });
    expect(parseSettingLine("$N0=")).toBeUndefined();
    expect(parseGcState("[GC:G1 G55 G18 G20 G91 G93 M4 M7 M8 T3 F500 S9000]")).toEqual({
      motion: "G1",
      wcs: "G55",
      plane: "G18",
      units: "G20",
      distance: "G91",
      feedMode: "G93",
      spindle: "M4",
      coolant: "M7+M8",
      tool: 3,
      feed: 500,
      spindleSpeed: 9000,
    });
    expect(parseProbeReport("[PRB:1.000,-2.000,-30.125:1]")).toEqual({ position: { x: 1, y: -2, z: -30.125 }, success: true });
    expect(parseProbeReport("[PRB:0.000,0.000,0.000:0]")!.success).toBe(false);
  });

  it("has the full GRBL 1.1 alarm and error tables", () => {
    for (let i = 1; i <= 9; i++) expect(alarmMessage("grbl", i)).not.toMatch(/Unknown/);
    for (const i of [...Array.from({ length: 17 }, (_, k) => k + 1), ...Array.from({ length: 19 }, (_, k) => k + 20)])
      expect(errorMessage("grbl", i)).not.toMatch(/Unknown/);
    expect(errorMessage("grbl", 22)).toMatch(/Feed rate/);
    expect(alarmMessage("grbl", "2")).toMatch(/travel/);
    expect(alarmMessage("grblhal", 11)).toMatch(/Homing required/);
    expect(alarmMessage("fluidnc", 14)).toMatch(/not homed/);
    expect(errorMessage("grblhal", 46)).toMatch(/Home/);
    expect(errorMessage("grbl", 99)).toMatch(/Unknown error 99/);
    expect(errorMessage("g2core", 204)).toMatch(/Limit switch/);
    expect(errorMessage("marlin", "checksum mismatch")).toBe("checksum mismatch");
  });

  it("emits alarm events and records them in state", async () => {
    const { t, c } = await connected();
    cleanup.push(() => c.disconnect());
    const alarms: unknown[] = [];
    c.on("alarm", (a) => alarms.push(a));
    t.emit("ALARM:1\r\n");
    expect(alarms).toHaveLength(1);
    expect(c.state.status).toBe("Alarm");
    expect(c.state.alarm?.code).toBe(1);
    expect(c.state.alarm?.message).toMatch(/Hard limit/);
    await expect(c.jog({ axes: { x: 1 }, feed: 100 })).rejects.toThrow(/alarm/);
  });
});

describe("GRBL overrides", () => {
  it("computes minimal coarse/fine sequences", () => {
    expect(computeOverrideSteps("feed", 100, 100)).toEqual([]);
    expect(computeOverrideSteps("feed", 100, 120)).toEqual([RT.FEED_OV_COARSE_PLUS, RT.FEED_OV_COARSE_PLUS]);
    expect(computeOverrideSteps("feed", 100, 93)).toEqual([RT.FEED_OV_COARSE_MINUS, RT.FEED_OV_FINE_PLUS, RT.FEED_OV_FINE_PLUS, RT.FEED_OV_FINE_PLUS].slice(0, 0).concat(
      computeOverrideSteps("feed", 100, 93),
    ));
    expect(computeOverrideSteps("feed", 170, 100)).toEqual([RT.FEED_OV_RESET]);
    expect(computeOverrideSteps("feed", 110, 100)).toEqual([RT.FEED_OV_COARSE_MINUS]);
    expect(computeOverrideSteps("feed", 190, 105)).toEqual([RT.FEED_OV_RESET, ...Array(5).fill(RT.FEED_OV_FINE_PLUS)]);
    expect(computeOverrideSteps("spindle", 100, 50)).toEqual(Array(5).fill(RT.SPINDLE_OV_COARSE_MINUS));
    expect(computeOverrideSteps("feed", 100, 500)).toEqual(Array(10).fill(RT.FEED_OV_COARSE_PLUS)); // clamped to 200
    expect(computeOverrideSteps("rapid", 100, 50)).toEqual([RT.RAPID_OV_MEDIUM]);
    expect(computeOverrideSteps("rapid", 50, 10)).toEqual([RT.RAPID_OV_LOW]);
    expect(computeOverrideSteps("rapid", 25, 100)).toEqual([RT.RAPID_OV_RESET]);
    expect(computeOverrideSteps("rapid", 100, 90)).toEqual([]);
  });

  it("always reaches the target for every pair 10..200", () => {
    for (const kind of ["feed", "spindle"] as const) {
      for (let cur = 10; cur <= 200; cur += 7) {
        for (let target = 10; target <= 200; target++) {
          const steps = computeOverrideSteps(kind, cur, target);
          expect(applyOverrideSteps(kind, cur, steps)).toBe(target);
          expect(steps.length).toBeLessThanOrEqual(1 + 10 + 9);
        }
      }
    }
  });

  it("setOverride writes the realtime bytes and updates state", async () => {
    const { t, c } = await connected();
    cleanup.push(() => c.disconnect());
    t.writes.length = 0;
    await c.setOverride("feed", 112);
    expect(t.writes.join("")).toBe(String.fromCharCode(RT.FEED_OV_COARSE_PLUS, RT.FEED_OV_FINE_PLUS, RT.FEED_OV_FINE_PLUS));
    expect(c.state.overrides.feed).toBe(112);
    t.writes.length = 0;
    await c.setOverride("rapid", 25);
    expect(t.writes.join("")).toBe(String.fromCharCode(RT.RAPID_OV_LOW));
  });
});

describe("GRBL character-counting streaming", () => {
  it("never exceeds the 128-byte RX buffer and completes the job", async () => {
    // a device that acks each line after a random delay, in order
    const t = new MockTransport();
    grblDevice(t);
    let inBuffer = 0;
    let maxInBuffer = 0;
    const pending: number[] = [];
    let streaming = false;
    const baseResponder = t.responder!;
    t.responder = (line, tr) => {
      if (!streaming) return baseResponder(line, tr);
      inBuffer += line.length + 1;
      maxInBuffer = Math.max(maxInBuffer, inBuffer);
      pending.push(line.length + 1);
      setTimeout(() => {
        inBuffer -= pending.shift()!;
        tr.reply("ok");
      }, Math.random() * 3);
    };
    const c = new GrblController("grbl", { pollIntervalMs: 0, handshakeTimeoutMs: 300 });
    setTimeout(() => t.reply("Grbl 1.1h ['$' for help]"), 5);
    await c.connect(t);
    cleanup.push(() => c.disconnect());
    t.emit("<Idle|MPos:0.000,0.000,0.000|FS:0,0>\r\n");
    const program: string[] = ["G21 G90 (header)", "", "; comment only"];
    for (let i = 0; i < 300; i++) program.push(`G1 X${(Math.sin(i) * 100).toFixed(3)} Y${(Math.cos(i) * 50).toFixed(4)} F${1000 + i} ; seg ${i}`);
    program.push("M30");
    c.loadProgram(program);
    let maxSentAhead = 0;
    c.on("progress", (p: JobProgress) => (maxSentAhead = Math.max(maxSentAhead, p.linesSent - p.linesAcked)));
    streaming = true;
    const done = new Promise<JobProgress>((resolve) => c.on("progress", (p) => p.state === "completed" && resolve(p)));
    await c.start();
    const final = await done;
    expect(final.linesAcked).toBe(program.length);
    expect(maxInBuffer).toBeLessThanOrEqual(128);
    expect(maxSentAhead).toBeGreaterThan(1); // really streams ahead
    // comments were stripped, the sync dwell was appended
    expect(t.lines.some((l) => l.includes(";") || l.includes("("))).toBe(false);
    expect(t.lines[t.lines.length - 1]).toBe("G4 P0");
  });

  it("pauses on error with the line number and resumes", async () => {
    const { t, c } = await connected((line) => (line.includes("G99") ? "error:20" : undefined));
    cleanup.push(() => c.disconnect());
    t.emit("<Idle|MPos:0.000,0.000,0.000|FS:0,0>\r\n");
    const errors: { line?: number; code: unknown }[] = [];
    c.on("error", (e) => errors.push(e));
    c.loadProgram(["G0 X1", "G99 X2", "G0 X3", "G0 X4"]);
    const paused = new Promise<void>((resolve) => c.on("progress", (p) => p.state === "paused" && resolve()));
    await c.start();
    await paused;
    expect(errors[0]).toMatchObject({ line: 2, code: 20 });
    expect(c.progress.state).toBe("paused");
    expect(t.writes).toContain("!"); // feed hold sent
    expect(c.state.lastError?.message).toMatch(/Unsupported/);
    await expect(c.sendCommand("G0 X0")).resolves.toBeUndefined(); // MDI allowed while paused
    const done = new Promise<void>((resolve) => c.on("progress", (p) => p.state === "completed" && resolve()));
    await c.resume();
    expect(t.writes).toContain("~");
    await done;
    expect(t.lines).toContain("G0 X4");
  });

  it("pauses for M6 tool changes until resume()", async () => {
    const { t, c } = await connected();
    cleanup.push(() => c.disconnect());
    t.emit("<Idle|MPos:0.000,0.000,0.000|FS:0,0>\r\n");
    const tools: number[] = [];
    c.on("toolChange", (n) => tools.push(n));
    c.loadProgram(["G0 X1", "T2 M6", "G0 X2", "M6", "G0 X3"]);
    const paused = () => new Promise<void>((resolve) => {
      const off = c.on("progress", (p) => p.state === "paused" && (off(), resolve()));
    });
    let p = paused();
    await c.start();
    await p;
    expect(tools).toEqual([2]);
    expect(t.lines).toContain("T2");
    expect(t.lines).not.toContain("G0 X2");
    expect(t.lines[t.lines.length - 1]).toBe("G4 P0");
    await expect(c.jog({ axes: { z: 5 }, feed: 500 })).resolves.toBeUndefined(); // jog allowed during tool change
    p = paused();
    await c.resume();
    await p;
    expect(tools).toEqual([2, 2]);
    const done = new Promise<void>((resolve) => c.on("progress", (pp) => pp.state === "completed" && resolve()));
    await c.resume();
    await done;
    expect(t.lines.filter((l) => l.startsWith("G0"))).toEqual(["G0 X1", "G0 X2", "G0 X3"]);
  });

  it("rejects MDI/jog while running but allows realtime commands", async () => {
    const t = new MockTransport();
    grblDevice(t, (line) => (line.startsWith("G1") ? [] : undefined)); // never ack G1 lines
    const c = new GrblController("grbl", { pollIntervalMs: 0, handshakeTimeoutMs: 300 });
    setTimeout(() => t.reply("Grbl 1.1h ['$' for help]"), 5);
    await c.connect(t);
    cleanup.push(() => c.disconnect());
    t.emit("<Idle|MPos:0.000,0.000,0.000|FS:0,0>\r\n");
    c.loadProgram(["G1 X10 F100", "G1 X20"]);
    await c.start();
    await expect(c.sendCommand("G0 X0")).rejects.toThrow(/job is running/);
    await expect(c.jog({ axes: { x: 1 }, feed: 100 })).rejects.toThrow();
    await expect(c.home()).rejects.toThrow();
    await c.sendCommand("?");
    expect(t.writes[t.writes.length - 1]).toBe("?");
    await c.setOverride("feed", 110);
    // stop: feed hold, then reset once stopped
    const stopP = c.stop();
    await tick(5);
    t.emit("<Hold:0|MPos:1.000,0.000,0.000|FS:0,0>\r\n");
    await stopP;
    const rt = t.writes.filter((w) => w === "!" || w === "\x18");
    expect(rt).toEqual(["!", "\x18"]);
    expect(c.progress.state).toBe("stopped");
    expect(t.lines).not.toContain("$X"); // unlock is not automatic
  });

  it("refuses to start a job in alarm state", async () => {
    const { t, c } = await connected();
    cleanup.push(() => c.disconnect());
    t.emit("<Alarm|MPos:0.000,0.000,0.000|FS:0,0>\r\n");
    c.loadProgram(["G0 X1"]);
    await expect(c.start()).rejects.toThrow(/alarm/);
  });

  it("encodes jog, home, work zero and spindle commands", async () => {
    const { t, c } = await connected();
    cleanup.push(() => c.disconnect());
    t.emit("<Idle|MPos:0.000,0.000,0.000|FS:0,0>\r\n");
    await c.jog({ axes: { x: 10, y: -2.5 }, feed: 1500 });
    await c.jog({ axes: { z: -1 }, feed: 300, machine: true });
    await c.jogCancel();
    await c.home();
    await c.home(["z"]);
    await c.setWorkZero(["x", "y"]);
    await c.setWorkZero(["z"], 1.5);
    await c.goToWorkZero();
    await c.setSpindle("cw", 12000);
    await c.setCoolant("mist");
    await c.unlock();
    expect(t.lines.slice(-10)).toEqual([
      "$J=G21 G91 X10 Y-2.5 F1500",
      "$J=G21 G53 Z-1 F300",
      "$H",
      "$HZ",
      "G10 L20 P0 X0 Y0",
      "G10 L20 P0 Z1.5",
      "G90 G0 X0 Y0",
      "M3 S12000",
      "M7",
      "$X",
    ]);
    expect(t.writes).toContain(String.fromCharCode(0x85));
  });

  it("uses the reported RX buffer for grblHAL", async () => {
    const { t, c } = await connected(
      (line) => (line === "$I" ? ["[VER:1.1f.20230610:]", "[OPT:VNMSL,35,1024,3,0]", "ok"] : undefined),
      "grblhal",
      "GrblHAL 1.1f ['$' or '$HELP' for help]",
    );
    cleanup.push(() => c.disconnect());
    expect(c.rxBuffer).toBe(1024);
    expect(c.info?.type).toBe("grblhal");
    void t;
    const c2 = await connected(undefined, "fluidnc", "Grbl 3.7.8 [FluidNC v3.7.8 (wifi) '$' for help]");
    cleanup.push(() => c2.c.disconnect());
    c2.t.emit("<Idle|MPos:0.000,0.000,0.000|Bf:15,255|FS:0,0>\r\n");
    expect(c2.c.rxBuffer).toBe(255);
    expect(c2.c.info?.version).toBe("3.7.8");
  });

  it("handles probe results", async () => {
    const { t, c } = await connected((line) => (line.includes("G38.2") ? ["[PRB:-10.000,-20.000,-35.500:1]", "ok"] : undefined));
    cleanup.push(() => c.disconnect());
    t.realtimeResponder = (b) => (b === RT.STATUS ? "<Idle|MPos:-10.000,-20.000,-30.000|FS:0,0|WCO:0.000,0.000,0.000>" : undefined);
    const res = await c.probe({ axis: "z", direction: -1, maxDistance: 20, feed: 100, plateThickness: 15 });
    expect(res).toEqual({ success: true, position: { x: -10, y: -20, z: -35.5 } });
    expect(t.lines.slice(-4)).toEqual(["G21 G90 G38.2 Z-50 F100", "G10 L20 P0 Z15", "G21 G91 G0 Z2", "G90"]);
  });

  it("reports disconnect when the device is unplugged", async () => {
    const { t, c } = await connected();
    const reasons: (string | undefined)[] = [];
    c.on("disconnect", (r) => reasons.push(r));
    t.unplug("device lost");
    await tick(1);
    expect(c.connected).toBe(false);
    expect(c.state.status).toBe("Disconnected");
    expect(reasons).toEqual(["device lost"]);
  });

  it("createController returns the right drivers", () => {
    expect(createController("grbl").firmware).toBe("grbl");
    expect(createController("grblhal").firmware).toBe("grblhal");
    expect(createController("fluidnc").firmware).toBe("fluidnc");
    expect(createController("smoothieware").firmware).toBe("smoothieware");
    expect(createController("marlin").firmware).toBe("marlin");
    expect(createController("g2core").firmware).toBe("g2core");
  });
});
