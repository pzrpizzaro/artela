import { create } from 'zustand';
import { DeviceClient, type ConnState } from '../device/client';
import type { AckMsg, AppCommand, DeviceConfig, EventMsg, InfoMsg, LogMsg, StatusMsg } from '../device/protocol';
import { SimTransport, WsTransport } from '../device/transport';
import type { DeviceSimulator } from '../device/simulator';

export interface LogEntry {
  ts: number;
  level: string;
  msg: string;
}

interface DeviceState {
  conn: ConnState;
  mode: 'demo' | 'device' | null;
  url: string;
  status: StatusMsg | null;
  info: InfoMsg | null;
  cfg: DeviceConfig | null;
  lastEvent: EventMsg | null;
  lastError: AckMsg | null;
  log: LogEntry[];
  sim: DeviceSimulator | null;
  confirmSupported: boolean;
  /** device refused the pairing token (ack err AUTH) */
  authError: boolean;
  /** source of the last E-STOP event ('hw' = physical button: reference lost) */
  lastEstopSrc: string | null;
  /** entries of the board's safety log (getLog), null = not read yet */
  safetyLog: string[] | null;
  readSafetyLog: () => Promise<void>;
  connectDemo: (opts?: { token?: string; simToken?: string }) => void;
  connectDevice: (host: string, token?: string) => void;
  disconnect: () => void;
  cmd: (c: AppCommand) => Promise<AckMsg>;
  clearError: () => void;
}

export const client = new DeviceClient();

/** Default WebSocket URL: same host as the page when served from the device. */
export function defaultHost(): string {
  if (typeof location === 'undefined') return '192.168.4.1';
  const h = location.hostname;
  if (!h || h === 'localhost' || h === '127.0.0.1' || location.protocol === 'file:') return '192.168.4.1';
  return location.host;
}

export function wsUrl(host: string): string {
  const h = host.trim() || defaultHost();
  if (/^wss?:\/\//.test(h)) return h;
  return `ws://${h.replace(/\/+$/, '')}/ws`;
}

const MAX_LOG = 200;

export const useDevice = create<DeviceState>((set, get) => {
  const pushLog = (level: string, msg: string) => set({ log: [...get().log.slice(-MAX_LOG + 1), { ts: Date.now(), level, msg }] });
  client.on('conn', (conn, detail) => {
    set({ conn });
    pushLog('conn', detail ? `${conn} (${detail})` : conn);
    if (conn !== 'connected') set({ status: conn === 'disconnected' ? null : get().status });
  });
  client.on('status', (status: StatusMsg) => set({ status }));
  client.on('info', (info: InfoMsg) => set({ info, cfg: info.cfg ?? get().cfg, authError: false }));
  client.on('cfg', (cfg: DeviceConfig) => set({ cfg }));
  client.on('safetyLog', (entries) => set({ safetyLog: entries }));
  client.on('event', (e: EventMsg) => {
    set({ lastEvent: e });
    if (e.ev === 'estop') set({ lastEstopSrc: e.data?.src ?? null });
    pushLog('event', e.ev + (e.data ? ' ' + JSON.stringify(e.data) : ''));
  });
  client.on('log', (l: LogMsg) => pushLog(l.level, l.msg));
  client.on('ack', (a, c) => {
    if (!a.ok) {
      if (c?.t === 'confirm' && a.err === 'BAD_REQUEST') set({ confirmSupported: false });
      else if (a.err === 'AUTH') set({ authError: true });
      else set({ lastError: a });
      pushLog('error', `${c?.t ?? '?'}: ${a.err}${a.msg && a.msg !== a.err ? ' — ' + a.msg : ''}`);
    }
  });
  return {
    conn: 'disconnected',
    mode: null,
    url: '',
    status: null,
    info: null,
    cfg: null,
    lastEvent: null,
    lastError: null,
    log: [],
    sim: null,
    confirmSupported: true,
    authError: false,
    lastEstopSrc: null,
    safetyLog: null,
    async readSafetyLog() {
      try {
        set({ safetyLog: await client.getSafetyLog() });
      } catch (e) {
        set({ lastError: { t: 'ack', id: -1, ok: false, err: 'FAULT', msg: (e as Error).message } });
      }
    },
    connectDemo(opts) {
      const t = new SimTransport({ pro: true, token: opts?.simToken });
      set({ mode: 'demo', sim: t.sim, url: 'demo', info: null, cfg: null, confirmSupported: true, authError: false, safetyLog: null, lastEstopSrc: null });
      client.connect(() => t, opts?.token);
    },
    connectDevice(host, token) {
      const url = wsUrl(host);
      set({ mode: 'device', sim: null, url, info: null, cfg: null, confirmSupported: true, authError: false, safetyLog: null, lastEstopSrc: null });
      client.connect(() => new WsTransport(url), token);
    },
    disconnect() {
      client.disconnect();
      set({ mode: null, sim: null, status: null });
    },
    async cmd(c) {
      try {
        return await client.send(c);
      } catch (e) {
        const a: AckMsg = { t: 'ack', id: -1, ok: false, err: 'FAULT', msg: (e as Error).message };
        set({ lastError: a });
        return a;
      }
    },
    clearError: () => set({ lastError: null }),
  };
});

export const isConnected = (s: { conn: ConnState }) => s.conn === 'connected';
