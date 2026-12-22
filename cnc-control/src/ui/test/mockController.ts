import { vi } from "vitest";
import type { Controller, ControllerEvents, FirmwareInfo, JobProgress, MachineState } from "../../core/types";
import { emptyMachineState, emptyProgress } from "../../core/types";
import { useStore, DEFAULT_PREFS } from "../store";

type Listeners = { [K in keyof ControllerEvents]?: Array<ControllerEvents[K]> };

export interface MockController extends Controller {
  emit<K extends keyof ControllerEvents>(event: K, ...args: Parameters<ControllerEvents[K]>): void;
  state: MachineState;
  progress: JobProgress;
  info?: FirmwareInfo;
  connected: boolean;
}

export function createMockController(): MockController {
  const listeners: Listeners = {};
  const ok = () => vi.fn(async () => {});
  const c = {
    firmware: "grbl" as const,
    state: { ...emptyMachineState(), status: "Idle" as const },
    progress: emptyProgress(),
    info: {
      type: "grbl",
      version: "1.1h",
      axes: ["x", "y", "z"],
      capabilities: {
        realtimeOverrides: true,
        jogCommand: true,
        homing: true,
        probing: true,
        settings: true,
        toolChange: false,
        laserMode: true,
        checkMode: true,
      },
    } as FirmwareInfo,
    connected: true,
    connect: ok(),
    disconnect: ok(),
    sendCommand: ok(),
    loadProgram: vi.fn(),
    start: ok(),
    pause: ok(),
    resume: ok(),
    stop: ok(),
    softReset: ok(),
    unlock: ok(),
    home: ok(),
    jog: ok(),
    jogCancel: ok(),
    setOverride: ok(),
    setWorkZero: ok(),
    goToWorkZero: ok(),
    setSpindle: ok(),
    setCoolant: ok(),
    probe: vi.fn(async () => ({ success: true, position: { x: 0, y: 0, z: 0 } })),
    readSettings: vi.fn(async () => []),
    writeSetting: ok(),
    on(event: keyof ControllerEvents, cb: never) {
      const arr = ((listeners as Record<string, unknown[]>)[event] ??= []);
      arr.push(cb);
      return () => {
        const i = arr.indexOf(cb);
        if (i >= 0) arr.splice(i, 1);
      };
    },
    emit(event: keyof ControllerEvents, ...args: unknown[]) {
      for (const cb of ((listeners as Record<string, Array<(...a: unknown[]) => void>>)[event] ?? []).slice()) cb(...args);
    },
  };
  return c as unknown as MockController;
}

/** Reset the global store and attach a connected mock controller. */
export function setupConnected(): MockController {
  resetStore();
  const c = createMockController();
  useStore.getState().attachController(c);
  useStore.setState({ connected: true, machine: { ...c.state } });
  return c;
}

export function resetStore(): void {
  localStorage.clear();
  useStore.setState({
    controller: null,
    connected: false,
    connecting: false,
    machine: emptyMachineState(),
    progress: emptyProgress(),
    console: [],
    program: null,
    alarm: null,
    error: null,
    toolChange: null,
    settings: [],
    notices: [],
    screen: "run",
    selectedLine: 1,
    singleBlock: false,
    prefs: { ...DEFAULT_PREFS },
  });
}
