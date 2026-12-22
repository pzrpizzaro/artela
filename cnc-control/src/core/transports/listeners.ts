/** Shared callback bookkeeping for transports. */
export class TransportListeners {
  private data = new Set<(chunk: string) => void>();
  private close = new Set<(reason?: string) => void>();

  onData(cb: (chunk: string) => void): () => void {
    this.data.add(cb);
    return () => this.data.delete(cb);
  }

  onClose(cb: (reason?: string) => void): () => void {
    this.close.add(cb);
    return () => this.close.delete(cb);
  }

  emitData(chunk: string) {
    if (!chunk) return;
    for (const cb of [...this.data]) cb(chunk);
  }

  emitClose(reason?: string) {
    for (const cb of [...this.close]) cb(reason);
  }
}

export function toBytes(data: string | Uint8Array): Uint8Array {
  if (typeof data !== "string") return data;
  // Realtime bytes (0x80-0xFF) must go out as single raw bytes, not UTF-8 sequences.
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(data)) return new TextEncoder().encode(data);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data.charCodeAt(i) & 0xff;
  return out;
}
