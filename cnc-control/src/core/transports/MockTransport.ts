/**
 * Scriptable in-memory transport for tests: records writes and lets the test
 * (or an auto-responder) push controller output.
 */
import type { Transport, TransportKind } from "../types";
import { TransportListeners } from "./listeners";

export class MockTransport implements Transport {
  readonly kind: TransportKind = "serial";
  /** Everything written, in order (realtime bytes as 1-char strings). */
  readonly writes: string[] = [];
  /** Complete lines written (without terminator). */
  readonly lines: string[] = [];
  private partial = "";
  private listeners = new TransportListeners();
  private _isOpen = false;
  /** Called for every complete line written; return text to reply (async). */
  responder?: (line: string, t: MockTransport) => string | string[] | void;
  /** Called for every realtime byte written (non-line data like `?` or 0x18). */
  realtimeResponder?: (byte: number, t: MockTransport) => string | string[] | void;
  /** Bytes the device treats as realtime (not part of lines). */
  realtimeBytes = new Set<number>([0x3f, 0x21, 0x7e, 0x18, 0x85, ...Array.from({ length: 18 }, (_, i) => 0x90 + i)]);

  get isOpen(): boolean {
    return this._isOpen;
  }

  async open(): Promise<void> {
    this._isOpen = true;
  }

  async close(): Promise<void> {
    if (!this._isOpen) return;
    this._isOpen = false;
    this.listeners.emitClose("closed");
  }

  async write(data: string | Uint8Array): Promise<void> {
    if (!this._isOpen) throw new Error("closed");
    const text = typeof data === "string" ? data : Array.from(data, (b) => String.fromCharCode(b)).join("");
    this.writes.push(text);
    for (const ch of text) {
      const c = ch.charCodeAt(0);
      if (this.realtimeBytes.has(c)) {
        const r = this.realtimeResponder?.(c, this);
        if (r) this.reply(r);
        continue;
      }
      if (ch === "\n") {
        const line = this.partial.replace(/\r$/, "");
        this.partial = "";
        this.lines.push(line);
        const r = this.responder?.(line, this);
        if (r) this.reply(r);
      } else this.partial += ch;
    }
  }

  /** Push controller output (async, like a real device). */
  reply(text: string | string[]) {
    const out = Array.isArray(text) ? text.map((l) => l + "\r\n").join("") : text.endsWith("\n") ? text : text + "\r\n";
    queueMicrotask(() => {
      if (this._isOpen) this.listeners.emitData(out);
    });
  }

  /** Push output synchronously. */
  emit(text: string) {
    this.listeners.emitData(text);
  }

  /** Simulate unplugging. */
  unplug(reason = "device lost") {
    this._isOpen = false;
    this.listeners.emitClose(reason);
  }

  onData(cb: (chunk: string) => void): () => void {
    return this.listeners.onData(cb);
  }

  onClose(cb: (reason?: string) => void): () => void {
    return this.listeners.onClose(cb);
  }
}
