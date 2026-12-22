/**
 * Marlin driver (CNC / laser builds of Marlin 2.x).
 *
 * - send-response streaming; job lines carry line numbers + checksums
 *   (`N<n> <gcode>*<cs>`), `M110 N0` resets the counter at job start
 * - handles `ok`, `echo:busy: processing`, `Resend: n`, `Error:...`
 * - position from `M114`, settings from `M503`
 * - no realtime commands: pause = stop streaming, stop = `M410` quickstop,
 *   soft reset = `M112` emergency stop (board needs a reset afterwards)
 * - feed override with `M220 S<p>`; spindle override by scaling S words
 */
import type {
  Axis,
  ControllerCapabilities,
  ControllerSetting,
  FirmwareType,
  JogRequest,
  OverrideKind,
  ProbeRequest,
  ProbeResult,
} from "../types";
import { BaseController, ControllerError, type ControllerOptions, type OutEntry } from "./BaseController";
import { fmtNum } from "./grblProtocol";
import { marlinNumberedLine, parseM114, parseM503 } from "./marlinProtocol";

export class MarlinController extends BaseController {
  readonly firmware: FirmwareType = "marlin";
  private lineNo = 0;
  private history = new Map<number, string>();
  private resendFrom?: number;
  /** Number of resend requests served (diagnostics / tests). */
  resendCount = 0;
  private bootSeen = false;
  private bootWaiters: (() => void)[] = [];
  private busy = false;
  private busyTimer?: ReturnType<typeof setTimeout>;
  private lastPoll = 0;
  private pollPending = false;
  private spindleOverride = 100;
  private lastSpindle: { cmd: "M3" | "M4"; speed: number } | undefined;
  private halted = false;

  constructor(options: ControllerOptions = {}) {
    super(options);
    this.flowMode = "line";
    this.maxLinesInFlight = 1;
    this.clearInflightOnStop = false;
  }

  /* ---------------------------------------------------------------- */
  /* Handshake                                                         */
  /* ---------------------------------------------------------------- */

  protected async handshake(): Promise<void> {
    const t = this.opts.handshakeTimeoutMs;
    // Most boards reset when the port opens and print "start"; wait for it (or silence).
    await new Promise<void>((resolve) => {
      if (this.bootSeen) return resolve();
      const h = this.setTimer(() => resolve(), t);
      this.bootWaiters.push(() => {
        this.clearTimer(h);
        // give the firmware a moment to finish printing its boot messages
        this.setTimer(() => resolve(), Math.min(300, t));
      });
    });
    await this.requestWithTimeout("M110 N0", t * 2);
    this.lineNo = 0;
    const lines = await this.requestWithTimeout("M115", t * 2).catch(() => [] as string[]);
    const fw = lines.find((l) => /FIRMWARE_NAME:/i.test(l));
    const version = fw ? (/FIRMWARE_NAME:\s*Marlin\s*([^\s(]+)?/i.exec(fw)?.[1] ?? "") : "";
    const caps = lines.filter((l) => /^Cap:/i.test(l));
    const hasCap = (name: string) => caps.some((c) => new RegExp(`^Cap:${name}:1`, "i").test(c));
    this.setInfo({
      type: "marlin",
      version: version || "unknown",
      info: fw,
      axes: ["x", "y", "z"],
      capabilities: { ...this.capabilities(), laserMode: true, toolChange: hasCap("TOOLCHANGE") },
    });
    this.updateState({ status: "Idle" });
    await this.requestWithTimeout("M114", t * 2).catch(() => undefined);
  }

  /* ---------------------------------------------------------------- */
  /* Encoding                                                          */
  /* ---------------------------------------------------------------- */

  protected encodeEntry(entry: OutEntry): void {
    if (entry.kind === "job") {
      const n = ++this.lineNo;
      const text = marlinNumberedLine(n, entry.text);
      entry.meta = { ...(entry.meta ?? {}), lineNo: n, plain: entry.text };
      entry.text = text;
      this.history.set(n, text);
      if (this.history.size > 200) this.history.delete(n - 200);
    }
    if (/^M110\b/i.test(entry.text)) {
      const m = /N(\d+)/i.exec(entry.text);
      this.lineNo = m ? Number(m[1]) : 0;
      this.history.clear();
    }
    entry.bytes = entry.text.length + 1;
  }

  protected prepareJobLine(clean: string): string {
    // Marlin accepts one G/M command per line; keep text as-is, scale spindle speeds.
    if (this.spindleOverride !== 100 && /\bM0*[34]\b/i.test(clean) && /S\s*[-\d.]+/i.test(clean)) {
      return clean.replace(/S\s*([-\d.]+)/i, (_m, v) => `S${fmtNum((Number(v) * this.spindleOverride) / 100)}`);
    }
    return clean;
  }

  protected async beforeJobStart(): Promise<void> {
    await this.request("M110 N0", "internal", { front: true });
  }

  /* ---------------------------------------------------------------- */
  /* Incoming                                                          */
  /* ---------------------------------------------------------------- */

  protected classifyLine(line: string): "status" | "ack" | "other" {
    if (/^ok\b/i.test(line) && !/X:/.test(line)) return "ack";
    if (/^X:-?\d/.test(line) || /^(ok\s+)?T:/.test(line) || /^echo:busy/i.test(line)) return "status";
    return "other";
  }

  protected handleLine(line: string): void {
    if (/^ok\b/i.test(line)) {
      const pos = parseM114(line);
      if (pos) this.onPosition(pos);
      this.onOk();
      return;
    }
    const rs = /^(?:Resend|rs)[:\s]\s*N?(\d+)/i.exec(line);
    if (rs) {
      this.resendFrom = Number(rs[1]);
      return;
    }
    if (/^echo:busy:/i.test(line)) {
      this.busy = true;
      this.clearTimer(this.busyTimer);
      this.busyTimer = this.setTimer(() => {
        this.busy = false;
        this.refreshDerivedStatus();
      }, 3000);
      if (/paused for user|paused for input/i.test(line)) this.updateState({ status: "Hold" });
      else this.updateState({ status: this._state.status === "Home" ? "Home" : "Run" });
      return;
    }
    if (/^start$/i.test(line)) {
      this.onBoot();
      return;
    }
    if (/^Error:/i.test(line)) {
      const msg = line.replace(/^Error:\s*/i, "");
      if (/checksum|line ?number|no line number|last line|no checksum/i.test(msg)) {
        this.log("warn", `Marlin: ${msg} (will resend)`);
        return;
      }
      if (/halted|kill|stopped/i.test(msg)) {
        this.halted = true;
        this.raiseAlarm("halted", msg);
        return;
      }
      if (this.inflight[0]) this.inflight[0].failed = { code: "error", message: msg };
      else this.events.emit("error", { code: "error", message: msg });
      return;
    }
    if (/^echo:\s*Unknown command/i.test(line)) {
      if (this.inflight[0]) this.inflight[0].failed = { code: "unknown", message: line.replace(/^echo:\s*/i, "") };
      return;
    }
    if (/^!!/.test(line)) {
      this.raiseAlarm("halted", line);
      return;
    }
    const pos = parseM114(line);
    if (pos && /^X:/.test(line)) {
      this.onPosition(pos);
      this.collect(line);
      return;
    }
    if (/^\[PRB:/.test(line)) {
      // Marlin does not normally print PRB, but some forks do
      this.collect(line);
      return;
    }
    if (/G38 (?:failed|fail)|probe failed/i.test(line) && this.inflight[0]) {
      this.inflight[0].failed = { code: "probe", message: line };
    }
    if (/FIRMWARE_NAME:/i.test(line) && !this.bootSeen) this.onBoot();
    this.collect(line);
  }

  private onBoot() {
    const firstBoot = !this.bootSeen;
    this.bootSeen = true;
    this.halted = false;
    if (!firstBoot || this.inflight.length) this.failInflight("Controller reset");
    this.lineNo = 0;
    this.history.clear();
    const w = this.bootWaiters.splice(0);
    w.forEach((f) => f());
  }

  private onOk() {
    if (this.resendFrom !== undefined) {
      const n = this.resendFrom;
      this.resendFrom = undefined;
      const text = this.history.get(n);
      const e = this.inflight[0];
      if (text) {
        this.resendCount++;
        this.log("warn", `Resending line N${n}`);
        // lines after n that were already sent are re-sent too (normally just one in flight)
        if (e && (e.meta?.lineNo as number) === n) this.writeText(e.text + "\n");
        else {
          for (let i = n; i <= this.lineNo; i++) {
            const t = this.history.get(i);
            if (t) this.writeText(t + "\n");
          }
        }
        return;
      }
      this.log("error", `Resend requested for unknown line N${n}`);
    }
    const e = this.inflight[0];
    if (e?.kind === "poll") this.pollPending = false;
    if (e?.failed) this.ackError(e.failed.code, e.failed.message);
    else this.ackOk();
    this.refreshDerivedStatus();
  }

  private onPosition(pos: { x: number; y: number; z: number; a?: number }) {
    const patch = this.applyPositions({ wpos: pos });
    this.updateState(patch);
    this.refreshDerivedStatus();
  }

  private refreshDerivedStatus() {
    if (this.halted) return;
    let status = this._state.status;
    if (this._progress.state === "running") status = "Run";
    else if (this._progress.state === "paused") status = "Hold";
    else if (this.busy) status = status === "Home" ? "Home" : "Run";
    else if (this.inflight.length === 0 || this.inflight.every((e) => e.kind === "poll")) status = "Idle";
    if (status !== this._state.status) this.updateState({ status });
  }

  /* ---------------------------------------------------------------- */
  /* Protocol hooks                                                    */
  /* ---------------------------------------------------------------- */

  /**
   * Write a command that Marlin's emergency parser executes immediately
   * (M410, M108). The command still produces an "ok" in order, so a silent
   * placeholder is appended to the in-flight list to keep acks aligned.
   */
  private async writeImmediate(cmd: string) {
    this.inflight.push({ text: cmd, bytes: cmd.length + 1, kind: "poll", responses: [], resolve: () => {}, reject: () => {} });
    this.log("tx", cmd);
    await this.writeRaw(`${cmd}\n`);
  }

  async sendCommand(line: string): Promise<void> {
    const t = line.trim().toUpperCase();
    if (t === "M112") return this.softReset();
    if (t === "M410" || t === "M108") {
      this.assertConnected();
      return this.writeImmediate(t);
    }
    return super.sendCommand(line);
  }

  protected pollStatus(): void {
    if (this.pollPending || this.halted) return;
    const now = Date.now();
    const minGap = this._progress.state === "running" ? 1000 : 0;
    if (now - this.lastPoll < minGap) return;
    if (this.queue.length > 0) return;
    this.lastPoll = now;
    this.pollPending = true;
    this.request("M114", "poll").then(
      () => (this.pollPending = false),
      () => (this.pollPending = false),
    );
  }

  protected async feedHold(): Promise<void> {
    // no realtime hold: streaming stops; the planner finishes queued moves
  }

  protected async cycleStart(): Promise<void> {
    if (this._state.status === "Hold" && this._progress.state !== "paused") await this.writeImmediate("M108"); // break out of M0/M1 waits
  }

  protected async resetFirmware(): Promise<void> {
    await this.writeRaw("M112\n");
    this.halted = true;
    this.raiseAlarm("M112", "Emergency stop (M112). Reset the board to continue.");
    this.failInflight("Emergency stop");
  }

  protected async stopMachine(): Promise<void> {
    await this.writeImmediate("M410"); // quickstop: abort moves in the planner
    this.history.clear();
    await this.request("M110 N0", "internal").catch(() => undefined);
    this.updateState({ status: "Idle" });
  }

  protected jogCommands(req: JogRequest): string[] {
    const words = (Object.keys(req.axes) as Axis[])
      .filter((a) => req.axes[a] !== undefined && Number.isFinite(req.axes[a]!))
      .map((a) => `${a.toUpperCase()}${fmtNum(req.axes[a]!)}`);
    if (!words.length) return [];
    const move = `G1 ${words.join(" ")} F${fmtNum(req.feed)}`;
    if (req.machine) return ["G90", `G53 ${move}`];
    if (req.absolute) return ["G90", move];
    return ["G91", move, "G90"];
  }

  async jogCancel(): Promise<void> {
    this.assertConnected();
    this.queue = this.queue.filter((e) => {
      if (e.kind === "cmd" && /^(G91|G1 |G90|G53 )/.test(e.text)) {
        e.reject(new ControllerError("Jog cancelled", "cancelled"));
        return false;
      }
      return true;
    });
    await this.writeImmediate("M410");
  }

  protected homeCommands(axes?: Axis[]): string[] {
    if (!axes || axes.length === 0) return ["G28"];
    return [`G28 ${axes.map((a) => a.toUpperCase()).join(" ")}`];
  }

  async home(axes?: Axis[]): Promise<void> {
    this.updateState({ status: "Home" });
    try {
      await super.home(axes);
    } finally {
      this.updateState({ status: "Idle" });
      this.pollStatus();
    }
  }

  protected unlockCommand(): string {
    return "M999";
  }

  async unlock(): Promise<void> {
    this.halted = false;
    await super.unlock();
    this.updateState({ status: "Idle", alarm: undefined });
  }

  protected syncCommand(): string {
    return "M400";
  }

  protected workZeroCommand(axes: Axis[], value: number): string {
    return `G92 ${axes.map((a) => `${a.toUpperCase()}${fmtNum(value)}`).join(" ")}`;
  }

  async setWorkZero(axes: Axis[], value = 0): Promise<void> {
    await super.setWorkZero(axes, value);
  }

  protected probeCommand(axis: Axis, target: number, feed: number): string {
    return `G38.2 ${axis.toUpperCase()}${fmtNum(target)} F${fmtNum(feed)}`;
  }

  protected relativeRapid(axis: Axis, distance: number): string[] {
    return ["G91", `G0 ${axis.toUpperCase()}${fmtNum(distance)}`, "G90"];
  }

  /** Marlin has no PRB report: run G38.2, then read the position with M114. */
  async probe(req: ProbeRequest): Promise<ProbeResult> {
    this.assertMotionAllowed();
    await this.request("G90", "internal");
    await this.refreshStatusM114();
    const start = this._state.wpos[req.axis] ?? 0;
    const target = start + req.direction * Math.abs(req.maxDistance);
    let success = true;
    try {
      await this.request(this.probeCommand(req.axis, target, req.feed), "internal");
      await this.request("M400", "internal");
    } catch (err) {
      success = false;
      this.log("error", `Probe failed: ${(err as Error).message}`);
    }
    await this.refreshStatusM114();
    // reaching the full target distance means no contact
    if (Math.abs((this._state.wpos[req.axis] ?? 0) - target) < 1e-3) success = false;
    const result: ProbeResult = { success, position: { ...this._state.mpos } };
    this.reportProbe(result);
    if (success) {
      if (req.plateThickness !== undefined) {
        await this.request(this.workZeroCommand([req.axis], -req.direction * req.plateThickness), "internal");
        this.afterWorkZero([req.axis], -req.direction * req.plateThickness);
      }
      const retract = req.retract ?? 2;
      if (retract > 0) for (const c of this.relativeRapid(req.axis, -req.direction * retract)) await this.request(c, "internal");
    }
    return result;
  }

  private async refreshStatusM114() {
    await this.request("M114", "internal").catch(() => undefined);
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
    } else {
      this.log("warn", "Marlin has no rapid override; ignored");
    }
  }

  async setSpindle(dir: "cw" | "ccw" | "off", rpm?: number): Promise<void> {
    if (dir !== "off") this.lastSpindle = { cmd: dir === "cw" ? "M3" : "M4", speed: rpm ?? this.lastSpindle?.speed ?? 0 };
    const scaled = rpm !== undefined ? (rpm * this.spindleOverride) / 100 : undefined;
    await super.setSpindle(dir, scaled);
    this.updateState({ spindleOn: dir !== "off", spindleDirection: dir, spindleSpeed: dir === "off" ? 0 : (scaled ?? this._state.spindleSpeed) });
  }

  async setCoolant(kind: "flood" | "mist" | "off"): Promise<void> {
    await super.setCoolant(kind);
    this.updateState({ floodCoolant: kind === "flood" ? true : kind === "off" ? false : this._state.floodCoolant, mistCoolant: kind === "mist" ? true : kind === "off" ? false : this._state.mistCoolant });
  }

  async readSettings(): Promise<ControllerSetting[]> {
    this.assertConnected();
    const lines = await this.request("M503", "internal");
    const settings = parseM503(lines);
    this._settings = settings;
    this.events.emit("settings", settings);
    return settings;
  }

  async writeSetting(key: string, value: string): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    if (!/^[GM]\d+/i.test(key.trim())) throw new ControllerError(`Invalid Marlin setting "${key}"`, "setting");
    await this.request(`${key.trim()} ${value.trim()}`.trim(), "cmd");
    await this.request("M500", "cmd");
    const existing = this._settings.find((s) => s.key === key);
    if (existing) existing.value = value.trim();
    this._settings = [...this._settings];
    this.events.emit("settings", this._settings);
  }

  /** Emergency stop (M112) — the board must be reset afterwards. */
  async emergencyStop(): Promise<void> {
    await this.softReset();
  }
}
