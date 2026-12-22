import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useData } from './data';
import { useExec } from './exec';
import { client, useDevice } from './device';
import { useSettings } from './settings';
import { resetDb } from './db';
import { manualSim } from '../test/manualSim';

async function setup(opts: Record<string, unknown> = {}) {
  await resetDb();
  await useData.getState().load();
  await useSettings.getState().load();
  useExec.getState().reset();
  const ms = manualSim({ ...opts, cfg: { requireConfirm: true, ...((opts.cfg as object) ?? {}) } });
  ms.sim.tick(10);
  client.connect(ms.transport);
  await new Promise((r) => setTimeout(r, 5));
  await ms.flush();
  expect(useDevice.getState().conn).toBe('connected');
  await useDevice.getState().cmd({ t: 'home' });
  await ms.until(() => ms.sim.state === 'idle');
  return ms;
}

describe('execution store', () => {
  afterEach(() => client.disconnect());
  beforeEach(() => useSettings.setState({ autoAdvance: true }));

  it('move -> confirm -> arrived -> mark done -> auto-advance without moving', async () => {
    const ms = await setup();
    const p = await useData.getState().createProject({ name: 'T', dimensionMode: 'cut' });
    await useData.getState().addPart(p.id, { name: 'A', length: 700, quantity: 1 });
    await useData.getState().addPart(p.id, { name: 'B', length: 400, quantity: 2 });
    useExec.getState().start(p.id);
    const ex = () => useExec.getState();
    expect(ex().index).toBe(0);
    await ex().move();
    await ms.flush();
    expect(ex().phase).toBe('awaitConfirm');
    ms.sim.pressConfirm();
    await ms.until(() => ms.sim.state === 'idle' && ms.sim.target === null);
    expect(ex().phase).toBe('arrived');
    expect(ms.sim.pos).toBeCloseTo(700, 2);
    await ex().markDone(1);
    const part = () => useData.getState().projects.find((x) => x.id === p.id)!.parts;
    expect(part().find((x) => x.name === 'A')!.done).toBe(1);
    expect(ex().index).toBe(1);
    expect(ex().phase).toBe('ready');
    const movesSent = ms.sent.filter((m) => m.t === 'move').length;
    await ms.run(1000);
    expect(ms.sent.filter((m) => m.t === 'move').length).toBe(movesSent);
    expect(ms.sim.pos).toBeCloseTo(700, 2);
    expect(useData.getState().records).toHaveLength(1);
    // finish the rest
    await ex().move();
    ms.sim.pressConfirm();
    await ms.until(() => ms.sim.state === 'idle' && ms.sim.target === null);
    await ex().markDone(1);
    await ex().markDone(1);
    expect(useData.getState().projects.find((x) => x.id === p.id)!.status).toBe('done');
  });

  it('a dropped connection aborts the pending move and it is never re-sent after reconnect', async () => {
    const ms = await setup();
    const p = await useData.getState().createProject({ name: 'R', dimensionMode: 'cut' });
    await useData.getState().addPart(p.id, { name: 'A', length: 600, quantity: 1 });
    useExec.getState().start(p.id);
    await useExec.getState().move();
    await ms.flush();
    expect(useExec.getState().phase).toBe('awaitConfirm');
    ms.drop();
    expect(useExec.getState().phase).toBe('ready');
    const before = ms.sent.filter((m) => m.t === 'move').length;
    await new Promise((r) => setTimeout(r, 700)); // backoff 500 ms then reconnect
    await ms.flush();
    expect(useDevice.getState().conn).toBe('connected');
    expect(ms.sent.filter((m) => m.t === 'move').length).toBe(before);
    expect(useExec.getState().phase).toBe('ready');
  });

  it('pre-checks the travel range from device cfg and refuses without sending', async () => {
    const ms = await setup(); // default cfg: 130..2130
    const p = await useData.getState().createProject({ name: 'S', dimensionMode: 'cut' });
    await useData.getState().addPart(p.id, { name: 'Short', length: 90, quantity: 1 });
    useExec.getState().start(p.id);
    const a = await useExec.getState().move();
    expect(a).toMatchObject({ ok: false, err: 'OUT_OF_RANGE' });
    expect(ms.sent.filter((m) => m.t === 'move')).toHaveLength(0);
    expect(useExec.getState().phase).toBe('error');
  });

  it('skip and counter undo', async () => {
    await setup();
    const p = await useData.getState().createProject({ name: 'K', dimensionMode: 'cut' });
    await useData.getState().addPart(p.id, { name: 'A', length: 900, quantity: 2 });
    await useData.getState().addPart(p.id, { name: 'B', length: 300, quantity: 1 });
    useExec.getState().start(p.id);
    await useExec.getState().markDone(1);
    await useExec.getState().markDone(-1);
    expect(useData.getState().projects.find((x) => x.id === p.id)!.parts[0].done).toBe(0);
    useExec.getState().skip();
    expect(useExec.getState().index).toBe(1);
    expect(useExec.getState().history.map((h) => h.action)).toEqual(['skip', 'undo', 'done']);
  });
});
