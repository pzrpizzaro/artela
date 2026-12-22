/**
 * Central UI store (Zustand). Holds the controller instance, the throttled
 * machine state, job progress, console ring buffer, loaded program and the
 * persisted UI preferences.
 */
import { create } from "zustand";
import type {
  Axis,
  ConsoleEntry,
  Controller,
  ControllerSetting,
  FirmwareInfo,
  FirmwareType,
  JobProgress,
  MachineState,
  ProbeResult,
  Toolpath,
  TransportKind,
  Units,
} from "../core/types";
import { emptyMachineState, emptyProgress } from "../core/types";
import { createController, alarmMessage, errorMessage } from "../core/controllers";
import { SimulatorTransport, WebSerialTransport, WebSocketTransport } from "../core/transports";
import { interpret } from "../core/gcode";
import type { HeightMap } from "../core/wizards";
import { loadJSON, saveJSON, throttle } from "./util";
import { translate, type Lang } from "./i18n";

export type ScreenId = "run" | "mdi" | "jog" | "offsets" | "probe" | "wizards" | "macros" | "settings";
export type Theme = "dark" | "light";

export const CONSOLE_LIMIT = 2000;
/** Render throttle for the high-rate status stream (ms). */
export const STATE_THROTTLE_MS = 80;

export interface Prefs {
  lang: Lang;
  theme: Theme;
  units: Units;
  /** Jog step in mm; 0 = continuous. */
  jogStep: number;
  jogFeed: number;
  keyboardJog: boolean;
  safeZ: number;
  pollMs: number;
  hideStatusReports: boolean;
  autoscroll: boolean;
  firmware: FirmwareType;
  transport: TransportKind;
  baud: number;
  wsUrl: string;
  spindleRpm: number;
  confirmStop: boolean;
  gamepad: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  lang: "ro",
  theme: "dark",
  units: "mm",
  jogStep: 1,
  jogFeed: 1000,
  keyboardJog: false,
  safeZ: 5,
  pollMs: 200,
  hideStatusReports: true,
  autoscroll: true,
  firmware: "grbl",
  transport: "simulator",
  baud: 115200,
  wsUrl: "ws://192.168.4.1:81",
  spindleRpm: 12000,
  confirmStop: true,
  gamepad: false,
};

const PREFS_KEY = "axion.prefs.v1";

export interface ProgramInfo {
  name: string;
  text: string;
  lines: string[];
  toolpath: Toolpath | null;
  error?: string;
  loadedAt: number;
}

export interface Notice {
  id: number;
  kind: "info" | "success" | "warn" | "error";
  text: string;
}

export interface BannerError {
  code: number | string;
  message: string;
  line?: number;
}

export interface AppState {
  controller: Controller | null;
  connected: boolean;
  connecting: boolean;
  machine: MachineState;
  info?: FirmwareInfo;
  progress: JobProgress;
  console: ConsoleEntry[];
  program: ProgramInfo | null;
  programLoading: boolean;
  /** Line selected in the listing (for "run from here"). */
  selectedLine: number;
  /** Next line for single-block execution. */
  singleBlockLine: number;
  singleBlock: boolean;
  checkMode: boolean;
  alarm: BannerError | null;
  error: BannerError | null;
  toolChange: number | null;
  settings: ControllerSetting[];
  lastProbe: ProbeResult | null;
  heightMap: HeightMap | null;
  screen: ScreenId;
  prefs: Prefs;
  notices: Notice[];
  shortcutsOpen: boolean;

  /* actions */
  setPrefs(p: Partial<Prefs>): void;
  setScreen(s: ScreenId): void;
  setShortcutsOpen(open: boolean): void;
  notify(kind: Notice["kind"], text: string): void;
  dismissNotice(id: number): void;
  attachController(ctrl: Controller): void;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  loadProgramText(name: string, text: string): Promise<void>;
  clearProgram(): void;
  setSelectedLine(n: number): void;
  setSingleBlock(on: boolean): void;
  setCheckMode(on: boolean): void;
  clearConsole(): void;
  addConsole(direction: ConsoleEntry["direction"], text: string): void;
  dismissAlarm(): void;
  dismissError(): void;
  clearToolChange(): void;
  setHeightMap(m: HeightMap | null): void;
  setSettings(s: ControllerSetting[]): void;
  /** Run a controller action, reporting failures as a notice. */
  act(fn: (c: Controller) => Promise<unknown> | unknown, opts?: { quiet?: boolean }): Promise<boolean>;
}

let unsubs: Array<() => void> = [];
let noticeId = 1;
let localConsoleId = 1_000_000_000;

function loadPrefs(): Prefs {
  const stored = loadJSON<Partial<Prefs>>(PREFS_KEY, {});
  return { ...DEFAULT_PREFS, ...stored };
}

export const useStore = create<AppState>()((set, get) => {
  /* --------------------------- throttled sinks --------------------------- */
  const pushState = throttle<MachineState>((machine) => set({ machine }), STATE_THROTTLE_MS);
  const pushProgress = throttle<JobProgress>((progress) => set({ progress }), STATE_THROTTLE_MS);

  let pendingConsole: ConsoleEntry[] = [];
  const flushConsole = throttle<null>(() => {
    if (!pendingConsole.length) return;
    const batch = pendingConsole;
    pendingConsole = [];
    const next = get().console.concat(batch);
    set({ console: next.length > CONSOLE_LIMIT ? next.slice(next.length - CONSOLE_LIMIT) : next });
  }, 100);

  const queueConsole = (e: ConsoleEntry) => {
    pendingConsole.push(e);
    if (pendingConsole.length > CONSOLE_LIMIT) pendingConsole = pendingConsole.slice(-CONSOLE_LIMIT);
    flushConsole(null);
  };

  const detach = () => {
    unsubs.forEach((u) => {
      try {
        u();
      } catch {
        /* ignore */
      }
    });
    unsubs = [];
    pushState.cancel();
    pushProgress.cancel();
  };

  return {
    controller: null,
    connected: false,
    connecting: false,
    machine: emptyMachineState(),
    info: undefined,
    progress: emptyProgress(),
    console: [],
    program: null,
    programLoading: false,
    selectedLine: 1,
    singleBlockLine: 1,
    singleBlock: false,
    checkMode: false,
    alarm: null,
    error: null,
    toolChange: null,
    settings: [],
    lastProbe: null,
    heightMap: null,
    screen: "run",
    prefs: loadPrefs(),
    notices: [],
    shortcutsOpen: false,

    setPrefs(p) {
      const prefs = { ...get().prefs, ...p };
      saveJSON(PREFS_KEY, prefs);
      set({ prefs });
    },
    setScreen(screen) {
      set({ screen });
    },
    setShortcutsOpen(shortcutsOpen) {
      set({ shortcutsOpen });
    },
    notify(kind, text) {
      const id = noticeId++;
      set({ notices: [...get().notices.slice(-4), { id, kind, text }] });
      setTimeout(() => get().dismissNotice(id), kind === "error" ? 7000 : 4000);
    },
    dismissNotice(id) {
      set({ notices: get().notices.filter((n) => n.id !== id) });
    },

    attachController(ctrl) {
      detach();
      const fw = ctrl.firmware;
      set({
        controller: ctrl,
        machine: { ...ctrl.state },
        progress: { ...ctrl.progress },
        info: ctrl.info,
        connected: ctrl.connected,
        alarm: null,
        error: null,
        toolChange: null,
      });
      unsubs.push(
        ctrl.on("state", (s) => pushState({ ...s })),
        ctrl.on("progress", (p) => {
          const prev = get().progress;
          pushProgress({ ...p });
          // State transitions must never be lost to throttling.
          if (p.state !== prev.state) pushProgress.flush();
        }),
        ctrl.on("console", (e) => queueConsole(e)),
        ctrl.on("firmware", (info) => set({ info })),
        ctrl.on("alarm", (a) => {
          let message = a.message;
          if (!message) {
            try {
              message = alarmMessage(fw, a.code);
            } catch {
              message = String(a.code);
            }
          }
          set({ alarm: { code: a.code, message } });
        }),
        ctrl.on("error", (e) => {
          let message = e.message;
          if (!message) {
            try {
              message = errorMessage(fw, e.code);
            } catch {
              message = String(e.code);
            }
          }
          set({ error: { code: e.code, message, line: e.line } });
        }),
        ctrl.on("probe", (r) => set({ lastProbe: r })),
        ctrl.on("settings", (s) => set({ settings: s })),
        ctrl.on("toolChange", (tool) => set({ toolChange: tool })),
        ctrl.on("disconnect", (reason) => {
          pushState.flush();
          set({
            connected: false,
            connecting: false,
            machine: { ...get().machine, status: "Disconnected" },
          });
          if (reason) get().addConsole("warn", reason);
        }),
      );
    },

    async connect() {
      const { prefs, program } = get();
      if (get().connecting) return;
      set({ connecting: true });
      try {
        const fw: FirmwareType = prefs.transport === "simulator" ? "grbl" : prefs.firmware;
        const ctrl = createController(fw, { pollIntervalMs: Math.max(50, prefs.pollMs) });
        const transport =
          prefs.transport === "serial"
            ? new WebSerialTransport({ baudRate: prefs.baud })
            : prefs.transport === "websocket"
              ? new WebSocketTransport(prefs.wsUrl)
              : new SimulatorTransport({ firmware: "grbl" });
        get().attachController(ctrl);
        set({ machine: { ...emptyMachineState(), status: "Connecting" } });
        await ctrl.connect(transport);
        if (program) ctrl.loadProgram(program.lines);
        set({ connected: true, connecting: false, machine: { ...ctrl.state }, info: ctrl.info });
      } catch (e) {
        detach();
        set({
          connecting: false,
          connected: false,
          controller: null,
          machine: emptyMachineState(),
        });
        const msg = e instanceof Error ? e.message : String(e);
        get().notify("error", msg);
        get().addConsole("error", msg);
      }
    },

    async disconnect() {
      const c = get().controller;
      try {
        await c?.disconnect();
      } catch {
        /* ignore */
      }
      detach();
      set({
        controller: null,
        connected: false,
        connecting: false,
        machine: emptyMachineState(),
        progress: { ...emptyProgress(), totalLines: get().program?.lines.length ?? 0 },
        alarm: null,
        toolChange: null,
      });
    },

    async loadProgramText(name, text) {
      set({ programLoading: true });
      // Yield so the UI can show the loading state for very large files.
      await new Promise((r) => setTimeout(r, 0));
      const lines = text.split(/\r?\n/);
      if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
      let toolpath: Toolpath | null = null;
      let error: string | undefined;
      try {
        toolpath = interpret(text);
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      const program: ProgramInfo = { name, text, lines, toolpath, error, loadedAt: Date.now() };
      set({
        program,
        programLoading: false,
        selectedLine: 1,
        singleBlockLine: 1,
        progress: { ...emptyProgress(), totalLines: lines.length },
      });
      const c = get().controller;
      if (c && c.connected) {
        try {
          c.loadProgram(lines);
        } catch (e) {
          get().notify("error", e instanceof Error ? e.message : String(e));
        }
      }
    },

    clearProgram() {
      set({ program: null, selectedLine: 1, singleBlockLine: 1, progress: emptyProgress() });
      const c = get().controller;
      if (c?.connected) {
        try {
          c.loadProgram([]);
        } catch {
          /* ignore */
        }
      }
    },

    setSelectedLine(n) {
      set({ selectedLine: n });
    },
    setSingleBlock(on) {
      set({ singleBlock: on, singleBlockLine: get().selectedLine || 1 });
    },
    setCheckMode(on) {
      set({ checkMode: on });
    },
    clearConsole() {
      pendingConsole = [];
      set({ console: [] });
    },
    addConsole(direction, text) {
      queueConsole({ id: localConsoleId++, time: Date.now(), direction, text });
    },
    dismissAlarm() {
      set({ alarm: null });
    },
    dismissError() {
      set({ error: null });
    },
    clearToolChange() {
      set({ toolChange: null });
    },
    setHeightMap(heightMap) {
      set({ heightMap });
    },
    setSettings(settings) {
      set({ settings });
    },

    async act(fn, opts) {
      const c = get().controller;
      if (!c || !c.connected) {
        if (!opts?.quiet) get().notify("warn", translate(get().prefs.lang, "msg.notConnected"));
        return false;
      }
      try {
        await fn(c);
        return true;
      } catch (e) {
        // The controller already logs protocol errors to the console.
        get().notify("error", e instanceof Error ? e.message : String(e));
        return false;
      }
    },
  };
});

/* ------------------------------------------------------------------ */
/* Derived helpers                                                     */
/* ------------------------------------------------------------------ */

export function isJobActive(p: JobProgress): boolean {
  return p.state === "running" || p.state === "paused";
}

/** Axes to show in the DRO: XYZ plus any rotary axis the firmware reports. */
export function visibleAxes(info: FirmwareInfo | undefined, m: MachineState): Axis[] {
  const axes: Axis[] = ["x", "y", "z"];
  for (const a of ["a", "b", "c"] as const) {
    if (info?.axes?.includes(a) || m.mpos[a] !== undefined || m.wpos[a] !== undefined) axes.push(a);
  }
  return axes;
}

/** Can the machine accept manual motion (jog / MDI) right now? */
export function canManual(s: Pick<AppState, "connected" | "machine" | "progress">): boolean {
  if (!s.connected) return false;
  if (isJobActive(s.progress)) return false;
  return !["Run", "Alarm", "Disconnected", "Connecting", "Home", "Door"].includes(s.machine.status);
}

export const store = useStore;
