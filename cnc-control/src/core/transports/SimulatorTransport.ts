/**
 * Transport backed by the in-browser VirtualGrbl machine (demo mode / tests).
 */
import type { Transport } from "../types";
import { VirtualGrbl, type VirtualGrblOptions } from "../simulator/VirtualGrbl";
import { TransportListeners } from "./listeners";

export interface SimulatorTransportOptions {
  firmware?: "grbl";
  /** Simulation speed multiplier. Default 1. */
  speedFactor?: number;
  /** Extra machine options (envelope, probe surface, homing...). */
  machine?: VirtualGrblOptions;
}

export class SimulatorTransport implements Transport {
  readonly kind = "simulator" as const;
  readonly machine: VirtualGrbl;
  private listeners = new TransportListeners();
  private _isOpen = false;
  private offOutput?: () => void;

  constructor(opts: SimulatorTransportOptions = {}) {
    this.machine = new VirtualGrbl({ ...(opts.machine ?? {}), speedFactor: opts.speedFactor ?? opts.machine?.speedFactor ?? 1 });
  }

  get isOpen(): boolean {
    return this._isOpen;
  }

  async open(): Promise<void> {
    if (this._isOpen) return;
    this._isOpen = true;
    this.offOutput = this.machine.onOutput((text) => {
      if (this._isOpen) this.listeners.emitData(text);
    });
    // like an Arduino, the virtual board resets when the port opens
    this.machine.powerOn();
  }

  async close(): Promise<void> {
    if (!this._isOpen) return;
    this._isOpen = false;
    this.offOutput?.();
    this.offOutput = undefined;
    this.machine.destroy();
    this.listeners.emitClose("closed");
  }

  async write(data: string | Uint8Array): Promise<void> {
    if (!this._isOpen) throw new Error("Simulator is not open");
    this.machine.write(data);
  }

  onData(cb: (chunk: string) => void): () => void {
    return this.listeners.onData(cb);
  }

  onClose(cb: (reason?: string) => void): () => void {
    return this.listeners.onClose(cb);
  }
}
