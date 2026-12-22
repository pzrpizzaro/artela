import type { AppMsg, DeviceMsg } from './protocol';
import { DeviceSimulator, type SimOptions } from './simulator';

export interface TransportHandlers {
  onOpen: () => void;
  onClose: (reason?: string) => void;
  onMessage: (m: DeviceMsg) => void;
}

export interface Transport {
  readonly kind: 'ws' | 'sim';
  open(h: TransportHandlers): void;
  send(m: AppMsg): void;
  close(): void;
}

export class WsTransport implements Transport {
  readonly kind = 'ws' as const;
  private ws: WebSocket | null = null;
  constructor(public url: string) {}
  open(h: TransportHandlers) {
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (e) {
      setTimeout(() => h.onClose(String(e)), 0);
      return;
    }
    this.ws = ws;
    ws.onopen = () => h.onOpen();
    ws.onclose = (ev) => {
      if (this.ws === ws) this.ws = null;
      h.onClose(ev.reason || `code ${ev.code}`);
    };
    ws.onerror = () => {
      /* onclose follows */
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const m = JSON.parse(ev.data);
        if (m && typeof m.t === 'string') h.onMessage(m as DeviceMsg);
      } catch {
        /* ignore malformed frame */
      }
    };
  }
  send(m: AppMsg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
  close() {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
  }
}

/** In-process transport around the simulator, ticking in real time. */
export class SimTransport implements Transport {
  readonly kind = 'sim' as const;
  sim: DeviceSimulator;
  private timer: ReturnType<typeof setInterval> | null = null;
  private unsub: (() => void) | null = null;
  private last = 0;
  constructor(simOrOpts?: DeviceSimulator | SimOptions, private tickMs = 20) {
    this.sim = simOrOpts instanceof DeviceSimulator ? simOrOpts : new DeviceSimulator({ pro: true, ...(simOrOpts ?? {}) });
  }
  private opened = false;
  open(h: TransportHandlers) {
    this.opened = true;
    // like a new WebSocket: unauthenticated until hello; the device sends nothing by itself
    this.sim.clientConnected();
    this.unsub = this.sim.onMessage((m) => {
      // deliver asynchronously like a network would, with a JSON round-trip
      const copy = JSON.parse(JSON.stringify(m)) as DeviceMsg;
      queueMicrotask(() => h.onMessage(copy));
    });
    this.last = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(200, Math.max(0, now - this.last));
      this.last = now;
      this.sim.tick(dt);
    }, this.tickMs);
    setTimeout(() => this.opened && h.onOpen(), 30);
  }
  send(m: AppMsg) {
    const raw = JSON.stringify(m);
    queueMicrotask(() => this.sim.receive(raw));
  }
  close() {
    if (this.opened) this.sim.clientDisconnected();
    this.opened = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.unsub?.();
    this.unsub = null;
  }
}
