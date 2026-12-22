// @vitest-environment node
/**
 * Cross-implementation conformance: the same scripted scenarios run through
 *  (a) the REAL firmware core (C++ PositionController + Protocol + Config + License),
 *      compiled natively as firmware/test_native/build/protocol_host, and
 *  (b) the app's TypeScript DeviceSimulator (src/test/simHost.ts),
 * and the protocol-relevant results must match: ack ok/err for every command, state
 * transitions, event sequence + payloads, positions (±0.01 mm), info/cfg keys and values,
 * AUTH behaviour, safetyLog replies.
 *
 * The host binary is built with `make` in beforeAll; without g++/make the suite is skipped.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { runSimScript, type Line, type Out } from '../test/simHost';

const here = dirname(fileURLToPath(import.meta.url));
const NATIVE = resolve(here, '../../../firmware/test_native');
const HOST = resolve(NATIVE, 'build/protocol_host');

const hasTool = (cmd: string) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
const toolchain = existsSync(NATIVE) && hasTool('g++') && hasTool('make');
if (!toolchain) console.warn('[conformance] SKIPPED: g++/make or firmware/test_native not available — the C++ firmware core cannot be compared with the TS simulator.');

function runHost(script: Line[]): Out[] {
  const input = script.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n';
  const r = spawnSync(HOST, [], { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`protocol_host failed (${r.status}): ${r.stderr}`);
  return r.stdout
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Out);
}

// ------------------------------------------------------------------ normalisation
const POS_TOL = 0.01;
const CFG_TOL = 1e-3;

interface Summary {
  acks: { id: unknown; ok: unknown; err?: unknown; cfg?: unknown }[];
  states: string[];
  events: { ev: unknown; data?: unknown }[];
  snapshots: Out[];
  waits: Out[];
  infos: Out[];
  safetyLogs: { isArray: boolean; nonEmpty: boolean }[];
  statusKeys: string[];
  faultMsg: boolean[];
}

const OPTIONAL_STATUS = new Set(['vin', 'temp', 'encPos', 'err', 'msg']);

function summarize(msgs: Out[], script: Line[]): Summary {
  const snapFlags = script.filter((l) => typeof l === 'object' && '_snapshot' in l).map((l) => (l as Out)._snapshot);
  const s: Summary = { acks: [], states: [], events: [], snapshots: [], waits: [], infos: [], safetyLogs: [], statusKeys: [], faultMsg: [] };
  const keys = new Set<string>();
  let snapIdx = 0;
  for (const m of msgs) {
    switch (m.t) {
      case 'ack':
        s.acks.push({ id: m.id, ok: m.ok, ...(m.ok ? {} : { err: m.err }), ...(m.cfg ? { cfg: m.cfg } : {}) });
        break;
      case 'status': {
        if (s.states[s.states.length - 1] !== m.state) s.states.push(m.state as string);
        for (const k of Object.keys(m)) if (!OPTIONAL_STATUS.has(k)) keys.add(k);
        if (m.state === 'estop' || m.state === 'fault') {
          const has = typeof m.msg === 'string' && m.msg.length > 0;
          if (s.faultMsg[s.faultMsg.length - 1] !== has) s.faultMsg.push(has);
        }
        break;
      }
      case 'event':
        s.events.push({ ev: m.ev, data: m.data });
        break;
      case 'info':
        s.infos.push({ fw: typeof m.fw, hw: typeof m.hw, chipId: typeof m.chipId, pro: m.pro, proto: m.proto, cfg: m.cfg });
        break;
      case 'safetyLog':
        s.safetyLogs.push({ isArray: Array.isArray(m.entries), nonEmpty: Array.isArray(m.entries) && m.entries.length > 0 });
        break;
      case '_wait':
        s.waits.push({ ok: m.ok, state: m.state });
        break;
      case '_snapshot': {
        const flag = snapFlags[snapIdx++];
        const snap: Out = { state: m.state, homed: m.homed, target: m.target, confirmRequired: m.confirmRequired, stepsPerMm: m.stepsPerMm, homeOffset: m.homeOffset };
        if (flag !== 'nopos') snap.pos = m.pos;
        if (flag === 'trace') {
          snap.min = m.min;
          snap.max = m.max;
        }
        s.snapshots.push(snap);
        break;
      }
      case 'log':
        break; // human-readable text: not part of the contract
      default:
        s.acks.push({ id: 'UNKNOWN MESSAGE', ok: m.t });
    }
  }
  s.statusKeys = [...keys].sort();
  return s;
}

const LOOSE_EVENTS = new Set(['limit', 'stall', 'followingError']);
let currentEvents: { ev: unknown }[] = [];
const evAt = (path: string) => String(currentEvents[Number(/^\.events\[(\d+)\]/.exec(path)?.[1] ?? -1)]?.ev);

/** Structural comparison with numeric tolerance; returns human-readable differences. */
function diff(a: unknown, b: unknown, path: string, out: string[], tol: number) {
  if (typeof a === 'number' && typeof b === 'number') {
    // trace min/max: the firmware reports the logical position, which steps by the
    // backlash compensation (0.05 mm) when a segment reverses; limit/stall positions
    // depend on where inside a 1 ms cycle the switch trips.
    const t = /cfg|stepsPerMm|homeOffset/.test(path)
      ? Math.max(CFG_TOL, Math.abs(a) * 1e-5)
      : /\.(min|max)$/.test(path)
        ? 0.06
        : /^\.events/.test(path) && /\.data\.pos$/.test(path) && LOOSE_EVENTS.has(evAt(path))
          ? 0.5
          : tol;
    if (Math.abs(a - b) > t) out.push(`${path}: firmware=${a} sim=${b}`);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}: length firmware=${a.length} sim=${b.length}\n   firmware=${JSON.stringify(a)}\n   sim     =${JSON.stringify(b)}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${path}[${i}]`, out, tol);
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a as object).sort();
    const kb = Object.keys(b as object).sort();
    if (ka.join() !== kb.join()) out.push(`${path}: keys firmware=[${ka}] sim=[${kb}]`);
    for (const k of ka) if (k in (b as object)) diff((a as Out)[k], (b as Out)[k], `${path}.${k}`, out, tol);
    return;
  }
  if (a !== b) out.push(`${path}: firmware=${JSON.stringify(a)} sim=${JSON.stringify(b)}`);
}

function compare(script: Line[]) {
  const fw = summarize(runHost(script), script);
  const ts = summarize(runSimScript(script), script);
  const d: string[] = [];
  currentEvents = fw.events;
  diff(fw, ts, '', d, POS_TOL);
  if (process.env.CONFORMANCE_DUMP) {
    writeFileSync(`${process.env.CONFORMANCE_DUMP}/fw.jsonl`, runHost(script).map((m) => JSON.stringify(m)).join('\n'));
    writeFileSync(`${process.env.CONFORMANCE_DUMP}/ts.jsonl`, runSimScript(script).map((m) => JSON.stringify(m)).join('\n'));
  }
  return { fw, ts, d };
}

// ------------------------------------------------------------------ scenarios
let id = 0;
const c = (t: string, f: Record<string, unknown> = {}) => ({ t, id: ++id, ...f });
const hello = (token?: string) => c('hello', { app: 'conformance', ver: '1', ...(token !== undefined ? { token } : {}) });
const wait = (state = 'idle', timeout = 60000) => ({ _wait: { state, timeout } });
const adv = (ms: number) => ({ _advance: ms });
const snap = (flag: true | 'nopos' | 'trace' = true) => ({ _snapshot: flag });
const input = (i: Record<string, boolean>) => ({ _input: i });
const homed = (): Line[] => [c('home'), wait('idle')];
const noConfirm = () => c('setConfig', { cfg: { requireConfirm: false } });

const SCENARIOS: Record<string, () => Line[]> = {
  'hello without / with wrong / with right token (AUTH, no broadcasts before auth)': () => [
    { _boot: { token: 'atelier42' } },
    hello(),
    c('ping'),
    { t: 'ping' }, // no id => no ack
    c('home'),
    c('getConfig'),
    hello('gresit'),
    adv(300),
    c('move', { pos: 500 }),
    hello('atelier42'),
    adv(300),
    c('getConfig'),
    c('home'),
    wait(),
    snap(),
    hello('gresit'), // a wrong hello de-authenticates the session
    c('move', { pos: 300 }),
    adv(300),
  ],
  'commands before homing (NOT_HOMED) and unhomed jog': () => [
    hello(),
    adv(200),
    c('move', { pos: 500 }),
    c('setZero', { pos: 200 }),
    c('calibrate', { commanded: 1000, measured: 1001 }),
    c('confirm'),
    snap(),
    c('jog', { dist: 10 }),
    c('jog', { dist: 5 }), // BUSY: jog in progress
    wait('needsHoming'),
    snap(),
    c('jog', { dist: -4.5, speed: 300 }), // capped at 20 mm/s, no soft limits
    wait('needsHoming'),
    snap(),
    c('jogStart', { dir: 1 }),
    adv(300),
    c('jogStop'),
    wait('needsHoming'),
    snap('nopos'),
  ],
  'home, move inside/outside range, anti-backlash approach in both directions': () => [
    hello(),
    noConfirm(),
    ...homed(),
    snap(),
    { _trace: true },
    c('move', { pos: 900 }), // away from the blade (against approachDir -1): overshoot 902 then back
    wait(),
    snap('trace'),
    { _trace: true },
    c('move', { pos: 500 }), // towards the blade: direct
    wait(),
    snap('trace'),
    { _trace: true },
    c('move', { pos: 2129 }), // overshoot point clamped to maxPos 2130
    wait(),
    snap('trace'),
    { _trace: true },
    c('move', { pos: 2130 }),
    wait(),
    snap('trace'),
    c('move', { pos: 2130.5 }),
    c('move', { pos: 129.5 }),
    c('move', {}),
    c('move', { pos: 'x' }),
    c('move', { pos: 130 }),
    wait(),
    snap(),
    c('move', { pos: 130 }), // same position: arrives again
    wait(),
    snap(),
  ],
  'requireConfirm: confirm command, physical button, stop cancels, disconnect cancels': () => [
    hello(),
    ...homed(),
    c('setConfig', { cfg: { requireConfirm: true } }),
    c('confirm'),
    c('move', { pos: 700 }),
    adv(300),
    snap(),
    c('confirm'),
    wait(),
    snap(),
    c('move', { pos: 400 }),
    c('stop'),
    snap(),
    c('confirm'),
    c('move', { pos: 400 }),
    input({ confirm: true }),
    adv(20),
    input({ confirm: false }),
    wait(),
    snap(),
    input({ confirm: true }), // nothing pending: event confirmPressed {pending:false}
    adv(20),
    input({ confirm: false }),
    adv(20),
    c('move', { pos: 650 }),
    c('move', { pos: 660 }), // replaces the pending move
    snap(),
    c('jog', { dist: 1 }), // jog cancels the pending move
    wait(),
    snap(),
    c('move', { pos: 800 }),
    { _disconnect: true },
    hello(),
    adv(200),
    snap(),
  ],
  'jog, jogStart/jogStop, watchdog, limits': () => [
    hello(),
    ...homed(),
    { _trace: true },
    c('jog', { dist: 10 }),
    wait(),
    snap('trace'),
    c('jog', { dist: -5 }),
    wait(),
    snap(),
    c('jog', { dist: -50 }), // clamped at minPos
    wait(),
    snap(),
    c('jog', { dist: -1 }), // already at minPos
    c('jogStart', { dir: -1 }),
    c('jog', { dist: 0 }),
    c('jogStart', { dir: 0 }),
    c('jogStart', { dir: 1 }),
    adv(200),
    c('ping'),
    adv(200),
    c('ping'),
    adv(200),
    c('jogStart', { dir: 1 }), // re-issued while jogging continuously: accepted
    adv(100),
    c('move', { pos: 500 }), // BUSY while jogging
    c('jogStop'),
    wait(),
    snap('nopos'),
    c('jogStart', { dir: 1, speed: 30 }),
    adv(1500), // no keep-alive: watchdog stops after 500 ms
    wait(),
    snap('nopos'),
    c('jogStart', { dir: 1 }),
    adv(100),
    { _disconnect: true }, // connection lost while jogging => stop
    hello(),
    wait(),
    snap('nopos'),
    c('jog', { dist: 5 }),
    c('jog', { dist: 5 }), // BUSY
    c('jogStart', { dir: 1 }), // BUSY: discrete jog running
    adv(30),
    c('jogStop'), // stops the discrete jog too
    wait(),
    snap('nopos'),
  ],
  'E-STOP software/hardware, idle and in motion, estopReset': () => [
    hello(),
    noConfirm(),
    ...homed(),
    c('estop'),
    snap(),
    c('move', { pos: 500 }),
    c('home'),
    c('jog', { dist: 1 }),
    c('setZero', { pos: 300 }),
    c('estop'), // already latched
    c('estopReset'),
    snap(), // software E-STOP while idle keeps the reference
    input({ estop: true }),
    adv(20),
    snap(), // hardware E-STOP: reference ALWAYS dropped
    c('estopReset'), // refused while pressed
    input({ estop: false }),
    adv(20),
    c('estopReset'),
    snap(),
    c('estopReset'), // not in estop: ok, nothing happens
    ...homed(),
    c('move', { pos: 1500 }),
    adv(500),
    c('estop'), // software E-STOP in motion: reference lost
    snap('nopos'),
    c('estopReset'),
    snap('nopos'),
    ...homed(),
    c('estop'),
    input({ estop: true }), // hardware button on top of a software E-STOP
    adv(20),
    snap(),
    input({ estop: false }),
    adv(20),
    c('estopReset'),
    ...homed(),
    c('move', { pos: 1000 }),
    adv(400),
    input({ estop: true }),
    adv(20),
    snap('nopos'),
    input({ estop: false }),
    adv(20),
    c('estopReset'),
    snap('nopos'),
    c('getLog'),
  ],
  'setZero and calibrate (formula with homeOffset), ack + info': () => [
    hello(),
    noConfirm(),
    c('setZero', { pos: 1000 }), // NOT_HOMED
    ...homed(),
    c('move', { pos: 1000 }),
    wait(),
    c('setZero', { pos: 1000.5 }),
    snap(),
    c('setZero', { pos: 9000 }),
    c('setZero', {}),
    c('calibrate', { commanded: 1000.5, measured: 999 }),
    snap(),
    c('calibrate', { commanded: 1000, measured: 1500 }), // ratio out of 0.8..1.25
    c('calibrate', { commanded: 135, measured: 1000 }), // < 10 mm from the reference
    c('calibrate', { commanded: 1000 }),
    c('calibrate', { commanded: -5, measured: 1000 }),
    c('move', { pos: 1800 }),
    adv(200),
    c('calibrate', { commanded: 1000, measured: 999 }), // BUSY
    c('setZero', { pos: 1000 }), // BUSY
    wait(),
    snap(),
    ...homed(),
    snap(), // re-homing keeps the corrected homeOffset
  ],
  'setConfig: clamping, validation, masked secrets, microsteps, NOT_PRO, token change': () => [
    { _boot: { token: 'eticheta1' } },
    hello('eticheta1'),
    ...homed(),
    c('getConfig'),
    c('setConfig', { cfg: { maxSpeed: 999, accel: 1, homingSpeed: 500, backlash: 5, approachDist: 50, motorCurrent: 5000, stallThreshold: 300 } }),
    c('setConfig', { cfg: { minPos: 500, maxPos: 400 } }),
    c('setConfig', { cfg: { minPos: 130, maxPos: 2130, maxSpeed: 250, accel: 800, homingSpeed: 40, backlash: 0.05, approachDist: 2, motorCurrent: 900 } }),
    c('setConfig', { cfg: { foo: 1 } }),
    c('setConfig', { cfg: { maxSpeed: 'x' } }),
    c('setConfig', { cfg: { homingDir: 0 } }),
    c('setConfig', { cfg: { units: 'cm' } }),
    c('setConfig', { cfg: { apPass: 'scurt' } }),
    c('setConfig', { cfg: { useEncoder: true } }),
    c('setConfig', {}),
    c('setConfig', { cfg: 5 }),
    c('setConfig', { cfg: { encoderMmPerCount: 0.001953125, maxFollowingError: 0.25, tempComp: true, tempCal: 22.5, stallGuard: true, staSsid: 'Atelier', staPass: 'parolawifi', units: 'in' } }),
    c('setConfig', { cfg: { staPass: '********', units: 'mm' } }), // the mask leaves the secret unchanged
    c('setConfig', { cfg: { approachDir: 5, homingDir: -3 } }),
    c('setConfig', { cfg: { microsteps: 30 } }), // nearest power of two (32), stepsPerMm scaled x2, re-homing required
    snap(),
    c('move', { pos: 500 }),
    ...homed(),
    c('setConfig', { cfg: { microsteps: 16, stepsPerMm: 80 } }),
    ...homed(),
    c('setConfig', { cfg: { invertDir: true } }),
    snap(),
    c('setConfig', { cfg: { invertDir: false } }),
    ...homed(),
    noConfirm(),
    c('move', { pos: 1500 }),
    adv(200),
    c('setConfig', { cfg: { maxSpeed: 100 } }), // BUSY
    wait(),
    c('setConfig', { cfg: { homeOffset: 140 } }), // the step counter is kept: position shifts by +10
    snap(),
    c('setConfig', { cfg: { homeOffset: 130 } }),
    c('setConfig', { cfg: { apPass: 'parolanoua1' } }), // new device password = new pairing token
    c('getConfig'),
    { _disconnect: true },
    hello('eticheta1'),
    hello('parolanoua1'),
    c('setConfig', { cfg: { apPass: '' } }), // back to the label password
    { _disconnect: true },
    hello('eticheta1'),
    c('license', { key: 'AAAA-BBBB-CCCC-DDDD' }),
    c('license', {}),
  ],
  'BUSY during motion and homing, stop': () => [
    hello(),
    noConfirm(),
    c('home'),
    adv(100),
    c('home'),
    c('move', { pos: 500 }),
    c('jog', { dist: 5 }),
    c('setConfig', { cfg: { maxSpeed: 200 } }),
    c('stop'), // stop during homing => needsHoming
    wait('needsHoming'),
    snap('nopos'),
    ...homed(),
    c('move', { pos: 1500 }),
    adv(150),
    c('move', { pos: 200 }),
    c('home'),
    c('jog', { dist: 5 }),
    c('jogStart', { dir: 1 }),
    c('setConfig', { cfg: { maxSpeed: 200 } }),
    c('setZero', { pos: 600 }),
    c('calibrate', { commanded: 1000, measured: 999 }),
    c('confirm'),
    c('move', { pos: 3000 }), // out of range is reported before BUSY
    c('stop'),
    wait(),
    snap('nopos'),
    c('getConfig'),
  ],
  'installSide (v1.1) + legacy interlock key ignored': () => [
    hello(),
    noConfirm(),
    ...homed(),
    c('setConfig', { cfg: { installSide: 'right' } }),
    c('setConfig', { cfg: { installSide: 'middle' } }), // BAD_REQUEST, nothing changes
    c('setConfig', { cfg: { installSide: 2 } }),
    c('setConfig', { cfg: { interlockEnabled: true, maxSpeed: 200 } }), // removed in v1.1: unknown key ignored
    c('move', { pos: 600 }),
    wait(),
    c('setConfig', { cfg: { installSide: 'left', invertDir: true } }), // motor at the far end: re-homing required
    c('move', { pos: 700 }),
    c('getConfig'),
    snap('nopos'),
  ],
  'faults: driver DIAG, far hardware limit': () => [
    hello(),
    noConfirm(),
    ...homed(),
    input({ driverFault: true }),
    adv(20),
    snap(), // fault while idle keeps the reference
    c('move', { pos: 500 }),
    c('estopReset'), // DIAG still active
    input({ driverFault: false }),
    adv(20),
    c('estopReset'),
    snap(),
    c('setConfig', { cfg: { maxPos: 2200 } }), // beyond the physical limit switch (2145)
    c('move', { pos: 2190 }),
    wait('fault'),
    snap('nopos'),
    c('estopReset'),
    snap('nopos'),
    c('getLog'),
  ],
  'malformed requests': () => [hello(), 'garbage{', '[1,2]', { id: 77 }, c('nope'), c('getLog')],
};

describe.skipIf(!toolchain)('conformance: firmware core (C++) vs TS simulator', () => {
  beforeAll(() => {
    const r = spawnSync('make', ['-C', NATIVE, 'protocol_host'], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`make protocol_host failed:\n${r.stdout}\n${r.stderr}`);
  }, 300_000);

  for (const [name, build] of Object.entries(SCENARIOS)) {
    it(name, () => {
      const script = build();
      const { fw, d } = compare(script);
      expect(d, d.join('\n')).toEqual([]);
      // sanity: the scenario actually exercised the board
      expect(fw.acks.length).toBeGreaterThan(0);
    });
  }

  it('the device sends nothing before hello; status/event/log only after authentication', () => {
    const script: Line[] = [{ _boot: { token: 'atelier42' } }, adv(1000), hello('x'), adv(500), c('home')];
    for (const msgs of [runHost(script), runSimScript(script)]) {
      expect(msgs.map((m) => m.t)).toEqual(['ack', 'ack']);
      expect(msgs.every((m) => m.ok === false && m.err === 'AUTH')).toBe(true);
    }
  });

  it('reports the expected protocol facts (both sides)', () => {
    const script: Line[] = [hello(), adv(150), ...SCENARIOS['E-STOP software/hardware, idle and in motion, estopReset']().slice(1)];
    for (const msgs of [runHost(script), runSimScript(script)]) {
      const info = msgs.find((m) => m.t === 'info')!;
      expect(info.proto).toBe(1);
      expect((info.cfg as Out).apPass).toBe('');
      const estops = msgs.filter((m) => m.t === 'event' && m.ev === 'estop').map((m) => (m.data as Out).src);
      expect(estops).toEqual(['sw', 'hw', 'sw', 'sw', 'hw', 'hw']);
      expect(msgs.some((m) => m.t === 'status' && m.state === 'estop' && typeof m.msg === 'string')).toBe(true);
      expect(msgs.find((m) => m.t === 'safetyLog')).toBeTruthy();
    }
  });
});
