/**
 * Pure-TS device simulator implementing the PROTOCOL.md state machine.
 * Deterministic: time only advances through `tick(ms)`.
 *
 * Physical model: the true stop-face distance to the blade (`real`) differs
 * slightly from what the firmware believes (`pos`) — the home sensor is
 * `sensorError` mm off and the true steps/mm differ by `scaleError` — so the
 * calibration wizard has something real to correct in demo mode.
 */
import { validateKey } from '../domain/license';
import { DEFAULT_CONFIG, type AppMsg, type DeviceConfig, type DeviceMsg, type DeviceState, type ErrCode, type EventName } from './protocol';

export interface SimOptions {
  pro?: boolean;
  /** true position of the carriage at power-up (mm from blade) */
  startReal?: number;
  sensorError?: number;
  /** true steps/mm = cfg.stepsPerMm * (1 + scaleError) */
  scaleError?: number;
  bootMs?: number;
  cfg?: Partial<DeviceConfig>;
  /** if set, hello must carry this pairing token; otherwise every command gets AUTH */
  token?: string;
}

type Listener = (m: DeviceMsg) => void;

const SUB_STEP = 2; // ms integration step

export class DeviceSimulator {
  cfg: DeviceConfig;
  pro: boolean;
  state: DeviceState = 'boot';
  homed = false;
  pos = 0; // firmware belief (mm)
  vel = 0; // mm/s
  target: number | null = null;
  /** final target of a move incl. anti-backlash leg */
  private finalTarget: number | null = null;
  private pendingTarget: number | null = null;
  private pendingSpeed: number | undefined;
  private moveSpeed = 0;
  private jogDir: 0 | 1 | -1 = 0;
  private jogStopping = false;
  private lastKeepalive = 0;
  private homingPhase: 0 | 1 | 2 = 0;
  now = 0;
  private bootLeft: number;
  private lastStatusAt = -1e9;
  private lastStatusKey = '';
  private listeners: Listener[] = [];
  // physics
  private steps = 0; // motor step counter (float)
  private refSteps = 0;
  private refReal: number;
  private trueStepsPerMm: number;
  private sensorReal: number;
  // hardware inputs
  estopButton = false;
  interlockInput = false;
  private movingWhenEstop = false;
  log: string[] = [];
  private token?: string;
  private authed = true;

  constructor(opts: SimOptions = {}) {
    this.cfg = { ...DEFAULT_CONFIG, ...opts.cfg };
    this.pro = opts.pro ?? false;
    this.refReal = opts.startReal ?? this.cfg.homeOffset + 90;
    this.token = opts.token;
    this.authed = !opts.token;
    this.trueStepsPerMm = this.cfg.stepsPerMm * (1 + (opts.scaleError ?? 0.0025));
    this.sensorReal = this.cfg.homeOffset + (opts.sensorError ?? 0.35);
    this.bootLeft = opts.bootMs ?? 300;
  }

  // ---------- I/O ----------
  onMessage(l: Listener): () => void {
    this.listeners.push(l);
    return () => (this.listeners = this.listeners.filter((x) => x !== l));
  }
  private emit(m: DeviceMsg) {
    for (const l of this.listeners) l(m);
  }
  private ack(id: number, ok = true, err?: ErrCode, msg?: string, extra?: Record<string, unknown>) {
    this.emit(ok ? { t: 'ack', id, ok: true, ...extra } : { t: 'ack', id, ok: false, err, msg: msg ?? err });
  }
  private event(ev: EventName, data?: unknown) {
    this.emit(data === undefined ? { t: 'event', ev } : { t: 'event', ev, data });
  }
  private logMsg(level: 'info' | 'warn' | 'error', msg: string) {
    this.log.push(msg);
    this.emit({ t: 'log', level, msg });
  }

  /** Real (physical) stop-face distance from the blade = length of a piece cut now. */
  get real(): number {
    return this.refReal + (this.steps - this.refSteps) / this.trueStepsPerMm;
  }
  get confirmRequired(): boolean {
    return this.pendingTarget !== null;
  }

  info(): DeviceMsg {
    return { t: 'info', fw: '1.0.0-sim', hw: 'SIM-S3', chipId: 'DEMO0001', pro: this.pro, cfg: { ...this.cfg } };
  }

  status(): DeviceMsg {
    const s: DeviceMsg = {
      t: 'status',
      state: this.state,
      pos: round3(this.pos),
      target: this.target === null ? null : round3(this.finalTarget ?? this.target),
      homed: this.homed,
      interlock: this.interlockInput,
      confirmRequired: this.confirmRequired,
      vin: 24.1,
      temp: Math.round((31 + Math.min(12, Math.abs(this.vel) / 25)) * 10) / 10,
    };
    if (this.cfg.useEncoder) {
      const q = this.cfg.encoderMmPerCount;
      const enc = Math.round(this.real / q) * q;
      s.encPos = round3(enc);
      s.err = round3(enc - this.pos);
    }
    return s;
  }

  private setState(s: DeviceState) {
    if (this.state !== s) {
      this.state = s;
      this.sendStatus(true);
    }
  }

  private sendStatus(force = false) {
    const st = this.status();
    const key = JSON.stringify(st);
    if (force || key !== this.lastStatusKey) {
      this.lastStatusKey = key;
      this.lastStatusAt = this.now;
      this.emit(st);
    }
  }

  // ---------- hardware controls (demo panel) ----------
  pressConfirm() {
    if (this.pendingTarget === null) return;
    this.event('confirmPressed');
    this.startMove(this.pendingTarget, this.pendingSpeed);
    this.pendingTarget = null;
    this.sendStatus(true);
  }
  setEstop(pressed: boolean) {
    this.estopButton = pressed;
    if (pressed) this.enterEstop();
  }
  private enterEstop() {
    this.movingWhenEstop = this.movingWhenEstop || ['moving', 'homing', 'jogging'].includes(this.state);
    this.vel = 0;
    this.target = null;
    this.finalTarget = null;
    this.pendingTarget = null;
    this.jogDir = 0;
    if (this.state !== 'estop') {
      this.state = 'estop';
      this.event('estop');
      this.sendStatus(true);
    }
  }
  setInterlock(active: boolean) {
    this.interlockInput = active;
    if (active && this.cfg.interlockEnabled && ['moving', 'jogging'].includes(this.state)) {
      this.logMsg('warn', 'Interlock: pânza pornită — oprire');
      this.decelStop();
    }
    this.sendStatus(true);
  }
  /** Inject a fault (e.g. hardware limit / driver error). */
  injectFault(reason: EventName = 'limit') {
    this.vel = 0;
    this.target = this.finalTarget = this.pendingTarget = null;
    this.jogDir = 0;
    this.homed = false;
    this.state = 'fault';
    this.event(reason);
    this.sendStatus(true);
  }

  // ---------- command handling ----------
  receive(raw: AppMsg | string) {
    let m: AppMsg;
    try {
      m = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      this.emit({ t: 'log', level: 'error', msg: 'JSON invalid' });
      return;
    }
    const id = typeof m.id === 'number' ? m.id : 0;
    if (this.state === 'boot' && m.t !== 'hello' && m.t !== 'ping') return this.ack(id, false, 'BUSY', 'booting');
    if (!this.authed && m.t !== 'hello' && m.t !== 'ping') return this.ack(id, false, 'AUTH', 'Neasociat');
    const blocked = (): ErrCode | null => (this.state === 'estop' ? 'ESTOP' : this.state === 'fault' ? 'FAULT' : null);
    switch (m.t) {
      case 'hello':
        if (this.token !== undefined) {
          this.authed = (m as { token?: string }).token === this.token;
          if (!this.authed) return this.ack(id, false, 'AUTH', 'Token de asociere invalid');
        }
        this.ack(id);
        this.emit(this.info());
        this.sendStatus(true);
        return;
      case 'ping':
        this.lastKeepalive = this.now;
        return this.ack(id);
      case 'home': {
        const b = blocked();
        if (b) return this.ack(id, false, b);
        if (['moving', 'homing', 'jogging'].includes(this.state)) return this.ack(id, false, 'BUSY');
        if (this.cfg.interlockEnabled && this.interlockInput) return this.ack(id, false, 'INTERLOCK');
        this.pendingTarget = null;
        this.homingPhase = 1;
        this.homed = false;
        this.ack(id);
        this.setState('homing');
        return;
      }
      case 'move': {
        const b = blocked();
        if (b) return this.ack(id, false, b);
        if (typeof m.pos !== 'number' || !Number.isFinite(m.pos)) return this.ack(id, false, 'BAD_REQUEST', 'pos');
        if (!this.homed) return this.ack(id, false, 'NOT_HOMED');
        if (['moving', 'homing', 'jogging'].includes(this.state)) return this.ack(id, false, 'BUSY');
        if (m.pos < this.cfg.minPos - 1e-6 || m.pos > this.cfg.maxPos + 1e-6) return this.ack(id, false, 'OUT_OF_RANGE', `${this.cfg.minPos}..${this.cfg.maxPos}`);
        if (this.cfg.interlockEnabled && this.interlockInput) return this.ack(id, false, 'INTERLOCK');
        this.ack(id);
        if (this.cfg.requireConfirm) {
          this.pendingTarget = m.pos;
          this.pendingSpeed = m.speed;
          this.sendStatus(true);
        } else this.startMove(m.pos, m.speed);
        return;
      }
      case 'confirm': {
        if (this.pendingTarget === null) return this.ack(id, false, 'BAD_REQUEST', 'nothing to confirm');
        this.ack(id);
        this.pressConfirm();
        return;
      }
      case 'jog': {
        const b = blocked();
        if (b) return this.ack(id, false, b);
        if (typeof m.dist !== 'number' || !Number.isFinite(m.dist)) return this.ack(id, false, 'BAD_REQUEST');
        if (['moving', 'homing', 'jogging'].includes(this.state)) return this.ack(id, false, 'BUSY');
        if (this.cfg.interlockEnabled && this.interlockInput) return this.ack(id, false, 'INTERLOCK');
        let t = this.pos + m.dist;
        if (this.homed) {
          const c = clamp(t, this.cfg.minPos, this.cfg.maxPos);
          if (c !== t) this.event('limit', { pos: c });
          t = c;
        }
        this.ack(id);
        this.startMove(t, m.speed ?? Math.min(this.cfg.maxSpeed, 100), false);
        return;
      }
      case 'jogStart': {
        const b = blocked();
        if (b) return this.ack(id, false, b);
        if (m.dir !== 1 && m.dir !== -1) return this.ack(id, false, 'BAD_REQUEST', 'dir');
        if (['moving', 'homing'].includes(this.state)) return this.ack(id, false, 'BUSY');
        if (this.cfg.interlockEnabled && this.interlockInput) return this.ack(id, false, 'INTERLOCK');
        this.ack(id);
        this.jogDir = m.dir;
        this.jogStopping = false;
        this.moveSpeed = Math.min(m.speed ?? 60, this.cfg.maxSpeed, this.homed ? Infinity : 20);
        this.lastKeepalive = this.now;
        this.target = null;
        this.setState('jogging');
        return;
      }
      case 'jogStop':
        this.ack(id);
        if (this.state === 'jogging') this.jogStopping = true;
        return;
      case 'stop':
        this.ack(id);
        this.pendingTarget = null;
        this.decelStop();
        this.sendStatus(true);
        return;
      case 'estopReset':
        if (this.estopButton) return this.ack(id, false, 'ESTOP', 'Eliberați butonul E-STOP');
        if (this.state !== 'estop' && this.state !== 'fault') return this.ack(id);
        this.ack(id);
        if (this.state === 'fault' || this.movingWhenEstop) this.homed = false;
        this.movingWhenEstop = false;
        this.setState(this.homed ? 'idle' : 'needsHoming');
        return;
      case 'setZero': {
        const b = blocked();
        if (b) return this.ack(id, false, b);
        if (typeof m.pos !== 'number' || !Number.isFinite(m.pos)) return this.ack(id, false, 'BAD_REQUEST');
        if (!this.homed) return this.ack(id, false, 'NOT_HOMED');
        if (this.state !== 'idle') return this.ack(id, false, 'BUSY');
        // persist into homeOffset so the next homing keeps the reference
        this.cfg.homeOffset = round3(this.cfg.homeOffset + (m.pos - this.pos));
        this.pos = m.pos;
        this.syncRef();
        this.ack(id);
        this.sendStatus(true);
        return;
      }
      case 'getConfig':
        return this.ack(id, true, undefined, undefined, { cfg: { ...this.cfg } });
      case 'setConfig': {
        if (!m.cfg || typeof m.cfg !== 'object') return this.ack(id, false, 'BAD_REQUEST');
        if (['moving', 'homing', 'jogging'].includes(this.state)) return this.ack(id, false, 'BUSY');
        for (const [k, v] of Object.entries(m.cfg)) {
          if (!(k in this.cfg)) return this.ack(id, false, 'BAD_REQUEST', `cfg.${k}`);
          const cur = (this.cfg as unknown as Record<string, unknown>)[k];
          if (typeof cur !== typeof v || (typeof v === 'number' && !Number.isFinite(v))) return this.ack(id, false, 'BAD_REQUEST', `cfg.${k}`);
        }
        const c = { ...this.cfg, ...m.cfg };
        if (c.minPos >= c.maxPos || c.stepsPerMm <= 0 || c.maxSpeed <= 0 || c.accel <= 0) return this.ack(id, false, 'BAD_REQUEST', 'range');
        if (c.microsteps !== this.cfg.microsteps) this.trueStepsPerMm *= c.microsteps / this.cfg.microsteps;
        const newSteps = c.stepsPerMm;
        c.stepsPerMm = this.cfg.stepsPerMm;
        this.cfg = c;
        this.rescale(newSteps);
        this.ack(id, true, undefined, undefined, { cfg: { ...this.cfg } });
        this.sendStatus(true);
        return;
      }
      case 'calibrate': {
        if (!(m.commanded > 0 && m.measured > 0)) return this.ack(id, false, 'BAD_REQUEST');
        if (['moving', 'homing', 'jogging'].includes(this.state)) return this.ack(id, false, 'BUSY');
        const ratio = m.commanded / m.measured;
        if (ratio < 0.8 || ratio > 1.25) return this.ack(id, false, 'BAD_REQUEST', 'ratio');
        this.rescale(Math.round(this.cfg.stepsPerMm * ratio * 10000) / 10000);
        this.ack(id, true, undefined, undefined, { cfg: { ...this.cfg } });
        this.sendStatus(true);
        return;
      }
      case 'license':
        if (typeof m.key === 'string' && (validateKey(m.key) || m.key.trim().toUpperCase() === 'DEMO-PRO')) {
          this.pro = true;
          this.ack(id);
          this.emit(this.info());
          return;
        }
        return this.ack(id, false, 'BAD_REQUEST', 'Cheie invalidă');
      default:
        return this.ack(id, false, 'BAD_REQUEST', 'unknown t');
    }
  }

  /** Change steps/mm keeping the physical position and step counter; only the mm interpretation changes. */
  private rescale(newStepsPerMm: number) {
    const stepsFromRef = this.steps - this.refSteps;
    const refPos = this.pos - stepsFromRef / this.cfg.stepsPerMm;
    this.cfg.stepsPerMm = newStepsPerMm;
    this.pos = refPos + stepsFromRef / this.cfg.stepsPerMm;
  }

  private syncRef() {
    // re-anchor physics so that current steps map to current real and pos
    const real = this.real;
    this.refSteps = this.steps;
    this.refReal = real;
  }

  private startMove(t: number, speed?: number, antiBacklash = true) {
    this.moveSpeed = Math.min(speed ?? this.cfg.maxSpeed, this.cfg.maxSpeed);
    this.finalTarget = t;
    const dir = Math.sign(t - this.pos);
    const wrongWay = antiBacklash && dir !== 0 && dir !== Math.sign(this.cfg.approachDir);
    if (wrongWay) {
      const pre = clamp(t - this.cfg.approachDir * this.cfg.approachDist, this.cfg.minPos - this.cfg.approachDist, this.cfg.maxPos + this.cfg.approachDist);
      this.target = pre;
    } else this.target = t;
    this.setState('moving');
  }

  private decelStop() {
    if (this.state === 'moving' || this.state === 'jogging') {
      this.target = null;
      this.finalTarget = null;
      this.jogStopping = true;
    }
  }

  // ---------- time ----------
  tick(ms: number) {
    let left = ms;
    while (left > 0) {
      const dt = Math.min(SUB_STEP, left);
      left -= dt;
      this.now += dt;
      this.step(dt / 1000);
      const period = ['moving', 'homing', 'jogging'].includes(this.state) ? 100 : 200;
      if (this.now - this.lastStatusAt >= period) this.sendStatus(true);
    }
  }

  private step(dt: number) {
    if (this.state === 'boot') {
      this.bootLeft -= dt * 1000;
      if (this.bootLeft <= 0) this.setState('needsHoming');
      return;
    }
    if (this.estopButton && this.state !== 'estop') this.enterEstop();
    switch (this.state) {
      case 'homing':
        return this.stepHoming(dt);
      case 'moving':
        return this.stepMove(dt);
      case 'jogging':
        return this.stepJog(dt);
    }
  }

  private advance(dx: number) {
    this.pos += dx;
    this.steps += dx * this.cfg.stepsPerMm;
    // hardware limit at the far end: physical overtravel => fault
    if (this.real > this.cfg.maxPos + 15 || this.real < this.sensorReal - 15) this.injectFault('limit');
  }

  private stepHoming(dt: number) {
    const dir = Math.sign(this.cfg.homingDir) || -1;
    const sensor = () => (dir < 0 ? this.real <= this.sensorReal : this.real >= this.sensorReal);
    if (this.homingPhase === 1) {
      // fast seek
      if (sensor()) {
        this.homingPhase = 2;
        return;
      }
      this.advance(dir * this.cfg.homingSpeed * dt);
    } else if (this.homingPhase === 2) {
      // back off slowly until sensor releases, then latch
      if (!sensor()) {
        // latch: reference
        this.steps = 0;
        this.refSteps = 0;
        this.refReal = this.sensorReal;
        this.pos = this.cfg.homeOffset;
        this.vel = 0;
        this.homed = true;
        this.homingPhase = 0;
        this.target = null;
        this.event('homed', { pos: this.pos });
        this.setState('idle');
        return;
      }
      this.advance(-dir * 5 * dt);
    }
  }

  private stepMove(dt: number) {
    if (this.target === null) {
      // decelerating to stop
      this.brake(dt);
      if (this.vel === 0) {
        this.setState(this.homed ? 'idle' : 'needsHoming');
      }
      return;
    }
    const a = this.cfg.accel;
    const d = this.target - this.pos;
    const dir = Math.sign(d);
    const stopDist = (this.vel * this.vel) / (2 * a);
    if (Math.abs(d) < 1e-4 && Math.abs(this.vel) < a * dt * 1.5) {
      this.pos = this.target;
      this.vel = 0;
      return this.legDone();
    }
    if (Math.sign(this.vel) === dir && stopDist >= Math.abs(d)) {
      // decelerate
      const nv = this.vel - dir * a * dt;
      this.vel = Math.sign(nv) === dir ? nv : dir * Math.min(Math.abs(this.vel), a * dt);
    } else if (Math.sign(this.vel) !== dir && this.vel !== 0) {
      this.vel += dir * a * dt;
    } else {
      this.vel = dir * Math.min(Math.abs(this.vel) + a * dt, this.moveSpeed);
    }
    let dx = this.vel * dt;
    if (Math.abs(dx) >= Math.abs(d) && Math.sign(dx) === dir) {
      dx = d;
      this.advance(dx);
      this.pos = this.target;
      this.vel = 0;
      return this.legDone();
    }
    this.advance(dx);
  }

  private legDone() {
    if (this.finalTarget !== null && this.target !== this.finalTarget) {
      this.target = this.finalTarget;
      this.moveSpeed = Math.min(this.moveSpeed, 30); // slow final approach
      return;
    }
    const p = this.pos;
    this.target = null;
    this.finalTarget = null;
    this.setState('idle');
    this.event('arrived', { pos: round3(p) });
  }

  private brake(dt: number) {
    const a = this.cfg.accel;
    if (this.vel === 0) return;
    const s = Math.sign(this.vel);
    const nv = this.vel - s * a * dt;
    this.vel = Math.sign(nv) === s ? nv : 0;
    this.advance(this.vel * dt);
  }

  private stepJog(dt: number) {
    if (!this.jogStopping && this.now - this.lastKeepalive > 500) {
      this.logMsg('warn', 'Watchdog jog: lipsă keep-alive — oprire');
      this.jogStopping = true;
    }
    if (this.jogStopping) {
      this.brake(dt);
      if (this.vel === 0) {
        this.jogDir = 0;
        this.jogStopping = false;
        this.setState(this.homed ? 'idle' : 'needsHoming');
      }
      return;
    }
    const a = this.cfg.accel;
    this.vel = this.jogDir * Math.min(Math.abs(this.vel) + a * dt, this.moveSpeed);
    if (this.homed) {
      const next = this.pos + this.vel * dt;
      if (next > this.cfg.maxPos || next < this.cfg.minPos) {
        this.advance(clamp(next, this.cfg.minPos, this.cfg.maxPos) - this.pos);
        this.vel = 0;
        this.jogDir = 0;
        this.event('limit', { pos: round3(this.pos) });
        this.setState('idle');
        return;
      }
    }
    this.advance(this.vel * dt);
  }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
function round3(v: number) {
  return Math.round(v * 1000) / 1000;
}
