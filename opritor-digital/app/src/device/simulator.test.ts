import { describe, it, expect, beforeEach } from 'vitest';
import { DeviceSimulator } from './simulator';
import type { AckMsg, DeviceMsg, EventMsg, StatusMsg } from './protocol';

let sim: DeviceSimulator;
let out: DeviceMsg[];
let id = 1;
const send = (m: Record<string, unknown>): AckMsg => {
  const myId = id++;
  sim.receive({ ...m, id: myId } as never);
  return out.filter((x): x is AckMsg => x.t === 'ack' && x.id === myId).pop()!;
};
const events = () => out.filter((x): x is EventMsg => x.t === 'event').map((e) => e.ev);
// like the board, a fresh status goes out on the next 1 ms cycle
const lastStatus = () => {
  sim.tick(1);
  return out.filter((x): x is StatusMsg => x.t === 'status').pop()!;
};
const runUntil = (pred: () => boolean, maxMs = 60000) => {
  for (let t = 0; t < maxMs; t += 10) {
    sim.tick(10);
    if (pred()) return t;
  }
  throw new Error('timeout');
};
const home = () => {
  send({ t: 'home' });
  runUntil(() => sim.state === 'idle');
};

beforeEach(() => {
  // legacy 0..2000 geometry for the bulk of the tests; defaults are tested separately
  sim = new DeviceSimulator({ startReal: 100, sensorError: 0.4, scaleError: 0.002, cfg: { homeOffset: 0, minPos: 0, maxPos: 2000, approachDir: 1, requireConfirm: true } });
  out = [];
  sim.onMessage((m) => out.push(m));
  sim.tick(400);
});

describe('simulator state machine', () => {
  it('boots into needsHoming and answers hello with info', () => {
    expect(sim.state).toBe('needsHoming');
    const a = send({ t: 'hello', app: 'x', ver: '1' });
    expect(a.ok).toBe(true);
    const info = out.find((m) => m.t === 'info');
    expect(info).toMatchObject({ t: 'info', pro: false });
  });
  it('refuses move before homing', () => {
    expect(send({ t: 'move', pos: 500 })).toMatchObject({ ok: false, err: 'NOT_HOMED' });
  });
  it('homes to the sensor and emits homed', () => {
    expect(send({ t: 'home' }).ok).toBe(true);
    expect(sim.state).toBe('homing');
    runUntil(() => sim.state === 'idle');
    expect(sim.homed).toBe(true);
    expect(sim.pos).toBe(0);
    expect(events()).toContain('homed');
    expect(lastStatus()).toMatchObject({ state: 'idle', homed: true, pos: 0 });
  });
  it('requires confirmation before moving, then arrives', () => {
    home();
    expect(send({ t: 'move', pos: 742.5 }).ok).toBe(true);
    sim.tick(500);
    expect(sim.state).toBe('idle');
    expect(lastStatus().confirmRequired).toBe(true);
    sim.pressConfirm();
    expect(events()).toContain('confirmPressed');
    expect(sim.state).toBe('moving');
    runUntil(() => sim.state === 'idle');
    expect(sim.pos).toBeCloseTo(742.5, 3);
    expect(events()).toContain('arrived');
    expect(lastStatus().confirmRequired).toBe(false);
  });
  it('app-side confirm extension works and errors when nothing pending', () => {
    home();
    expect(send({ t: 'confirm' })).toMatchObject({ ok: false, err: 'BAD_REQUEST' });
    send({ t: 'move', pos: 300 });
    expect(send({ t: 'confirm' }).ok).toBe(true);
    runUntil(() => sim.state === 'idle');
    expect(sim.pos).toBeCloseTo(300, 3);
  });
  it('moves without confirmation when requireConfirm=false and respects speed/accel', () => {
    home();
    send({ t: 'setConfig', cfg: { requireConfirm: false } });
    send({ t: 'move', pos: 1000 });
    expect(sim.state).toBe('moving');
    let vmax = 0;
    const t = runUntil(() => {
      vmax = Math.max(vmax, Math.abs(sim.vel));
      return sim.state === 'idle';
    });
    expect(vmax).toBeLessThanOrEqual(250 + 1e-6);
    // trapezoid lower bound: 1000/250 + 250/800
    expect(t).toBeGreaterThan(4000);
    expect(t).toBeLessThan(6000);
    expect(sim.pos).toBeCloseTo(1000, 3);
  });
  it('anti-backlash: final approach always from approachDir', () => {
    home();
    send({ t: 'setConfig', cfg: { requireConfirm: false } });
    send({ t: 'move', pos: 800 });
    runUntil(() => sim.state === 'idle');
    send({ t: 'move', pos: 500 });
    let minPos = Infinity;
    let lastDir = 0;
    runUntil(() => {
      minPos = Math.min(minPos, sim.pos);
      if (sim.vel !== 0) lastDir = Math.sign(sim.vel);
      return sim.state === 'idle';
    });
    expect(minPos).toBeCloseTo(498, 1); // overshoot approachDist=2
    expect(lastDir).toBe(1);
    expect(sim.pos).toBeCloseTo(500, 3);
  });
  it('rejects out-of-range and bad requests', () => {
    home();
    expect(send({ t: 'move', pos: 2500 })).toMatchObject({ ok: false, err: 'OUT_OF_RANGE' });
    expect(send({ t: 'move', pos: -1 })).toMatchObject({ ok: false, err: 'OUT_OF_RANGE' });
    expect(send({ t: 'move' })).toMatchObject({ ok: false, err: 'BAD_REQUEST' });
    expect(send({ t: 'nope' })).toMatchObject({ ok: false, err: 'BAD_REQUEST' });
    // unknown keys are ignored (forward compatibility), wrong types are refused
    expect(send({ t: 'setConfig', cfg: { foo: 1 } })).toMatchObject({ ok: true });
    expect(send({ t: 'setConfig', cfg: { maxSpeed: 'x' } })).toMatchObject({ ok: false, err: 'BAD_REQUEST' });
  });
  it('BUSY while moving', () => {
    home();
    send({ t: 'setConfig', cfg: { requireConfirm: false } });
    send({ t: 'move', pos: 1500 });
    sim.tick(100);
    expect(send({ t: 'move', pos: 100 })).toMatchObject({ ok: false, err: 'BUSY' });
    expect(send({ t: 'home' })).toMatchObject({ ok: false, err: 'BUSY' });
  });
  it('stop decelerates and cancels a pending confirm', () => {
    home();
    send({ t: 'move', pos: 1500 });
    send({ t: 'stop' });
    expect(lastStatus().confirmRequired).toBe(false);
    send({ t: 'setConfig', cfg: { requireConfirm: false } });
    send({ t: 'move', pos: 1500 });
    sim.tick(1000);
    const p = sim.pos;
    send({ t: 'stop' });
    runUntil(() => sim.state === 'idle');
    expect(sim.pos).toBeGreaterThan(p);
    expect(sim.pos).toBeLessThan(1500);
    expect(events()).not.toContain('arrived');
  });
  it('jogStart/jogStop and watchdog', () => {
    home();
    send({ t: 'jogStart', dir: 1, speed: 50 });
    expect(sim.state).toBe('jogging');
    for (let i = 0; i < 10; i++) {
      sim.tick(100);
      send({ t: 'ping' });
    }
    expect(sim.pos).toBeGreaterThan(40);
    send({ t: 'jogStop', dir: 1 });
    runUntil(() => sim.state === 'idle');
    const p = sim.pos;
    // watchdog: no keep-alive -> stops by itself
    send({ t: 'jogStart', dir: 1, speed: 50 });
    runUntil(() => sim.state === 'idle', 2000);
    expect(sim.pos - p).toBeLessThan(40);
    expect(sim.log.join()).toMatch(/watchdog/i);
  });
  it('relative jog clamps to soft limits (no motion possible => OUT_OF_RANGE)', () => {
    home();
    expect(send({ t: 'jog', dist: -50 })).toMatchObject({ ok: false, err: 'OUT_OF_RANGE' });
    expect(send({ t: 'jog', dist: 10.5 }).ok).toBe(true);
    expect(sim.state).toBe('jogging');
    runUntil(() => sim.state === 'idle');
    expect(sim.pos).toBeCloseTo(10.5, 3);
    expect(send({ t: 'jog', dist: -50 }).ok).toBe(true);
    runUntil(() => sim.state === 'idle');
    expect(sim.pos).toBeCloseTo(0, 3);
    // soft limits are not a hardware limit: no 'limit' event
    expect(events()).not.toContain('limit');
    expect(send({ t: 'jog', dist: 0 })).toMatchObject({ ok: false, err: 'BAD_REQUEST' });
  });
  it('E-STOP: blocks commands, needs release + reset, loses homing if moving', () => {
    home();
    send({ t: 'setConfig', cfg: { requireConfirm: false } });
    send({ t: 'move', pos: 1000 });
    sim.tick(300);
    sim.setEstop(true);
    expect(sim.state).toBe('estop');
    expect(events()).toContain('estop');
    expect(send({ t: 'move', pos: 10 })).toMatchObject({ ok: false, err: 'ESTOP' });
    expect(send({ t: 'estopReset' })).toMatchObject({ ok: false, err: 'ESTOP' });
    sim.setEstop(false);
    expect(send({ t: 'estopReset' }).ok).toBe(true);
    expect(sim.state).toBe('needsHoming');
  });
  it('software E-STOP while idle keeps the reference', () => {
    home();
    expect(send({ t: 'estop' }).ok).toBe(true);
    expect(sim.state).toBe('estop');
    expect(out.filter((m): m is EventMsg => m.t === 'event' && m.ev === 'estop').pop()?.data).toEqual({ src: 'sw' });
    expect(lastStatus().msg).toBeTruthy();
    expect(sim.homed).toBe(true);
    send({ t: 'estopReset' });
    expect(sim.state).toBe('idle');
    expect(sim.homed).toBe(true);
  });
  it('hardware E-STOP always drops the reference, even when idle', () => {
    home();
    sim.setEstop(true);
    expect(sim.homed).toBe(false);
    expect(out.filter((m): m is EventMsg => m.t === 'event' && m.ev === 'estop').pop()?.data).toEqual({ src: 'hw' });
    sim.setEstop(false);
    send({ t: 'estopReset' });
    expect(sim.state).toBe('needsHoming');
    // hardware button pressed while a software E-STOP is latched: reference dropped too
    home();
    send({ t: 'estop' });
    expect(sim.homed).toBe(true);
    sim.setEstop(true);
    expect(sim.homed).toBe(false);
    sim.setEstop(false);
    send({ t: 'estopReset' });
    expect(sim.state).toBe('needsHoming');
  });
  it('has no saw interlock (v1.1): no status field, legacy key ignored, installSide stored', () => {
    home();
    expect('interlock' in lastStatus()).toBe(false);
    expect(send({ t: 'setConfig', cfg: { interlockEnabled: true, installSide: 'right' } }).ok).toBe(true);
    expect(sim.cfg.installSide).toBe('right');
    expect('interlockEnabled' in sim.cfg).toBe(false);
    expect(send({ t: 'setConfig', cfg: { installSide: 'up' } })).toMatchObject({ ok: false, err: 'BAD_REQUEST' });
    expect(send({ t: 'move', pos: 300 }).ok).toBe(true);
  });
  it('setZero re-references and persists into homeOffset', () => {
    home();
    send({ t: 'setConfig', cfg: { requireConfirm: false } });
    send({ t: 'move', pos: 500 });
    runUntil(() => sim.state === 'idle');
    const real = sim.real;
    expect(send({ t: 'setZero', pos: real }).ok).toBe(true);
    expect(sim.pos).toBeCloseTo(real);
    expect(sim.cfg.homeOffset).toBeCloseTo(real - 500, 2);
    // re-home keeps the corrected reference
    send({ t: 'move', pos: 200 });
    runUntil(() => sim.state === 'idle');
    home();
    send({ t: 'move', pos: 500 });
    runUntil(() => sim.state === 'idle');
    expect(Math.abs(sim.real - 500)).toBeLessThan(0.05);
  });
  it('calibrate corrects steps/mm so long moves become accurate', () => {
    home();
    send({ t: 'setConfig', cfg: { requireConfirm: false } });
    send({ t: 'move', pos: 1500 });
    runUntil(() => sim.state === 'idle');
    // the "caliper" measures the true distance travelled from home
    const travelledTrue = sim.real - 0.4; // sensor error is a constant offset
    const before = sim.cfg.stepsPerMm;
    expect(send({ t: 'calibrate', commanded: 1500, measured: travelledTrue }).ok).toBe(true);
    expect(sim.cfg.stepsPerMm).not.toBe(before);
    send({ t: 'move', pos: 1000 });
    runUntil(() => sim.state === 'idle');
    expect(Math.abs(sim.real - 0.4 - 1000)).toBeLessThan(0.02);
    expect(send({ t: 'calibrate', commanded: 100, measured: 0 })).toMatchObject({ ok: false });
  });
  it('license activation', () => {
    expect(send({ t: 'license', key: 'bad' })).toMatchObject({ ok: false });
    expect(send({ t: 'license', key: 'DEMO-PRO' }).ok).toBe(true);
    expect(sim.pro).toBe(true);
  });
  it('getConfig returns cfg in ack', () => {
    const a = send({ t: 'getConfig' });
    expect(a.cfg?.stepsPerMm).toBe(80);
  });
  it('encoder fields when enabled (Pro only)', () => {
    home();
    expect(send({ t: 'setConfig', cfg: { useEncoder: true } })).toMatchObject({ ok: false, err: 'NOT_PRO' });
    sim.pro = true;
    expect(send({ t: 'setConfig', cfg: { useEncoder: true } }).ok).toBe(true);
    const s = lastStatus();
    expect(s.encPos).toBeDefined();
    expect(typeof s.err).toBe('number');
  });
  it('fault while idle keeps the reference; fault in motion requires rehoming', () => {
    home();
    sim.injectFault('stall');
    expect(sim.state).toBe('fault');
    expect(lastStatus().msg).toMatch(/FAULT/);
    expect(send({ t: 'move', pos: 10 })).toMatchObject({ ok: false, err: 'FAULT' });
    send({ t: 'estopReset' });
    expect(sim.state).toBe('idle');
    send({ t: 'setConfig', cfg: { requireConfirm: false } });
    send({ t: 'move', pos: 800 });
    sim.tick(200);
    sim.injectFault('stall');
    send({ t: 'estopReset' });
    expect(sim.state).toBe('needsHoming');
  });
  it('emits periodic status 5–10 Hz', () => {
    const n0 = out.filter((m) => m.t === 'status').length;
    sim.tick(1000);
    const n = out.filter((m) => m.t === 'status').length - n0;
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(11);
  });
});

describe('simulator with hardware defaults', () => {
  it('uses cfg travel range 130..2130 and final approach towards the blade (approachDir -1)', () => {
    const s = new DeviceSimulator({ cfg: { requireConfirm: false } });
    const o: DeviceMsg[] = [];
    s.onMessage((m) => o.push(m));
    s.tick(400);
    s.receive({ t: 'home', id: 1 });
    for (let i = 0; i < 2000 && s.state !== 'idle'; i++) s.tick(10);
    expect(s.pos).toBe(130);
    s.receive({ t: 'move', id: 2, pos: 100 });
    expect(o.find((m) => m.t === 'ack' && m.id === 2)).toMatchObject({ ok: false, err: 'OUT_OF_RANGE' });
    s.receive({ t: 'move', id: 3, pos: 900 });
    let maxPos = 0;
    let lastDir = 0;
    for (let i = 0; i < 3000 && (s.state !== 'idle' || i === 0); i++) {
      s.tick(10);
      maxPos = Math.max(maxPos, s.pos);
      if (s.vel !== 0) lastDir = Math.sign(s.vel);
    }
    expect(maxPos).toBeCloseTo(902, 1); // overshoot then approach from above
    expect(lastDir).toBe(-1);
    expect(s.pos).toBeCloseTo(900, 3);
    const st = o.filter((m): m is StatusMsg => m.t === 'status').pop()!;
    expect(st.vin).toBeGreaterThan(20);
    expect(typeof st.temp).toBe('number');
  });
  it('pairing token: wrong/missing token -> AUTH on every command', () => {
    const s = new DeviceSimulator({ token: 'K7Q2', bootMs: 0 });
    const o: DeviceMsg[] = [];
    s.onMessage((m) => o.push(m));
    s.tick(10);
    s.receive({ t: 'hello', id: 1, app: 'x', ver: '1' });
    expect(o.find((m) => m.t === 'ack' && m.id === 1)).toMatchObject({ ok: false, err: 'AUTH' });
    s.receive({ t: 'home', id: 2 });
    expect(o.find((m) => m.t === 'ack' && m.id === 2)).toMatchObject({ ok: false, err: 'AUTH' });
    s.receive({ t: 'hello', id: 3, app: 'x', ver: '1', token: 'K7Q2' });
    expect(o.find((m) => m.t === 'ack' && m.id === 3)).toMatchObject({ ok: true });
    s.receive({ t: 'home', id: 4 });
    expect(o.find((m) => m.t === 'ack' && m.id === 4)).toMatchObject({ ok: true });
  });
});
