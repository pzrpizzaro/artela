/**
 * Pure-TS device simulator implementing the PROTOCOL.md (v1) state machine.
 * Deterministic: time only advances through `tick(ms)`.
 *
 * The command handling, the order of the safety checks and the state machine are
 * a port of the firmware core (firmware/lib/core/src/PositionController.cpp and
 * Protocol.cpp); `conformance.test.ts` runs the same scripted scenarios through this
 * class and through the real C++ code (native host binary) and compares the results.
 * Only the kinematics are simplified (continuous trapezoid instead of step pulses).
 *
 * Physical model: the true stop-face distance to the blade (`real`) differs
 * slightly from what the firmware believes (`pos`) — the home sensor is
 * `sensorError` mm off and the true steps/mm differ by `scaleError` — so the
 * calibration wizard has something real to correct in demo mode.
 */
import { validateKey } from '../domain/license';
import { applyConfig, f32, publicConfig } from './config';
import { DEFAULT_CONFIG, PROTOCOL_VERSION, type AppMsg, type DeviceConfig, type DeviceMsg, type DeviceState, type ErrCode, type EventData, type EventName, type StatusMsg } from './protocol';

export interface SimOptions {
  pro?: boolean;
  /** true position of the carriage at power-up (mm from blade) */
  startReal?: number;
  sensorError?: number;
  /** true steps/mm = cfg.stepsPerMm * (1 + scaleError) */
  scaleError?: number;
  bootMs?: number;
  cfg?: Partial<DeviceConfig>;
  /** if set, hello must carry this pairing token (label password); otherwise every command gets AUTH */
  token?: string;
  /** hardware far-end limit switch position (true mm). Default: cfg.maxPos + 15 */
  limitReal?: number;
  /** add vin/temp diagnostics to status (default true) */
  diagnostics?: boolean;
}

type Listener = (m: DeviceMsg) => void;
type Result = ErrCode | null; // null = OK

const SUB_STEP = 1; // ms integration step (the firmware motion task runs at 1 kHz)
const STATUS_PERIOD = 100; // ms (10 Hz)

// constants of PositionController (keep in sync with PositionController.h)
const JOG_WATCHDOG_MS = 500;
const HOME_BACKOFF_MM = 3;
const HOME_RELEASE_MM = 20;
const HOME_SLOW_SPEED = 2;
const HOMING_TIMEOUT_MS = 90000;
const LOST_HOME_TOLERANCE_MM = 2;
const UNHOMED_JOG_MAX_SPEED = 20;

type HomePhase = 'none' | 'release' | 'fastSeek' | 'fastStop' | 'backoff' | 'slowSeek';

interface Segment {
  target: number;
  speed: number;
}

const sgn = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export class DeviceSimulator {
  cfg: DeviceConfig;
  pro: boolean;
  state: DeviceState = 'boot';
  homed = false;
  pos = 0; // firmware belief (mm)
  vel = 0; // mm/s
  now = 0;
  /** last warning/error (reported as status.msg in fault/estop) */
  lastError = '';
  log: string[] = [];
  safetyLog: string[] = [];
  // hardware inputs
  estopButton = false;
  interlockInput = false;
  /** DIAG pin of the driver (stall / driver error) — level, like the real input */
  driverFault = false;

  // kinematics
  private drive: Segment | null = null;
  private braking = false;
  // motion (mirrors PositionController)
  private segs: Segment[] = [];
  private segIdx = 0;
  private hasTarget = false;
  private finalTarget = 0;
  private stopping = false;
  private continuousJog = false;
  private lastFeedMs = 0;
  private blWrong = false; // last segment ran against approachDir
  private pending = false;
  private pendingMm = 0;
  private pendingSpeed = 0;
  private homePhase: HomePhase = 'none';
  private homeStartMs = 0;
  private prevLimit = false;
  private prevDiag = false;

  private bootLeft: number;
  private lastStatusAt = -1e9;
  private listeners: Listener[] = [];
  // physics
  private steps = 0; // motor step counter
  private refReal: number;
  private trueStepsPerMm: number;
  private sensorReal: number;
  private limitReal: number;
  private diagnostics: boolean;
  private labelToken?: string;
  private authed = true;

  constructor(opts: SimOptions = {}) {
    this.cfg = { ...DEFAULT_CONFIG, ...opts.cfg };
    this.pro = opts.pro ?? false;
    this.refReal = opts.startReal ?? this.cfg.homeOffset + 90;
    this.labelToken = opts.token;
    this.authed = !opts.token;
    this.trueStepsPerMm = this.cfg.stepsPerMm * (1 + (opts.scaleError ?? 0.0025));
    this.sensorReal = this.cfg.homeOffset + (opts.sensorError ?? 0.35);
    this.limitReal = opts.limitReal ?? this.cfg.maxPos + 15;
    this.diagnostics = opts.diagnostics ?? true;
    this.bootLeft = opts.bootMs ?? 300;
    if (this.bootLeft <= 0) this.state = 'needsHoming';
  }

  // ---------- I/O ----------
  onMessage(l: Listener): () => void {
    this.listeners.push(l);
    return () => (this.listeners = this.listeners.filter((x) => x !== l));
  }
  /** Direct reply to the client (ack, info, safetyLog). */
  private reply(m: DeviceMsg) {
    for (const l of this.listeners) l(m);
  }
  /** Broadcast (status, event, log): only to an authenticated client. */
  private broadcast(m: DeviceMsg) {
    if (this.authed) this.reply(m);
  }
  private ack(id: number | null, err: Result = null, msg?: string, extra?: Record<string, unknown>) {
    const a = err === null ? { t: 'ack', id, ok: true, ...(msg ? { msg } : {}), ...extra } : { t: 'ack', id, ok: false, err, msg: msg ?? DEFAULT_MSG[err] };
    this.reply(a as DeviceMsg);
  }
  private event(ev: EventName, data: EventData) {
    this.statusDirty = true;
    if (!['arrived', 'homed', 'confirmPressed'].includes(ev)) this.safety(`event ${ev} ${JSON.stringify(data)}`);
    this.broadcast({ t: 'event', ev, data });
  }
  private logMsg(level: 'info' | 'warn' | 'error', msg: string) {
    if (level !== 'info') this.lastError = msg;
    if (level === 'error') this.safety(msg);
    this.log.push(msg);
    this.broadcast({ t: 'log', level, msg });
  }
  private safety(text: string) {
    this.safetyLog.push(`#1 ${Math.floor(this.now / 1000)}s ${text}`);
    if (this.safetyLog.length > 200) this.safetyLog.shift();
  }

  /** A client (re)connected: it must authenticate again with hello. */
  clientConnected() {
    this.authed = !this.token;
  }
  /** The client went away: no motion is ever resumed; a pending move is dropped, a jog stops. */
  clientDisconnected() {
    this.pending = false;
    if (this.state === 'jogging' && this.continuousJog) {
      this.brakeStop();
      this.stopping = true;
      this.continuousJog = false;
      this.logMsg('warn', 'conexiune pierduta in timpul jog: oprire');
    }
    this.authed = !this.token;
  }
  private get token(): string | undefined {
    if (this.labelToken === undefined) return undefined;
    return this.cfg.apPass ? this.cfg.apPass : this.labelToken;
  }

  /** Real (physical) stop-face distance from the blade = length of a piece cut now. */
  get real(): number {
    return this.refReal + this.steps / this.trueStepsPerMm;
  }
  get confirmRequired(): boolean {
    return this.pending;
  }
  /** Firmware-visible target (pending move, or final target of the current move). */
  get target(): number | null {
    if (this.pending) return this.pendingMm;
    return this.hasTarget ? this.finalTarget : null;
  }

  info(): DeviceMsg {
    return { t: 'info', fw: '1.0.0-sim', hw: 'SIM-S3', chipId: 'DEMO0001', pro: this.pro, proto: PROTOCOL_VERSION, cfg: publicConfig(this.cfg) };
  }

  status(): StatusMsg {
    const t = this.target;
    const s: StatusMsg = {
      t: 'status',
      state: this.state,
      pos: round3(this.pos),
      target: t === null ? null : round3(t),
      homed: this.homed,
      interlock: this.interlockInput,
      confirmRequired: this.pending,
    };
    if (this.cfg.useEncoder) {
      const q = this.cfg.encoderMmPerCount;
      const enc = Math.round(this.real / q) * q;
      s.encPos = round3(enc);
      s.err = round3(enc - this.pos);
    }
    if (this.diagnostics) {
      s.vin = 24.1;
      s.temp = Math.round((31 + Math.min(12, Math.abs(this.vel) / 25)) * 10) / 10;
    }
    if ((this.state === 'fault' || this.state === 'estop') && this.lastError) s.msg = this.lastError;
    return s;
  }

  private setState(s: DeviceState) {
    if (this.state === s) return;
    const from = this.state;
    this.state = s;
    if (from === 'estop' || from === 'fault') this.safety(`reset din ${from}`);
    this.sendStatus();
  }

  /**
   * Like the board: any command / state change / event marks the status dirty and a
   * fresh status goes out on the next 1 ms cycle (plus every 100 ms).
   */
  private sendStatus() {
    this.statusDirty = true;
  }
  private statusDirty = true;
  private flushStatus() {
    this.statusDirty = false;
    this.lastStatusAt = this.now;
    this.broadcast(this.status());
  }

  // ---------- hardware controls (demo panel / conformance driver) ----------
  /** Physical CONFIRM button (rising edge). */
  pressConfirm() {
    if (this.state === 'boot' || this.state === 'estop') return;
    this.event('confirmPressed', { pending: this.pending });
    if (this.pending && this.state === 'idle') this.startPending();
    this.sendStatus();
  }
  /**
   * Hardware E-STOP button. The relay cuts motor power, so the microstep position
   * may shift: a hardware E-STOP ALWAYS drops the reference (even when idle).
   */
  setEstop(pressed: boolean) {
    const rising = pressed && !this.estopButton;
    this.estopButton = pressed;
    if (!rising || this.state === 'boot') return;
    if (this.state !== 'estop') this.enterEstop(true);
    else this.hwEstopWhileLatched();
  }
  private hwEstopWhileLatched() {
    this.homed = false;
    this.event('estop', { src: 'hw' });
    this.logMsg('warn', 'E-STOP hardware activ');
    this.sendStatus();
  }
  setInterlock(active: boolean) {
    this.interlockInput = active;
    this.sendStatus();
  }
  /** Inject a fault (demo): 'stall' (driver DIAG), 'limit' (far limit switch) or 'followingError'. */
  injectFault(reason: EventName = 'stall') {
    if (this.state === 'fault' || this.state === 'estop' || this.state === 'boot') return;
    this.forceStop();
    if (reason === 'limit') {
      this.event('limit', { sw: 'far', pos: round3(this.pos) });
      this.enterFault('limita hardware atinsa');
    } else if (reason === 'followingError') {
      this.event('followingError', { err: round3(this.cfg.maxFollowingError * 1.5) });
      this.enterFault('abatere encoder peste maxFollowingError');
    } else {
      this.event('stall', { src: 'diag', pos: round3(this.pos) });
      this.enterFault('blocare motor / eroare driver (DIAG)');
    }
  }

  // ---------- command handling (Protocol::handle) ----------
  receive(raw: AppMsg | string) {
    let m: Record<string, unknown>;
    try {
      m = typeof raw === 'string' ? JSON.parse(raw) : (raw as unknown as Record<string, unknown>);
    } catch {
      return this.ack(null, 'BAD_REQUEST', 'JSON invalid');
    }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return this.ack(null, 'BAD_REQUEST', 'JSON invalid');
    const hasId = Number.isInteger(m.id);
    const id = hasId ? (m.id as number) : null;
    const t = typeof m.t === 'string' ? m.t : null;
    if (!t) return this.ack(id, 'BAD_REQUEST', 'lipseste campul t');
    this.handle(t, m, id, hasId);
    this.sendStatus(); // any command => fresh status on the next cycle
  }

  private handle(t: string, m: Record<string, unknown>, id: number | null, hasId: boolean) {
    const speed = isNum(m.speed) ? m.speed : 0;
    if (t === 'hello') {
      if (this.token !== undefined) {
        const tok = typeof m.token === 'string' ? m.token : '';
        if (tok !== this.token) {
          this.authed = false;
          return this.ack(id, 'AUTH', tok ? 'token invalid' : 'token lipsa');
        }
        this.authed = true;
      }
      this.ack(id);
      this.reply(this.info());
      return;
    }
    if (t === 'ping') {
      this.lastFeedMs = this.now;
      if (hasId) this.ack(id);
      return;
    }
    if (!this.authed) return this.ack(id, 'AUTH');
    if (this.state === 'boot') return this.ack(id, 'BUSY', 'pornire');
    switch (t) {
      case 'getLog':
        this.ack(id);
        this.reply({ t: 'safetyLog', entries: [...this.safetyLog] });
        return;
      case 'home':
        return this.ack(id, this.home());
      case 'move': {
        if (!isNum(m.pos)) return this.ack(id, 'BAD_REQUEST', 'pos lipsa');
        const e = this.moveTo(m.pos, speed);
        return this.ack(id, e, e === null && this.pending ? 'asteapta confirmare' : undefined);
      }
      case 'jog':
        if (!isNum(m.dist)) return this.ack(id, 'BAD_REQUEST', 'dist lipsa');
        return this.ack(id, this.jog(m.dist, speed));
      case 'jogStart':
        if (!isNum(m.dir)) return this.ack(id, 'BAD_REQUEST', 'dir lipsa');
        return this.ack(id, this.jogStart(sgn(m.dir), speed));
      case 'jogStop':
        this.lastFeedMs = this.now;
        if (this.state === 'jogging') {
          this.brakeStop();
          this.stopping = true;
          this.continuousJog = false;
        }
        return this.ack(id);
      case 'stop':
        this.pending = false;
        if (this.state === 'moving' || this.state === 'jogging' || this.state === 'homing') {
          this.brakeStop();
          this.stopping = true;
          this.continuousJog = false;
        }
        return this.ack(id);
      case 'estop':
        if (this.state !== 'estop') this.enterEstop(false);
        return this.ack(id);
      case 'estopReset':
        return this.ack(id, this.estopReset());
      case 'confirm':
        return this.ack(id, this.confirm());
      case 'setZero': {
        if (!isNum(m.pos)) return this.ack(id, 'BAD_REQUEST', 'pos lipsa');
        const e = this.setZero(m.pos);
        this.ack(id, e);
        if (e === null) this.reply(this.info());
        return;
      }
      case 'getConfig':
        this.ack(id, null, undefined, { cfg: publicConfig(this.cfg) });
        this.reply(this.info());
        return;
      case 'setConfig': {
        const c = m.cfg;
        if (!c || typeof c !== 'object' || Array.isArray(c)) return this.ack(id, 'BAD_REQUEST', 'cfg lipsa');
        if (['moving', 'jogging', 'homing'].includes(this.state)) return this.ack(id, 'BUSY');
        if ((c as Record<string, unknown>).useEncoder === true && !this.pro) return this.ack(id, 'NOT_PRO', 'encoderul (bucla inchisa) necesita licenta Pro');
        const r = applyConfig(this.cfg, c);
        if (!r.ok) return this.ack(id, 'BAD_REQUEST', r.msg);
        const old = this.cfg;
        this.cfg = r.cfg;
        this.onConfigChanged(old);
        this.safety(`config salvata (requireConfirm=${this.cfg.requireConfirm ? 1 : 0}, interlock=${this.cfg.interlockEnabled ? 1 : 0})`);
        this.ack(id);
        this.reply(this.info());
        return;
      }
      case 'calibrate': {
        if (!isNum(m.commanded) || !isNum(m.measured)) return this.ack(id, 'BAD_REQUEST', 'commanded/measured lipsa');
        const e = this.calibrate(m.commanded, m.measured);
        if (e !== null) return this.ack(id, e);
        this.ack(id, null, `stepsPerMm=${this.cfg.stepsPerMm.toFixed(6)}`);
        this.reply(this.info());
        return;
      }
      case 'license': {
        const key = m.key;
        if (typeof key !== 'string') return this.ack(id, 'BAD_REQUEST', 'key lipsa');
        if (validateKey(key) || key.trim().toUpperCase() === 'DEMO-PRO') {
          this.pro = true;
          this.ack(id, null, 'Pro activat');
          this.reply(this.info());
          return;
        }
        return this.ack(id, 'BAD_REQUEST', 'cheie de licenta invalida pentru acest dispozitiv');
      }
      default:
        return this.ack(id, 'BAD_REQUEST', `tip necunoscut: ${t}`);
    }
  }

  // ---------- PositionController port ----------
  private restState(): DeviceState {
    return this.homed ? 'idle' : 'needsHoming';
  }
  private get moving() {
    return this.state === 'moving' || this.state === 'jogging' || this.state === 'homing';
  }
  private clampSpeed(s: number, def: number) {
    if (!(s > 0)) s = def;
    return Math.min(Math.max(s, 0.5), this.cfg.maxSpeed);
  }
  private checkCanMove(needHomed: boolean): Result {
    if (this.state === 'estop') return 'ESTOP';
    if (this.state === 'fault') return 'FAULT';
    if (this.state === 'boot') return 'BUSY';
    if (needHomed && !this.homed) return 'NOT_HOMED';
    if (this.state === 'homing') return 'BUSY';
    if (this.cfg.interlockEnabled && this.interlockInput) return 'INTERLOCK';
    return null;
  }
  /** Resolution of one motor step (positions are integer steps on the board). */
  private get stepMm() {
    return 1 / this.cfg.stepsPerMm;
  }
  private quant(mm: number) {
    // quantize to the step grid relative to the reference, like stepsFromMm()
    const o = this.cfg.homeOffset;
    return o + Math.round((mm - o) * this.cfg.stepsPerMm) / this.cfg.stepsPerMm;
  }

  private home(): Result {
    if (this.state === 'estop') return 'ESTOP';
    if (this.state === 'fault') return 'FAULT';
    if (this.moving) return 'BUSY';
    if (this.cfg.interlockEnabled && this.interlockInput) return 'INTERLOCK';
    this.pending = false;
    this.continuousJog = false;
    this.hasTarget = false;
    this.stopping = false;
    this.homed = false;
    this.homeStartMs = this.now;
    const dir = this.cfg.homingDir;
    if (this.homeInput()) {
      this.homePhase = 'release';
      this.driveTo(this.pos - dir * HOME_RELEASE_MM, this.cfg.homingSpeed);
    } else {
      this.homePhase = 'fastSeek';
      this.driveTo(this.pos + dir * (this.cfg.maxPos - this.cfg.minPos + 100), this.cfg.homingSpeed);
    }
    this.setState('homing');
    return null;
  }

  private moveTo(mm: number, speed: number): Result {
    const e = this.checkCanMove(true);
    if (e) return e;
    if (this.state === 'jogging') return 'BUSY';
    if (mm < this.cfg.minPos - 1e-3 || mm > this.cfg.maxPos + 1e-3) return 'OUT_OF_RANGE';
    if (this.state === 'moving') return 'BUSY'; // no re-targeting
    const sp = this.clampSpeed(speed, this.cfg.maxSpeed);
    if (this.cfg.requireConfirm) {
      this.pending = true;
      this.pendingMm = mm;
      this.pendingSpeed = sp;
      return null;
    }
    this.pending = false;
    this.planMove(this.quant(mm), sp, true);
    this.setState('moving');
    return null;
  }
  private startPending() {
    this.pending = false;
    this.planMove(this.quant(this.pendingMm), this.pendingSpeed, true);
    this.setState('moving');
  }
  private confirm(): Result {
    if (!this.pending) return 'BAD_REQUEST';
    const e = this.checkCanMove(true);
    if (e) return e;
    if (this.state !== 'idle') return 'BUSY';
    this.startPending();
    return null;
  }

  private jog(dist: number, speed: number): Result {
    if (dist === 0) return 'BAD_REQUEST';
    const e = this.checkCanMove(false);
    if (e) return e;
    if (this.state === 'moving' || this.state === 'jogging') return 'BUSY';
    if (this.limitInput() && sgn(dist) === -this.cfg.homingDir) return 'OUT_OF_RANGE';
    this.pending = false;
    this.continuousJog = false;
    if (this.homed) {
      const t = this.quant(Math.min(Math.max(this.pos + dist, this.cfg.minPos), this.cfg.maxPos));
      if (Math.abs(t - this.pos) < this.stepMm / 2) return 'OUT_OF_RANGE';
      // homed jog: same final approach (anti-backlash) as move — the result is a cutting position
      this.planMove(t, this.clampSpeed(speed, this.cfg.maxSpeed), true);
    } else {
      const lim = Math.min(this.cfg.homingSpeed, UNHOMED_JOG_MAX_SPEED);
      this.planMove(this.quant(this.pos + dist), Math.min(this.clampSpeed(speed, lim), lim), false);
    }
    this.setState('jogging');
    return null;
  }

  private jogStart(dir: number, speed: number): Result {
    if (dir !== 1 && dir !== -1) return 'BAD_REQUEST';
    const e = this.checkCanMove(false);
    if (e) return e;
    if (this.state === 'moving') return 'BUSY';
    if (this.state === 'jogging' && !this.continuousJog) return 'BUSY';
    if (this.limitInput() && dir === -this.cfg.homingDir) return 'OUT_OF_RANGE';
    this.lastFeedMs = this.now;
    let ts: number;
    let sp: number;
    if (this.homed) {
      ts = dir > 0 ? this.cfg.maxPos : this.cfg.minPos;
      if ((ts - this.pos) * dir < this.stepMm / 2) return 'OUT_OF_RANGE';
      sp = this.clampSpeed(speed, this.cfg.maxSpeed * 0.2);
    } else {
      ts = this.pos + dir * (this.cfg.maxPos - this.cfg.minPos + 100);
      const lim = Math.min(this.cfg.homingSpeed, UNHOMED_JOG_MAX_SPEED);
      sp = Math.min(this.clampSpeed(speed, lim), lim);
    }
    this.pending = false;
    this.planMove(ts, sp, false);
    this.hasTarget = false; // continuous jog: no target in status
    this.continuousJog = true;
    this.setState('jogging');
    return null;
  }

  private enterEstop(hardware: boolean) {
    const wasMoving = this.running || this.moving;
    this.forceStop();
    this.pending = false;
    this.continuousJog = false;
    this.hasTarget = false;
    this.stopping = false;
    this.homePhase = 'none';
    // software E-STOP: the reference survives only if nothing was moving.
    // hardware E-STOP: the relay cuts motor power => reference always lost.
    if (wasMoving || hardware) this.homed = false;
    this.event('estop', { src: hardware ? 'hw' : 'sw' });
    this.logMsg('warn', hardware ? 'E-STOP hardware activ' : 'E-STOP software');
    this.setState('estop');
  }

  private enterFault(reason: string, loseHome = true) {
    const wasMoving = this.running || this.moving;
    if (!wasMoving) loseHome = false;
    this.forceStop();
    this.pending = false;
    this.continuousJog = false;
    this.hasTarget = false;
    this.stopping = false;
    this.homePhase = 'none';
    if (loseHome) this.homed = false;
    this.logMsg('error', `FAULT: ${reason}`);
    this.setState('fault');
  }

  private estopReset(): Result {
    if (this.state !== 'estop' && this.state !== 'fault') return null;
    if (this.estopButton) {
      this.logMsg('warn', 'eliberati butonul E-STOP inainte de reset');
      return 'ESTOP';
    }
    if (this.driverFault) return 'FAULT';
    this.forceStop();
    this.lastError = '';
    this.prevDiag = this.driverFault;
    this.prevLimit = this.limitInput();
    this.setState(this.restState());
    return null;
  }

  private setZero(mm: number): Result {
    if (this.state === 'estop') return 'ESTOP';
    if (this.state === 'fault') return 'FAULT';
    if (!this.homed) return 'NOT_HOMED';
    if (this.state !== 'idle') return 'BUSY';
    const off = mm - (this.pos - this.cfg.homeOffset);
    if (off < -1000 || off > 6000) return 'OUT_OF_RANGE';
    const steps = this.pos - this.cfg.homeOffset;
    this.cfg.homeOffset = f32(off);
    this.pos = this.cfg.homeOffset + steps;
    this.pending = false;
    this.logMsg('info', `pozitie declarata: ${mm} mm`);
    return null;
  }

  private calibrate(commanded: number, measured: number): Result {
    if (commanded <= 0 || measured <= 0) return 'BAD_REQUEST';
    if (this.state === 'estop') return 'ESTOP';
    if (this.state === 'fault') return 'FAULT';
    if (!this.homed) return 'NOT_HOMED';
    if (this.state !== 'idle') return 'BUSY';
    // distances are measured from the reference: stepsPerMm *= (commanded − homeOffset)/(measured − homeOffset)
    const dc = commanded - this.cfg.homeOffset;
    const dm = measured - this.cfg.homeOffset;
    if (dc < 10 || dm < 10) return 'BAD_REQUEST';
    const ratio = dc / dm;
    if (ratio < 0.8 || ratio > 1.25) return 'OUT_OF_RANGE';
    const spm = this.cfg.stepsPerMm * ratio;
    if (spm < 1 || spm > 2000) return 'OUT_OF_RANGE';
    const logical = (this.pos - this.cfg.homeOffset) * this.cfg.stepsPerMm;
    this.cfg.stepsPerMm = f32(spm);
    this.pos = this.cfg.homeOffset + logical / this.cfg.stepsPerMm;
    this.pending = false;
    this.logMsg('info', `calibrare: stepsPerMm = ${this.cfg.stepsPerMm}`);
    return null;
  }

  private onConfigChanged(old: DeviceConfig) {
    let loseHome = false;
    let k = 1;
    if (this.cfg.microsteps !== old.microsteps) {
      // same physical position, more/less motor steps per mm
      k = this.cfg.microsteps / old.microsteps;
      this.steps *= k;
      this.trueStepsPerMm *= k;
      loseHome = true;
    }
    if (this.cfg.invertDir !== old.invertDir || this.cfg.homingDir !== old.homingDir) loseHome = true;
    // the board keeps its step counter: pos = homeOffset + steps/stepsPerMm
    const logical = (this.pos - old.homeOffset) * old.stepsPerMm * k;
    this.pos = this.cfg.homeOffset + logical / this.cfg.stepsPerMm;
    if (loseHome && this.homed) {
      this.homed = false;
      this.logMsg('warn', 'configuratie schimbata: este necesara o noua referentiere');
      if (this.state === 'idle') this.setState('needsHoming');
    }
    if (this.cfg.approachDir !== old.approachDir) this.blWrong = false;
    if (this.pending && (this.pendingMm < this.cfg.minPos || this.pendingMm > this.cfg.maxPos)) this.pending = false;
  }

  private planMove(target: number, speed: number, antiBacklash: boolean) {
    this.finalTarget = target;
    this.hasTarget = true;
    this.stopping = false;
    this.segs = [];
    const eff = this.effPos();
    const ad = this.cfg.approachDir;
    if (antiBacklash && this.cfg.approachDist > 0) {
      const rel = (target - eff) * ad;
      const wrongSide = rel < -1e-9 || (Math.abs(rel) <= 1e-9 && this.blWrong);
      if (wrongSide) {
        let via = target - ad * this.cfg.approachDist;
        // the overshoot point never leaves the soft limits
        if (this.homed) via = Math.min(Math.max(via, this.cfg.minPos), this.cfg.maxPos);
        if (Math.abs(via - target) > 1e-9) this.segs.push({ target: via, speed });
      }
    }
    this.segs.push({ target, speed });
    this.startSegment(0);
  }
  private startSegment(i: number) {
    this.segIdx = i;
    const s = this.segs[i];
    const dir = sgn(s.target - this.effPos());
    if (dir !== 0) this.blWrong = dir !== this.cfg.approachDir;
    this.driveTo(s.target, s.speed);
  }
  /** position where the carriage would stop if braking now */
  private effPos() {
    const a = this.cfg.accel;
    return this.pos + (sgn(this.vel) * this.vel * this.vel) / (2 * a);
  }
  private onArrived() {
    this.hasTarget = false;
    const p = this.pos;
    this.setState(this.restState());
    this.event('arrived', { pos: round3(p) });
  }

  // ---------- inputs ----------
  private homeInput() {
    return this.cfg.homingDir < 0 ? this.real <= this.sensorReal : this.real >= this.sensorReal;
  }
  private limitInput() {
    return this.cfg.homingDir < 0 ? this.real >= this.limitReal : this.real <= this.limitReal;
  }

  // ---------- time ----------
  tick(ms: number) {
    let left = ms;
    while (left > 0) {
      const dt = Math.min(SUB_STEP, left);
      left -= dt;
      this.now += dt;
      this.step(dt / 1000);
      if (this.statusDirty || this.now - this.lastStatusAt >= STATUS_PERIOD) this.flushStatus();
    }
  }

  private step(dt: number) {
    if (this.state === 'boot') {
      this.bootLeft -= dt * 1000;
      if (this.bootLeft <= 0) {
        if (this.estopButton) return this.enterEstop(true);
        this.setState('needsHoming');
      }
      return;
    }
    this.kinematics(dt);
    this.update();
  }

  /** PositionController::update() */
  private update() {
    const home = this.homeInput();
    const limit = this.limitInput();
    const limitRise = limit && !this.prevLimit;
    const diagRise = this.driverFault && !this.prevDiag;
    this.prevLimit = limit;
    this.prevDiag = this.driverFault;
    if (this.estopButton && this.state !== 'estop') return this.enterEstop(true);
    if (this.state === 'estop') return;
    const running = this.running;
    if (this.state !== 'fault') {
      if (limit && (limitRise || (running && sgn(this.vel) === -this.cfg.homingDir))) {
        this.forceStop();
        this.event('limit', { sw: 'far', pos: round3(this.pos) });
        return this.enterFault('limita hardware atinsa');
      }
      if (diagRise) {
        this.forceStop();
        this.event('stall', { src: 'diag', pos: round3(this.pos) });
        return this.enterFault('blocare motor / eroare driver (DIAG)');
      }
      if (this.homed && this.state !== 'homing' && home && running && sgn(this.vel) === this.cfg.homingDir) {
        const beforeRef = (this.pos - this.cfg.homeOffset) * -this.cfg.homingDir;
        if (beforeRef > LOST_HOME_TOLERANCE_MM) {
          this.forceStop();
          this.event('limit', { sw: 'home', pos: round3(this.pos) });
          return this.enterFault('senzor home activ in afara pozitiei asteptate (pasi pierduti)');
        }
      }
    }
    if (this.cfg.interlockEnabled && this.interlockInput && !this.stopping && this.moving) {
      this.brakeStop();
      this.stopping = true;
      this.continuousJog = false;
      this.logMsg('warn', 'panza pornita (interlock): miscare oprita');
    }
    if (this.continuousJog && this.state === 'jogging' && !this.stopping && this.now - this.lastFeedMs > JOG_WATCHDOG_MS) {
      this.brakeStop();
      this.stopping = true;
      this.continuousJog = false;
      this.logMsg('warn', 'jog oprit: lipsa keep-alive (watchdog 500 ms)');
    }
    switch (this.state) {
      case 'homing':
        if (this.stopping) {
          if (!this.running) {
            this.stopping = false;
            this.homePhase = 'none';
            this.homed = false;
            this.setState('needsHoming');
          }
        } else if (this.now - this.homeStartMs > HOMING_TIMEOUT_MS) this.homingFail('timeout referentiere');
        else this.updateHoming(home);
        break;
      case 'moving':
      case 'jogging':
        if (!this.running) {
          if (this.stopping || this.continuousJog) {
            this.stopping = false;
            this.continuousJog = false;
            this.hasTarget = false;
            this.setState(this.restState());
          } else if (this.segIdx + 1 < this.segs.length) this.startSegment(this.segIdx + 1);
          else this.onArrived();
        }
        break;
    }
  }

  private homingFail(why: string) {
    this.enterFault(`referentiere esuata: ${why}`);
  }

  private updateHoming(home: boolean) {
    const dir = this.cfg.homingDir;
    const running = this.running;
    const slow = Math.min(HOME_SLOW_SPEED, this.cfg.homingSpeed);
    switch (this.homePhase) {
      case 'release':
        if (!home) {
          this.homePhase = 'backoff';
          this.driveTo(this.pos - dir * HOME_BACKOFF_MM, this.cfg.homingSpeed);
        } else if (!running) this.homingFail('senzorul home nu se elibereaza');
        break;
      case 'fastSeek':
        if (home) {
          this.brakeStop();
          this.homePhase = 'fastStop';
        } else if (!running) this.homingFail('senzorul home nu a fost gasit');
        break;
      case 'fastStop':
        if (!running) {
          this.homePhase = 'backoff';
          this.driveTo(this.pos - dir * HOME_BACKOFF_MM, this.cfg.homingSpeed);
        }
        break;
      case 'backoff':
        if (!running) {
          if (home) this.homingFail('senzorul home ramane activ dupa retragere');
          else {
            this.homePhase = 'slowSeek';
            this.driveTo(this.pos + dir * (3 * HOME_BACKOFF_MM + 2), slow);
          }
        }
        break;
      case 'slowSeek':
        if (home) {
          this.forceStop();
          this.finishHoming();
        } else if (!running) this.homingFail('senzorul home nu a fost regasit la viteza mica');
        break;
    }
  }

  private finishHoming() {
    this.homePhase = 'none';
    this.blWrong = this.cfg.homingDir !== this.cfg.approachDir;
    this.pos = this.cfg.homeOffset;
    this.homed = true;
    this.hasTarget = false;
    this.setState('idle');
    this.event('homed', { pos: round3(this.pos) });
    this.logMsg('info', 'referentiere reusita');
  }

  // ---------- kinematics (stands in for the step generator) ----------
  /** the motor is turning (like IStepper::isRunning) */
  get motorRunning() {
    return this.running;
  }
  private get running() {
    return this.vel !== 0 || this.drive !== null;
  }
  private driveTo(target: number, speed: number) {
    this.drive = { target, speed: Math.min(speed, this.cfg.maxSpeed) };
    this.braking = false;
  }
  private brakeStop() {
    if (this.drive || this.vel !== 0) this.braking = true;
    this.drive = null;
  }
  private forceStop() {
    this.vel = 0;
    this.drive = null;
    this.braking = false;
  }
  private advance(dx: number) {
    this.pos += dx;
    this.steps += dx * this.cfg.stepsPerMm;
  }
  private kinematics(dt: number) {
    const a = this.cfg.accel;
    if (this.braking) {
      const s = sgn(this.vel);
      const nv = this.vel - s * a * dt;
      this.vel = sgn(nv) === s ? nv : 0;
      this.advance(this.vel * dt);
      if (this.vel === 0) this.braking = false;
      return;
    }
    const drv = this.drive;
    if (!drv) return;
    const d = drv.target - this.pos;
    const dir = sgn(d);
    if (Math.abs(d) < 1e-6 && Math.abs(this.vel) < a * dt * 1.5) {
      this.advance(d);
      this.pos = drv.target;
      this.vel = 0;
      this.drive = null;
      return;
    }
    const stopDist = (this.vel * this.vel) / (2 * a);
    if (sgn(this.vel) === dir && stopDist >= Math.abs(d)) {
      const nv = this.vel - dir * a * dt;
      this.vel = sgn(nv) === dir ? nv : dir * Math.min(Math.abs(this.vel), a * dt);
    } else if (sgn(this.vel) !== dir && this.vel !== 0) {
      this.vel += (dir || -sgn(this.vel)) * a * dt;
      if (Math.abs(this.vel) < 1e-9) this.vel = 0;
    } else {
      this.vel = dir * Math.min(Math.abs(this.vel) + a * dt, drv.speed);
    }
    const dx = this.vel * dt;
    if (dir !== 0 && Math.abs(dx) >= Math.abs(d) && sgn(dx) === dir) {
      this.advance(d);
      this.pos = drv.target;
      this.vel = 0;
      this.drive = null;
      return;
    }
    this.advance(dx);
  }
}

const DEFAULT_MSG: Record<ErrCode, string> = {
  NOT_HOMED: 'este necesara referentierea (home)',
  OUT_OF_RANGE: 'pozitie in afara limitelor',
  ESTOP: 'E-STOP activ',
  BUSY: 'ocupat: miscare in curs',
  INTERLOCK: 'panza este pornita',
  BAD_REQUEST: 'cerere invalida',
  FAULT: 'defect: resetati (estopReset) si refaceti referentierea',
  NOT_PRO: 'functie disponibila doar in versiunea Pro',
  AUTH: 'autentificare necesara: trimiteti hello cu token (parola de pe eticheta)',
};

function round3(v: number) {
  return Math.round(v * 1000) / 1000;
}
