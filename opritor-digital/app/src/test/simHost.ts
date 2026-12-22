/**
 * TS twin of firmware/test_native/protocol_host: runs a conformance script (one JSON
 * object per line, same directives) through the TypeScript DeviceSimulator and returns
 * every message the "board" sends, one parsed JSON object per entry.
 */
import { DeviceSimulator } from '../device/simulator';
import type { DeviceConfig } from '../device/protocol';

export type Line = Record<string, unknown> | string;
export type Out = Record<string, unknown>;

interface Boot {
  token?: string;
  pro?: boolean;
  cfg?: Partial<DeviceConfig>;
  startReal?: number;
}

export function runSimScript(script: Line[]): Out[] {
  const out: Out[] = [];
  let sim: DeviceSimulator | null = null;
  let confirmPrev = false;
  let trace = { min: Infinity, max: -Infinity };
  const boot = (b: Boot = {}) => {
    sim = new DeviceSimulator({
      token: b.token ? b.token : undefined,
      pro: b.pro ?? false,
      cfg: b.cfg,
      startReal: b.startReal,
      sensorError: 0,
      scaleError: 0,
      bootMs: 0,
      diagnostics: false,
    });
    sim.onMessage((m) => out.push(JSON.parse(JSON.stringify(m)) as Out));
  };
  const tick = () => {
    sim!.tick(1);
    trace.min = Math.min(trace.min, sim!.pos);
    trace.max = Math.max(trace.max, sim!.pos);
  };
  for (const line of script) {
    const o = typeof line === 'string' ? safeParse(line) : line;
    if (o && '_boot' in o) {
      if (!sim) boot(o._boot as Boot);
      continue;
    }
    if (!sim) boot();
    const s = sim!;
    if (!o) {
      s.receive(line as string);
      continue;
    }
    if (typeof o._advance === 'number') {
      for (let i = 0; i < o._advance; i++) tick();
    } else if (o._wait) {
      const w = o._wait as { state?: string; timeout?: number };
      const st = w.state ?? 'idle';
      const timeout = w.timeout ?? 60000;
      const settled = () => s.state === st && !s.motorRunning;
      for (let i = 0; i < timeout && !settled(); i++) tick();
      out.push({ t: '_wait', ok: settled(), state: s.state });
    } else if (o._input) {
      const inp = o._input as Record<string, boolean>;
      if (typeof inp.estop === 'boolean') s.setEstop(inp.estop);
      if (typeof inp.interlock === 'boolean') s.setInterlock(inp.interlock);
      if (typeof inp.driverFault === 'boolean') s.driverFault = inp.driverFault;
      if (typeof inp.confirm === 'boolean') {
        if (inp.confirm && !confirmPrev) s.pressConfirm();
        confirmPrev = inp.confirm;
      }
    } else if (o._disconnect) {
      s.clientDisconnected();
    } else if (o._trace) {
      trace = { min: s.pos, max: s.pos };
    } else if (o._snapshot) {
      out.push({ t: '_snapshot', state: s.state, homed: s.homed, pos: s.pos, target: s.target, confirmRequired: s.confirmRequired, stepsPerMm: s.cfg.stepsPerMm, homeOffset: s.cfg.homeOffset, min: trace.min, max: trace.max });
    } else {
      s.receive(typeof line === 'string' ? line : JSON.stringify(line));
    }
  }
  return out;
}

function safeParse(s: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(s);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
