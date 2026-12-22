/**
 * VirtualGrbl — a realistic, DOM-free simulation of a GRBL 1.1h controller.
 *
 * Used by the demo mode (through SimulatorTransport) and by the tests.
 * It models the parts of GRBL that matter to a G-code sender:
 *  - serial RX buffer (default 128 bytes) with overflow detection,
 *  - realtime commands (? ! ~ ctrl-x, 0x85 jog cancel, 0x90-0xA1 overrides),
 *  - a planner queue (default 15 blocks) with `ok` sent when a line is planned,
 *  - buffer synchronisation for M3/M4/M5/M7/M8/M9/G4/M0/M2/M30/G38.x,
 *  - motion that advances in (scaled) real time,
 *  - homing, jogging, probing against a configurable surface, soft limits,
 *  - work coordinate systems (G54-G59, G10 L2/L20, G92, G43.1),
 *  - `$` system commands ($$ $# $G $I $N $C $X $H $J= $RST= $n=val).
 *
 * Machine coordinates follow GRBL's default positive-direction homing:
 * after homing every axis sits at -pulloff, and the work envelope is
 * [-max_travel, 0] on each axis.
 */

export interface SimVec3 {
  x: number;
  y: number;
  z: number;
}

type AxisKey = "x" | "y" | "z";
const AXES: AxisKey[] = ["x", "y", "z"];

export interface VirtualGrblOptions {
  /** Simulation speed multiplier (1 = real time). Default 1. */
  speedFactor?: number;
  /** $22 homing cycle enable; GRBL starts in Alarm when enabled. Default true. */
  homingEnabled?: boolean;
  /** $20 soft limits. Default = homingEnabled. */
  softLimits?: boolean;
  /** Max travel per axis ($130-$132), mm. Default 300 x 200 x 80. */
  travel?: SimVec3;
  /** Machine Z of the probe contact surface (flat plate). Default -50. */
  probeSurfaceZ?: number;
  /** Optional height function (machine coords) overriding probeSurfaceZ. */
  probeSurface?: (x: number, y: number) => number;
  /** Serial RX buffer size in bytes. Default 128 (GRBL 1.1 on AVR). */
  rxBufferSize?: number;
  /** Planner blocks. Default 15. */
  plannerBlocks?: number;
  /** Delay before the power-on banner, ms (not scaled). Default 50. */
  bootDelayMs?: number;
  /** Simulation tick, ms of wall clock. Default 20. */
  tickMs?: number;
  /** Version string printed in the banner. Default "1.1h". */
  version?: string;
  /** Machine position at power-on. Default 0,0,0. */
  initialPosition?: SimVec3;
}

type MachineStateName = "Idle" | "Run" | "Hold" | "Jog" | "Alarm" | "Home" | "Check" | "Door" | "Sleep";

type BlockKind = "rapid" | "feed" | "jog" | "probe" | "home";

interface Block {
  kind: BlockKind;
  /** Waypoints in machine coordinates; the last one is the target. */
  points: SimVec3[];
  /** Nominal rate, mm/min. */
  rate: number;
  probe?: { toward: boolean; errorOnFail: boolean; done: (contact: boolean) => void };
  onDone?: () => void;
}

type Action =
  | { type: "now"; run: () => void }
  | { type: "sync"; run: () => void }
  | { type: "block"; block: Block }
  | { type: "dwell"; seconds: number }
  | { type: "activity"; start: (done: () => void) => void };

interface ParserModal {
  motion: string; // "0" "1" "2" "3" "38.2" ... "80"
  wcs: number; // 0..5
  plane: 17 | 18 | 19;
  inches: boolean;
  incremental: boolean;
  inverseTime: boolean;
  spindle: 3 | 4 | 5;
  mist: boolean;
  flood: boolean;
  tool: number;
  feed: number; // mm/min
  speed: number;
}

const INT_SETTINGS = new Set([0, 1, 2, 3, 4, 5, 6, 10, 13, 20, 21, 22, 23, 26, 32]);

function defaultSettings(opts: VirtualGrblOptions): Map<number, number> {
  const homing = opts.homingEnabled ?? true;
  const soft = opts.softLimits ?? homing;
  const t = opts.travel ?? { x: 300, y: 200, z: 80 };
  return new Map<number, number>([
    [0, 10], [1, 25], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0],
    [10, 3], [11, 0.01], [12, 0.002], [13, 0],
    [20, soft ? 1 : 0], [21, 0], [22, homing ? 1 : 0], [23, 0],
    [24, 25], [25, 500], [26, 250], [27, 1],
    [30, 1000], [31, 0], [32, 0],
    [100, 800], [101, 800], [102, 800],
    [110, 5000], [111, 5000], [112, 1000],
    [120, 500], [121, 500], [122, 200],
    [130, t.x], [131, t.y], [132, t.z],
  ]);
}

const zero = (): SimVec3 => ({ x: 0, y: 0, z: 0 });
const copy = (v: SimVec3): SimVec3 => ({ x: v.x, y: v.y, z: v.z });
const dist = (a: SimVec3, b: SimVec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function fmt(n: number, decimals: number): string {
  const v = Math.abs(n) < 0.5 * Math.pow(10, -decimals) ? 0 : n;
  return v.toFixed(decimals);
}

class GError {
  constructor(public code: number) {}
}

/** Thrown after a soft-limit alarm was reported; no further response for the line. */
class SoftLimitAbort extends GError {
  constructor() {
    super(-1);
  }
}

export class VirtualGrbl {
  readonly opts: Required<Omit<VirtualGrblOptions, "probeSurface" | "softLimits" | "travel" | "initialPosition">> &
    Pick<VirtualGrblOptions, "probeSurface">;
  readonly settings: Map<number, number>;

  /* machine state */
  private mpos: SimVec3;
  private parserPos: SimVec3;
  private state: MachineStateName = "Idle";
  private holdSub = 0;
  private critical = false; // critical alarm: wait for reset
  private booting = false;
  private modal!: ParserModal;
  private coords: SimVec3[] = Array.from({ length: 6 }, zero);
  private g28 = zero();
  private g30 = zero();
  private g92 = zero();
  private tlo = 0;
  private prb = zero();
  private prbOk = false;
  private spindleActual: 3 | 4 | 5 = 5;
  private speedActual = 0;
  private floodActual = false;
  private mistActual = false;
  private ov = { feed: 100, rapid: 100, spindle: 100 };
  private spindleStopOv = false;
  private currentRate = 0;
  private checkMode = false;
  private startupLines = ["", ""];

  /* serial */
  private rx = "";
  private lineActions: Action[] | null = null;
  private activityBusy = false;
  private dwellRemainingMs = 0;
  private dwellDone: (() => void) | null = null;
  private blocks: Block[] = [];
  private listeners = new Set<(text: string) => void>();
  private outBuf = "";
  private flushScheduled = false;
  private serviceScheduled = false;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private bootTimer: ReturnType<typeof setTimeout> | null = null;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private wcoCounter = 0;
  private ovCounter = 1;
  private destroyed = false;

  /** Number of bytes dropped because the RX buffer was full (must stay 0 with a correct sender). */
  overflowCount = 0;
  /** Peak RX buffer usage, bytes. */
  maxRxUsed = 0;
  /** All complete lines received (excluding realtime bytes), for test inspection. */
  readonly receivedLines: string[] = [];

  constructor(options: VirtualGrblOptions = {}) {
    this.opts = {
      speedFactor: options.speedFactor ?? 1,
      homingEnabled: options.homingEnabled ?? true,
      probeSurfaceZ: options.probeSurfaceZ ?? -50,
      probeSurface: options.probeSurface,
      rxBufferSize: options.rxBufferSize ?? 128,
      plannerBlocks: options.plannerBlocks ?? 15,
      bootDelayMs: options.bootDelayMs ?? 50,
      tickMs: options.tickMs ?? 20,
      version: options.version ?? "1.1h",
    };
    this.settings = defaultSettings(options);
    this.mpos = options.initialPosition ? copy(options.initialPosition) : zero();
    this.parserPos = copy(this.mpos);
    this.resetModal();
  }

  /* ---------------------------------------------------------------- */
  /* Public API                                                       */
  /* ---------------------------------------------------------------- */

  onOutput(cb: (text: string) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Simulates power-on (e.g. Arduino auto-reset when the port opens). */
  powerOn(): void {
    this.destroyed = false;
    this.clearTimers();
    this.rx = "";
    this.lineActions = null;
    this.blocks = [];
    this.activityBusy = false;
    this.critical = false;
    this.resetModal();
    this.g92 = zero();
    this.tlo = 0;
    this.ov = { feed: 100, rapid: 100, spindle: 100 };
    this.spindleActual = 5;
    this.floodActual = this.mistActual = false;
    this.state = this.homingEnabled ? "Alarm" : "Idle";
    this.booting = true;
    this.bootTimer = setTimeout(() => {
      this.bootTimer = null;
      this.booting = false;
      this.banner();
    }, this.opts.bootDelayMs);
  }

  /** Stops all timers; the machine stops responding. */
  destroy(): void {
    this.destroyed = true;
    this.clearTimers();
    this.listeners.clear();
    this.outBuf = "";
  }

  /** Feed raw bytes from the host. */
  write(data: string | Uint8Array): void {
    if (this.destroyed) return;
    const text = typeof data === "string" ? data : Array.from(data, (b) => String.fromCharCode(b)).join("");
    for (const ch of text) {
      const c = ch.charCodeAt(0);
      if (this.handleRealtime(c)) continue;
      if (c >= 0x80) continue;
      if (this.booting) continue; // data lost while the MCU boots
      if (this.rx.length >= this.opts.rxBufferSize) {
        this.overflowCount++;
        continue;
      }
      this.rx += ch;
      if (this.rx.length > this.maxRxUsed) this.maxRxUsed = this.rx.length;
    }
    this.scheduleService();
  }

  get status(): MachineStateName {
    return this.state;
  }
  get position(): SimVec3 {
    return copy(this.mpos);
  }
  get workPosition(): SimVec3 {
    const w = this.wco();
    return { x: this.mpos.x - w.x, y: this.mpos.y - w.y, z: this.mpos.z - w.z };
  }
  get workOffset(): SimVec3 {
    return this.wco();
  }
  get overrides() {
    return { ...this.ov };
  }
  get spindle() {
    return { state: this.spindleActual, speed: this.speedActual };
  }
  get coolant() {
    return { flood: this.floodActual, mist: this.mistActual };
  }
  get plannerDepth(): number {
    return this.blocks.length;
  }
  get rxUsed(): number {
    return this.rx.length;
  }
  get modalUnitsInches(): boolean {
    return this.modal.inches;
  }

  /* ---------------------------------------------------------------- */
  /* Output                                                            */
  /* ---------------------------------------------------------------- */

  private out(line: string) {
    this.outBuf += line + "\r\n";
    if (!this.flushScheduled) {
      this.flushScheduled = true;
      queueMicrotask(() => {
        this.flushScheduled = false;
        const text = this.outBuf;
        this.outBuf = "";
        if (!text || this.destroyed) return;
        for (const l of [...this.listeners]) l(text);
      });
    }
  }

  private banner() {
    this.out("");
    this.out(`Grbl ${this.opts.version} ['$' for help]`);
    if (this.state === "Alarm") this.out("[MSG:'$H'|'$X' to unlock]");
  }

  private get homingEnabled() {
    return (this.settings.get(22) ?? 0) !== 0;
  }
  private get softLimitsEnabled() {
    return (this.settings.get(20) ?? 0) !== 0;
  }

  /* ---------------------------------------------------------------- */
  /* Realtime                                                          */
  /* ---------------------------------------------------------------- */

  private handleRealtime(c: number): boolean {
    switch (c) {
      case 0x3f: // ?
        if (!this.booting) this.out(this.statusReport());
        return true;
      case 0x21: // !
        this.feedHold();
        return true;
      case 0x7e: // ~
        this.cycleStart();
        return true;
      case 0x18:
        this.softReset();
        return true;
      case 0x85:
        this.jogCancel();
        return true;
    }
    if (c >= 0x90 && c <= 0xa1) {
      const clamp = (v: number) => Math.max(10, Math.min(200, v));
      const before = JSON.stringify(this.ov) + this.spindleStopOv + this.floodActual + this.mistActual;
      switch (c) {
        case 0x90: this.ov.feed = 100; break;
        case 0x91: this.ov.feed = clamp(this.ov.feed + 10); break;
        case 0x92: this.ov.feed = clamp(this.ov.feed - 10); break;
        case 0x93: this.ov.feed = clamp(this.ov.feed + 1); break;
        case 0x94: this.ov.feed = clamp(this.ov.feed - 1); break;
        case 0x95: this.ov.rapid = 100; break;
        case 0x96: this.ov.rapid = 50; break;
        case 0x97: this.ov.rapid = 25; break;
        case 0x99: this.ov.spindle = 100; break;
        case 0x9a: this.ov.spindle = clamp(this.ov.spindle + 10); break;
        case 0x9b: this.ov.spindle = clamp(this.ov.spindle - 10); break;
        case 0x9c: this.ov.spindle = clamp(this.ov.spindle + 1); break;
        case 0x9d: this.ov.spindle = clamp(this.ov.spindle - 1); break;
        case 0x9e: if (this.state === "Hold") this.spindleStopOv = !this.spindleStopOv; break;
        case 0xa0: if (this.state === "Idle" || this.state === "Run" || this.state === "Hold") this.floodActual = !this.floodActual; break;
        case 0xa1: if (this.state === "Idle" || this.state === "Run" || this.state === "Hold") this.mistActual = !this.mistActual; break;
      }
      const after = JSON.stringify(this.ov) + this.spindleStopOv + this.floodActual + this.mistActual;
      if (before !== after) this.ovCounter = 0;
      return true;
    }
    return false;
  }

  private feedHold() {
    if (this.critical) return;
    if (this.state === "Jog") {
      this.jogCancel();
      return;
    }
    if (this.state === "Run") {
      this.state = "Hold";
      this.holdSub = 1;
      this.currentRate = 0;
      if (this.holdTimer) clearTimeout(this.holdTimer);
      // deceleration phase (motion is frozen immediately in this model)
      this.holdTimer = setTimeout(() => {
        this.holdTimer = null;
        if (this.state === "Hold") this.holdSub = 0;
      }, Math.max(1, 100 / this.opts.speedFactor));
    }
  }

  private cycleStart() {
    if (this.critical) return;
    if (this.state === "Hold" && this.holdSub === 0) {
      this.spindleStopOv = false;
      this.state = this.blocks.length || this.activityBusy ? "Run" : "Idle";
      this.ensureTicking();
      this.scheduleService();
    }
  }

  private jogCancel() {
    if (this.state !== "Jog") return;
    this.blocks = this.blocks.filter((b) => b.kind !== "jog");
    this.currentRate = 0;
    this.parserPos = copy(this.mpos);
    this.state = this.blocks.length ? "Run" : "Idle";
    this.scheduleService();
  }

  softReset() {
    const inMotion =
      this.state === "Run" || this.state === "Jog" || this.state === "Home" || (this.state === "Hold" && this.holdSub === 1);
    const wasAlarm = this.state === "Alarm";
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.stopTicking();
    this.rx = "";
    this.lineActions = null;
    this.activityBusy = false;
    this.dwellDone = null;
    this.blocks = [];
    this.currentRate = 0;
    this.critical = false;
    if (inMotion) this.out("ALARM:3");
    this.spindleActual = 5;
    this.speedActual = 0;
    this.floodActual = this.mistActual = false;
    this.spindleStopOv = false;
    this.ov = { feed: 100, rapid: 100, spindle: 100 };
    this.resetModal();
    this.g92 = zero();
    this.tlo = 0;
    this.parserPos = copy(this.mpos);
    this.checkMode = false;
    this.state = inMotion || wasAlarm ? "Alarm" : "Idle";
    this.wcoCounter = 0;
    this.ovCounter = 1;
    if (this.booting) return; // banner comes when boot completes
    this.banner();
  }

  /* ---------------------------------------------------------------- */
  /* Status                                                            */
  /* ---------------------------------------------------------------- */

  private wco(): SimVec3 {
    const c = this.coords[this.modal.wcs];
    return { x: c.x + this.g92.x, y: c.y + this.g92.y, z: c.z + this.g92.z + this.tlo };
  }

  private statusReport(): string {
    const inch = (this.settings.get(13) ?? 0) !== 0;
    const k = inch ? 1 / 25.4 : 1;
    const d = inch ? 4 : 3;
    const v = (p: SimVec3) => `${fmt(p.x * k, d)},${fmt(p.y * k, d)},${fmt(p.z * k, d)}`;
    let st: string = this.state;
    if (this.state === "Hold") st = `Hold:${this.holdSub}`;
    if (this.state === "Door") st = "Door:0";
    const mask = this.settings.get(10) ?? 1;
    const parts = [st];
    const w = this.wco();
    if (mask & 1) parts.push(`MPos:${v(this.mpos)}`);
    else parts.push(`WPos:${v({ x: this.mpos.x - w.x, y: this.mpos.y - w.y, z: this.mpos.z - w.z })}`);
    if (mask & 2) parts.push(`Bf:${this.opts.plannerBlocks - this.blocks.length},${this.opts.rxBufferSize - this.rx.length}`);
    const spindle = this.spindleActual !== 5 && !this.spindleStopOv ? Math.round((this.speedActual * this.ov.spindle) / 100) : 0;
    parts.push(`FS:${Math.round(this.currentRate * k)},${spindle}`);
    const pins = this.probeTriggered(this.mpos) ? "P" : "";
    if (pins) parts.push(`Pn:${pins}`);
    const busy = this.state === "Run" || this.state === "Jog" || this.state === "Home" || this.state === "Hold";
    if (this.wcoCounter > 0) this.wcoCounter--;
    else {
      this.wcoCounter = busy ? 29 : 9;
      if (this.ovCounter === 0) this.ovCounter = 1;
      parts.push(`WCO:${v(w)}`);
    }
    if (this.ovCounter > 0) this.ovCounter--;
    else {
      this.ovCounter = busy ? 19 : 9;
      parts.push(`Ov:${this.ov.feed},${this.ov.rapid},${this.ov.spindle}`);
      let a = "";
      if (this.spindleActual === 3) a += "S";
      if (this.spindleActual === 4) a += "C";
      if (this.floodActual) a += "F";
      if (this.mistActual) a += "M";
      if (a) parts.push(`A:${a}`);
    }
    return `<${parts.join("|")}>`;
  }

  /* ---------------------------------------------------------------- */
  /* Line processing                                                   */
  /* ---------------------------------------------------------------- */

  private scheduleService() {
    if (this.serviceScheduled || this.destroyed) return;
    this.serviceScheduled = true;
    queueMicrotask(() => {
      this.serviceScheduled = false;
      this.service();
    });
  }

  private service() {
    if (this.destroyed) return;
    for (let guard = 0; guard < 10000; guard++) {
      if (this.critical || this.booting) return;
      if (this.lineActions) {
        if (!this.advanceActions()) return;
        continue;
      }
      const nl = this.rx.search(/[\r\n]/);
      if (nl < 0) {
        if (this.rx.length >= this.opts.rxBufferSize) {
          // line longer than buffer: GRBL would report overflow
          this.rx = "";
          this.out("error:11");
        }
        return;
      }
      const raw = this.rx.slice(0, nl);
      this.rx = this.rx.slice(nl + 1);
      this.processLine(raw);
    }
  }

  /** Returns true when the current line completed. */
  private advanceActions(): boolean {
    const actions = this.lineActions!;
    while (actions.length) {
      if (this.activityBusy) return false;
      const a = actions[0];
      const idle = this.blocks.length === 0 && this.state !== "Hold";
      if (a.type === "now") {
        a.run();
      } else if (a.type === "sync") {
        if (!idle) return false;
        a.run();
      } else if (a.type === "block") {
        if (this.blocks.length >= this.opts.plannerBlocks) return false;
        this.pushBlock(a.block);
      } else if (a.type === "dwell") {
        if (!idle) return false;
        actions.shift();
        this.activityBusy = true;
        this.dwellRemainingMs = a.seconds * 1000;
        this.dwellDone = () => {
          this.activityBusy = false;
          this.scheduleService();
        };
        this.ensureTicking();
        return false;
      } else if (a.type === "activity") {
        if (!idle) return false;
        actions.shift();
        this.activityBusy = true;
        a.start(() => {
          this.activityBusy = false;
          this.scheduleService();
        });
        return false;
      }
      actions.shift();
      if (this.critical) return false;
    }
    if (this.activityBusy) return false;
    this.lineActions = null;
    if (!this.critical) this.out("ok");
    return true;
  }

  private processLine(raw: string) {
    this.receivedLines.push(raw);
    // strip comments, whitespace; upper-case
    let line = "";
    let paren = false;
    for (const ch of raw) {
      if (paren) {
        if (ch === ")") paren = false;
        continue;
      }
      if (ch === "(") {
        paren = true;
        continue;
      }
      if (ch === ";") break;
      if (ch === " " || ch === "\t") continue;
      line += ch.toUpperCase();
    }
    if (raw.length > 80) {
      this.out("error:11");
      return;
    }
    if (line === "") {
      this.out("ok");
      return;
    }
    try {
      const actions = line.startsWith("$") ? this.systemCommand(line, raw.trim()) : this.gcode(line);
      this.lineActions = actions;
    } catch (e) {
      if (e instanceof SoftLimitAbort) return;
      if (e instanceof GError) {
        this.out(`error:${e.code}`);
        return;
      }
      throw e;
    }
  }

  /* ---------------------------------------------------------------- */
  /* $ commands                                                        */
  /* ---------------------------------------------------------------- */

  private systemCommand(line: string, rawTrim: string): Action[] {
    const now = (run: () => void): Action[] => [{ type: "now", run }];
    const st = this.state;
    const idleOrAlarm = st === "Idle" || st === "Alarm";
    if (line === "$") {
      return now(() => this.out("[HLP:$$ $# $G $I $N $x=val $Nx=line $J=line $SLP $C $X $H ~ ! ? ctrl-x]"));
    }
    if (line.startsWith("$J=")) {
      if (!(st === "Idle" || st === "Jog")) throw new GError(8);
      return this.jogCommand(line.slice(3));
    }
    switch (line) {
      case "$$":
        if (st === "Run" || st === "Hold") throw new GError(8);
        return now(() => {
          for (const [k, v] of [...this.settings.entries()].sort((a, b) => a[0] - b[0])) {
            this.out(`$${k}=${INT_SETTINGS.has(k) ? String(Math.round(v)) : v.toFixed(3)}`);
          }
        });
      case "$G":
        return now(() => this.out(this.gcState()));
      case "$C":
        return now(() => {
          if (this.checkMode) {
            this.out("[MSG:Disabled]");
            this.checkMode = false;
            this.softReset();
          } else if (this.state === "Idle") {
            this.checkMode = true;
            this.state = "Check";
            this.out("[MSG:Enabled]");
          } else throw new GError(8);
        });
      case "$X":
        return now(() => {
          if (this.state === "Alarm") {
            this.out("[MSG:Caution: Unlocked]");
            this.state = "Idle";
          }
        });
    }
    if (!idleOrAlarm) throw new GError(8);
    if (line === "$#") return now(() => this.reportParams());
    if (line === "$I")
      return now(() => {
        this.out(`[VER:${this.opts.version}.20190830:]`);
        this.out(`[OPT:V,${this.opts.plannerBlocks},${this.opts.rxBufferSize}]`);
      });
    if (line === "$N") return now(() => this.startupLines.forEach((l, i) => this.out(`$N${i}=${l}`)));
    if (/^\$H[XYZ]*$/.test(line)) {
      if (!this.homingEnabled) throw new GError(5);
      const axes = line.length > 2 ? (line.slice(2).toLowerCase().split("") as AxisKey[]) : AXES;
      return [{ type: "activity", start: (done) => this.startHoming(axes, done) }];
    }
    if (line === "$SLP") return now(() => { this.state = "Sleep"; this.out("[MSG:Sleeping]"); });
    if (line.startsWith("$RST=")) {
      const what = line.slice(5);
      if (!["$", "#", "*"].includes(what)) throw new GError(3);
      return now(() => {
        if (what === "$" || what === "*") {
          const d = defaultSettings({ ...this.opts, homingEnabled: true });
          d.forEach((v, k) => this.settings.set(k, v));
        }
        if (what === "#" || what === "*") {
          this.coords = Array.from({ length: 6 }, zero);
          this.g28 = zero();
          this.g30 = zero();
        }
        this.out("[MSG:Restoring defaults]");
      });
    }
    const nm = /^\$N([01])=(.*)$/.exec(rawTrim.toUpperCase());
    if (nm) return now(() => { this.startupLines[Number(nm[1])] = nm[2]; });
    const m = /^\$(\d+)=(.*)$/.exec(line);
    if (m) {
      const key = Number(m[1]);
      if (!this.settings.has(key)) throw new GError(3);
      if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(m[2])) throw new GError(2);
      const val = Number(m[2]);
      if (val < 0) throw new GError(4);
      if (key === 0 && val < 3) throw new GError(6);
      if (key === 20 && val && !this.homingEnabled) throw new GError(10);
      return now(() => this.settings.set(key, INT_SETTINGS.has(key) ? Math.trunc(val) : val));
    }
    throw new GError(3);
  }

  private gcState(): string {
    const m = this.modal;
    const motion = m.motion === "80" ? "G80" : `G${m.motion}`;
    const cool = m.mist || m.flood ? `${m.mist ? "M7" : ""}${m.mist && m.flood ? " " : ""}${m.flood ? "M8" : ""}` : "M9";
    const k = m.inches ? 1 / 25.4 : 1;
    return `[GC:${motion} G${54 + m.wcs} G${m.plane} ${m.inches ? "G20" : "G21"} ${m.incremental ? "G91" : "G90"} ${
      m.inverseTime ? "G93" : "G94"
    } M${m.spindle} ${cool} T${m.tool} F${Math.round(m.feed * k)} S${Math.round(m.speed)}]`;
  }

  private reportParams() {
    const inch = (this.settings.get(13) ?? 0) !== 0;
    const k = inch ? 1 / 25.4 : 1;
    const d = inch ? 4 : 3;
    const v = (p: SimVec3) => `${fmt(p.x * k, d)},${fmt(p.y * k, d)},${fmt(p.z * k, d)}`;
    for (let i = 0; i < 6; i++) this.out(`[G${54 + i}:${v(this.coords[i])}]`);
    this.out(`[G28:${v(this.g28)}]`);
    this.out(`[G30:${v(this.g30)}]`);
    this.out(`[G92:${v(this.g92)}]`);
    this.out(`[TLO:${fmt(this.tlo * k, d)}]`);
    this.out(`[PRB:${v(this.prb)}:${this.prbOk ? 1 : 0}]`);
  }

  private resetModal() {
    const prev = this.modal;
    this.modal = {
      motion: "0",
      wcs: 0,
      plane: 17,
      inches: false,
      incremental: false,
      inverseTime: false,
      spindle: 5,
      mist: false,
      flood: false,
      tool: prev?.tool ?? 0,
      feed: 0,
      speed: 0,
    };
  }

  /* ---------------------------------------------------------------- */
  /* G-code                                                            */
  /* ---------------------------------------------------------------- */

  private tokenize(line: string): { letter: string; value: number; text: string }[] {
    const words: { letter: string; value: number; text: string }[] = [];
    let i = 0;
    while (i < line.length) {
      const letter = line[i];
      if (letter < "A" || letter > "Z") throw new GError(1);
      i++;
      const m = /^[-+]?(\d+\.?\d*|\.\d+)/.exec(line.slice(i));
      if (!m) throw new GError(2);
      words.push({ letter, value: Number(m[0]), text: m[0] });
      i += m[0].length;
    }
    return words;
  }

  private gcode(line: string): Action[] {
    const st = this.state;
    if (st === "Alarm" || st === "Jog" || st === "Sleep") throw new GError(9);
    const words = this.tokenize(line);
    const gs: string[] = [];
    const ms: number[] = [];
    const vals: Record<string, number> = {};
    for (const w of words) {
      if (w.letter === "G") {
        const code = String(Number(w.value.toFixed(1)));
        gs.push(code);
      } else if (w.letter === "M") {
        if (!Number.isInteger(w.value)) throw new GError(20);
        ms.push(w.value);
      } else if ("FIJKLNPRSTXYZ".includes(w.letter)) {
        if (w.letter in vals) throw new GError(25);
        vals[w.letter] = w.value;
      } else throw new GError(20);
    }
    const groups: Record<string, string[]> = {
      nonmodal: ["4", "10", "28", "28.1", "30", "30.1", "53", "92", "92.1"],
      motion: ["0", "1", "2", "3", "38.2", "38.3", "38.4", "38.5", "80"],
      plane: ["17", "18", "19"],
      distance: ["90", "91"],
      arc: ["90.1", "91.1"],
      feedmode: ["93", "94"],
      units: ["20", "21"],
      cutter: ["40"],
      tlo: ["43.1", "49"],
      wcs: ["54", "55", "56", "57", "58", "59"],
      path: ["61"],
    };
    const seen: Record<string, string> = {};
    for (const g of gs) {
      const grp = Object.keys(groups).find((k) => groups[k].includes(g));
      if (!grp) throw new GError(20);
      if (seen[grp]) throw new GError(21);
      seen[grp] = g;
    }
    const mgroups: Record<string, number[]> = { stop: [0, 1, 2, 30], spindle: [3, 4, 5], coolant: [7, 8, 9] };
    const mseen: Record<string, number> = {};
    for (const m of ms) {
      const grp = Object.keys(mgroups).find((k) => mgroups[k].includes(m));
      if (!grp) throw new GError(20);
      if (grp in mseen && !(grp === "coolant" && mseen[grp] !== 9 && m !== 9)) throw new GError(21);
      mseen[grp] = m;
    }
    if (vals.N !== undefined && (vals.N < 0 || vals.N > 9999999)) throw new GError(27);
    if (vals.T !== undefined) {
      if (!Number.isInteger(vals.T)) throw new GError(23);
      if (vals.T > 255) throw new GError(38);
    }
    if (vals.F !== undefined && vals.F < 0) throw new GError(4);
    if (vals.S !== undefined && vals.S < 0) throw new GError(4);

    const m = this.modal;
    const actions: Action[] = [];
    // units first (affects F conversion in same block)
    const inches = seen.units ? seen.units === "20" : m.inches;
    const scale = inches ? 25.4 : 1;
    const nonmodal = seen.nonmodal;
    const motion = seen.motion ?? m.motion;
    const hasAxes = AXES.some((a) => vals[a.toUpperCase()] !== undefined);
    const usesAxesNonModal = nonmodal && ["10", "28", "30", "92"].includes(nonmodal);
    if (usesAxesNonModal && seen.motion && seen.motion !== "80" && hasAxes) throw new GError(24);

    // validation of motion
    const moving = hasAxes && !usesAxesNonModal;
    if (moving && motion === "80") throw new GError(31);
    if (nonmodal === "53" && moving && !(motion === "0" || motion === "1")) throw new GError(30);
    const inverseTime = seen.feedmode ? seen.feedmode === "93" : m.inverseTime;
    const feed = vals.F !== undefined ? (inverseTime ? vals.F : vals.F * scale) : inverseTime ? 0 : m.feed;
    if (moving && motion !== "0" && feed <= 0) throw new GError(22);
    if (seen.motion && ["2", "3"].includes(seen.motion) && !hasAxes) throw new GError(26);
    if (nonmodal === "10") {
      if (vals.L === undefined || vals.P === undefined) throw new GError(28);
      if (vals.L !== 2 && vals.L !== 20) throw new GError(20);
      if (!Number.isInteger(vals.P) || vals.P < 0 || vals.P > 6) throw new GError(29);
    }
    if (nonmodal === "4" && vals.P === undefined) throw new GError(28);

    /* --- apply parser state (GRBL updates gc_state at parse time) --- */
    if (seen.feedmode) m.inverseTime = inverseTime;
    if (!inverseTime && vals.F !== undefined) m.feed = feed;
    if (vals.S !== undefined) m.speed = vals.S;
    if (vals.T !== undefined) m.tool = vals.T;
    const spindleChanged = mseen.spindle !== undefined || (vals.S !== undefined && m.spindle !== 5);
    if (mseen.spindle !== undefined) m.spindle = mseen.spindle as 3 | 4 | 5;
    if (spindleChanged) {
      const sp = m.spindle;
      const speed = m.speed;
      actions.push({
        type: "sync",
        run: () => {
          this.spindleActual = sp;
          this.speedActual = sp === 5 ? 0 : speed;
          this.ovCounter = 0;
        },
      });
    }
    if (mseen.coolant !== undefined) {
      for (const c of ms.filter((x) => x >= 7 && x <= 9)) {
        if (c === 7) m.mist = true;
        if (c === 8) m.flood = true;
        if (c === 9) m.mist = m.flood = false;
      }
      const mist = m.mist;
      const flood = m.flood;
      actions.push({
        type: "sync",
        run: () => {
          this.mistActual = mist;
          this.floodActual = flood;
          this.ovCounter = 0;
        },
      });
    }
    if (nonmodal === "4") actions.push({ type: "dwell", seconds: vals.P! });
    if (seen.plane) m.plane = Number(seen.plane) as 17 | 18 | 19;
    m.inches = inches;
    if (seen.tlo === "43.1") {
      if (vals.Z === undefined) throw new GError(26);
      this.tlo = vals.Z * scale;
      this.wcoCounter = 0;
    } else if (seen.tlo === "49") {
      this.tlo = 0;
      this.wcoCounter = 0;
    }
    if (seen.wcs) {
      m.wcs = Number(seen.wcs) - 54;
      this.wcoCounter = 0;
    }
    if (seen.distance) m.incremental = seen.distance === "91";

    const axisVal = (a: AxisKey) => {
      const v = vals[a.toUpperCase()];
      return v === undefined ? undefined : v * scale;
    };

    // non-modal coordinate commands
    if (nonmodal === "10") {
      const p = vals.P === 0 ? m.wcs : vals.P! - 1;
      const c = this.coords[p];
      for (const a of AXES) {
        const v = axisVal(a);
        if (v === undefined) continue;
        if (vals.L === 2) c[a] = v;
        else c[a] = this.parserPos[a] - this.g92[a] - v - (a === "z" ? this.tlo : 0);
      }
      this.wcoCounter = 0;
    } else if (nonmodal === "92") {
      const c = this.coords[m.wcs];
      for (const a of AXES) {
        const v = axisVal(a);
        if (v === undefined) continue;
        this.g92[a] = this.parserPos[a] - c[a] - v - (a === "z" ? this.tlo : 0);
      }
      this.wcoCounter = 0;
    } else if (nonmodal === "92.1") {
      this.g92 = zero();
      this.wcoCounter = 0;
    } else if (nonmodal === "28.1") this.g28 = copy(this.parserPos);
    else if (nonmodal === "30.1") this.g30 = copy(this.parserPos);

    const toMachine = (a: AxisKey, v: number | undefined, absoluteMachine: boolean): number => {
      if (v === undefined) return this.parserPos[a];
      if (absoluteMachine) return v;
      if (m.incremental) return this.parserPos[a] + v;
      return v + this.wco()[a];
    };

    if (nonmodal === "28" || nonmodal === "30") {
      const stored = nonmodal === "28" ? this.g28 : this.g30;
      if (hasAxes) {
        const mid: SimVec3 = { x: toMachine("x", axisVal("x"), false), y: toMachine("y", axisVal("y"), false), z: toMachine("z", axisVal("z"), false) };
        const end = copy(mid);
        for (const a of AXES) if (vals[a.toUpperCase()] !== undefined) end[a] = stored[a];
        this.checkSoft(mid);
        this.checkSoft(end);
        this.planLine(actions, "rapid", [mid], 0);
        this.planLine(actions, "rapid", [end], 0);
      } else {
        this.checkSoft(stored);
        this.planLine(actions, "rapid", [copy(stored)], 0);
      }
    }

    if (seen.motion) m.motion = seen.motion;

    if (moving) {
      const g53 = nonmodal === "53";
      const target: SimVec3 = {
        x: toMachine("x", axisVal("x"), g53),
        y: toMachine("y", axisVal("y"), g53),
        z: toMachine("z", axisVal("z"), g53),
      };
      const rateFor = (len: number) => (inverseTime ? len * feed : feed);
      if (motion === "0") {
        this.checkSoft(target);
        this.planLine(actions, "rapid", [target], 0);
      } else if (motion === "1") {
        this.checkSoft(target);
        this.planLine(actions, "feed", [target], rateFor(dist(this.parserPos, target)));
      } else if (motion === "2" || motion === "3") {
        const pts = this.arcPoints(this.parserPos, target, motion === "2", vals, scale);
        for (const p of pts) this.checkSoft(p);
        let len = 0;
        let prev = this.parserPos;
        for (const p of pts) {
          len += dist(prev, p);
          prev = p;
        }
        this.planLine(actions, "feed", pts, rateFor(len));
      } else if (motion.startsWith("38.")) {
        if (dist(target, this.parserPos) < 1e-6) throw new GError(33);
        const toward = motion === "38.2" || motion === "38.3";
        const errorOnFail = motion === "38.2" || motion === "38.4";
        this.parserPos = copy(target);
        actions.push({ type: "activity", start: (done) => this.startProbe(target, feed, toward, errorOnFail, done) });
      }
    }

    // program flow
    const stop = mseen.stop;
    if (stop === 0) {
      actions.push({
        type: "sync",
        run: () => {
          if (!this.checkMode) {
            this.state = "Hold";
            this.holdSub = 0;
          }
        },
      });
    } else if (stop === 2 || stop === 30) {
      actions.push({
        type: "sync",
        run: () => {
          m.motion = "1";
          m.plane = 17;
          m.incremental = false;
          m.inverseTime = false;
          m.wcs = 0;
          m.spindle = 5;
          m.mist = m.flood = false;
          this.spindleActual = 5;
          this.speedActual = 0;
          this.mistActual = this.floodActual = false;
          this.wcoCounter = 0;
          this.out("[MSG:Pgm End]");
        },
      });
    }
    return actions;
  }

  private checkSoft(p: SimVec3) {
    if (!this.softLimitsEnabled) return;
    const eps = 1e-6;
    const t = { x: this.settings.get(130)!, y: this.settings.get(131)!, z: this.settings.get(132)! };
    for (const a of AXES) {
      if (p[a] > eps || p[a] < -t[a] - eps) {
        // critical alarm: kill motion, require reset
        this.blocks = [];
        this.currentRate = 0;
        this.stopTicking();
        this.state = "Alarm";
        this.critical = true;
        this.lineActions = null;
        this.out("ALARM:2");
        this.out("[MSG:Reset to continue]");
        throw new SoftLimitAbort();
      }
    }
  }

  private planLine(actions: Action[], kind: BlockKind, points: SimVec3[], rate: number) {
    const target = points[points.length - 1];
    this.parserPos = copy(target);
    if (this.checkMode) return;
    let r = rate;
    if (kind === "rapid") r = 0;
    else r = Math.min(rate, this.maxRateFor(points));
    actions.push({ type: "block", block: { kind, points: points.map(copy), rate: r } });
  }

  private maxRateFor(points: SimVec3[]): number {
    let from = this.parserPos;
    let limit = Infinity;
    for (const p of points) {
      const len = dist(from, p);
      if (len > 0) {
        for (const [a, key] of [["x", 110], ["y", 111], ["z", 112]] as const) {
          const comp = Math.abs(p[a] - from[a]) / len;
          if (comp > 1e-9) limit = Math.min(limit, (this.settings.get(key) ?? 1000) / comp);
        }
      }
      from = p;
    }
    return limit === Infinity ? 1000 : limit;
  }

  private arcPoints(start: SimVec3, end: SimVec3, cw: boolean, vals: Record<string, number>, scale: number): SimVec3[] {
    const plane = this.modal.plane;
    const [a0, a1, lin] = (plane === 17 ? ["x", "y", "z"] : plane === 18 ? ["z", "x", "y"] : ["y", "z", "x"]) as AxisKey[];
    const offKey: Record<AxisKey, string> = { x: "I", y: "J", z: "K" };
    let cx: number;
    let cy: number;
    if (vals.R !== undefined) {
      let r = vals.R * scale;
      const dx = end[a0] - start[a0];
      const dy = end[a1] - start[a1];
      const d2 = dx * dx + dy * dy;
      if (d2 === 0) throw new GError(33);
      let h = 4 * r * r - d2;
      if (h < 0) {
        if (h > -1e-6) h = 0;
        else throw new GError(33);
      }
      let hx2 = -Math.sqrt(h) / Math.sqrt(d2);
      if (!cw) hx2 = -hx2;
      if (r < 0) {
        hx2 = -hx2;
        r = -r;
      }
      cx = start[a0] + 0.5 * (dx - dy * hx2);
      cy = start[a1] + 0.5 * (dy + dx * hx2);
    } else {
      const i = vals[offKey[a0]];
      const j = vals[offKey[a1]];
      if (i === undefined && j === undefined) throw new GError(35);
      cx = start[a0] + (i ?? 0) * scale;
      cy = start[a1] + (j ?? 0) * scale;
    }
    const r = Math.hypot(start[a0] - cx, start[a1] - cy);
    const rEnd = Math.hypot(end[a0] - cx, end[a1] - cy);
    if (Math.abs(r - rEnd) > Math.max(0.5, 0.001 * r)) throw new GError(33);
    const t0 = Math.atan2(start[a1] - cy, start[a0] - cx);
    const t1 = Math.atan2(end[a1] - cy, end[a0] - cx);
    let sweep = t1 - t0;
    if (cw) {
      if (sweep >= -1e-9) sweep -= 2 * Math.PI;
    } else if (sweep <= 1e-9) sweep += 2 * Math.PI;
    const segLen = 0.5;
    const n = Math.max(1, Math.min(720, Math.ceil((Math.abs(sweep) * r) / segLen)));
    const pts: SimVec3[] = [];
    for (let k = 1; k <= n; k++) {
      if (k === n) {
        pts.push(copy(end));
        break;
      }
      const t = t0 + (sweep * k) / n;
      const p = copy(start);
      p[a0] = cx + r * Math.cos(t);
      p[a1] = cy + r * Math.sin(t);
      p[lin] = start[lin] + ((end[lin] - start[lin]) * k) / n;
      pts.push(p);
    }
    return pts;
  }

  /* ---------------------------------------------------------------- */
  /* Jog / homing / probe                                              */
  /* ---------------------------------------------------------------- */

  private jogCommand(body: string): Action[] {
    const words = this.tokenize(body);
    let inches = this.modal.inches;
    let incremental = this.modal.incremental;
    let machine = false;
    const vals: Record<string, number> = {};
    for (const w of words) {
      if (w.letter === "G") {
        const g = String(w.value);
        if (g === "20" || g === "21") inches = g === "20";
        else if (g === "90" || g === "91") incremental = g === "91";
        else if (g === "53") machine = true;
        else throw new GError(16);
      } else if ("XYZF".includes(w.letter)) {
        if (w.letter in vals) throw new GError(25);
        vals[w.letter] = w.value;
      } else if (w.letter === "N") continue;
      else throw new GError(16);
    }
    if (vals.F === undefined || vals.F <= 0) throw new GError(22);
    const scale = inches ? 25.4 : 1;
    const target = copy(this.parserPos);
    const w = this.wco();
    for (const a of AXES) {
      const v = vals[a.toUpperCase()];
      if (v === undefined) continue;
      if (machine) target[a] = v * scale;
      else if (incremental) target[a] = this.parserPos[a] + v * scale;
      else target[a] = v * scale + w[a];
    }
    if (this.softLimitsEnabled) {
      const t = { x: this.settings.get(130)!, y: this.settings.get(131)!, z: this.settings.get(132)! };
      for (const a of AXES) if (target[a] > 1e-6 || target[a] < -t[a] - 1e-6) throw new GError(15);
    }
    const rate = Math.min(vals.F * scale, this.maxRateFor([target]));
    this.parserPos = copy(target);
    return [{ type: "block", block: { kind: "jog", points: [target], rate } }];
  }

  private startHoming(axes: AxisKey[], done: () => void) {
    this.state = "Home";
    const seek = this.settings.get(25) ?? 500;
    const feed = this.settings.get(24) ?? 25;
    const pull = this.settings.get(27) ?? 1;
    const order: AxisKey[][] = [axes.filter((a) => a === "z"), axes.filter((a) => a !== "z")].filter((g) => g.length);
    const seq: Block[] = [];
    let pos = copy(this.mpos);
    for (const group of order) {
      const atSwitch = copy(pos);
      for (const a of group) atSwitch[a] = 0;
      seq.push({ kind: "home", points: [atSwitch], rate: seek });
      const off = copy(atSwitch);
      for (const a of group) off[a] = -pull;
      // locate phase approximated by a slow pull-off move
      seq.push({ kind: "home", points: [off], rate: Math.max(feed * 4, 50) });
      pos = off;
    }
    const last = seq[seq.length - 1];
    if (!last) {
      this.state = "Idle";
      done();
      return;
    }
    last.onDone = () => {
      this.parserPos = copy(this.mpos);
      this.state = "Idle";
      this.currentRate = 0;
      done();
    };
    this.blocks.push(...seq);
    this.ensureTicking();
  }

  private probeTriggered(p: SimVec3): boolean {
    const surface = this.opts.probeSurface ? this.opts.probeSurface(p.x, p.y) : this.opts.probeSurfaceZ;
    return p.z <= surface + 1e-9;
  }

  private startProbe(target: SimVec3, feed: number, toward: boolean, errorOnFail: boolean, done: () => void) {
    const k = (this.settings.get(13) ?? 0) !== 0 ? 1 / 25.4 : 1;
    const d = k === 1 ? 3 : 4;
    const prbOut = () => `[PRB:${fmt(this.prb.x * k, d)},${fmt(this.prb.y * k, d)},${fmt(this.prb.z * k, d)}:${this.prbOk ? 1 : 0}]`;
    const initial = this.probeTriggered(this.mpos);
    if (initial === toward) {
      this.parserPos = copy(this.mpos);
      if (!this.checkMode) {
        this.state = "Alarm";
        this.out("ALARM:4");
      }
      done();
      return;
    }
    this.state = "Run";
    this.blocks.push({
      kind: "probe",
      points: [copy(target)],
      rate: Math.min(feed, this.maxRateFor([target])),
      probe: {
        toward,
        errorOnFail,
        done: (contact) => {
          this.blocks = [];
          this.currentRate = 0;
          this.parserPos = copy(this.mpos);
          this.prb = copy(this.mpos);
          this.prbOk = contact;
          if (!contact && errorOnFail) {
            this.state = "Alarm";
            this.out("ALARM:5");
          } else this.state = "Idle";
          this.out(prbOut());
          done();
        },
      },
    });
    this.ensureTicking();
  }

  /* ---------------------------------------------------------------- */
  /* Motion engine                                                     */
  /* ---------------------------------------------------------------- */

  private pushBlock(b: Block) {
    this.blocks.push(b);
    if (this.state === "Idle" || this.state === "Check") this.state = b.kind === "jog" ? "Jog" : "Run";
    this.ensureTicking();
  }

  private ensureTicking() {
    if (this.tickTimer || this.destroyed) return;
    this.tickTimer = setInterval(() => this.tick(), this.opts.tickMs);
  }

  private stopTicking() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
  }

  private clearTimers() {
    this.stopTicking();
    if (this.bootTimer) clearTimeout(this.bootTimer);
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.bootTimer = this.holdTimer = null;
  }

  private tick() {
    const dtMs = this.opts.tickMs * this.opts.speedFactor;
    if (this.dwellDone && this.state !== "Hold") {
      this.dwellRemainingMs -= dtMs;
      if (this.dwellRemainingMs <= 0) {
        const d = this.dwellDone;
        this.dwellDone = null;
        d();
      }
    }
    const moving = this.state === "Run" || this.state === "Jog" || this.state === "Home";
    if (moving && this.blocks.length) this.advanceMotion(dtMs);
    if (!this.blocks.length) {
      this.currentRate = 0;
      if ((this.state === "Run" || this.state === "Jog") && !this.activityBusy) this.state = "Idle";
    }
    if (!this.blocks.length && !this.dwellDone && this.state !== "Hold") this.stopTicking();
    this.scheduleService();
  }

  private advanceMotion(dtMs: number) {
    let timeLeft = dtMs / 60000; // minutes
    while (timeLeft > 1e-12 && this.blocks.length) {
      const b = this.blocks[0];
      let rate = b.kind === "feed" ? (b.rate * this.ov.feed) / 100 : b.rate;
      if (b.kind === "rapid") {
        // compute rapid rate relative to the current position
        let limit = Infinity;
        const p = b.points[0];
        const len = dist(this.mpos, p);
        if (len > 0) {
          for (const [a, key] of [["x", 110], ["y", 111], ["z", 112]] as const) {
            const comp = Math.abs(p[a] - this.mpos[a]) / len;
            if (comp > 1e-9) limit = Math.min(limit, (this.settings.get(key) ?? 1000) / comp);
          }
        }
        rate = ((limit === Infinity ? 1000 : limit) * this.ov.rapid) / 100;
      }
      rate = Math.max(rate, 1);
      this.currentRate = rate;
      const wp = b.points[0];
      const len = dist(this.mpos, wp);
      const canMove = rate * timeLeft;
      if (b.probe) {
        // move in small steps checking the probe input
        const step = 0.01;
        let moved = 0;
        const budget = Math.min(canMove, len);
        let contact = false;
        while (moved < budget - 1e-12) {
          const s = Math.min(step, budget - moved);
          const l = dist(this.mpos, wp);
          const f = l > 0 ? s / l : 1;
          const prev = copy(this.mpos);
          for (const a of AXES) this.mpos[a] += (wp[a] - this.mpos[a]) * Math.min(1, f);
          moved += s;
          if (this.probeTriggered(this.mpos) === b.probe.toward) {
            // refine the switching point by bisection
            let lo = prev;
            let hi = copy(this.mpos);
            for (let k = 0; k < 40; k++) {
              const mid = { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2 };
              if (this.probeTriggered(mid) === b.probe.toward) hi = mid;
              else lo = mid;
            }
            this.mpos = hi;
            contact = true;
            break;
          }
        }
        if (contact) {
          b.probe.done(true);
          return;
        }
        if (canMove >= len) {
          this.mpos = copy(wp);
          b.points.shift();
          if (!b.points.length) {
            b.probe.done(false);
            return;
          }
          timeLeft -= len / rate;
        } else return;
        continue;
      }
      if (canMove >= len) {
        this.mpos = copy(wp);
        timeLeft -= len / rate;
        b.points.shift();
        if (!b.points.length) {
          this.blocks.shift();
          b.onDone?.();
          this.scheduleService();
        }
      } else {
        const f = canMove / len;
        for (const a of AXES) this.mpos[a] += (wp[a] - this.mpos[a]) * f;
        timeLeft = 0;
      }
    }
  }
}
