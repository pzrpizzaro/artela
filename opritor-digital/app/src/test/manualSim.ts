import { DeviceSimulator, type SimOptions } from '../device/simulator';
import type { Transport, TransportHandlers } from '../device/transport';
import type { AppMsg } from '../device/protocol';

/** Test transport: synchronous delivery, time advanced manually with tick(). */
export function manualSim(opts: SimOptions = {}) {
  const sim = new DeviceSimulator({ pro: true, bootMs: 0, ...opts });
  const sent: AppMsg[] = [];
  let h: TransportHandlers | null = null;
  let unsub: (() => void) | null = null;
  const transport = (): Transport => ({
    kind: 'sim',
    open(handlers) {
      h = handlers;
      unsub = sim.onMessage((m) => h?.onMessage(JSON.parse(JSON.stringify(m))));
      setTimeout(() => handlers.onOpen(), 0);
    },
    send(m) {
      sent.push(m);
      sim.receive(JSON.parse(JSON.stringify(m)));
    },
    close() {
      unsub?.();
      h = null;
    },
  });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return {
    sim,
    sent,
    transport,
    flush,
    drop: () => h?.onClose('test drop'),
    async run(ms: number, step = 20) {
      for (let t = 0; t < ms; t += step) sim.tick(step);
      await flush();
    },
    async until(pred: () => boolean, maxMs = 30000) {
      for (let t = 0; t < maxMs; t += 20) {
        sim.tick(20);
        if (pred()) break;
      }
      await flush();
    },
  };
}
