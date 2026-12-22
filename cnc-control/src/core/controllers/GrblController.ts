/**
 * GRBL family driver: GRBL 1.1 (and 0.9), grblHAL and FluidNC.
 *
 * - character-counting streaming against the controller RX buffer
 * - realtime bytes for status, hold, resume, reset, jog cancel, overrides
 * - `$J=` jogging, `$H` homing, `$X` unlock, `$$` settings, `$#`, `$G`, `$I`
 */
import type {
  Axis,
  AxisPosition,
  ControllerCapabilities,
  ControllerSetting,
  FirmwareType,
  JogRequest,
  ModalState,
  OverrideKind,
} from "../types";
import { BaseController, ControllerError, type ControllerOptions } from "./BaseController";
import {
  FLUIDNC_ALARMS,
  FLUIDNC_ERRORS,
  GRBLHAL_ALARMS,
  GRBLHAL_ERRORS,
  GRBLHAL_SETTINGS,
  GRBL_ALARMS,
  GRBL_ERRORS,
  GRBL_SETTINGS,
  type SettingMeta,
} from "./grblTables";
import {
  RT,
  applyOverrideSteps,
  computeOverrideSteps,
  fmtNum,
  parseGcState,
  parseParamReport,
  parseProbeReport,
  parseSettingLine,
  parseStatusReport,
} from "./grblProtocol";

export type GrblFamily = "grbl" | "grblhal" | "fluidnc";

export interface GrblBanner {
  firmware: GrblFamily;
  version: string;
  text: string;
}

/** Recognise GRBL / grblHAL / FluidNC startup banners. */
export function parseGrblBanner(line: string): GrblBanner | undefined {
  const t = line.trim();
  const fluid = /^Grbl\s+(\S+)\s+\[FluidNC\s+v?([^\s\]]+)/i.exec(t);
  if (fluid) return { firmware: "fluidnc", version: fluid[2], text: t };
  const hal = /^GrblHAL\s+(\S+)/i.exec(t);
  if (hal) return { firmware: "grblhal", version: hal[1], text: t };
  const grbl = /^Grbl\s+(\d[\w.]*)/i.exec(t);
  if (grbl) return { firmware: "grbl", version: grbl[1], text: t };
  return undefined;
}

export function grblAlarmMessage(fw: GrblFamily, code: number | string): string {
  const table = fw === "grblhal" ? GRBLHAL_ALARMS : fw === "fluidnc" ? FLUIDNC_ALARMS : GRBL_ALARMS;
  const n = Number(code);
  return table[n] ?? `Unknown alarm ${code}`;
}

export function grblErrorMessage(fw: GrblFamily, code: number | string): string {
  const table = fw === "grblhal" ? GRBLHAL_ERRORS : fw === "fluidnc" ? FLUIDNC_ERRORS : GRBL_ERRORS;
  const n = Number(code);
  if (!Number.isFinite(n)) return String(code); // GRBL 0.9 sends text errors
  return table[n] ?? `Unknown error ${code}`;
}

export function grblSettingMeta(fw: GrblFamily, key: string): SettingMeta | undefined {
  const m = /^\$(\d+)$/.exec(key);
  if (!m) return undefined;
  const table = fw === "grbl" ? GRBL_SETTINGS : GRBLHAL_SETTINGS;
  return table[Number(m[1])];
}

const DEFAULT_RX: Record<GrblFamily, number> = { grbl: 128, grblhal: 128, fluidnc: 128 };

export class GrblController extends BaseController {
  readonly firmware: FirmwareType;
  protected readonly family: GrblFamily;
  /** Work coordinate systems and offsets reported by `$#`. */
  readonly workOffsets: Record<string, AxisPosition | number> = {};
  private bannerWaiters: (() => void)[] = [];
  private rxSized = false;
  private reportInches = false;
  private laserMode = false;
  private homingEnabled = true;
  private awaitingResetBanner = false;
  private resetTimer?: ReturnType<typeof setTimeout>;
  private versionDetail?: string;

  constructor(family: GrblFamily = "grbl", options: ControllerOptions = {}) {
    super(options);
    this.family = family;
    this.firmware = family;
    this.flowMode = "char";
    this.rxBufferSize = options.rxBufferSize ?? DEFAULT_RX[family];
    this.rxSized = options.rxBufferSize !== undefined;
  }

  /** RX buffer size currently used for character counting. */
  get rxBuffer(): number {
    return this.rxBufferSize;
  }

  /* ---------------------------------------------------------------- */
  /* Handshake                                                         */
  /* ---------------------------------------------------------------- */

  protected async handshake(): Promise<void> {
    const t = this.opts.handshakeTimeoutMs;
    let got = await this.waitForBanner(t);
    if (!got) {
      // Board did not reset on open (ESP32 / native USB / WebSocket): ask for a banner.
      this.log("info", "No startup banner, sending soft reset");
      await this.writeRaw(RT.RESET);
      got = await this.waitForBanner(t);
    }
    if (!got) {
      // maybe a non-resetting GRBL that ignores ctrl-x over this link: try $I
      await this.requestWithTimeout("$I", t);
    } else {
      await this.requestWithTimeout("$I", t).catch((e) => this.log("warn", `$I failed: ${(e as Error).message}`));
    }
    await this.readSettings().catch((e) => this.log("warn", `Reading settings failed: ${(e as Error).message}`));
    await this.request("$G").catch(() => undefined);
    await this.request("$#").catch(() => undefined);
    this.pollStatus();
  }

  private waitForBanner(ms: number): Promise<boolean> {
    if (this._info && this.bannerSeen) {
      this.bannerSeen = false;
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      let done = false;
      const h = this.setTimer(() => {
        if (done) return;
        done = true;
        const i = this.bannerWaiters.indexOf(w);
        if (i >= 0) this.bannerWaiters.splice(i, 1);
        resolve(false);
      }, ms);
      const w = () => {
        if (done) return;
        done = true;
        this.clearTimer(h);
        resolve(true);
      };
      this.bannerWaiters.push(w);
    });
  }
  private bannerSeen = false;

  /* ---------------------------------------------------------------- */
  /* Incoming                                                          */
  /* ---------------------------------------------------------------- */

  protected classifyLine(line: string): "status" | "ack" | "other" {
    if (line.startsWith("<")) return "status";
    if (line === "ok") return "ack";
    return "other";
  }

  protected handleLine(line: string): void {
    if (line.startsWith("<") && line.endsWith(">")) return this.onStatus(line);
    if (line === "ok") {
      if (this.awaitingResetBanner) return;
      this.ackOk();
      return;
    }
    const err = /^error:\s*(.*)$/i.exec(line);
    if (err) {
      if (this.awaitingResetBanner) return;
      const code = /^\d+$/.test(err[1]) ? Number(err[1]) : err[1];
      this.ackError(code, grblErrorMessage(this.family, code));
      return;
    }
    const alarm = /^ALARM:\s*(.*)$/i.exec(line);
    if (alarm) {
      const code = /^\d+$/.test(alarm[1]) ? Number(alarm[1]) : alarm[1];
      this.raiseAlarm(code, grblAlarmMessage(this.family, code));
      return;
    }
    const banner = parseGrblBanner(line);
    if (banner) return this.onBanner(banner);
    if (line.startsWith("[")) return this.onBracket(line);
    if (line.startsWith("$")) {
      this.collect(line);
      return;
    }
    // other free text (FluidNC boot log, grblHAL plugins...)
    this.collect(line);
  }

  private onBanner(b: GrblBanner) {
    this.awaitingResetBanner = false;
    this.clearTimer(this.resetTimer);
    this.holdOutput = false;
    if (b.firmware !== this.family) {
      this.log("warn", `Firmware reports itself as ${b.firmware} (driver: ${this.family})`);
    }
    // the controller just (re)booted: anything in flight was lost
    if (this.inflight.length) this.failInflight("Controller reset");
    this.setInfo({
      type: this.family,
      version: b.version,
      info: b.text,
      axes: this._info?.axes ?? ["x", "y", "z"],
      capabilities: this.capabilities(),
    });
    this.bannerSeen = true;
    const waiters = this.bannerWaiters.splice(0);
    if (waiters.length) this.bannerSeen = false;
    waiters.forEach((w) => w());
    this.pump();
  }

  private onBracket(line: string) {
    const prb = parseProbeReport(line);
    if (prb) {
      const k = this.reportInches ? 25.4 : 1;
      const position = { ...prb.position, x: prb.position.x * k, y: prb.position.y * k, z: prb.position.z * k };
      this.workOffsets.PRB = position;
      this.collect(line);
      this.reportProbe({ success: prb.success, position });
      return;
    }
    const gc = parseGcState(line);
    if (gc) {
      this.collect(line);
      this.applyModal(gc);
      return;
    }
    const param = parseParamReport(line);
    if (param) {
      const k = this.reportInches ? 25.4 : 1;
      this.workOffsets[param.name] =
        typeof param.value === "number" ? param.value * k : { ...param.value, x: param.value.x * k, y: param.value.y * k, z: param.value.z * k };
      this.collect(line);
      return;
    }
    const ver = /^\[VER:([^:\]]*):?([^\]]*)\]$/.exec(line);
    if (ver) {
      this.versionDetail = ver[1];
      if (this._info) this.setInfo({ ...this._info, version: this._info.version || ver[1], info: `${this._info.info ?? ""} ${ver[1]}`.trim() });
      this.collect(line);
      return;
    }
    const opt = /^\[OPT:([^,\]]*),(\d+),(\d+)(?:,(\d+))?/.exec(line);
    if (opt) {
      const rx = Number(opt[3]);
      if (!this.opts.rxBufferSize && rx >= 64 && this.family !== "grbl") {
        this.rxBufferSize = rx;
        this.rxSized = true;
      }
      if (opt[4] && this._info) {
        const n = Math.min(6, Number(opt[4]));
        const axes = (["x", "y", "z", "a", "b", "c"] as Axis[]).slice(0, Math.max(3, n));
        this.setInfo({ ...this._info, axes });
      }
      this.collect(line);
      return;
    }
    const axs = /^\[AXS:\d+:([XYZABC]+)\]$/.exec(line); // grblHAL axis letters
    if (axs && this._info) {
      this.setInfo({ ...this._info, axes: axs[1].toLowerCase().split("") as Axis[] });
    }
    const msg = /^\[MSG:(.*)\]$/.exec(line);
    if (msg) {
      if (/unlock/i.test(msg[1]) && /\$H|\$X/.test(msg[1])) this.updateState({ status: "Alarm" });
      this.collect(line);
      return;
    }
    this.collect(line);
  }

  private onStatus(line: string) {
    const r = parseStatusReport(line);
    if (!r) return;
    const k = this.reportInches ? 25.4 : 1;
    const patch = this.applyPositions({ mpos: r.mpos, wpos: r.wpos, wco: r.wco }, k);
    patch.status = r.status;
    patch.subState = r.subState;
    if (r.feed !== undefined) patch.feedRate = r.feed * k;
    if (r.spindle !== undefined) patch.spindleSpeed = r.spindle;
    if (r.overrides) patch.overrides = r.overrides;
    if (r.accessories !== undefined) {
      const a = r.accessories;
      patch.spindleOn = a.includes("S") || a.includes("C");
      patch.spindleDirection = a.includes("S") ? "cw" : a.includes("C") ? "ccw" : "off";
      patch.floodCoolant = a.includes("F");
      patch.mistCoolant = a.includes("M");
    }
    patch.pins = r.pins ?? [];
    if (r.buffer) {
      patch.buffer = r.buffer;
      if (!this.rxSized && this.inflight.length === 0 && r.buffer.rx >= 64) {
        // grblHAL/FluidNC report their (larger) RX buffer; GRBL is capped at 128
        this.rxBufferSize = this.family === "grbl" ? Math.min(128, r.buffer.rx) : r.buffer.rx;
        this.rxSized = true;
      }
    }
    if (r.tool !== undefined) patch.modal = { ...this._state.modal, tool: r.tool };
    if (r.status !== "Alarm") patch.alarm = undefined;
    patch.reportUnits = this.reportInches ? "inch" : "mm";
    this.updateState(patch);
  }

  private applyModal(gc: Partial<ModalState>) {
    const modal = { ...this._state.modal, ...gc };
    const patch: Partial<typeof this._state> = { modal };
    if (gc.spindle) {
      patch.spindleDirection = gc.spindle === "M3" ? "cw" : gc.spindle === "M4" ? "ccw" : "off";
      patch.spindleOn = gc.spindle !== "M5";
    }
    if (gc.coolant) {
      patch.floodCoolant = gc.coolant.includes("M8");
      patch.mistCoolant = gc.coolant.includes("M7");
    }
    this.updateState(patch);
  }

  /* ---------------------------------------------------------------- */
  /* Protocol hooks                                                    */
  /* ---------------------------------------------------------------- */

  protected realtimeFor(text: string): Uint8Array | undefined {
    if (text === "?" || text === "!" || text === "~") return new Uint8Array([text.charCodeAt(0)]);
    if (text === "\x18" || /^(ctrl-x|\^x)$/i.test(text)) return new Uint8Array([RT.RESET]);
    if (text.length === 1 && text.charCodeAt(0) >= 0x80) return new Uint8Array([text.charCodeAt(0)]);
    return undefined;
  }

  protected pollStatus(): void {
    if (!this.transport?.isOpen) return;
    void this.writeRaw(RT.STATUS);
  }

  protected async feedHold(): Promise<void> {
    await this.writeRaw(RT.FEED_HOLD);
  }

  protected async cycleStart(): Promise<void> {
    await this.writeRaw(RT.CYCLE_START);
  }

  protected async resetFirmware(): Promise<void> {
    // ignore acks until the reset banner arrives (stale "ok"s must not ack new lines)
    this.awaitingResetBanner = true;
    this.holdOutput = true;
    this.clearTimer(this.resetTimer);
    this.resetTimer = this.setTimer(() => {
      this.awaitingResetBanner = false;
      this.holdOutput = false;
      this.pump();
    }, 2500);
    await this.writeRaw(RT.RESET);
    this.failInflight("Reset");
  }

  protected async onJobErrorPause(): Promise<void> {
    await this.feedHold();
  }

  protected jogCommands(req: JogRequest): string[] {
    const words = (Object.keys(req.axes) as Axis[])
      .filter((a) => req.axes[a] !== undefined && Number.isFinite(req.axes[a]!))
      .map((a) => `${a.toUpperCase()}${fmtNum(req.axes[a]!)}`);
    if (!words.length) return [];
    const mode = req.machine ? "G53" : req.absolute ? "G90" : "G91";
    return [`$J=G21 ${mode} ${words.join(" ")} F${fmtNum(req.feed)}`];
  }

  async jogCancel(): Promise<void> {
    this.assertConnected();
    await this.writeRaw(RT.JOG_CANCEL);
  }

  protected homeCommands(axes?: Axis[]): string[] {
    if (!axes || axes.length === 0 || ["x", "y", "z"].every((a) => axes.includes(a as Axis)) && axes.length === 3) return ["$H"];
    return [`$H${axes.map((a) => a.toUpperCase()).join("")}`];
  }

  protected unlockCommand(): string {
    return "$X";
  }

  protected syncCommand(): string {
    return "G4 P0";
  }

  protected capabilities(): ControllerCapabilities {
    return {
      realtimeOverrides: true,
      jogCommand: true,
      homing: this.homingEnabled,
      probing: true,
      settings: true,
      toolChange: this.family === "grblhal",
      laserMode: this.laserMode,
      checkMode: true,
    };
  }

  async setOverride(kind: OverrideKind, percent: number): Promise<void> {
    this.assertConnected();
    const current = this._state.overrides[kind];
    const bytes = computeOverrideSteps(kind, current, percent);
    if (!bytes.length) return;
    await this.writeRaw(new Uint8Array(bytes));
    const value = applyOverrideSteps(kind, current, bytes);
    this.updateState({ overrides: { ...this._state.overrides, [kind]: value } });
  }

  /** Toggle accessories with realtime commands (valid in Idle/Run/Hold). */
  async toggleAccessory(what: "flood" | "mist" | "spindleStop"): Promise<void> {
    this.assertConnected();
    await this.writeRaw(what === "flood" ? RT.FLOOD_TOGGLE : what === "mist" ? RT.MIST_TOGGLE : RT.SPINDLE_STOP);
  }

  /** Toggle check mode ($C). */
  async toggleCheckMode(): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    await this.request("$C", "cmd");
  }

  /* ---------------------------------------------------------------- */
  /* Settings                                                          */
  /* ---------------------------------------------------------------- */

  async readSettings(): Promise<ControllerSetting[]> {
    this.assertConnected();
    const lines = await this.request("$$", "internal");
    const settings: ControllerSetting[] = [];
    for (const l of lines) {
      const s = parseSettingLine(l);
      if (!s) continue;
      const meta = grblSettingMeta(this.family, s.key);
      settings.push({ key: s.key, value: s.value, description: meta?.description, units: meta?.units, group: meta?.group });
    }
    this._settings = settings;
    this.applySettingSideEffects();
    this.events.emit("settings", settings);
    return settings;
  }

  async writeSetting(key: string, value: string): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    const k = key.startsWith("$") ? key : `$${key}`;
    if (!/^\$[\w/.\-]+$/.test(k)) throw new ControllerError(`Invalid setting key "${key}"`, "setting");
    await this.request(`${k}=${value.trim()}`, "cmd");
    const existing = this._settings.find((s) => s.key === k);
    if (existing) existing.value = value.trim();
    else {
      const meta = grblSettingMeta(this.family, k);
      this._settings.push({ key: k, value: value.trim(), description: meta?.description, units: meta?.units, group: meta?.group });
    }
    this._settings = [...this._settings];
    this.applySettingSideEffects();
    this.events.emit("settings", this._settings);
  }

  private applySettingSideEffects() {
    const get = (k: string) => this._settings.find((s) => s.key === k)?.value;
    if (get("$13") !== undefined) this.reportInches = Number(get("$13")) === 1;
    if (get("$22") !== undefined) this.homingEnabled = Number(get("$22")) !== 0;
    if (get("$32") !== undefined) this.laserMode = Number(get("$32")) === 1;
    this.updateState({ reportUnits: this.reportInches ? "inch" : "mm" });
    if (this._info) this.setInfo({ ...this._info, capabilities: this.capabilities() });
  }

  /** Firmware version from `$I` (e.g. "1.1h.20190830"). */
  get buildVersion(): string | undefined {
    return this.versionDetail;
  }
}

export class GrblHalController extends GrblController {
  constructor(options: ControllerOptions = {}) {
    super("grblhal", options);
  }
}

export class FluidNCController extends GrblController {
  constructor(options: ControllerOptions = {}) {
    super("fluidnc", options);
  }
}
