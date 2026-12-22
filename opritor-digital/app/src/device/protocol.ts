// Types mirroring PROTOCOL.md (binding contract). All positions in mm.

export type DeviceState = 'boot' | 'needsHoming' | 'homing' | 'idle' | 'moving' | 'jogging' | 'estop' | 'fault';

export type ErrCode = 'NOT_HOMED' | 'OUT_OF_RANGE' | 'ESTOP' | 'BUSY' | 'INTERLOCK' | 'BAD_REQUEST' | 'FAULT' | 'NOT_PRO' | 'AUTH';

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
  interlockEnabled: boolean;
  units: 'mm' | 'in';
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
  encoderMmPerCount: 0.005,
  maxFollowingError: 0.3,
  requireConfirm: true,
  interlockEnabled: false,
  units: 'mm',
};

export type AppMsg =
  | { t: 'hello'; id: number; app: string; ver: string; token?: string }
  | { t: 'home'; id: number }
  | { t: 'move'; id: number; pos: number; speed?: number }
  | { t: 'jog'; id: number; dist: number; speed?: number }
  | { t: 'jogStart'; id: number; dir: 1 | -1; speed?: number }
  | { t: 'jogStop'; id: number; dir?: 1 | -1 }
  | { t: 'stop'; id: number }
  | { t: 'estopReset'; id: number }
  | { t: 'setZero'; id: number; pos: number }
  | { t: 'getConfig'; id: number }
  | { t: 'setConfig'; id: number; cfg: Partial<DeviceConfig> }
  | { t: 'calibrate'; id: number; commanded: number; measured: number }
  | { t: 'ping'; id: number }
  | { t: 'license'; id: number; key: string }
  // Extension (not in PROTOCOL table): in-app confirmation of a pending move.
  // Firmware may reply BAD_REQUEST; the app then relies on the physical button.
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
  interlock: boolean;
  confirmRequired: boolean;
  /** optional diagnostics: supply voltage (V) and board temperature (°C) */
  vin?: number;
  temp?: number;
}

export interface AckMsg {
  t: 'ack';
  id: number;
  ok: boolean;
  err?: ErrCode;
  msg?: string;
  /** optional payload (e.g. cfg for getConfig) */
  cfg?: DeviceConfig;
}

export type EventName = 'arrived' | 'homed' | 'limit' | 'estop' | 'stall' | 'followingError' | 'confirmPressed';

export interface EventMsg {
  t: 'event';
  ev: EventName;
  data?: unknown;
}

export interface LogMsg {
  t: 'log';
  level: 'debug' | 'info' | 'warn' | 'error';
  msg: string;
}

export type DeviceMsg = InfoMsg | StatusMsg | AckMsg | EventMsg | LogMsg;
