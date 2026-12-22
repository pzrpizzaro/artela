/**
 * Web Serial transport (Chrome / Edge). Decodes incoming bytes with a
 * streaming TextDecoder in a reader loop; reports unplugging via onClose.
 */
import type { SerialOptions as AxionSerialOptions, Transport } from "../types";
import { TransportListeners, toBytes } from "./listeners";

export function isWebSerialSupported(): boolean {
  return typeof navigator !== "undefined" && !!(navigator as Navigator & { serial?: unknown }).serial;
}

export interface WebSerialExtraOptions {
  /** Filters passed to navigator.serial.requestPort(). */
  filters?: SerialPortFilter[];
  /** Serial driver buffer size. Default 8192. */
  bufferSize?: number;
}

export class WebSerialTransport implements Transport {
  readonly kind = "serial" as const;
  private port?: SerialPort;
  private reader?: ReadableStreamDefaultReader<Uint8Array>;
  private writer?: WritableStreamDefaultWriter<Uint8Array>;
  private readLoop?: Promise<void>;
  private listeners = new TransportListeners();
  private _isOpen = false;
  private closing = false;
  private writeChain: Promise<void> = Promise.resolve();
  private onDisconnectEvt = () => this.handleLost("device disconnected");

  constructor(
    private readonly opts: AxionSerialOptions & WebSerialExtraOptions,
    port?: SerialPort,
  ) {
    this.port = port;
  }

  get isOpen(): boolean {
    return this._isOpen;
  }

  /** The underlying SerialPort (after open). */
  get serialPort(): SerialPort | undefined {
    return this.port;
  }

  async open(): Promise<void> {
    if (this._isOpen) return;
    if (!isWebSerialSupported()) throw new Error("Web Serial is not supported in this browser (use Chrome or Edge)");
    if (!this.port) this.port = await navigator.serial.requestPort(this.opts.filters ? { filters: this.opts.filters } : {});
    const port = this.port;
    await port.open({ baudRate: this.opts.baudRate, bufferSize: this.opts.bufferSize ?? 8192 });
    if (!port.readable || !port.writable) {
      await port.close().catch(() => undefined);
      throw new Error("Serial port is not readable/writable");
    }
    this.writer = port.writable.getWriter();
    this.reader = port.readable.getReader();
    port.addEventListener("disconnect", this.onDisconnectEvt);
    this._isOpen = true;
    this.closing = false;
    this.readLoop = this.runReadLoop(this.reader);
  }

  private async runReadLoop(reader: ReadableStreamDefaultReader<Uint8Array>) {
    const decoder = new TextDecoder("utf-8");
    let lostReason: string | undefined;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.length) this.listeners.emitData(decoder.decode(value, { stream: true }));
      }
      const tail = decoder.decode();
      if (tail) this.listeners.emitData(tail);
    } catch (err) {
      lostReason = (err as Error)?.message || "read error";
    } finally {
      try {
        reader.releaseLock();
      } catch {
        /* already released */
      }
    }
    if (!this.closing) this.handleLost(lostReason ?? "port closed");
  }

  write(data: string | Uint8Array): Promise<void> {
    const bytes = toBytes(data);
    const run = async () => {
      if (!this.writer || !this._isOpen) throw new Error("Serial port is not open");
      await this.writer.write(bytes);
    };
    const p = this.writeChain.then(run, run);
    this.writeChain = p.catch(() => undefined);
    return p;
  }

  async close(): Promise<void> {
    if (!this.port || (!this._isOpen && !this.reader)) return;
    this.closing = true;
    await this.cleanup();
    this.listeners.emitClose("closed");
  }

  private async cleanup() {
    const port = this.port;
    this._isOpen = false;
    port?.removeEventListener("disconnect", this.onDisconnectEvt);
    try {
      await this.reader?.cancel();
    } catch {
      /* ignore */
    }
    try {
      await this.readLoop;
    } catch {
      /* ignore */
    }
    this.reader = undefined;
    this.readLoop = undefined;
    try {
      await this.writeChain;
      this.writer?.releaseLock();
    } catch {
      /* ignore */
    }
    this.writer = undefined;
    try {
      await port?.close();
    } catch {
      /* already closed / lost */
    }
  }

  private handleLost(reason: string) {
    if (this.closing || (!this._isOpen && !this.reader)) return;
    this.closing = true;
    void this.cleanup().finally(() => this.listeners.emitClose(reason));
  }

  onData(cb: (chunk: string) => void): () => void {
    return this.listeners.onData(cb);
  }

  onClose(cb: (reason?: string) => void): () => void {
    return this.listeners.onClose(cb);
  }
}

/** Ports the user already granted to this origin. */
export async function getGrantedSerialPorts(): Promise<SerialPort[]> {
  if (!isWebSerialSupported()) return [];
  return navigator.serial.getPorts();
}
