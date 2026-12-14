/** Probing routines built on Controller.probe() / jog(). */
import type { Axis, AxisPosition, Controller } from "../core/types";
import { probeGridPoints, type ProbeGridParams } from "../core/wizards";
import { useStore } from "./store";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ProbeAbort extends Error {
  constructor() {
    super("Probing aborted");
  }
}

let abortFlag = false;
export function abortProbing(): void {
  abortFlag = true;
}
function checkAbort(): void {
  if (abortFlag) throw new ProbeAbort();
}

/** Wait until the controller reports Idle (motion finished). */
export async function waitIdle(c: Controller, timeoutMs = 120000): Promise<void> {
  await sleep(150);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    checkAbort();
    const st = c.state.status;
    if (st === "Idle") return;
    if (st === "Alarm") throw new Error("Alarm");
    await sleep(60);
  }
  throw new Error("Timeout waiting for Idle");
}

async function moveRel(c: Controller, axes: Partial<Record<Axis, number>>, feed: number): Promise<void> {
  checkAbort();
  await c.jog({ axes, feed });
  await waitIdle(c);
}

/** Set the work coordinate of `axis` so that the contact point reads `valueAtContact`. */
async function setAtContact(c: Controller, axis: Axis, contact: AxisPosition, valueAtContact: number): Promise<void> {
  await waitIdle(c);
  const now = c.state.mpos[axis] ?? 0;
  const cpos = contact[axis] ?? 0;
  await c.setWorkZero([axis], valueAtContact + (now - cpos));
}

export interface ZProbeParams {
  plate: number;
  feed: number;
  distance: number;
  retract: number;
}

export async function probeZ(c: Controller, p: ZProbeParams): Promise<AxisPosition> {
  abortFlag = false;
  const r = await c.probe({ axis: "z", direction: -1, maxDistance: p.distance, feed: p.feed, plateThickness: p.plate, retract: p.retract });
  if (!r.success) throw new Error("Probe failed: no contact");
  return r.position;
}

export interface EdgeProbeParams {
  /** Which way the probe moves: +1 / -1 along `axis`. */
  axis: "x" | "y";
  direction: -1 | 1;
  toolDiameter: number;
  plate: number;
  feed: number;
  distance: number;
  retract: number;
}

/** Probe a single edge and set that axis so the edge is at 0. */
export async function probeEdge(c: Controller, p: EdgeProbeParams): Promise<AxisPosition> {
  abortFlag = false;
  return probeEdgeInner(c, p);
}

async function probeEdgeInner(c: Controller, p: EdgeProbeParams): Promise<AxisPosition> {
  checkAbort();
  const r = await c.probe({ axis: p.axis, direction: p.direction, maxDistance: p.distance, feed: p.feed, retract: p.retract });
  if (!r.success) throw new Error(`Probe ${p.axis.toUpperCase()} failed: no contact`);
  // Tool centre at contact is (radius + plate) before the edge.
  await setAtContact(c, p.axis, r.position, -p.direction * (p.toolDiameter / 2 + p.plate));
  return r.position;
}

export interface CornerProbeParams {
  /** Corner of the stock: x/y direction the probe moves toward the stock. */
  dirX: -1 | 1;
  dirY: -1 | 1;
  toolDiameter: number;
  plate: number;
  feed: number;
  distance: number;
  retract: number;
  /** Lateral offset to move off the stock before descending. */
  offset: number;
  /** How far to descend below the start height before probing sideways. */
  depth: number;
  travelFeed: number;
  probeZFirst: boolean;
}

/**
 * Corner finding. Start with the tool above the stock, near the chosen
 * corner. Optionally probes Z, then steps off each side, descends and probes
 * X and Y toward the stock.
 */
export async function probeCorner(c: Controller, p: CornerProbeParams): Promise<void> {
  abortFlag = false;
  const lift = p.depth + 2;
  if (p.probeZFirst) {
    await c.probe({ axis: "z", direction: -1, maxDistance: p.distance, feed: p.feed, plateThickness: p.plate, retract: 2 });
    await waitIdle(c);
  }
  // X side
  await moveRel(c, { x: -p.dirX * p.offset }, p.travelFeed);
  await moveRel(c, { z: -lift }, p.travelFeed);
  await probeEdgeInner(c, { axis: "x", direction: p.dirX, toolDiameter: p.toolDiameter, plate: p.plate, feed: p.feed, distance: p.distance, retract: p.retract });
  await waitIdle(c);
  await moveRel(c, { z: lift }, p.travelFeed);
  await moveRel(c, { x: p.dirX * (p.offset + p.retract), y: -p.dirY * p.offset }, p.travelFeed);
  await moveRel(c, { z: -lift }, p.travelFeed);
  await probeEdgeInner(c, { axis: "y", direction: p.dirY, toolDiameter: p.toolDiameter, plate: p.plate, feed: p.feed, distance: p.distance, retract: p.retract });
  await waitIdle(c);
  await moveRel(c, { z: lift }, p.travelFeed);
}

/**
 * Probe every point of the grid. Returns work-Z values in probing order
 * (as expected by heightMapFromProbes).
 */
export async function probeGrid(
  c: Controller,
  p: ProbeGridParams,
  onPoint: (index: number, z: number) => void,
): Promise<number[]> {
  abortFlag = false;
  const pts = probeGridPoints(p);
  const clearance = p.clearance ?? 2;
  const safe = p.safeZ ?? 10;
  const zs: number[] = [];
  await c.sendCommand("G21 G90");
  await c.sendCommand(`G0 Z${safe}`);
  await waitIdle(c);
  for (let i = 0; i < pts.length; i++) {
    checkAbort();
    const pt = pts[i];
    await c.sendCommand(`G0 X${pt.x.toFixed(3)} Y${pt.y.toFixed(3)}`);
    await c.sendCommand(`G0 Z${clearance}`);
    await waitIdle(c);
    checkAbort();
    const r = await c.probe({ axis: "z", direction: -1, maxDistance: clearance + p.probeDepth, feed: p.probeFeed, retract: 0 });
    if (!r.success) throw new Error(`Probe ${i + 1} failed: no contact`);
    const wco = c.state.wco.z ?? 0;
    const z = (r.position.z ?? 0) - wco;
    zs.push(z);
    onPoint(i, z);
    await c.sendCommand(`G0 Z${clearance}`);
  }
  await c.sendCommand(`G0 Z${safe}`);
  await waitIdle(c);
  return zs;
}

export function probeController(): Controller | null {
  const s = useStore.getState();
  return s.connected ? s.controller : null;
}
