/**
 * Smoothieware driver (Smoothieboard, grbl_mode enabled — the CNC default).
 *
 * - send-response streaming (one line in flight, wait for `ok`)
 * - `?` / `!` / `~` / ctrl-x handled immediately by Smoothie
 * - GRBL-style status reports (both `|` and legacy `,` formats)
 * - no `$J`: jogging uses `G91 G1 ... ` + `G90`
 * - `!!` / `ALARM:` mark the halted state, cleared by `$X` (or `M999`)
 * - settings from `M503` (config-override) and `config-set sd <key> <value>`
 */
import type {
  Axis,
  ControllerCapabilities,
  ControllerSetting,
  FirmwareType,
  JogRequest,
  OverrideKind,
} from "../types";
import { BaseController, ControllerError, type ControllerOptions } from "./BaseController";
import { RT, fmtNum, parseGcState, parseProbeReport, parseStatusReport } from "./grblProtocol";
import { parseM503 } from "./marlinProtocol";

export const SMOOTHIE_ALARMS: Record<string, string> = {
  halted: "Smoothie is halted (kill button, limit switch or error). Send $X or M999 to clear.",
  "Hard limit": "Hard limit switch triggered. Home or $X to continue.",
  "Abort during cycle": "Motion was aborted during a cycle. Position may be lost.",
  "Probe fail": "Probe did not trigger within the requested distance.",
  "Homing fail": "Homing cycle failed.",
};

export class SmoothieController extends BaseController {
  readonly firmware: FirmwareType = "smoothieware";
  private spindleOverride = 100;
  private lastSpindle?: { cmd: "M3" | "M4"; speed: number };
  private halted = false;

  constructor(options: ControllerOptions = {}) {
    super(options);
    this.flowMode = "line";
    this.maxLinesInFlight = 1;
  }

  protected async handshake(): Promise<void> {
    const t = this.opts.handshakeTimeoutMs;
    const lines = await this.requestWithTimeout("version", t);
    const v = lines.find((l) => /Build version/i.test(l));
    const version = v ? (/Build version:\s*([^,]+)/i.exec(v)?.[1] ?? "unknown") : "unknown";
    this.setInfo({ type: "smoothieware", version, info: v, axes: ["x", "y", "z"], capabilities: this.capabilities() });
    await this.request("$G", "internal").catch(() => undefined);
    this.pollStatus();
  }

  protected classifyLine(line: string): "status" | "ack" | "other" {
    if (line.startsWith("<")) return "status";
    if (line === "ok") return "ack";
    return "other";
  }

  protected handleLine(line: string): void {
    if (line.startsWith("<") && line.endsWith(">")) return this.onStatus(line);
    if (/^ok\b/.test(line)) {
      this.ackOk();
      return;
    }
    if (line === "!!") {
      this.halted = true;
      this.updateState({ status: "Alarm", alarm: { code: "halted", message: SMOOTHIE_ALARMS.halted } });
      if (this.inflight.length) this.ackError("halted", SMOOTHIE_ALARMS.halted);
      return;
    }
    const alarm = /^ALARM:\s*(.*)$/i.exec(line);
    if (alarm) {
      this.halted = true;
      const key = Object.keys(SMOOTHIE_ALARMS).find((k) => alarm[1].toLowerCase().includes(k.toLowerCase()));
      this.raiseAlarm(alarm[1] || "halted", key ? SMOOTHIE_ALARMS[key] : alarm[1]);
      return;
    }
    const err = /^error:\s*(.*)$/i.exec(line);
    if (err) {
      this.ackError(err[1], err[1]);
      return;
    }
    const prb = parseProbeReport(line);
    if (prb) {
      this.collect(line);
      this.reportProbe({ success: prb.success, position: prb.position });
      return;
    }
    const gc = parseGcState(line);
    if (gc) {
      this.collect(line);
      this.updateState({ modal: { ...this._state.modal, ...gc } });
      return;
    }
    if (/^Smoothie/i.test(line) && this.inflight.length) {
      // reset banner: anything in flight is lost
      this.failInflight("Controller reset");
    }
    this.collect(line);
  }

  private onStatus(line: string) {
    const r = parseStatusReport(line);
    if (!r) return;
    const patch = this.applyPositions({ mpos: r.mpos, wpos: r.wpos, wco: r.wco });
    patch.status = this.halted && r.status === "Idle" ? "Alarm" : r.status;
    patch.subState = r.subState;
    if (r.feed !== undefined) patch.feedRate = r.feed;
    if (r.spindle !== undefined) patch.spindleSpeed = r.spindle;
    if (r.pins) patch.pins = r.pins;
    if (r.status !== "Alarm" && !this.halted) patch.alarm = undefined;
    this.updateState(patch);
  }

  protected realtimeFor(text: string): Uint8Array | undefined {
    if (text === "?" || text === "!" || text === "~") return new Uint8Array([text.charCodeAt(0)]);
    if (text === "\x18") return new Uint8Array([RT.RESET]);
    return undefined;
  }

  protected pollStatus(): void {
    if (!this.transport?.isOpen) return;
    void this.writeRaw("?");
  }

  protected async feedHold(): Promise<void> {
    await this.writeRaw("!");
  }

  protected async cycleStart(): Promise<void> {
    await this.writeRaw("~");
  }

  protected async resetFirmware(): Promise<void> {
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
    const move = `G1 ${words.join(" ")} F${fmtNum(req.feed)}`;
    if (req.machine) return [`G53 ${move}`];
    if (req.absolute) return [`G90 ${move}`];
    return [`G91 ${move}`, "G90"];
  }

  /** Smoothie has no jog cancel: feed hold, abort (ctrl-x) and clear the resulting halt. */
  async jogCancel(): Promise<void> {
    this.assertConnected();
    await this.writeRaw("!");
    await this.writeRaw(RT.RESET);
    this.failInflight("Jog cancelled");
    this.queue = this.queue.filter((e) => {
      e.reject(new ControllerError("Jog cancelled", "cancelled"));
      return false;
    });
    await this.request("$X", "internal").catch(() => undefined);
    this.halted = false;
  }

  protected homeCommands(axes?: Axis[]): string[] {
    if (!axes || axes.length === 0) return ["$H"];
    return [`G28.2 ${axes.map((a) => `${a.toUpperCase()}0`).join(" ")}`];
  }

  protected unlockCommand(): string {
    return "$X";
  }

  async unlock(): Promise<void> {
    await super.unlock();
    this.halted = false;
    this.updateState({ status: "Idle", alarm: undefined });
  }

  protected syncCommand(): string {
    return "M400";
  }

  protected prepareJobLine(clean: string): string {
    if (this.spindleOverride !== 100 && /\bM0*[34]\b/i.test(clean) && /S\s*[-\d.]+/i.test(clean)) {
      return clean.replace(/S\s*([-\d.]+)/i, (_m, v) => `S${fmtNum((Number(v) * this.spindleOverride) / 100)}`);
    }
    return clean;
  }

  protected capabilities(): ControllerCapabilities {
    return {
      realtimeOverrides: false,
      jogCommand: false,
      homing: true,
      probing: true,
      settings: true,
      toolChange: false,
      laserMode: true,
      checkMode: false,
    };
  }

  async setOverride(kind: OverrideKind, percent: number): Promise<void> {
    this.assertConnected();
    const p = Math.round(Math.max(10, Math.min(200, percent)));
    if (kind === "feed") {
      await this.request(`M220 S${p}`, "internal", { front: true });
      this.updateState({ overrides: { ...this._state.overrides, feed: p } });
    } else if (kind === "spindle") {
      this.spindleOverride = p;
      this.updateState({ overrides: { ...this._state.overrides, spindle: p } });
      const s = this.lastSpindle;
      if (s && this._state.spindleOn) await this.request(`${s.cmd} S${fmtNum((s.speed * p) / 100)}`, "internal", { front: true });
    } else this.log("warn", "Smoothieware has no rapid override; ignored");
  }

  async setSpindle(dir: "cw" | "ccw" | "off", rpm?: number): Promise<void> {
    if (dir !== "off") this.lastSpindle = { cmd: dir === "cw" ? "M3" : "M4", speed: rpm ?? this.lastSpindle?.speed ?? 0 };
    const scaled = rpm !== undefined ? (rpm * this.spindleOverride) / 100 : undefined;
    await super.setSpindle(dir, scaled);
    this.updateState({ spindleOn: dir !== "off", spindleDirection: dir });
  }

  async readSettings(): Promise<ControllerSetting[]> {
    this.assertConnected();
    const lines = await this.request("M503", "internal");
    const settings = parseM503(lines);
    this._settings = settings;
    this.events.emit("settings", settings);
    return settings;
  }

  /** `M92`-style keys are sent as G-code then saved with M500; others via `config-set sd`. */
  async writeSetting(key: string, value: string): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    const k = key.trim();
    if (/^[GM]\d+/i.test(k)) {
      await this.request(`${k} ${value.trim()}`, "cmd");
      await this.request("M500", "cmd");
    } else if (/^[\w.]+$/.test(k)) {
      await this.request(`config-set sd ${k} ${value.trim()}`, "cmd");
    } else throw new ControllerError(`Invalid Smoothie setting "${key}"`, "setting");
    const existing = this._settings.find((s) => s.key === k);
    if (existing) existing.value = value.trim();
    else this._settings.push({ key: k, value: value.trim() });
    this._settings = [...this._settings];
    this.events.emit("settings", this._settings);
  }
}
