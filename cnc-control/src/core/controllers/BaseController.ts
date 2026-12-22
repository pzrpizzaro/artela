/**
 * BaseController — shared machinery for every firmware driver:
 * event emitter, line framing, console log, status polling, command queue
 * with flow control (character counting or line/send-response), job
 * streaming with pause/resume/stop, tool-change and error pauses.
 *
 * Firmware drivers subclass it and implement the protocol specifics.
 */
import {
  emptyMachineState,
  emptyProgress,
  type Axis,
  type AxisPosition,
  type ConsoleEntry,
  type Controller,
  type ControllerEvents,
  type ControllerSetting,
  type FirmwareInfo,
  type FirmwareType,
  type JobProgress,
  type JogRequest,
  type MachineState,
  type OverrideKind,
  type ProbeRequest,
  type ProbeResult,
  type Transport,
} from "../types";
import { Emitter } from "./emitter";
import { cleanGcodeLine, fmtNum } from "./grblProtocol";

export interface ControllerOptions {
  /** Status poll interval, ms. Default 200 (5 Hz). */
  pollIntervalMs?: number;
  /** How long to wait for a banner / handshake response, ms. Default 2500. */
  handshakeTimeoutMs?: number;
  /** Override the RX buffer size used for character counting (GRBL family). */
  rxBufferSize?: number;
  /** Log status reports to the console (very chatty). Default false. */
  logStatusReports?: boolean;
  /** Log every streamed job line and its ack. Default false. */
  logJobTraffic?: boolean;
  /** Timeout for probe cycles in ms; default derived from distance and feed. */
  probeTimeoutMs?: number;
}

export class ControllerError extends Error {
  constructor(
    message: string,
    public code: number | string = "error",
    public line?: number,
  ) {
    super(message);
    this.name = "ControllerError";
  }
}

export type EntryKind = "job" | "cmd" | "internal" | "poll";

export interface OutEntry {
  /** Text written to the transport, without the line terminator. */
  text: string;
  /** Bytes the entry occupies in the controller's RX buffer (incl. newline). */
  bytes: number;
  kind: EntryKind;
  /** 1-based program line for job entries. */
  jobLine?: number;
  /** Response lines received while this entry was the oldest in flight. */
  responses: string[];
  resolve: (responses: string[]) => void;
  reject: (err: Error) => void;
  /** Firmware specific data (e.g. Marlin line number). */
  meta?: Record<string, unknown>;
  /** Error noticed before the final ack (Marlin "echo:Unknown command"). */
  failed?: { code: number | string; message: string };
  sentAt?: number;
}

export type JobPauseReason = "user" | "error" | "toolchange" | "program";

const MOTION_BUSY = new Set(["Run", "Jog", "Home", "Hold", "Door"]);

export abstract class BaseController implements Controller {
  abstract readonly firmware: FirmwareType;

  protected readonly opts: Required<Omit<ControllerOptions, "rxBufferSize" | "probeTimeoutMs">> &
    Pick<ControllerOptions, "rxBufferSize" | "probeTimeoutMs">;
  protected readonly events = new Emitter<ControllerEvents>();
  protected transport?: Transport;
  protected _state: MachineState = emptyMachineState();
  protected _info?: FirmwareInfo;
  protected _progress: JobProgress = emptyProgress();
  protected _settings: ControllerSetting[] = [];

  /* flow control — configured by subclasses */
  protected flowMode: "char" | "line" = "line";
  protected maxLinesInFlight = 1;
  protected rxBufferSize = 128;
  protected lineTerminator = "\n";
  /** stop(): forget lines in flight (true when the firmware drops them on reset). */
  protected clearInflightOnStop = true;

  /* queues */
  protected queue: OutEntry[] = [];
  protected inflight: OutEntry[] = [];
  /** While true no new lines are written (e.g. waiting for a reset banner). */
  protected holdOutput = false;

  /* job */
  protected program: string[] = [];
  protected jobActive = false;
  protected jobIndex = 0;
  protected jobBlocked = false;
  protected jobFinishing = false;
  protected pauseReason?: JobPauseReason;
  private pausedAt?: number;
  private pausedTotal = 0;
  protected pendingTool?: number;

  /* misc */
  private consoleSeq = 0;
  private lineBuf = "";
  private unsubs: (() => void)[] = [];
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private _connected = false;
  private closing = false;
  private probeWaiters: ((r: ProbeResult) => void)[] = [];

  constructor(options: ControllerOptions = {}) {
    this.opts = {
      pollIntervalMs: options.pollIntervalMs ?? 200,
      handshakeTimeoutMs: options.handshakeTimeoutMs ?? 2500,
      logStatusReports: options.logStatusReports ?? false,
      logJobTraffic: options.logJobTraffic ?? false,
      rxBufferSize: options.rxBufferSize,
      probeTimeoutMs: options.probeTimeoutMs,
    };
  }

  /* ================================================================ */
  /* Abstract protocol hooks                                           */
  /* ================================================================ */

  /** Called after the transport is open; must establish communication. */
  protected abstract handshake(): Promise<void>;
  /** Handle one complete incoming line (already trimmed, non-empty). */
  protected abstract handleLine(line: string): void;
  /** Request a status update (realtime `?`, M114, {sr:n} ...). */
  protected abstract pollStatus(): void;
  /** Immediate feed hold. */
  protected abstract feedHold(): Promise<void>;
  /** Resume after hold. */
  protected abstract cycleStart(): Promise<void>;
  /** Firmware "reset" (0x18 for GRBL family). */
  protected abstract resetFirmware(): Promise<void>;
  /** Command(s) for jogging. */
  protected abstract jogCommands(req: JogRequest): string[];
  /** Command used to home the given axes (all when undefined). */
  protected abstract homeCommands(axes?: Axis[]): string[];
  protected abstract unlockCommand(): string;
  /** Command that makes the planner drain (ok arrives when motion completed). */
  protected abstract syncCommand(): string;
  protected abstract capabilities(): FirmwareInfo["capabilities"];
  abstract setOverride(kind: OverrideKind, percent: number): Promise<void>;
  abstract readSettings(): Promise<ControllerSetting[]>;
  abstract writeSetting(key: string, value: string): Promise<void>;
  abstract jogCancel(): Promise<void>;

  /** Classify an incoming line for console logging. */
  protected classifyLine(_line: string): "status" | "ack" | "other" {
    return "other";
  }
  /** Is this MDI text a realtime command (written raw, never queued)? */
  protected realtimeFor(_text: string): Uint8Array | undefined {
    return undefined;
  }
  /** Final transformation of a queued entry before writing (e.g. Marlin N/checksum). */
  protected encodeEntry(entry: OutEntry): void {
    entry.bytes = entry.text.length + this.lineTerminator.length;
  }
  /** Transform a cleaned program line before streaming (e.g. strip M6, scale S). */
  protected prepareJobLine(clean: string): string {
    return clean;
  }
  /** Command to set work zero in the current WCS. */
  protected workZeroCommand(axes: Axis[], value: number): string {
    return `G10 L20 P0 ${axes.map((a) => `${a.toUpperCase()}${fmtNum(value)}`).join(" ")}`;
  }
  /** Probe motion command (absolute work coordinates, mm). */
  protected probeCommand(axis: Axis, target: number, feed: number): string {
    return `G21 G90 G38.2 ${axis.toUpperCase()}${fmtNum(target)} F${fmtNum(feed)}`;
  }
  /** Hook run when a job error pauses the job (GRBL: feed hold). */
  protected async onJobErrorPause(): Promise<void> {}
  /** Hook before the first job line is sent (Marlin: M110 N0). */
  protected async beforeJobStart(): Promise<void> {}
  /** Hook run on stop(); default: feed hold, wait for stop, firmware reset. */
  protected async stopMachine(): Promise<void> {
    await this.feedHold();
    await this.waitForStopped(1500);
    await this.resetFirmware();
  }

  /* ================================================================ */
  /* Public API                                                        */
  /* ================================================================ */

  get state(): MachineState {
    return this._state;
  }
  get info(): FirmwareInfo | undefined {
    return this._info;
  }
  get progress(): JobProgress {
    return this._progress;
  }
  get connected(): boolean {
    return this._connected;
  }
  /** Last settings read from the controller. */
  get settings(): ControllerSetting[] {
    return this._settings;
  }

  on<K extends keyof ControllerEvents>(event: K, cb: ControllerEvents[K]): () => void {
    return this.events.on(event, cb);
  }

  async connect(transport: Transport): Promise<void> {
    if (this._connected) await this.disconnect();
    this.transport = transport;
    this.closing = false;
    this.lineBuf = "";
    this.queue = [];
    this.inflight = [];
    this.holdOutput = false;
    this.unsubs.push(transport.onData((chunk) => this.onChunk(chunk)));
    this.unsubs.push(transport.onClose((reason) => this.onTransportClosed(reason)));
    this.updateState({ ...emptyMachineState(), status: "Connecting" });
    this.log("info", `Connecting (${this.firmware}, ${transport.kind})…`);
    try {
      if (!transport.isOpen) await transport.open();
      this._connected = true;
      await this.handshake();
    } catch (err) {
      this.log("error", `Connection failed: ${(err as Error).message}`);
      await this.teardown(true, (err as Error).message);
      throw err;
    }
    this.startPolling();
    this.log("info", `Connected to ${this._info?.type ?? this.firmware} ${this._info?.version ?? ""}`.trim());
  }

  async disconnect(): Promise<void> {
    if (!this.transport) return;
    await this.teardown(true, "disconnected by user");
  }

  async sendCommand(line: string): Promise<void> {
    this.assertConnected();
    const lines = line.split(/\r?\n/).filter((l) => l.trim() !== "");
    if (lines.length === 0) return;
    for (const l of lines) {
      const rt = this.realtimeFor(l.trim());
      if (rt) {
        await this.writeRaw(rt);
        this.log("tx", l.trim());
        continue;
      }
      if (this._progress.state === "running") throw new ControllerError("Cannot send commands while a job is running", "busy");
      await this.request(l.trim(), "cmd");
    }
  }

  loadProgram(lines: string[]): void {
    if (this.jobActive) throw new ControllerError("Cannot load a program while a job is active", "busy");
    this.program = [...lines];
    this._progress = { ...emptyProgress(), totalLines: lines.length };
    this.events.emit("progress", { ...this._progress });
  }

  async start(fromLine = 1): Promise<void> {
    this.assertConnected();
    if (this.jobActive) throw new ControllerError("A job is already active", "busy");
    if (this.program.length === 0) throw new ControllerError("No program loaded", "empty");
    if (this._state.status === "Alarm") throw new ControllerError("Machine is in alarm state - unlock or home first", "alarm");
    if (MOTION_BUSY.has(this._state.status)) throw new ControllerError(`Machine is busy (${this._state.status})`, "busy");
    const first = Math.max(1, Math.min(Math.floor(fromLine), this.program.length));
    this.jobActive = true;
    this.jobIndex = first - 1;
    this.jobBlocked = false;
    this.jobFinishing = false;
    this.pauseReason = undefined;
    this.pausedTotal = 0;
    this.pausedAt = undefined;
    this._progress = {
      state: "running",
      linesAcked: first - 1,
      linesSent: first - 1,
      totalLines: this.program.length,
      currentLine: first,
      startedAt: Date.now(),
      elapsedMs: 0,
    };
    this.emitProgress();
    this.log("info", `Job started at line ${first} of ${this.program.length}`);
    this.jobBlocked = true;
    try {
      await this.beforeJobStart();
    } finally {
      this.jobBlocked = false;
    }
    this.pump();
  }

  async pause(): Promise<void> {
    this.assertConnected();
    await this.feedHold();
    if (this.jobActive && this._progress.state === "running") this.setJobPaused("user");
  }

  async resume(): Promise<void> {
    this.assertConnected();
    await this.cycleStart();
    if (this.jobActive && this._progress.state === "paused") {
      if (this.pauseReason === "toolchange") this.log("info", `Tool change to T${this.pendingTool ?? "?"} confirmed, resuming`);
      this.pendingTool = undefined;
      this.pauseReason = undefined;
      this.jobBlocked = false;
      if (this.pausedAt) this.pausedTotal += Date.now() - this.pausedAt;
      this.pausedAt = undefined;
      this._progress.state = "running";
      this.emitProgress();
      this.pump();
    }
  }

  async stop(): Promise<void> {
    this.assertConnected();
    const wasJob = this.jobActive;
    this.jobActive = false;
    this.jobBlocked = false;
    this.queue.splice(0).forEach((e) => e.reject(new ControllerError("Stopped", "stopped")));
    this.dropStash();
    if (wasJob) {
      this._progress.state = "stopped";
      this.emitProgress();
      this.log("warn", "Job stopped");
    }
    await this.stopMachine();
    if (this.clearInflightOnStop) this.failInflight("Stopped");
  }

  async softReset(): Promise<void> {
    this.assertConnected();
    if (this.jobActive) {
      this.jobActive = false;
      this._progress.state = "stopped";
      this.emitProgress();
    }
    this.queue.splice(0).forEach((e) => e.reject(new ControllerError("Reset", "reset")));
    this.dropStash();
    await this.resetFirmware();
    this.failInflight("Reset");
  }

  async unlock(): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    await this.request(this.unlockCommand(), "cmd");
  }

  async home(axes?: Axis[]): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    for (const c of this.homeCommands(axes)) await this.request(c, "cmd");
  }

  async jog(req: JogRequest): Promise<void> {
    this.assertMotionAllowed();
    if (!(req.feed > 0)) throw new ControllerError("Jog feed must be positive", "feed");
    const cmds = this.jogCommands(req);
    for (const c of cmds) await this.request(c, "cmd");
  }

  async setWorkZero(axes: Axis[], value = 0): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    if (!axes.length) return;
    await this.request(this.workZeroCommand(axes, value), "cmd");
    this.afterWorkZero(axes, value);
  }

  /** Optimistic local update after setting work zero (status reports confirm later). */
  protected afterWorkZero(axes: Axis[], value: number): void {
    const s = this._state;
    const wco = { ...s.wco };
    const wpos = { ...s.wpos };
    for (const a of axes) {
      const m = s.mpos[a] ?? 0;
      wco[a] = m - value;
      wpos[a] = value;
    }
    this.updateState({ wco, wpos });
  }

  async goToWorkZero(axes: Axis[] = ["x", "y"]): Promise<void> {
    this.assertMotionAllowed();
    const planar = axes.filter((a) => a !== "z");
    if (planar.length) await this.request(`G90 G0 ${planar.map((a) => `${a.toUpperCase()}0`).join(" ")}`, "cmd");
    if (axes.includes("z")) await this.request("G90 G0 Z0", "cmd");
  }

  async setSpindle(dir: "cw" | "ccw" | "off", rpm?: number): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    if (dir === "off") return this.request("M5", "cmd").then(() => undefined);
    const s = rpm !== undefined ? ` S${fmtNum(rpm)}` : "";
    await this.request(`${dir === "cw" ? "M3" : "M4"}${s}`, "cmd");
  }

  async setCoolant(kind: "flood" | "mist" | "off"): Promise<void> {
    this.assertConnected();
    this.assertNoJob();
    await this.request(kind === "flood" ? "M8" : kind === "mist" ? "M7" : "M9", "cmd");
  }

  async probe(req: ProbeRequest): Promise<ProbeResult> {
    this.assertMotionAllowed();
    if (!(req.feed > 0) || !(req.maxDistance > 0)) throw new ControllerError("Probe feed and distance must be positive", "probe");
    await this.refreshStatus();
    const start = this._state.wpos[req.axis] ?? 0;
    const target = start + req.direction * Math.abs(req.maxDistance);
    const timeout =
      this.opts.probeTimeoutMs ?? Math.ceil((Math.abs(req.maxDistance) / req.feed) * 60000 * 1.5 + 5000);
    const resultPromise = this.waitForProbe(timeout);
    let result: ProbeResult;
    try {
      await this.request(this.probeCommand(req.axis, target, req.feed), "internal");
      result = await resultPromise;
    } catch (err) {
      this.cancelProbeWait();
      if (err instanceof ControllerError && err.code === "timeout") {
        result = { success: false, position: { ...this._state.mpos } };
      } else {
        result = { success: false, position: { ...this._state.mpos } };
        this.log("error", `Probe failed: ${(err as Error).message}`);
      }
    }
    if (result.success) {
      if (req.plateThickness !== undefined) {
        await this.request(this.workZeroCommand([req.axis], -req.direction * req.plateThickness), "internal");
        this.afterWorkZero([req.axis], -req.direction * req.plateThickness);
      }
      const retract = req.retract ?? 2;
      if (retract > 0) {
        for (const c of this.relativeRapid(req.axis, -req.direction * retract)) await this.request(c, "internal");
      }
    }
    return result;
  }

  /** Lines for a relative rapid move of one axis that restore absolute mode. */
  protected relativeRapid(axis: Axis, distance: number): string[] {
    return [`G21 G91 G0 ${axis.toUpperCase()}${fmtNum(distance)}`, "G90"];
  }

  /* ================================================================ */
  /* Queue / flow control                                              */
  /* ================================================================ */

  /** Queue a line; resolves with the response lines when acknowledged. */
  protected request(text: string, kind: EntryKind = "internal", opts: { front?: boolean } = {}): Promise<string[]> {
    if (!this.transport || !this._connected) return Promise.reject(new ControllerError("Not connected", "disconnected"));
    return new Promise<string[]>((resolve, reject) => {
      const entry: OutEntry = { text, bytes: 0, kind, responses: [], resolve, reject };
      if (opts.front) this.queue.unshift(entry);
      else this.queue.push(entry);
      this.pump();
    });
  }

  /** Like request() but rejects (and removes the entry) after `ms`. */
  protected requestWithTimeout(text: string, ms: number, kind: EntryKind = "internal"): Promise<string[]> {
    let entryRef: OutEntry | undefined;
    const p = new Promise<string[]>((resolve, reject) => {
      if (!this.transport || !this._connected) return reject(new ControllerError("Not connected", "disconnected"));
      const entry: OutEntry = { text, bytes: 0, kind, responses: [], resolve, reject };
      entryRef = entry;
      this.queue.push(entry);
      this.pump();
    });
    return this.withTimeout(p, ms, `No response to "${text}"`, () => {
      if (!entryRef) return;
      const qi = this.queue.indexOf(entryRef);
      if (qi >= 0) this.queue.splice(qi, 1);
      const fi = this.inflight.indexOf(entryRef);
      if (fi >= 0) this.inflight.splice(fi, 1);
    });
  }

  protected canSend(entry: OutEntry): boolean {
    if (this.flowMode === "char") {
      if (this.inflight.length === 0) return true; // oversize lines still go out alone
      const used = this.inflight.reduce((n, e) => n + e.bytes, 0);
      return used + entry.bytes <= this.rxBufferSize;
    }
    return this.inflight.length < this.maxLinesInFlight;
  }

  /** Bytes currently sent but not yet acknowledged. */
  get bytesInFlight(): number {
    return this.inflight.reduce((n, e) => n + e.bytes, 0);
  }

  protected pump(): void {
    if (!this.transport || !this._connected || this.holdOutput) return;
    for (let guard = 0; guard < 100000; guard++) {
      let entry: OutEntry | undefined;
      let src: "stash" | "queue" | "job";
      if (this.stashedJobEntry && this.jobActive && this._progress.state === "running") {
        entry = this.stashedJobEntry;
        src = "stash";
      } else if (this.queue[0]) {
        entry = this.queue[0];
        src = "queue";
      } else {
        if (this.stashedJobEntry) return;
        entry = this.nextJobEntry();
        src = "job";
      }
      if (!entry) return;
      if (!entry.bytes) this.encodeEntry(entry);
      if (!this.canSend(entry)) {
        if (src === "job") this.stashedJobEntry = entry;
        return;
      }
      if (src === "stash") this.stashedJobEntry = undefined;
      else if (src === "queue") this.queue.shift();
      this.inflight.push(entry);
      entry.sentAt = Date.now();
      if (entry.kind === "job") {
        this._progress.linesSent = Math.max(this._progress.linesSent, entry.jobLine ?? 0);
        this.emitProgress();
        if (this.opts.logJobTraffic) this.log("tx", entry.text);
      } else if (entry.kind !== "poll") this.log("tx", entry.text);
      this.writeText(entry.text + this.lineTerminator);
    }
  }

  private stashedJobEntry?: OutEntry;

  /** Drop a job line that was prepared but not yet sent. */
  protected dropStash() {
    const s = this.stashedJobEntry;
    this.stashedJobEntry = undefined;
    if (s && s.kind !== "job") s.reject(new ControllerError("Cancelled", "cancelled"));
  }

  /** Build the next job entry, handling empty lines, M6 and completion. */
  private nextJobEntry(): OutEntry | undefined {
    if (!this.jobActive || this._progress.state !== "running" || this.jobBlocked) return undefined;
    while (this.jobIndex < this.program.length) {
      const lineNo = this.jobIndex + 1;
      const raw = this.program[this.jobIndex++];
      let clean = cleanGcodeLine(raw);
      const tool = this.detectToolChange(clean);
      if (tool !== undefined) {
        clean = clean.replace(/M0*6(?![\d.])/gi, "").replace(/\s+/g, " ").trim();
        this.jobBlocked = true;
        this.pendingTool = tool;
        const afterSync = () => this.enterToolChange(tool);
        const queueSync = () => {
          this.queue.push({ text: this.syncCommand(), bytes: 0, kind: "internal", responses: [], resolve: afterSync, reject: afterSync });
          this.pump();
        };
        if (clean) clean = this.prepareJobLine(clean);
        if (!clean) {
          this.ackSkipped(lineNo);
          queueMicrotask(queueSync);
          return undefined;
        }
        return { text: clean, bytes: 0, kind: "job", jobLine: lineNo, responses: [], resolve: queueSync, reject: () => {} };
      }
      if (clean) clean = this.prepareJobLine(clean);
      if (!clean) {
        this.ackSkipped(lineNo);
        continue;
      }
      return { text: clean, bytes: 0, kind: "job", jobLine: lineNo, responses: [], resolve: () => {}, reject: () => {} };
    }
    if (!this.jobFinishing) {
      this.jobFinishing = true;
      const done = () => this.completeJob();
      return { text: this.syncCommand(), bytes: 0, kind: "internal", responses: [], resolve: done, reject: done };
    }
    return undefined;
  }

  private detectToolChange(clean: string): number | undefined {
    if (!/M0*6(?![\d.])/i.test(clean)) return undefined;
    const t = /T\s*(\d+)/i.exec(clean);
    return t ? Number(t[1]) : (this._state.modal.tool ?? 0);
  }

  private ackSkipped(lineNo: number) {
    this._progress.linesSent = Math.max(this._progress.linesSent, lineNo);
    this._progress.linesAcked = Math.max(this._progress.linesAcked, lineNo);
    this._progress.currentLine = Math.min(this._progress.totalLines, lineNo + 1);
  }

  private enterToolChange(tool: number) {
    if (!this.jobActive) return;
    this.updateState({ modal: { ...this._state.modal, tool } });
    this.setJobPaused("toolchange");
    this.log("warn", `Tool change: insert tool T${tool}, then press Resume`);
    this.events.emit("toolChange", tool);
  }

  private completeJob() {
    if (!this.jobActive) return;
    this.jobActive = false;
    this._progress.state = "completed";
    this._progress.linesAcked = this._progress.totalLines;
    this._progress.currentLine = this._progress.totalLines;
    this._progress.remainingMs = 0;
    this.emitProgress();
    this.log("info", `Job completed in ${(this._progress.elapsedMs / 1000).toFixed(1)} s`);
  }

  protected setJobPaused(reason: JobPauseReason) {
    this.pauseReason = reason;
    this.jobBlocked = true;
    this.pausedAt = Date.now();
    this._progress.state = "paused";
    this.emitProgress();
  }

  /** The oldest in-flight line was accepted. */
  protected ackOk(): OutEntry | undefined {
    const e = this.inflight.shift();
    if (!e) return undefined;
    if (e.kind === "job") {
      this._progress.linesAcked = Math.max(this._progress.linesAcked, e.jobLine ?? 0);
      this._progress.currentLine = Math.min(this._progress.totalLines, this._progress.linesAcked + 1);
      this.emitProgress();
    }
    e.resolve(e.responses);
    this.pump();
    return e;
  }

  /** The oldest in-flight line was rejected. */
  protected ackError(code: number | string, message: string): OutEntry | undefined {
    const e = this.inflight.shift();
    const err = { code, message, line: e?.jobLine };
    this._state = { ...this._state, lastError: { code, message } };
    this.events.emit("state", this._state);
    this.log("error", `error:${code} ${message}${e ? ` [${e.jobLine ? `line ${e.jobLine}: ` : ""}${e.text}]` : ""}`);
    this.events.emit("error", err);
    if (e) {
      if (e.kind === "job") {
        this._progress.linesAcked = Math.max(this._progress.linesAcked, e.jobLine ?? 0);
        this._progress.currentLine = e.jobLine ?? this._progress.currentLine;
        if (this.jobActive && this._progress.state === "running") {
          this.setJobPaused("error");
          void this.onJobErrorPause();
          this.log("warn", `Job paused at line ${e.jobLine} because of an error. Resume to continue or Stop to abort.`);
        } else this.emitProgress();
      } else e.reject(new ControllerError(message, code, e.jobLine));
    }
    this.pump();
    return e;
  }

  /** Reject everything in flight (after a reset the controller dropped it). */
  protected failInflight(reason: string) {
    const lost = this.inflight.splice(0);
    this.dropStash();
    for (const e of lost) if (e.kind !== "job") e.reject(new ControllerError(reason, "reset"));
    if (this.jobActive && (lost.some((e) => e.kind === "job") || this._progress.state === "running")) {
      this.jobActive = false;
      this._progress.state = "error";
      this.emitProgress();
      this.log("error", `Job aborted: ${reason}`);
    }
  }

  /** Called by subclasses when the firmware raised an alarm. */
  protected raiseAlarm(code: number | string, message: string) {
    this.updateState({ status: "Alarm", alarm: { code, message } });
    this.log("error", `ALARM:${code} ${message}`);
    this.events.emit("alarm", { code, message });
    if (this.jobActive) {
      this.jobActive = false;
      this.jobBlocked = false;
      this._progress.state = "error";
      this.emitProgress();
      this.log("error", "Job aborted by alarm");
    }
  }

  /** Called by subclasses when a probe result arrives. */
  protected reportProbe(result: ProbeResult) {
    this.events.emit("probe", result);
    const waiters = this.probeWaiters.splice(0);
    waiters.forEach((w) => w(result));
  }

  private waitForProbe(ms: number): Promise<ProbeResult> {
    let waiter!: (r: ProbeResult) => void;
    const p = new Promise<ProbeResult>((resolve) => {
      waiter = resolve;
      this.probeWaiters.push(resolve);
    });
    return this.withTimeout(p, ms, "Probe timeout", () => {
      const i = this.probeWaiters.indexOf(waiter);
      if (i >= 0) this.probeWaiters.splice(i, 1);
    });
  }

  private cancelProbeWait() {
    this.probeWaiters.splice(0);
  }

  /* ================================================================ */
  /* Incoming data                                                     */
  /* ================================================================ */

  private onChunk(chunk: string) {
    this.lineBuf += chunk;
    const parts = this.lineBuf.split(/\r\n|\n|\r/);
    this.lineBuf = parts.pop() ?? "";
    for (const p of parts) {
      const line = p.trim();
      if (!line) continue;
      const kind = this.classifyLine(line);
      const quiet =
        (kind === "status" && !this.opts.logStatusReports) ||
        (kind === "ack" && this.inflight[0] && (this.inflight[0].kind === "poll" || (this.inflight[0].kind === "job" && !this.opts.logJobTraffic)));
      if (!quiet) this.log("rx", line);
      try {
        this.handleLine(line);
      } catch (err) {
        this.log("error", `Failed to handle "${line}": ${(err as Error).message}`);
      }
    }
    // Some firmwares (e.g. FluidNC prompts, Marlin) may leave a partial line
    if (this.lineBuf.length > 4096) this.lineBuf = "";
  }

  /** Attach a non-ack response line to the oldest in-flight entry. */
  protected collect(line: string) {
    const e = this.inflight[0];
    if (e) e.responses.push(line);
  }

  private onTransportClosed(reason?: string) {
    if (this.closing) return;
    void this.teardown(false, reason ?? "connection lost");
  }

  private async teardown(closeTransport: boolean, reason?: string) {
    if (this.closing) return;
    this.closing = true;
    const t = this.transport;
    this.stopPolling();
    this.timers.forEach((h) => clearTimeout(h));
    this.timers.clear();
    this.unsubs.splice(0).forEach((u) => u());
    const wasConnected = this._connected;
    this._connected = false;
    this.queue.splice(0).forEach((e) => e.reject(new ControllerError("Disconnected", "disconnected")));
    this.inflight.splice(0).forEach((e) => e.reject(new ControllerError("Disconnected", "disconnected")));
    this.dropStash();
    this.probeWaiters.splice(0);
    if (this.jobActive) {
      this.jobActive = false;
      this._progress.state = "error";
      this.emitProgress();
    }
    if (closeTransport && t?.isOpen) {
      try {
        await t.close();
      } catch {
        /* ignore */
      }
    }
    this.transport = undefined;
    this.updateState({ ...emptyMachineState(), status: "Disconnected" });
    this.log("info", `Disconnected${reason ? ` (${reason})` : ""}`);
    if (wasConnected || closeTransport) this.events.emit("disconnect", reason);
    this.closing = false;
  }

  /* ================================================================ */
  /* Helpers                                                           */
  /* ================================================================ */

  protected writeText(text: string) {
    const t = this.transport;
    if (!t) return;
    t.write(text).catch((err) => this.log("error", `Write failed: ${(err as Error).message}`));
  }

  protected async writeRaw(data: string | Uint8Array | number) {
    const t = this.transport;
    if (!t) return;
    const payload = typeof data === "number" ? new Uint8Array([data]) : data;
    try {
      await t.write(payload);
    } catch (err) {
      this.log("error", `Write failed: ${(err as Error).message}`);
    }
  }

  protected log(direction: ConsoleEntry["direction"], text: string) {
    const entry: ConsoleEntry = { id: ++this.consoleSeq, time: Date.now(), direction, text };
    this.events.emit("console", entry);
  }

  protected updateState(patch: Partial<MachineState>) {
    this._state = { ...this._state, ...patch };
    this.events.emit("state", this._state);
  }

  protected setInfo(info: FirmwareInfo) {
    this._info = info;
    this.events.emit("firmware", info);
  }

  protected emitProgress() {
    const p = this._progress;
    if (p.startedAt) {
      const pausedNow = this.pausedAt ? Date.now() - this.pausedAt : 0;
      p.elapsedMs = Math.max(0, Date.now() - p.startedAt - this.pausedTotal - pausedNow);
      const done = p.linesAcked;
      if (done > 0 && p.state === "running") p.remainingMs = Math.round((p.elapsedMs / done) * (p.totalLines - done));
    }
    this.events.emit("progress", { ...p });
  }

  protected setTimer(fn: () => void, ms: number) {
    const h = setTimeout(() => {
      this.timers.delete(h);
      fn();
    }, ms);
    this.timers.add(h);
    return h;
  }

  protected clearTimer(h: ReturnType<typeof setTimeout> | undefined) {
    if (!h) return;
    clearTimeout(h);
    this.timers.delete(h);
  }

  protected withTimeout<T>(p: Promise<T>, ms: number, message: string, onTimeout?: () => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const h = this.setTimer(() => {
        onTimeout?.();
        reject(new ControllerError(message, "timeout"));
      }, ms);
      p.then(
        (v) => {
          this.clearTimer(h);
          resolve(v);
        },
        (e) => {
          this.clearTimer(h);
          reject(e);
        },
      );
    });
  }

  /** Resolve once a predicate on the state becomes true (or false on timeout). */
  protected waitForState(pred: (s: MachineState) => boolean, ms: number): Promise<boolean> {
    if (pred(this._state)) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      const off = this.events.on("state", (s) => {
        if (pred(s)) {
          off();
          this.clearTimer(h);
          resolve(true);
        }
      });
      const h = this.setTimer(() => {
        off();
        resolve(false);
      }, ms);
    });
  }

  /** Wait until the machine is no longer moving (Idle, Hold:0, Alarm...). */
  protected waitForStopped(ms: number): Promise<boolean> {
    return this.waitForState(
      (s) =>
        s.status === "Idle" ||
        s.status === "Alarm" ||
        s.status === "Check" ||
        s.status === "Sleep" ||
        (s.status === "Hold" && s.subState === 0) ||
        s.status === "Unknown",
      ms,
    );
  }

  /** Ask for a status report and wait for the next one (best effort). */
  protected async refreshStatus(ms = 1000): Promise<void> {
    const p = new Promise<void>((resolve) => {
      const off = this.events.on("state", () => {
        off();
        resolve();
      });
      this.setTimer(() => {
        off();
        resolve();
      }, ms);
    });
    this.pollStatus();
    await p;
  }

  protected startPolling() {
    this.stopPolling();
    if (this.opts.pollIntervalMs <= 0) return;
    this.pollTimer = setInterval(() => {
      if (this._connected && !this.closing) this.pollStatus();
    }, this.opts.pollIntervalMs);
  }

  protected stopPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  protected assertConnected() {
    if (!this._connected || !this.transport) throw new ControllerError("Not connected", "disconnected");
  }

  protected assertNoJob() {
    if (this._progress.state === "running") throw new ControllerError("Not allowed while a job is running", "busy");
  }

  protected assertMotionAllowed() {
    this.assertConnected();
    this.assertNoJob();
    if (this._state.status === "Alarm") throw new ControllerError("Machine is in alarm state - unlock or home first", "alarm");
  }

  /** Apply positions: derive WPos/MPos from whichever is known plus WCO. */
  protected applyPositions(p: { mpos?: AxisPosition; wpos?: AxisPosition; wco?: AxisPosition }, scale = 1) {
    const sc = (v?: AxisPosition): AxisPosition | undefined => {
      if (!v) return undefined;
      const o: AxisPosition = { x: v.x * scale, y: v.y * scale, z: v.z * scale };
      if (v.a !== undefined) o.a = v.a; // rotary axes are degrees
      if (v.b !== undefined) o.b = v.b;
      if (v.c !== undefined) o.c = v.c;
      return o;
    };
    const wco = sc(p.wco) ?? this._state.wco;
    let mpos = sc(p.mpos);
    let wpos = sc(p.wpos);
    const keys: (keyof AxisPosition)[] = ["x", "y", "z", "a", "b", "c"];
    if (mpos && !wpos) {
      wpos = { x: 0, y: 0, z: 0 };
      for (const k of keys) if (mpos[k] !== undefined) wpos[k] = (mpos[k] as number) - ((wco[k] as number) ?? 0);
    } else if (wpos && !mpos) {
      mpos = { x: 0, y: 0, z: 0 };
      for (const k of keys) if (wpos[k] !== undefined) mpos[k] = (wpos[k] as number) + ((wco[k] as number) ?? 0);
    }
    const patch: Partial<MachineState> = { wco };
    if (mpos) patch.mpos = mpos;
    if (wpos) patch.wpos = wpos;
    if (mpos && wpos && p.mpos && p.wpos && !p.wco) {
      const w: AxisPosition = { x: mpos.x - wpos.x, y: mpos.y - wpos.y, z: mpos.z - wpos.z };
      patch.wco = w;
    }
    return patch;
  }
}
