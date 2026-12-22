import type { AckMsg, AppCommand, AppMsg, DeviceConfig, DeviceMsg, EventMsg, InfoMsg, LogMsg, StatusMsg } from './protocol';
import type { Transport } from './transport';

export type ConnState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface ClientEvents {
  conn: (s: ConnState, detail?: string) => void;
  status: (s: StatusMsg) => void;
  info: (i: InfoMsg) => void;
  event: (e: EventMsg) => void;
  log: (l: LogMsg) => void;
  ack: (a: AckMsg, cmd: AppMsg | undefined) => void;
  cfg: (c: DeviceConfig) => void;
}

export class CommandError extends Error {
  constructor(public ack: AckMsg) {
    super(ack.msg || ack.err || 'error');
  }
}

interface Pending {
  cmd: AppMsg;
  resolve: (a: AckMsg) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface ClientOptions {
  ackTimeoutMs?: number;
  pingMs?: number;
  jogPingMs?: number;
  backoffMs?: number[];
  staleMs?: number;
  appVersion?: string;
}

/**
 * Protocol client: ids + ack promises, hello handshake, keep-alive pings,
 * hold-to-jog keep-alive, reconnect with exponential backoff.
 */
export class DeviceClient {
  private transport: Transport | null = null;
  private makeTransport: (() => Transport) | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners: { [K in keyof ClientEvents]: ClientEvents[K][] } = { conn: [], status: [], info: [], event: [], log: [], ack: [], cfg: [] };
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private jogTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private userClosed = false;
  private token: string | undefined;
  connState: ConnState = 'disconnected';
  status: StatusMsg | null = null;
  info: InfoMsg | null = null;
  lastMsgAt = 0;
  opts: Required<ClientOptions>;

  constructor(opts: ClientOptions = {}) {
    this.opts = {
      ackTimeoutMs: 3000,
      pingMs: 1000,
      jogPingMs: 150,
      backoffMs: [500, 1000, 2000, 4000, 8000, 15000],
      staleMs: 4000,
      appVersion: '1.0.0',
      ...opts,
    };
  }

  on<K extends keyof ClientEvents>(k: K, fn: ClientEvents[K]): () => void {
    this.listeners[k].push(fn);
    return () => {
      this.listeners[k] = this.listeners[k].filter((f) => f !== fn) as never;
    };
  }
  private emit<K extends keyof ClientEvents>(k: K, ...args: Parameters<ClientEvents[K]>) {
    for (const f of this.listeners[k]) (f as (...a: unknown[]) => void)(...args);
  }

  private setConn(s: ConnState, detail?: string) {
    this.connState = s;
    this.emit('conn', s, detail);
  }

  connect(factory: () => Transport, token?: string) {
    this.disconnect();
    this.userClosed = false;
    this.token = token?.trim() || undefined;
    this.makeTransport = factory;
    this.attempt = 0;
    this.open('connecting');
  }

  get transportKind(): 'ws' | 'sim' | null {
    return this.transport?.kind ?? null;
  }

  private open(state: ConnState) {
    if (!this.makeTransport) return;
    this.setConn(state);
    const t = this.makeTransport();
    this.transport = t;
    t.open({
      onOpen: () => {
        if (this.transport !== t) return;
        this.attempt = 0;
        this.lastMsgAt = Date.now();
        this.setConn('connected');
        this.send({ t: 'hello', app: 'opritor-digital', ver: this.opts.appVersion, ...(this.token ? { token: this.token } : {}) }).catch(() => {});
        this.startPing();
      },
      onClose: (reason) => {
        if (this.transport !== t) return;
        this.handleDrop(reason);
      },
      onMessage: (m) => {
        if (this.transport !== t) return;
        this.handle(m);
      },
    });
  }

  private handleDrop(reason?: string) {
    this.stopTimers();
    this.transport = null;
    this.failPending('disconnected');
    if (this.userClosed) {
      this.setConn('disconnected', reason);
      return;
    }
    const delay = this.opts.backoffMs[Math.min(this.attempt, this.opts.backoffMs.length - 1)];
    this.attempt++;
    this.setConn('reconnecting', reason);
    this.reconnectTimer = setTimeout(() => this.open('reconnecting'), delay);
  }

  disconnect() {
    this.userClosed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.stopTimers();
    const t = this.transport;
    this.transport = null;
    t?.close();
    this.failPending('disconnected');
    this.status = null;
    if (this.connState !== 'disconnected') this.setConn('disconnected');
  }

  private failPending(msg: string) {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(msg));
    }
    this.pending.clear();
  }

  private stopTimers() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.jogTimer) clearInterval(this.jogTimer);
    this.pingTimer = this.jogTimer = null;
  }

  private startPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.connState !== 'connected') return;
      this.send({ t: 'ping' }).catch(() => {});
      // stale link detection (no frames at all)
      if (Date.now() - this.lastMsgAt > this.opts.staleMs && this.transport) {
        const t = this.transport;
        t.close();
        this.handleDrop('timeout');
      }
    }, this.opts.pingMs);
  }

  private handle(m: DeviceMsg) {
    this.lastMsgAt = Date.now();
    switch (m.t) {
      case 'status':
        this.status = m;
        this.emit('status', m);
        break;
      case 'info':
        this.info = m;
        this.emit('info', m);
        if (m.cfg) this.emit('cfg', m.cfg);
        break;
      case 'ack': {
        const p = this.pending.get(m.id);
        this.emit('ack', m, p?.cmd);
        if (m.cfg) {
          if (this.info) this.info = { ...this.info, cfg: m.cfg };
          this.emit('cfg', m.cfg);
        }
        if (p) {
          clearTimeout(p.timer);
          this.pending.delete(m.id);
          p.resolve(m);
        }
        break;
      }
      case 'event':
        this.emit('event', m);
        break;
      case 'log':
        this.emit('log', m);
        break;
    }
  }

  /** Send a command; resolves with the ack (ok or not). Rejects on timeout/disconnect. */
  send(cmd: AppCommand): Promise<AckMsg> {
    const t = this.transport;
    if (!t || (this.connState !== 'connected' && cmd.t !== 'hello')) return Promise.reject(new Error('not connected'));
    const id = this.nextId++;
    const msg = { ...cmd, id } as AppMsg;
    return new Promise<AckMsg>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('timeout'));
      }, this.opts.ackTimeoutMs);
      this.pending.set(id, { cmd: msg, resolve, reject, timer });
      t.send(msg);
    });
  }

  /** Like send, but throws CommandError when the device refuses. */
  async command(cmd: AppCommand): Promise<AckMsg> {
    const a = await this.send(cmd);
    if (!a.ok) throw new CommandError(a);
    return a;
  }

  /** Hold-to-jog: start continuous motion and keep it alive with pings. */
  async jogStart(dir: 1 | -1, speed?: number) {
    const a = await this.send(speed ? { t: 'jogStart', dir, speed } : { t: 'jogStart', dir });
    if (a.ok) {
      if (this.jogTimer) clearInterval(this.jogTimer);
      this.jogTimer = setInterval(() => this.send({ t: 'ping' }).catch(() => {}), this.opts.jogPingMs);
    }
    return a;
  }

  jogStop(dir?: 1 | -1) {
    if (this.jogTimer) clearInterval(this.jogTimer);
    this.jogTimer = null;
    return this.send(dir ? { t: 'jogStop', dir } : { t: 'jogStop' }).catch(() => undefined);
  }
}
