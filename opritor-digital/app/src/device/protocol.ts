// Types mirroring PROTOCOL.md (binding contract). All positions in mm.

export type MountSide = 'left' | 'right';

export type DeviceState = 'boot' | 'needsHoming' | 'homing' | 'idle' | 'moving' | 'jogging' | 'estop' | 'fault';

export type ErrCode = 'NOT_HOMED' | 'OUT_OF_RANGE' | 'ESTOP' | 'BUSY' | 'BAD_REQUEST' | 'FAULT' | 'NOT_PRO' | 'AUTH';

export interface DeviceConfig {
  stepsPerMm: number;
  maxSpeed: number;
  accel: number;
  homingSpeed: number;
  homingDir: number;
  homeOffset: number;
  minPos: number;
  maxPos: number;
  backlash: number;
  approachDir: number;
  approachDist: number;
  invertDir: boolean;
  motorCurrent: number;
  microsteps: number;
  useEncoder: boolean;
  encoderMmPerCount: number;
  maxFollowingError: number;
  requireConfirm: boolean;
  units: 'mm' | 'in';
  /** v1.1: stop installed left or right of the blade — opaque display setting, does not change motion. Older firmware may not send it. */
  installSide?: MountSide;
  // --- PROTOCOL v1 extensions (optional: older firmware may not send them) ---
  /** workshop Wi-Fi network (empty = AP only) */
  staSsid?: string;
  /** write-only: read back as "********" when set */
  staPass?: string;
  /** device password = pairing token (empty = label password); read back masked */
  apPass?: string;
  tempComp?: boolean;
  tempCal?: number;
  stallGuard?: boolean;
  stallThreshold?: number;
}

export const DEFAULT_CONFIG: DeviceConfig = {
  stepsPerMm: 80,
  maxSpeed: 250,
  accel: 800,
  homingSpeed: 40,
  homingDir: -1,
  // Hardware defaults: the stop face cannot get closer than ~130 mm to the blade
  homeOffset: 130,
  minPos: 130,
  maxPos: 2130,
  backlash: 0.05,
  approachDir: -1,
  approachDist: 2,
  invertDir: false,
  motorCurrent: 900,
  microsteps: 16,
  useEncoder: false,
  encoderMmPerCount: 0.001953125,
  maxFollowingError: 0.3,
  requireConfirm: false,
  units: 'mm',
  installSide: 'left',
  staSsid: '',
  staPass: '',
  apPass: '',
  tempComp: false,
  tempCal: 20,
  stallGuard: false,
  stallThreshold: 60,
};

/** Protocol version this app implements (info.proto). */
export const PROTOCOL_VERSION = 1;

/** Encoder scale presets (mm per quadrature count). */
export const ENCODER_PRESETS = [
  { id: 'as5311', mmPerCount: 0.001953125 },
  { id: 'dro5um', mmPerCount: 0.005 },
] as const;

export type AppMsg =
  | { t: 'hello'; id: number; app: string; ver: string; token?: string }
  | { t: 'home'; id: number }
  | { t: 'move'; id: number; pos: number; speed?: number }
  | { t: 'jog'; id: number; dist: number; speed?: number }
  | { t: 'jogStart'; id: number; dir: 1 | -1; speed?: number }
  | { t: 'jogStop'; id: number; dir?: 1 | -1 }
  | { t: 'stop'; id: number }
  | { t: 'estop'; id: number }
  | { t: 'estopReset'; id: number }
  | { t: 'getLog'; id: number }
  | { t: 'setZero'; id: number; pos: number }
  | { t: 'getConfig'; id: number }
  | { t: 'setConfig'; id: number; cfg: Partial<DeviceConfig> }
  | { t: 'calibrate'; id: number; commanded: number; measured: number }
  | { t: 'ping'; id: number }
  | { t: 'license'; id: number; key: string }
  // In-app confirmation of a pending move (same as the physical CONFIRM button).
  // Older firmware may reply BAD_REQUEST; the app then relies on the physical button.
  | { t: 'confirm'; id: number };

export type AppMsgType = AppMsg['t'];
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type AppCommand = DistOmit<AppMsg, 'id'>;

export interface InfoMsg {
  t: 'info';
  fw: string;
  hw: string;
  chipId: string;
  pro: boolean;
  /** protocol version (1); missing on pre-v1 firmware */
  proto?: number;
  cfg: DeviceConfig;
}

export interface StatusMsg {
  t: 'status';
  state: DeviceState;
  pos: number;
  target: number | null;
  homed: boolean;
  encPos?: number;
  err?: number;
  confirmRequired: boolean;
  /** optional diagnostics: supply voltage (V) and board temperature (°C) */
  vin?: number;
  temp?: number;
  /** reason of the fault / E-STOP (only in states fault/estop) */
  msg?: string;
}

export interface AckMsg {
  t: 'ack';
  /** null when the request had no id (e.g. invalid JSON) */
  id: number;
  ok: boolean;
  err?: ErrCode;
  msg?: string;
  /** optional payload (e.g. cfg for getConfig) */
  cfg?: DeviceConfig;
}

export type EventName = 'arrived' | 'homed' | 'limit' | 'estop' | 'stall' | 'followingError' | 'confirmPressed';

/**
 * Event payloads (PROTOCOL v1): arrived/homed {pos}, limit {sw:'far'|'home', pos},
 * estop {src:'hw'|'sw'}, stall {src, pos}, followingError {err}, confirmPressed {pending}.
 */
export interface EventData {
  pos?: number;
  sw?: 'far' | 'home';
  src?: string;
  err?: number;
  pending?: boolean;
}

export interface EventMsg {
  t: 'event';
  ev: EventName;
  data?: EventData;
}

/** Reply to getLog: persistent safety log of the board (oldest first). */
export interface SafetyLogMsg {
  t: 'safetyLog';
  entries: string[];
}

export interface LogMsg {
  t: 'log';
  level: 'debug' | 'info' | 'warn' | 'error';
  msg: string;
}

export type DeviceMsg = InfoMsg | StatusMsg | AckMsg | EventMsg | LogMsg | SafetyLogMsg;
