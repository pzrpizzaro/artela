import { create } from 'zustand';
import type { CutSettings, Project } from '../domain/types';
import { buildSteps, sortSteps, type CutStep } from '../domain/sequence';
import { estimateCutSeconds } from '../domain/stats';
import { client, useDevice } from './device';
import { useData } from './data';
import { useSettings } from './settings';
import type { AckMsg } from '../device/protocol';

export type ExecPhase = 'ready' | 'sending' | 'awaitConfirm' | 'moving' | 'arrived' | 'error';

export interface HistoryItem {
  ts: number;
  partId: string;
  name: string;
  action: 'done' | 'undo' | 'skip';
  position: number;
}

interface ExecState {
  projectId: string | null;
  order: string[]; // partIds in execution order
  index: number;
  phase: ExecPhase;
  target: number | null;
  arrivedAt: number | null;
  history: HistoryItem[];
  lastAck: AckMsg | null;
  start: (projectId: string) => void;
  setIndex: (i: number) => void;
  move: () => Promise<AckMsg | null>;
  confirmInApp: () => Promise<void>;
  cancel: () => Promise<void>;
  markDone: (delta?: 1 | -1) => Promise<void>;
  skip: () => void;
  reset: () => void;
}

export function cutSettingsFor(p: Project): CutSettings {
  const blades = useData.getState().blades;
  const b = blades.find((x) => x.id === p.bladeId) ?? blades[0];
  return {
    kerf: b?.kerf ?? 3.2,
    calibrationOffset: b?.calibrationOffset ?? 0,
    dimensionMode: p.dimensionMode,
    allowance: p.allowance,
    flipOffset: useSettings.getState().flipOffset,
  };
}

export function projectSteps(p: Project, from = 0): CutStep[] {
  return sortSteps(buildSteps(p.parts, cutSettingsFor(p)), p.sortStrategy, from);
}

/** Current steps (fresh done counts) in the frozen execution order. */
export function orderedSteps(p: Project, order: string[]): CutStep[] {
  const steps = buildSteps(p.parts, cutSettingsFor(p));
  const byId = new Map(steps.map((s) => [s.partId, s]));
  const out = order.map((id) => byId.get(id)).filter((x): x is CutStep => !!x);
  // parts added after start go to the end
  for (const s of steps) if (!order.includes(s.partId)) out.push(s);
  return out;
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.05;

export const useExec = create<ExecState>((set, get) => {
  // A dropped link aborts any in-flight move. After reconnect the operator must
  // press MOVE again — a move is never resumed or re-sent automatically.
  client.on('conn', (c) => {
    if (c !== 'connected' && ['sending', 'awaitConfirm', 'moving'].includes(get().phase)) set({ phase: 'ready', target: null });
  });
  // React to device feedback
  client.on('status', (s) => {
    const st = get();
    if (st.target === null) return;
    if (st.phase === 'sending' || st.phase === 'awaitConfirm' || st.phase === 'moving') {
      if (s.confirmRequired) set({ phase: 'awaitConfirm' });
      else if (s.state === 'moving') set({ phase: 'moving' });
      else if (s.state === 'idle' && st.phase === 'moving' && near(s.pos, st.target)) set({ phase: 'arrived', arrivedAt: Date.now() });
      else if (s.state === 'idle' && st.phase === 'awaitConfirm' && !s.confirmRequired) set({ phase: near(s.pos, st.target) ? 'arrived' : 'ready' });
      else if (s.state === 'estop' || s.state === 'fault') set({ phase: 'error' });
    }
  });
  client.on('event', (e) => {
    const st = get();
    if (e.ev === 'arrived' && st.target !== null) {
      const pos = (e.data as { pos?: number } | undefined)?.pos;
      if (pos === undefined || near(pos, st.target)) set({ phase: 'arrived', arrivedAt: Date.now() });
    }
    // confirmPressed {pending:false} = button pressed with nothing to confirm
    if (e.ev === 'confirmPressed' && e.data?.pending !== false && st.phase === 'awaitConfirm') set({ phase: 'moving' });
    if ((e.ev === 'estop' || e.ev === 'limit' || e.ev === 'stall' || e.ev === 'followingError') && st.phase !== 'ready') set({ phase: 'error' });
  });

  const project = () => useData.getState().projects.find((p) => p.id === get().projectId);
  const steps = () => {
    const p = project();
    return p ? orderedSteps(p, get().order) : [];
  };
  const firstPending = (from: number, list: CutStep[]) => {
    for (let k = 0; k < list.length; k++) {
      const i = (from + k) % list.length;
      if (list[i].done < list[i].quantity) return i;
    }
    return -1;
  };

  return {
    projectId: null,
    order: [],
    index: 0,
    phase: 'ready',
    target: null,
    arrivedAt: null,
    history: [],
    lastAck: null,
    start(projectId) {
      const p = useData.getState().projects.find((x) => x.id === projectId);
      if (!p) return;
      if (get().projectId === projectId && get().order.length) return; // resume
      const pos = useDevice.getState().status?.pos ?? 0;
      const order = projectSteps(p, pos).map((s) => s.partId);
      const list = orderedSteps(p, order);
      const i = firstPending(0, list);
      set({ projectId, order, index: Math.max(0, i), phase: 'ready', target: null, history: [], arrivedAt: null });
      if (p.status === 'draft') void useData.getState().updateProject(p.id, { status: 'inProgress' });
    },
    setIndex(i) {
      const n = steps().length;
      if (n === 0) return;
      set({ index: Math.max(0, Math.min(n - 1, i)), phase: 'ready', target: null });
    },
    async move() {
      const s = steps()[get().index];
      if (!s) return null;
      const cfg = useDevice.getState().cfg;
      if (cfg && (s.position < cfg.minPos - 1e-6 || s.position > cfg.maxPos + 1e-6)) {
        // pre-check the travel range from the device config (never hardcoded)
        const a: AckMsg = { t: 'ack', id: -1, ok: false, err: 'OUT_OF_RANGE', msg: `${cfg.minPos}..${cfg.maxPos}` };
        set({ phase: 'error', lastAck: a, target: null });
        return a;
      }
      set({ phase: 'sending', target: s.position, lastAck: null });
      const pct = useSettings.getState().speedPct;
      const maxSpeed = useDevice.getState().cfg?.maxSpeed;
      const speed = maxSpeed && pct < 100 ? Math.round((maxSpeed * pct) / 100) : undefined;
      const a = await useDevice.getState().cmd(speed ? { t: 'move', pos: s.position, speed } : { t: 'move', pos: s.position });
      if (!a.ok) {
        set({ phase: 'error', lastAck: a });
        return a;
      }
      set({ lastAck: a });
      const st = useDevice.getState().status;
      if (get().phase === 'sending') {
        if (st?.confirmRequired) set({ phase: 'awaitConfirm' });
        else if (st && st.state === 'idle' && near(st.pos, s.position)) set({ phase: 'arrived', arrivedAt: Date.now() });
        else if (useDevice.getState().cfg?.requireConfirm) set({ phase: 'awaitConfirm' });
        else set({ phase: 'moving' });
      }
      return a;
    },
    async confirmInApp() {
      await useDevice.getState().cmd({ t: 'confirm' });
    },
    async cancel() {
      await useDevice.getState().cmd({ t: 'stop' });
      set({ phase: 'ready', target: null });
    },
    async markDone(delta = 1) {
      const p = project();
      const s = steps()[get().index];
      if (!p || !s) return;
      const part = p.parts.find((x) => x.id === s.partId);
      if (!part) return;
      const done = Math.max(0, Math.min(part.quantity, part.done + delta));
      if (done === part.done) return;
      await useData.getState().updatePart(p.id, part.id, { done });
      set({ history: [{ ts: Date.now(), partId: part.id, name: part.name, action: delta > 0 ? ('done' as const) : ('undo' as const), position: s.position }, ...get().history].slice(0, 100) });
      if (delta > 0) {
        const secs = get().arrivedAt ? Math.min(120, (Date.now() - get().arrivedAt!) / 1000) : estimateCutSeconds(part.width);
        void useData.getState().addRecord({ ts: Date.now(), projectId: p.id, partName: part.name, length: s.cut, position: s.position, bladeId: p.bladeId, seconds: Math.max(2, secs) });
        set({ arrivedAt: Date.now() });
      }
      const after = steps();
      const allDone = after.every((x) => x.done >= x.quantity);
      if (allDone) {
        await useData.getState().updateProject(p.id, { status: 'done' });
        return;
      }
      if (delta > 0 && done >= part.quantity && useSettings.getState().autoAdvance) {
        const nxt = firstPending(get().index + 1, after);
        // auto-advance selects the next part but never moves the stop by itself
        if (nxt >= 0) set({ index: nxt, phase: 'ready', target: null });
      }
    },
    skip() {
      const list = steps();
      const st = get();
      const s = list[st.index];
      if (s) set({ history: [{ ts: Date.now(), partId: s.partId, name: s.name, action: 'skip' as const, position: s.position }, ...st.history].slice(0, 100) });
      const nxt = firstPending(st.index + 1, list);
      set({ index: nxt >= 0 ? nxt : Math.min(list.length - 1, st.index + 1), phase: 'ready', target: null });
    },
    reset() {
      set({ projectId: null, order: [], index: 0, phase: 'ready', target: null, history: [] });
    },
  };
});
