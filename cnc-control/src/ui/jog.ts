/** Jog helpers shared by the on-screen pad, keyboard and gamepad. */
import type { Axis } from "../core/types";
import { canManual, useStore } from "./store";

/** Distance used for "continuous" jogs; cancelled on release. */
export const CONTINUOUS_DISTANCE = 1000;
export const JOG_STEPS = [0.01, 0.1, 1, 10, 100] as const;

export type JogDir = Partial<Record<Axis, -1 | 1>>;

function buildAxes(dir: JogDir, dist: number): Partial<Record<Axis, number>> {
  const axes: Partial<Record<Axis, number>> = {};
  for (const [a, d] of Object.entries(dir) as Array<[Axis, number]>) {
    if (d) axes[a] = d * dist;
  }
  return axes;
}

let continuousActive = false;

/** Jog one increment (step mode) or start continuous motion (step = 0). */
export function jogPress(dir: JogDir, opts: { multiplier?: number } = {}): void {
  const s = useStore.getState();
  if (!canManual(s)) return;
  const { jogStep, jogFeed } = s.prefs;
  const continuous = jogStep <= 0;
  const dist = continuous ? CONTINUOUS_DISTANCE : jogStep * (opts.multiplier ?? 1);
  if (continuous) {
    if (continuousActive) return;
    continuousActive = true;
  }
  void s.act((c) => c.jog({ axes: buildAxes(dir, dist), feed: jogFeed }), { quiet: true });
}

/** Release of a jog key/button: cancels continuous motion. */
export function jogRelease(): void {
  if (!continuousActive) return;
  continuousActive = false;
  void useStore.getState().act((c) => c.jogCancel(), { quiet: true });
}

export function isContinuousActive(): boolean {
  return continuousActive;
}
