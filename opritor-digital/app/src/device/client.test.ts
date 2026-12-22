import { describe, it, expect, vi, afterEach } from 'vitest';
import { DeviceClient } from './client';
import { SimTransport, type Transport, type TransportHandlers } from './transport';
import type { AppMsg } from './protocol';

afterEach(() => vi.useRealTimers());

describe('DeviceClient', () => {
  it('handshakes with the simulator and resolves acks', async () => {
    const c = new DeviceClient();
    const t = new SimTransport({ bootMs: 0 });
    const infos: unknown[] = [];
    c.on('info', (i) => infos.push(i));
    c.connect(() => t);
    await vi.waitFor(() => expect(c.connState).toBe('connected'));
    await vi.waitFor(() => expect(infos.length).toBe(1));
    const a = await c.send({ t: 'move', pos: 100 });
    expect(a).toMatchObject({ ok: false, err: 'NOT_HOMED' });
    await expect(c.command({ t: 'move', pos: 100 })).rejects.toThrow('NOT_HOMED');
    c.disconnect();
    expect(c.connState).toBe('disconnected');
  });

  it('reconnects with backoff after a drop', async () => {
    vi.useFakeTimers();
    let handlers: TransportHandlers | null = null;
    let opens = 0;
    const fake = (): Transport => ({
      kind: 'ws',
      open(h) {
        opens++;
        handlers = h;
        setTimeout(() => h.onOpen(), 10);
      },
      send(_m: AppMsg) {},
      close() {},
    });
    const c = new DeviceClient({ backoffMs: [100, 200] });
    const states: string[] = [];
    c.on('conn', (s) => states.push(s));
    c.connect(fake);
    await vi.advanceTimersByTimeAsync(20);
    expect(c.connState).toBe('connected');
    handlers!.onClose('lost');
    expect(c.connState).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(150);
    expect(opens).toBe(2);
    expect(c.connState).toBe('connected');
    expect(states).toEqual(['connecting', 'connected', 'reconnecting', 'reconnecting', 'connected']);
    c.disconnect();
  });

  it('rejects pending commands on timeout', async () => {
    vi.useFakeTimers();
    const fake = (): Transport => ({ kind: 'ws', open: (h) => setTimeout(() => h.onOpen(), 1), send() {}, close() {} });
    const c = new DeviceClient({ ackTimeoutMs: 500, pingMs: 100000 });
    c.connect(fake);
    await vi.advanceTimersByTimeAsync(5);
    const p = c.send({ t: 'home' });
    const assertion = expect(p).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
    c.disconnect();
  });

  it('hold-to-jog sends keep-alive pings until jogStop', async () => {
    const sent: AppMsg[] = [];
    let h: TransportHandlers;
    const fake = (): Transport => ({
      kind: 'ws',
      open: (hh) => {
        h = hh;
        setTimeout(() => hh.onOpen(), 1);
      },
      send: (m) => {
        sent.push(m);
        queueMicrotask(() => h.onMessage({ t: 'ack', id: m.id, ok: true }));
      },
      close() {},
    });
    const c = new DeviceClient({ jogPingMs: 20, pingMs: 100000 });
    c.connect(fake);
    await vi.waitFor(() => expect(c.connState).toBe('connected'));
    await c.jogStart(1, 40);
    await new Promise((r) => setTimeout(r, 130));
    await c.jogStop(1);
    const pings = sent.filter((m) => m.t === 'ping').length;
    expect(pings).toBeGreaterThanOrEqual(3);
    const n = sent.length;
    await new Promise((r) => setTimeout(r, 60));
    expect(sent.length).toBe(n);
    expect(sent.find((m) => m.t === 'jogStart')).toMatchObject({ dir: 1, speed: 40 });
    c.disconnect();
  });

  it('sends the pairing token in hello and surfaces AUTH', async () => {
    const ok = new DeviceClient();
    const t1 = new SimTransport({ bootMs: 0, token: 'ABCD' });
    const infos: unknown[] = [];
    ok.on('info', (i) => infos.push(i));
    ok.connect(() => t1, 'ABCD');
    await vi.waitFor(() => expect(infos.length).toBe(1));
    ok.disconnect();

    const bad = new DeviceClient();
    const t2 = new SimTransport({ bootMs: 0, token: 'ABCD' });
    const acks: unknown[] = [];
    bad.on('ack', (a) => acks.push(a));
    bad.connect(() => t2, 'WRONG');
    await vi.waitFor(() => expect(acks).toContainEqual(expect.objectContaining({ ok: false, err: 'AUTH' })));
    bad.disconnect();
  });
  it('opens with hello, reads the safety log and checks info.proto', async () => {
    const c = new DeviceClient();
    const t = new SimTransport({ bootMs: 0, token: 'atelier42' });
    const sent: string[] = [];
    const orig = t.send.bind(t);
    t.send = (m) => {
      sent.push(m.t);
      orig(m);
    };
    const statuses: unknown[] = [];
    c.on('status', (s) => statuses.push(s));
    c.connect(() => t, 'atelier42');
    await vi.waitFor(() => expect(c.info).not.toBeNull());
    expect(sent[0]).toBe('hello');
    expect(c.protoMismatch).toBe(false);
    await vi.waitFor(() => expect(statuses.length).toBeGreaterThan(0));
    await c.command({ t: 'estop' });
    const log = await c.getSafetyLog();
    expect(log.some((l) => /estop/.test(l))).toBe(true);
    c.disconnect();
  });
  it('an unauthenticated client gets no broadcasts', async () => {
    const c = new DeviceClient();
    const t = new SimTransport({ bootMs: 0, token: 'atelier42' });
    const got: string[] = [];
    c.on('status', () => got.push('status'));
    c.on('event', () => got.push('event'));
    c.connect(() => t);
    await vi.waitFor(() => expect(c.connState).toBe('connected'));
    await new Promise((r) => setTimeout(r, 300));
    expect(got).toEqual([]);
    c.disconnect();
  });
});
