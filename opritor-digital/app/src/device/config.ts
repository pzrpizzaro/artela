/**
 * Device configuration rules — a line-by-line port of firmware/lib/core/src/Config.cpp
 * (Config::apply + Config::clampAll + Config::toJson). The simulator uses it so that
 * setConfig behaves exactly like the real board (clamping, BAD_REQUEST on wrong types,
 * unknown keys ignored, masked secrets, microsteps scaling stepsPerMm).
 * The conformance test (conformance.test.ts) checks this against the C++ code.
 */
import type { DeviceConfig } from './protocol';

export const SECRET_MASK = '********';

const MICROSTEPS = [1, 2, 4, 8, 16, 32, 64, 128, 256];

/** Round like a C++ float (the firmware stores every number as float32). */
export const f32 = (v: number) => Math.fround(v);

function clampf(v: number, lo: number, hi: number) {
  if (Number.isNaN(v)) return lo;
  return Math.min(Math.max(v, lo), hi);
}
function nearestMicrosteps(v: number) {
  let best = 16;
  let bestDiff = Infinity;
  for (const a of MICROSTEPS) {
    const d = Math.abs(a - v);
    if (d < bestDiff) {
      bestDiff = d;
      best = a;
    }
  }
  return best;
}

export function clampAll(c: DeviceConfig): DeviceConfig {
  const n = { ...c };
  n.stepsPerMm = f32(clampf(n.stepsPerMm, 1, 2000));
  n.maxSpeed = f32(clampf(n.maxSpeed, 1, 350));
  n.accel = f32(clampf(n.accel, 10, 10000));
  n.homingSpeed = f32(clampf(n.homingSpeed, 1, 100));
  if (n.homingSpeed > n.maxSpeed) n.homingSpeed = n.maxSpeed;
  n.homingDir = n.homingDir < 0 ? -1 : 1;
  n.minPos = f32(clampf(n.minPos, -500, 5000));
  n.maxPos = f32(clampf(n.maxPos, -500, 5000));
  if (n.maxPos < n.minPos + 1) n.maxPos = f32(n.minPos + 1);
  n.homeOffset = f32(clampf(n.homeOffset, -1000, 6000));
  n.backlash = f32(clampf(n.backlash, 0, 2));
  n.approachDir = n.approachDir < 0 ? -1 : 1;
  n.approachDist = f32(clampf(n.approachDist, 0, 20));
  n.motorCurrent = Math.min(Math.max(Math.trunc(n.motorCurrent), 100), 2000);
  n.microsteps = nearestMicrosteps(n.microsteps);
  {
    const m = f32(clampf(Math.abs(n.encoderMmPerCount), 1e-5, 1));
    n.encoderMmPerCount = n.encoderMmPerCount < 0 ? -m : m;
  }
  n.maxFollowingError = f32(clampf(n.maxFollowingError, 0.01, 50));
  n.tempCal = f32(clampf(n.tempCal ?? 20, -20, 60));
  if (n.units !== 'mm' && n.units !== 'in') n.units = 'mm';
  if (n.installSide !== 'left' && n.installSide !== 'right') n.installSide = 'left';
  if ((n.staSsid ?? '').length > 32) n.staSsid = n.staSsid!.slice(0, 32);
  if ((n.staPass ?? '').length > 63) n.staPass = n.staPass!.slice(0, 63);
  if (n.apPass && n.apPass.length < 8) n.apPass = '';
  if ((n.apPass ?? '').length > 63) n.apPass = n.apPass!.slice(0, 63);
  return n;
}

export type ApplyResult = { ok: true; cfg: DeviceConfig } | { ok: false; msg: string };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Apply a partial config. Out-of-range values are clamped; a known key with a wrong
 * type/invalid value => BAD_REQUEST and nothing changes; unknown keys are ignored.
 */
export function applyConfig(cur: DeviceConfig, input: unknown): ApplyResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, msg: 'cfg lipsa' };
  const n: DeviceConfig = { ...cur };
  const w = n as unknown as Record<string, unknown>;
  let stepsGiven = false;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    let ok = true;
    const num = () => {
      if (!isNum(v)) return false;
      w[k] = f32(v);
      return true;
    };
    const bool = () => {
      if (typeof v !== 'boolean') return false;
      w[k] = v;
      return true;
    };
    const str = (secret: boolean) => {
      if (typeof v !== 'string') return false;
      if (secret && v === SECRET_MASK) return true; // unchanged
      w[k] = v;
      return true;
    };
    switch (k) {
      case 'stepsPerMm':
        ok = num();
        stepsGiven = true;
        break;
      case 'maxSpeed':
      case 'accel':
      case 'homingSpeed':
      case 'homeOffset':
      case 'minPos':
      case 'maxPos':
      case 'backlash':
      case 'approachDist':
      case 'maxFollowingError':
      case 'tempCal':
        ok = num();
        break;
      case 'homingDir':
      case 'approachDir':
        ok = isNum(v) && v !== 0;
        if (ok) w[k] = (v as number) < 0 ? -1 : 1;
        break;
      case 'invertDir':
      case 'useEncoder':
      case 'requireConfirm':
      case 'tempComp':
      case 'stallGuard':
        ok = bool();
        break;
      case 'motorCurrent':
        ok = isNum(v);
        if (ok) n.motorCurrent = Math.trunc(clampf(v as number, 0, 60000));
        break;
      case 'microsteps':
        ok = isNum(v) && v >= 1;
        if (ok) n.microsteps = nearestMicrosteps(Math.trunc(clampf(v as number, 1, 256)));
        break;
      case 'encoderMmPerCount':
        ok = isNum(v) && v !== 0;
        if (ok) n.encoderMmPerCount = f32(v as number);
        break;
      case 'units':
        ok = (v === 'mm' || v === 'in') && str(false);
        break;
      case 'installSide':
        ok = (v === 'left' || v === 'right') && str(false);
        break;
      case 'staSsid':
        ok = str(false);
        break;
      case 'staPass':
        ok = str(true);
        break;
      case 'apPass':
        ok = str(true) && (!n.apPass || n.apPass.length >= 8);
        break;
      case 'stallThreshold':
        ok = isNum(v);
        if (ok) n.stallThreshold = Math.trunc(clampf(v as number, 0, 255));
        break;
      default:
        break; // unknown keys: ignored (forward compatibility)
    }
    if (!ok) return { ok: false, msg: `${k}: valoare invalida` };
  }
  // changing microsteps scales steps/mm (unless given explicitly)
  if (!stepsGiven && n.microsteps !== cur.microsteps) n.stepsPerMm = f32((cur.stepsPerMm * n.microsteps) / cur.microsteps);
  return { ok: true, cfg: clampAll(n) };
}

/** Config as the board reports it (info.cfg / getConfig): secrets masked. */
export function publicConfig(c: DeviceConfig): DeviceConfig {
  return { ...c, staPass: c.staPass ? SECRET_MASK : '', apPass: c.apPass ? SECRET_MASK : '' };
}
