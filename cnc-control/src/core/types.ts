/**
 * Axion CNC — shared contracts.
 *
 * This file is the single source of truth for the interfaces shared between
 * the G-code engine (src/core/gcode), the controller/protocol layer
 * (src/core/controllers + src/core/transports) and the UI (src/ui).
 * Change it only deliberately: every layer depends on it.
 */

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

export type Axis = "x" | "y" | "z" | "a" | "b" | "c";
export const LINEAR_AXES: readonly Axis[] = ["x", "y", "z"];
export const ALL_AXES: readonly Axis[] = ["x", "y", "z", "a", "b", "c"];

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Position on all axes. Rotary axes are optional (0 when absent). */
export interface AxisPosition extends Vec3 {
  a?: number;
  b?: number;
  c?: number;
}

export interface Bounds {
  min: Vec3;
  max: Vec3;
}

export type Units = "mm" | "inch";

/* ------------------------------------------------------------------ */
/* G-code engine                                                       */
/* ------------------------------------------------------------------ */

export interface GWord {
  letter: string; // upper-case letter, e.g. "G", "X"
  value: number;
}

export interface ParsedLine {
  /** 1-based line number in the source program. */
  lineNumber: number;
  /** Original text (untrimmed of nothing but line endings). */
  raw: string;
  /** Text with comments removed and whitespace normalised; "" if empty. */
  clean: string;
  words: GWord[];
  comment?: string;
  /** Parse error, if any (line still kept). */
  error?: string;
}

export type MotionKind = "rapid" | "feed" | "arc-cw" | "arc-ccw";

/** A single straight piece of the toolpath (arcs are tessellated). */
export interface ToolpathSegment {
  kind: MotionKind;
  from: AxisPosition;
  to: AxisPosition;
  /** 1-based source line that produced this segment. */
  lineNumber: number;
  /** Feed rate in mm/min (rapids use the machine rapid rate estimate). */
  feed: number;
  tool: number;
}

export interface ModalState {
  motion: "G0" | "G1" | "G2" | "G3" | "G38.2" | "G80";
  wcs: "G54" | "G55" | "G56" | "G57" | "G58" | "G59";
  plane: "G17" | "G18" | "G19";
  units: "G20" | "G21";
  distance: "G90" | "G91";
  arcDistance: "G90.1" | "G91.1";
  feedMode: "G93" | "G94";
  spindle: "M3" | "M4" | "M5";
  coolant: "M7" | "M8" | "M9" | "M7+M8";
  tool: number;
  feed: number;
  spindleSpeed: number;
}

export interface ToolpathStats {
  lineCount: number;
  motionLineCount: number;
  /** Bounds in mm of all motion (rapid + feed). */
  bounds: Bounds;
  /** Bounds in mm of cutting motion only. */
  cutBounds: Bounds;
  /** Total travel in mm. */
  rapidDistance: number;
  feedDistance: number;
  /** Estimated run time in seconds. */
  estimatedSeconds: number;
  toolsUsed: number[];
  feedRange: { min: number; max: number };
  spindleRange: { min: number; max: number };
  warnings: string[];
}

export interface Toolpath {
  segments: ToolpathSegment[];
  stats: ToolpathStats;
  /** Modal state at the end of the program. */
  finalState: ModalState;
}

export interface InterpretOptions {
  /** Max length of a chord when tessellating arcs, mm. Default 0.5 */
  arcResolution?: number;
  /** Rapid rate used for time estimation, mm/min. Default 5000 */
  rapidRate?: number;
  /** Starting position. Default origin. */
  start?: AxisPosition;
}

/* ------------------------------------------------------------------ */
/* Transports (byte pipes)                                             */
/* ------------------------------------------------------------------ */

export type TransportKind = "serial" | "websocket" | "simulator";

export interface Transport {
  readonly kind: TransportKind;
  readonly isOpen: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  /** Write raw text or bytes (realtime commands are single bytes). */
  write(data: string | Uint8Array): Promise<void>;
  /** Receive decoded text chunks (not necessarily whole lines). */
  onData(cb: (chunk: string) => void): () => void;
  onClose(cb: (reason?: string) => void): () => void;
}

export interface SerialOptions {
  baudRate: number; // 115200 default for GRBL/FluidNC/grblHAL; 250000 common for Marlin
}

/* ------------------------------------------------------------------ */
/* Controllers (firmware protocols)                                    */
/* ------------------------------------------------------------------ */

export type FirmwareType =
  | "grbl"
  | "grblhal"
  | "fluidnc"
  | "smoothieware"
  | "marlin"
  | "g2core";

export type MachineStatus =
  | "Disconnected"
  | "Connecting"
  | "Idle"
  | "Run"
  | "Hold"
  | "Jog"
  | "Alarm"
  | "Door"
  | "Check"
  | "Home"
  | "Sleep"
  | "Tool"
  | "Unknown";

export interface Overrides {
  feed: number; // percent, 100 = nominal
  rapid: number; // percent
  spindle: number; // percent
}

export interface MachineState {
  status: MachineStatus;
  /** Sub-state, e.g. Hold:0 / Door:1 */
  subState?: number;
  mpos: AxisPosition; // machine coordinates (mm)
  wpos: AxisPosition; // work coordinates (mm)
  wco: AxisPosition; // work coordinate offset
  feedRate: number; // actual, mm/min
  spindleSpeed: number; // actual, rpm
  overrides: Overrides;
  /** Input pins currently triggered, e.g. ["X","Y","Z","P","D","H","R","S"] */
  pins: string[];
  /** Planner blocks / RX bytes available, if reported. */
  buffer?: { planner: number; rx: number };
  modal: Partial<ModalState>;
  alarm?: { code: number | string; message: string };
  lastError?: { code: number | string; message: string };
  spindleOn: boolean;
  spindleDirection: "cw" | "ccw" | "off";
  floodCoolant: boolean;
  mistCoolant: boolean;
  /** Machine units the firmware reports in. */
  reportUnits: Units;
}

export interface FirmwareInfo {
  type: FirmwareType;
  version: string;
  /** Free-form banner/build info. */
  info?: string;
  axes: Axis[];
  capabilities: ControllerCapabilities;
}

export interface ControllerCapabilities {
  realtimeOverrides: boolean;
  jogCommand: boolean; // native $J= style jogging
  homing: boolean;
  probing: boolean;
  settings: boolean; // has a settings table ($$, M503...)
  toolChange: boolean;
  laserMode: boolean;
  checkMode: boolean;
}

export interface ControllerSetting {
  key: string; // "$110", "max_feed_rate", "M203" ...
  value: string;
  description?: string;
  units?: string;
  group?: string;
}

export interface JobProgress {
  state: "idle" | "running" | "paused" | "completed" | "stopped" | "error";
  /** Lines acknowledged (ok) by the controller. */
  linesAcked: number;
  /** Lines sent to the controller. */
  linesSent: number;
  totalLines: number;
  /** 1-based line currently being executed (approx: last acked + 1). */
  currentLine: number;
  startedAt?: number;
  elapsedMs: number;
  /** Remaining estimate in ms, if known. */
  remainingMs?: number;
}

export interface ConsoleEntry {
  id: number;
  time: number;
  direction: "tx" | "rx" | "info" | "error" | "warn";
  text: string;
}

export interface JogRequest {
  /** Relative distances, mm (or absolute if `absolute`). */
  axes: Partial<Record<Axis, number>>;
  feed: number; // mm/min
  absolute?: boolean;
  /** Machine coords (G53) instead of work coords. */
  machine?: boolean;
}

export interface ProbeRequest {
  axis: Axis;
  /** Direction: -1 toward negative, 1 toward positive. */
  direction: -1 | 1;
  maxDistance: number; // mm
  feed: number; // mm/min
  /** Thickness of touch plate; work zero set to this value at contact. */
  plateThickness?: number;
  retract?: number; // mm
}

export interface ProbeResult {
  success: boolean;
  position: AxisPosition; // machine coordinates at contact
}

export type OverrideKind = "feed" | "rapid" | "spindle";

export interface ControllerEvents {
  state: (state: MachineState) => void;
  console: (entry: ConsoleEntry) => void;
  progress: (progress: JobProgress) => void;
  firmware: (info: FirmwareInfo) => void;
  alarm: (alarm: { code: number | string; message: string }) => void;
  error: (err: { code: number | string; message: string; line?: number }) => void;
  probe: (result: ProbeResult) => void;
  settings: (settings: ControllerSetting[]) => void;
  /** M6 / tool change requested by program; job is paused until resume(). */
  toolChange: (tool: number) => void;
  disconnect: (reason?: string) => void;
}

/**
 * The public controller API the UI talks to.
 * One implementation per firmware family, all sharing a common base.
 */
export interface Controller {
  readonly firmware: FirmwareType;
  readonly state: MachineState;
  readonly info?: FirmwareInfo;
  readonly progress: JobProgress;

  connect(transport: Transport): Promise<void>;
  disconnect(): Promise<void>;
  readonly connected: boolean;

  /** Send one MDI line (queued behind any running job is NOT allowed: rejects while running). */
  sendCommand(line: string): Promise<void>;

  /* Job streaming */
  loadProgram(lines: string[]): void;
  /** Start from line (1-based, default 1). */
  start(fromLine?: number): Promise<void>;
  pause(): Promise<void>; // feed hold
  resume(): Promise<void>; // cycle start
  stop(): Promise<void>; // abort job + soft reset style stop

  /* Machine control */
  softReset(): Promise<void>;
  unlock(): Promise<void>;
  home(axes?: Axis[]): Promise<void>;
  jog(req: JogRequest): Promise<void>;
  jogCancel(): Promise<void>;
  setOverride(kind: OverrideKind, percent: number): Promise<void>;
  /** Set work zero for axes in current WCS (G10 L20 P0 ...). value default 0 */
  setWorkZero(axes: Axis[], value?: number): Promise<void>;
  goToWorkZero(axes?: Axis[]): Promise<void>;
  setSpindle(dir: "cw" | "ccw" | "off", rpm?: number): Promise<void>;
  setCoolant(kind: "flood" | "mist" | "off"): Promise<void>;
  probe(req: ProbeRequest): Promise<ProbeResult>;

  /* Settings */
  readSettings(): Promise<ControllerSetting[]>;
  writeSetting(key: string, value: string): Promise<void>;

  on<K extends keyof ControllerEvents>(event: K, cb: ControllerEvents[K]): () => void;
}

export function emptyMachineState(): MachineState {
  return {
    status: "Disconnected",
    mpos: { x: 0, y: 0, z: 0 },
    wpos: { x: 0, y: 0, z: 0 },
    wco: { x: 0, y: 0, z: 0 },
    feedRate: 0,
    spindleSpeed: 0,
    overrides: { feed: 100, rapid: 100, spindle: 100 },
    pins: [],
    modal: {},
    spindleOn: false,
    spindleDirection: "off",
    floodCoolant: false,
    mistCoolant: false,
    reportUnits: "mm",
  };
}

export function emptyProgress(): JobProgress {
  return {
    state: "idle",
    linesAcked: 0,
    linesSent: 0,
    totalLines: 0,
    currentLine: 0,
    elapsedMs: 0,
  };
}
