/**
 * WebSocket transport (FluidNC port 81 / ESP3D, grblHAL WebSocket daemon,
 * serial-to-websocket bridges). Accepts text and binary frames.
 */
import type { Transport } from "../types";
import { TransportListeners, toBytes } from "./listeners";

/** FluidNC / ESP3D WebUI housekeeping frames that are not controller output. */
const WEBUI_FRAME = /^(CURRENT_ID|ACTIVE_ID|PING|DHT|ERROR|NOTIFICATION):/;

export interface WebSocketTransportOptions {
  protocols?: string | string[];
  /** Open timeout, ms. Default 5000. */
  timeoutMs?: number;
  /** Custom WebSocket constructor (tests / Node). */
  WebSocketImpl?: typeof WebSocket;
}

export class WebSocketTransport implements Transport {
  readonly kind = "websocket" as const;
  private ws?: WebSocket;
  private listeners = new TransportListeners();
  private decoder = new TextDecoder();
  private closingByUser = false;

  constructor(
    readonly url: string,
    private readonly opts: WebSocketTransportOptions = {},
  ) {}

  get isOpen(): boolean {
    return !!this.ws && this.ws.readyState === 1;
  }

  open(): Promise<void> {
    if (this.isOpen) return Promise.resolve();
    const Impl = this.opts.WebSocketImpl ?? (typeof WebSocket !== "undefined" ? WebSocket : undefined);
    if (!Impl) return Promise.reject(new Error("WebSocket is not available"));
    this.closingByUser = false;
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new Impl(this.url, this.opts.protocols);
      ws.binaryType = "arraybuffer";
      this.ws = ws;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ws.close();
        } catch {
          /* ignore */
        }
        reject(new Error(`WebSocket connection to ${this.url} timed out`));
      }, this.opts.timeoutMs ?? 5000);
      ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      ws.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(`WebSocket connection to ${this.url} failed`));
      };
      ws.onmessage = (ev: MessageEvent) => this.onMessage(ev.data);
      ws.onclose = (ev: CloseEvent) => {
        clearTimeout(timer);
        const wasOpen = settled;
        if (!settled) {
          settled = true;
          reject(new Error(`WebSocket closed (${ev.code})`));
        }
        if (this.ws === ws) this.ws = undefined;
        if (wasOpen) this.listeners.emitClose(this.closingByUser ? "closed" : `connection closed (${ev.code}${ev.reason ? ` ${ev.reason}` : ""})`);
      };
    });
  }

  private onMessage(data: unknown) {
    if (typeof data === "string") {
      if (WEBUI_FRAME.test(data)) return;
      this.listeners.emitData(data);
    } else if (data instanceof ArrayBuffer) {
      this.listeners.emitData(this.decoder.decode(new Uint8Array(data), { stream: true }));
    } else if (ArrayBuffer.isView(data)) {
      const v = data as ArrayBufferView;
      this.listeners.emitData(this.decoder.decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), { stream: true }));
    } else if (typeof Blob !== "undefined" && data instanceof Blob) {
      void data.arrayBuffer().then((b) => this.listeners.emitData(this.decoder.decode(new Uint8Array(b), { stream: true })));
    }
  }

  async write(data: string | Uint8Array): Promise<void> {
    if (!this.ws || this.ws.readyState !== 1) throw new Error("WebSocket is not open");
    if (typeof data === "string" && /^[\x00-\x7f]*$/.test(data)) this.ws.send(data);
    else this.ws.send(toBytes(data) as Uint8Array<ArrayBuffer>);
  }

  async close(): Promise<void> {
    const ws = this.ws;
    if (!ws) return;
    this.closingByUser = true;
    if (ws.readyState === 3) return;
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      const prev = ws.onclose;
      ws.onclose = (ev) => {
        prev?.call(ws, ev);
        done();
      };
      try {
        ws.close(1000, "bye");
      } catch {
        done();
      }
      setTimeout(done, 1000);
    });
  }

  onData(cb: (chunk: string) => void): () => void {
    return this.listeners.onData(cb);
  }

  onClose(cb: (reason?: string) => void): () => void {
    return this.listeners.onClose(cb);
  }
}
