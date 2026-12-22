/**
 * g2core / TinyG driver (JSON mode).
 *
 * - line-mode flow control: up to 4 lines in flight, each `{"r":...}` frees one
 * - status from `{"sr":{...}}` (auto reports + `{"sr":null}` polls)
 * - realtime: `!` hold, `~` resume, `%` queue flush (in hold), 0x18 reset
 * - homing `G28.2`, unlock `{"clear":null}`, overrides `mfo` / `mto` / `spo`
 */
import type {
  Axis,
  AxisPosition,
  ControllerCapabilities,
  ControllerSetting,
  FirmwareType,
  JogRequest,
  MachineStatus,
  ModalState,
  OverrideKind,
} from "../types";
import { BaseController, ControllerError, type ControllerOptions } from "./BaseController";
import { fmtNum } from "./grblProtocol";

/** g2core `stat` codes → machine status. */
export const G2_STAT: Record<number, { status: MachineStatus; label: string }> = {
  0: { status: "Unknown", label: "Initializing" },
  1: { status: "Idle", label: "Ready" },
  2: { status: "Alarm", label: "Alarm" },
  3: { status: "Idle", label: "Program stop" },
  4: { status: "Idle", label: "Program end" },
  5: { status: "Run", label: "Run" },
  6: { status: "Hold", label: "Hold" },
  7: { status: "Run", label: "Probe" },
  8: { status: "Run", label: "Cycle" },
  9: { status: "Home", label: "Homing" },
  10: { status: "Jog", label: "Jog" },
  11: { status: "Door", label: "Interlock" },
  12: { status: "Alarm", label: "Shutdown" },
  13: { status: "Alarm", label: "Panic" },
};

/** g2core status (error) codes, from g2core's error.h (common subset). */
export const G2_ERRORS: Record<number, string> = {
  0: "OK",
  1: "Generic error",
  2: "Function would block here (call again)",
  3: "Function had no-operation",
  4: "Operation is complete",
  5: "Operation was shut down (terminated gracefully)",
  6: "System panic (not graceful)",
  7: "Function returned end-of-line",
  8: "Function returned end-of-file",
  9: "File is not open",
  10: "Maximum file size exceeded",
  11: "Illegal or unavailable device",
  12: "Buffer is empty",
  13: "Buffer is full",
  14: "Buffer is full - fatal",
  15: "System is initializing",
  16: "Function is entering boot loader",
  17: "Function is stubbed",
  18: "System alarm triggered",
  19: "No display",
  20: "Internal error",
  21: "Internal range error",
  22: "Floating point error",
  23: "Divide by zero",
  24: "Invalid address",
  25: "Read-only address",
  26: "Initialization failure",
  27: "Shutdown",
  28: "Panic",
  29: "Failed to get planner buffer",
  30: "Failed to get planner buffer (2)",
  32: "Previous move was too short",
  33: "Prepare: buffer is full",
  100: "Unrecognized command or config name",
  101: "Invalid or malformed command",
  102: "Bad number format",
  103: "Unsupported number or JSON type",
  104: "Parameter is read-only",
  105: "Parameter cannot be read",
  106: "Command not accepted at this time",
  107: "Input exceeds max length",
  108: "Input less than minimum value",
  109: "Input exceeds maximum value",
  110: "Input value range error",
  111: "JSON syntax error",
  112: "JSON input has too many pairs",
  113: "JSON string too long",
  114: "Nested JSON container",
  115: "JSON maximum depth exceeded",
  116: "JSON value type error",
  130: "Generic G-code input error",
  131: "G-code command unsupported",
  132: "M-code command unsupported",
  133: "G-code modal group violation",
  134: "Axis word missing",
  135: "Axis cannot be present",
  136: "Axis is invalid for this command",
  137: "Axis is disabled",
  138: "Axis target position is missing",
  139: "Axis target position is invalid",
  140: "Selected plane is missing",
  141: "Selected plane is invalid",
  142: "Feedrate not specified",
  143: "Inverse time mode cannot be used with this command",
  144: "Rotary axes cannot be used with this command",
  145: "G0 or G1 must be active for G53",
  146: "Requested velocity exceeds limits",
  147: "Cutter compensation cannot be enabled",
  148: "Programmed point same as current point",
  149: "Spindle speed below minimum",
  150: "Spindle speed exceeded maximum",
  151: "Spindle must be off for this command",
  152: "Spindle must be turning for this command",
  153: "Arc specification error",
  154: "Arc specification error: missing axis(es)",
  155: "Arc specification error: missing offset(s)",
  156: "Arc specification error: radius arc out of tolerance",
  157: "Arc specification error: endpoint is starting point",
  158: "P word is missing",
  159: "P word is invalid",
  160: "P word is zero",
  161: "P word is negative",
  162: "P word is not an integer",
  163: "P word is not a valid tool number",
  164: "D word is missing",
  165: "D word is invalid",
  166: "E word is missing",
  167: "E word is invalid",
  168: "H word is missing",
  169: "H word is invalid",
  170: "L word is missing",
  171: "L word is invalid",
  172: "Q word is missing",
  173: "Q word is invalid",
  174: "R word is missing",
  175: "R word is invalid",
  176: "S word is missing",
  177: "S word is invalid",
  178: "T word is missing",
  179: "T word is invalid",
  200: "Generic error for kinematics / planner",
  201: "Move is too short (minimum length)",
  202: "Move is too short (minimum time)",
  203: "Machine is alarmed - command not processed",
  204: "Limit switch hit - shutdown occurred",
  205: "Planner failed to converge",
  220: "Soft limit exceeded",
  221: "Soft limit exceeded - X min",
  222: "Soft limit exceeded - X max",
  223: "Soft limit exceeded - Y min",
  224: "Soft limit exceeded - Y max",
  225: "Soft limit exceeded - Z min",
  226: "Soft limit exceeded - Z max",
  227: "Soft limit exceeded - A min",
  228: "Soft limit exceeded - A max",
  229: "Soft limit exceeded - B min",
  230: "Soft limit exceeded - B max",
  231: "Soft limit exceeded - C min",
  232: "Soft limit exceeded - C max",
  233: "Soft limit exceeded during arc",
  240: "Homing cycle failed",
  241: "Homing error - bad or no axis specified",
  242: "Homing error - search velocity is zero",
  243: "Homing error - latch velocity is zero",
  244: "Homing error - travel min & max are the same",
  245: "Homing error - negative latch backoff",
  246: "Homing error - homing switches misconfigured",
  250: "Probe cycle failed",
  251: "Probe endpoint is starting point",
  252: "Jogging cycle failed",
};

export const G2_SETTING_TOKENS: Record<string, { description: string; units?: string }> = {
  am: { description: "Axis mode" },
  vm: { description: "Velocity maximum", units: "mm/min" },
  fr: { description: "Feed rate maximum", units: "mm/min" },
  tn: { description: "Travel minimum", units: "mm" },
  tm: { description: "Travel maximum", units: "mm" },
  jm: { description: "Jerk maximum", units: "km/min³" },
  jh: { description: "Jerk homing", units: "km/min³" },
  hi: { description: "Homing input" },
  hd: { description: "Homing direction" },
  sv: { description: "Homing search velocity", units: "mm/min" },
  lv: { description: "Homing latch velocity", units: "mm/min" },
  lb: { description: "Homing latch backoff", units: "mm" },
  zb: { description: "Homing zero backoff", units: "mm" },
  ma: { description: "Motor map to axis" },
  sa: { description: "Step angle", units: "deg" },
  tr: { description: "Travel per revolution", units: "mm" },
  mi: { description: "Microsteps" },
  po: { description: "Polarity" },
  pm: { description: "Power management mode" },
  pl: { description: "Power level" },
  fv: { description: "Firmware version" },
  fb: { description: "Firmware build" },
  hp: { description: "Hardware platform" },
  hv: { description: "Hardware version" },
  id: { description: "Board ID" },
  jv: { description: "JSON verbosity" },
  sv_: { description: "Status report verbosity" },
  si: { description: "Status report interval", units: "ms" },
  ja: { description: "Junction aggression" },
  ct: { description: "Chordal tolerance", units: "mm" },
  mt: { description: "Motor disable timeout", units: "s" },
  gun: { description: "Default units mode" },
  gco: { description: "Default coordinate system" },
  gpl: { description: "Default plane" },
  gdi: { description: "Default distance mode" },
};

const G2_UNITS_INCH = 0;

/** Flatten a g2core JSON group into settings: {"x":{"vm":1000}} → key "xvm". */
export function flattenG2Settings(obj: Record<string, unknown>, prefix = ""): ControllerSetting[] {
  const out: ControllerSetting[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      out.push(...flattenG2Settings(v as Record<string, unknown>, prefix + k));
      continue;
    }
    const meta = G2_SETTING_TOKENS[k] ?? (k === "sv" && !prefix ? G2_SETTING_TOKENS.sv_ : undefined);
    const group = prefix ? (/^\d$/.test(prefix) ? `Motor ${prefix}` : `${prefix.toUpperCase()} axis`) : "System";
    out.push({ key: prefix + k, value: String(v), description: meta?.description, units: meta?.units, group });
  }
  return out;
}

export interface G2StatusPatch {
  status?: MachineStatus;
  stat?: number;
  wpos?: Partial<AxisPosition>;
  mpos?: Partial<AxisPosition>;
  feed?: number;
  velocity?: number;
  inches?: boolean;
  modal?: Partial<ModalState>;
  line?: number;
  spindleSpeed?: number;
  spindleOn?: boolean;
  spindleDirection?: "cw" | "ccw" | "off";
  flood?: boolean;
  mist?: boolean;
}

/** Parse the content of an `sr` object. */
export function parseG2Status(sr: Record<string, unknown>): G2StatusPatch {
  const n = (k: string) => (typeof sr[k] === "number" ? (sr[k] as number) : undefined);
  const p: G2StatusPatch = {};
  const stat = n("stat");
  if (stat !== undefined) {
    p.stat = stat;
    p.status = G2_STAT[stat]?.status ?? "Unknown";
  }
  const axes = ["x", "y", "z", "a", "b", "c"] as const;
  for (const a of axes) {
    const w = n(`pos${a}`);
    if (w !== undefined) (p.wpos ??= {})[a] = w;
    const m = n(`mpo${a}`);
    if (m !== undefined) (p.mpos ??= {})[a] = m;
  }
  if (n("feed") !== undefined) p.feed = n("feed");
  if (n("vel") !== undefined) p.velocity = n("vel");
  if (n("line") !== undefined) p.line = n("line");
  const unit = n("unit");
  const modal: Partial<ModalState> = {};
  if (unit !== undefined) {
    p.inches = unit === G2_UNITS_INCH;
    modal.units = p.inches ? "G20" : "G21";
  }
  const coor = n("coor");
  if (coor !== undefined && coor >= 1 && coor <= 6) modal.wcs = `G${53 + coor}` as ModalState["wcs"];
  const dist = n("dist");
  if (dist !== undefined) modal.distance = dist === 1 ? "G91" : "G90";
  const momo = n("momo");
  if (momo !== undefined) modal.motion = (["G0", "G1", "G2", "G3", "G80"] as const)[momo] ?? modal.motion;
  const plan = n("plan");
  if (plan !== undefined) modal.plane = (["G17", "G18", "G19"] as const)[plan] ?? modal.plane;
  const frmo = n("frmo");
  if (frmo !== undefined) modal.feedMode = frmo === 0 ? "G93" : "G94";
  if (n("tool") !== undefined) modal.tool = n("tool");
  if (Object.keys(modal).length) p.modal = modal;
  const sps = n("sps");
  if (sps !== undefined) p.spindleSpeed = sps;
  const spe = n("spe");
  const spd = n("spd");
  if (spe !== undefined) {
    p.spindleOn = spe !== 0;
    p.spindleDirection = spe === 0 ? "off" : spd === 1 ? "ccw" : "cw";
  }
  const cof = n("cof");
  if (cof !== undefined) p.flood = cof !== 0;
  const com = n("com");
  if (com !== undefined) p.mist = com !== 0;
  return p;
}

export class G2coreController extends BaseController {
  readonly firmware: FirmwareType = "g2core";
  private inches = false;
  private bannerWaiters: (() => void)[] = [];
  private bannerSeen = false;
  private pollPending = false;

  constructor(options: ControllerOptions = {}) {
    super(options);
    this.flowMode = "line";
    this.maxLinesInFlight = 4;
  }

  protected async handshake(): Promise<void> {
    const t = this.opts.handshakeTimeoutMs;
    await new Promise<void>((resolve) => {
      if (this.bannerSeen) return resolve();
      const h = this.setTimer(resolve, Math.min(t, 1500));
      this.bannerWaiters.push(() => {
        this.clearTimer(h);
        resolve();
      });
    });
    await this.requestWithTimeout('{"ej":1}', t).catch(() => undefined); // TinyG: enable JSON mode
    const fv = await this.requestWithTimeout('{"fv":null}', t);
    const fb = await this.requestWithTimeout('{"fb":null}', t).catch(() => [] as string[]);
    const version = this.extract(fv, "fv") ?? "unknown";
    const build = this.extract(fb, "fb");
    this.setInfo({
      type: "g2core",
      version: String(version),
      info: build !== undefined ? `build ${build}` : undefined,
      axes: ["x", "y", "z"],
      capabilities: this.capabilities(),
    });
    // ask for machine positions in status reports (ignored by old TinyG builds)
    await this.request('{"sr":{"stat":t,"posx":t,"posy":t,"posz":t,"mpox":t,"mpoy":t,"mpoz":t,"vel":t,"feed":t,"unit":t,"coor":t,"dist":t,"momo":t,"line":t}}', "internal").catch(
      () => undefined,
    );
    await this.request('{"sr":null}', "internal").catch(() => undefined);
  }

  private extract(lines: string[], key: string): unknown {
    for (const l of lines) {
      try {
        const j = JSON.parse(l);
        if (j?.r && key in j.r) return j.r[key];
        if (j && key in j) return j[key];
      } catch {
        /* not JSON */
      }
    }
    return undefined;
  }

  protected classifyLine(line: string): "status" | "ack" | "other" {
    if (line.startsWith('{"sr"') || line.startsWith('{"qr"') || line.startsWith('{"r":{"sr"')) return "status";
    if (line.startsWith('{"r"')) return "ack";
    return "other";
  }

  protected handleLine(line: string): void {
    if (!line.startsWith("{")) {
      // text-mode prompt or boot noise
      if (/ok>$/.test(line) && this.inflight.length) this.ackOk();
      else this.collect(line);
      return;
    }
    let j: Record<string, unknown>;
    try {
      j = JSON.parse(line);
    } catch {
      this.log("warn", `Malformed JSON: ${line}`);
      return;
    }
    if (j.sr && typeof j.sr === "object") this.onStatus(j.sr as Record<string, unknown>);
    if (j.prb && typeof j.prb === "object") this.onProbe(j.prb as Record<string, unknown>);
    if (j.er && typeof j.er === "object") this.onException(j.er as Record<string, unknown>);
    if ("r" in j) {
      const r = (j.r ?? {}) as Record<string, unknown>;
      if (r.sr && typeof r.sr === "object") this.onStatus(r.sr as Record<string, unknown>);
      if (r.prb && typeof r.prb === "object") this.onProbe(r.prb as Record<string, unknown>);
      if (typeof r.msg === "string" && /SYSTEM READY/i.test(r.msg) || ("fv" in r && "hp" in r && "id" in r && !this.inflight.length)) {
        this.onBanner();
        return;
      }
      const f = Array.isArray(j.f) ? (j.f as number[]) : undefined;
      const code = f ? Number(f[1]) : 0;
      if (this.inflight[0]?.kind === "poll") this.pollPending = false;
      this.collect(line);
      if (code === 0) this.ackOk();
      else this.ackError(code, (typeof r.msg === "string" && r.msg) || G2_ERRORS[code] || `Status ${code}`);
    }
  }

  private onBanner() {
    if (this.inflight.length) this.failInflight("Controller reset");
    this.bannerSeen = true;
    this.bannerWaiters.splice(0).forEach((w) => w());
  }

  private onStatus(sr: Record<string, unknown>) {
    const p = parseG2Status(sr);
    if (p.inches !== undefined) this.inches = p.inches;
    const k = this.inches ? 25.4 : 1;
    const merge = (base: AxisPosition, v?: Partial<AxisPosition>, scale = 1): AxisPosition | undefined => {
      if (!v) return undefined;
      const o: AxisPosition = { ...base };
      for (const [ax, val] of Object.entries(v)) (o as unknown as Record<string, number>)[ax] = ["a", "b", "c"].includes(ax) ? val! : val! * scale;
      return o;
    };
    const wpos = merge(this._state.wpos, p.wpos, k);
    const mpos = merge(this._state.mpos, p.mpos, 1); // mpo is always mm
    let patch: Partial<typeof this._state>;
    if (wpos && mpos) {
      patch = { wpos, mpos, wco: { x: mpos.x - wpos.x, y: mpos.y - wpos.y, z: mpos.z - wpos.z } };
    } else patch = this.applyPositions({ wpos, mpos });
    if (p.status) patch.status = p.status;
    if (p.velocity !== undefined) patch.feedRate = p.velocity * k;
    if (p.modal) patch.modal = { ...this._state.modal, ...p.modal, ...(p.feed !== undefined ? { feed: p.feed * k } : {}) };
    if (p.spindleSpeed !== undefined) patch.spindleSpeed = p.spindleSpeed;
    if (p.spindleOn !== undefined) patch.spindleOn = p.spindleOn;
    if (p.spindleDirection) patch.spindleDirection = p.spindleDirection;
    if (p.flood !== undefined) patch.floodCoolant = p.flood;
    if (p.mist !== undefined) patch.mistCoolant = p.mist;
    patch.reportUnits = this.inches ? "inch" : "mm";
    if (p.status && p.status !== "Alarm") patch.alarm = undefined;
    this.updateState(patch);
    if (p.status === "Alarm" && p.stat !== undefined && !this._state.alarm) {
      const label = G2_STAT[p.stat]?.label ?? "Alarm";
      this.raiseAlarm(p.stat, `Machine ${label.toLowerCase()} - send {"clear":null} to clear`);
    }
  }

  private onProbe(prb: Record<string, unknown>) {
    const n = (k: string) => (typeof prb[k] === "number" ? (prb[k] as number) : undefined);
    const k = this.inches ? 25.4 : 1;
    const position: AxisPosition = {
      x: n("x") !== undefined ? n("x")! * k : this._state.mpos.x,
      y: n("y") !== undefined ? n("y")! * k : this._state.mpos.y,
      z: n("z") !== undefined ? n("z")! * k : this._state.mpos.z,
    };
    this.reportProbe({ success: n("e") === 1, position });
  }

  private onException(er: Record<string, unknown>) {
    const st = typeof er.st === "number" ? er.st : Number(er.st);
    const msg = typeof er.msg === "string" ? er.msg : G2_ERRORS[st] ?? `Exception ${st}`;
    this.log("error", `g2core exception ${st}: ${msg}`);
    if (st === 204 || st === 18 || st === 27 || st === 28 || (st >= 220 && st <= 233)) this.raiseAlarm(st, msg);
    else this.events.emit("error", { code: st, message: msg });
  }

  protected realtimeFor(text: string): Uint8Array | undefined {
    if (text === "!" || text === "~" || text === "%") return new Uint8Array([text.charCodeAt(0)]);
    if (text === "\x18") return new Uint8Array([0x18]);
    return undefined;
  }

  protected pollStatus(): void {
    if (this.pollPending || this.inflight.length >= this.maxLinesInFlight || this.queue.length) return;
    this.pollPending = true;
    this.request('{"sr":null}', "poll").then(
      () => (this.pollPending = false),
      () => (this.pollPending = false),
    );
  }

  protected async feedHold(): Promise<void> {
    await this.writeRaw("!");
  }

  protected async cycleStart(): Promise<void> {
    await this.writeRaw("~");
  }

  protected async resetFirmware(): Promise<void> {
    await this.writeRaw(new Uint8Array([0x18]));
    this.failInflight("Reset");
  }

  /** g2core: feed hold then queue flush (`!%`) — a full reset (0x18) reboots the board. */
  protected async stopMachine(): Promise<void> {
    await this.feedHold();
    await this.waitForStopped(1500);
    await this.writeRaw("%");
    this.failInflight("Stopped");
  }

  protected async onJobErrorPause(): Promise<void> {
    await this.feedHold();
  }

  protected jogCommands(req: JogRequest): string[] {
    const words = (Object.keys(req.axes) as Axis[])
      .filter((a) => req.axes[a] !== undefined && Number.isFinite(req.axes[a]!))
      .map((a) => `${a.toUpperCase()}${fmtNum(req.axes[a]!)}`);
    if (!words.length) return [];
    const move = `G1 ${words.join(" ")} F${fmtNum(req.feed)}`;
    if (req.machine) return [`G21 G90 G53 ${move}`];
    if (req.absolute) return [`G21 G90 ${move}`];
    return [`G21 G91 ${move}`, "G90"];
  }

  async jogCancel(): Promise<void> {
    this.assertConnected();
    await this.writeRaw("!");
    await this.writeRaw("%");
  }

  protected homeCommands(axes?: Axis[]): string[] {
    const list = axes && axes.length ? axes : (["x", "y", "z"] as Axis[]);
    return [`G28.2 ${list.map((a) => `${a.toUpperCase()}0`).join(" ")}`];
  }

  protected unlockCommand(): string {
    return '{"clear":null}';
  }

  async unlock(): Promise<void> {
    await super.unlock();
    this.updateState({ alarm: undefined });
  }

  protected syncCommand(): string {
    return "G4 P0";
  }

  protected workZeroCommand(axes: Axis[], value: number): string {
    const wcs = this._state.modal.wcs ?? "G54";
    const p = Number(wcs.slice(1)) - 53;
    return `G10 L20 P${p} ${axes.map((a) => `${a.toUpperCase()}${fmtNum(value)}`).join(" ")}`;
  }

  protected capabilities(): ControllerCapabilities {
    return {
      realtimeOverrides: true,
      jogCommand: false,
      homing: true,
      probing: true,
      settings: true,
      toolChange: false,
      laserMode: false,
      checkMode: false,
    };
  }

  async setOverride(kind: OverrideKind, percent: number): Promise<void> {
    this.assertConnected();
    const p = Math.max(kind === "rapid" ? 5 : 5, Math.min(200, percent));
    const key = kind === "feed" ? "mfo" : kind === "rapid" ? "mto" : "spo";
    await this.request(`{"${key}":${fmtNum(p / 100)}}`, "internal", { front: true });
    this.updateState({ overrides: { ...this._state.overrides, [kind]: Math.round(p) } });
  }

  async readSettings(): Promise<ControllerSetting[]> {
    this.assertConnected();
    const groups = ["sys", "x", "y", "z", "a", "1", "2", "3", "4"];
    const out: ControllerSetting[] = [];
    for (const g of groups) {
      const lines = await this.request(`{"${g}":null}`, "internal").catch(() => [] as string[]);
      for (const l of lines) {
        try {
          const j = JSON.parse(l);
          const v = j?.r?.[g];
          if (v && typeof v === "object") out.push(...flattenG2Settings(v, g === "sys" ? "" : g));
        } catch {
          /* ignore */
        }
      }
    }
    this._settings = out;
    this.events.emit("settings", out);
    return out;
  }

  async writeSetting(key: string, value: string): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    if (!/^[a-z0-9]+$/i.test(key)) throw new ControllerError(`Invalid g2core setting "${key}"`, "setting");
    const v = value.trim();
    const json = /^-?\d+(\.\d+)?$/.test(v) || v === "true" || v === "false" ? v : JSON.stringify(v);
    await this.request(`{"${key}":${json}}`, "cmd");
    const existing = this._settings.find((s) => s.key === key);
    if (existing) existing.value = v;
    this._settings = [...this._settings];
    this.events.emit("settings", this._settings);
  }
}
