/** Minimal typed event emitter (no DOM / Node dependencies). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Listener = (...args: any[]) => void;

export class Emitter<E extends { [K in keyof E]: Listener }> {
  private map = new Map<keyof E, Set<Listener>>();

  on<K extends keyof E>(event: K, cb: E[K]): () => void {
    let set = this.map.get(event);
    if (!set) {
      set = new Set();
      this.map.set(event, set);
    }
    set.add(cb);
    return () => {
      set!.delete(cb);
    };
  }

  once<K extends keyof E>(event: K, cb: E[K]): () => void {
    const off = this.on(event, ((...args: unknown[]) => {
      off();
      (cb as Listener)(...args);
    }) as E[K]);
    return off;
  }

  emit<K extends keyof E>(event: K, ...args: Parameters<E[K]>): void {
    const set = this.map.get(event);
    if (!set) return;
    for (const cb of [...set]) {
      try {
        cb(...args);
      } catch (err) {
        // a faulty listener must never break the protocol layer
        console.error(`[axion] listener for "${String(event)}" threw`, err);
      }
    }
  }

  clear(): void {
    this.map.clear();
  }
}
