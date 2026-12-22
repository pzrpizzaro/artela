/**
 * Controller / protocol layer public API.
 */
import type { Controller, FirmwareType } from "../types";
import type { ControllerOptions } from "./BaseController";
import { FluidNCController, GrblController, GrblHalController, grblAlarmMessage, grblErrorMessage } from "./GrblController";
import { G2coreController, G2_ERRORS, G2_STAT } from "./G2coreController";
import { MarlinController } from "./MarlinController";
import { SMOOTHIE_ALARMS, SmoothieController } from "./SmoothieController";

export interface FirmwareDescriptor {
  type: FirmwareType;
  label: string;
  defaultBaud: number;
  description: string;
}

export const FIRMWARES: FirmwareDescriptor[] = [
  {
    type: "grbl",
    label: "GRBL 1.1",
    defaultBaud: 115200,
    description: "Arduino Uno/Nano + CNC shield, most 3018/3020 and other hobby boards (GRBL 1.1, also 0.9).",
  },
  {
    type: "grblhal",
    label: "grblHAL",
    defaultBaud: 115200,
    description: "32-bit GRBL: Teensy 4.1, STM32 (BTT, Flexi-HAL), ESP32, RP2040 and other boards.",
  },
  {
    type: "fluidnc",
    label: "FluidNC",
    defaultBaud: 115200,
    description: "ESP32 controllers running FluidNC (USB serial or WebSocket, e.g. ws://<ip>:81).",
  },
  {
    type: "smoothieware",
    label: "Smoothieware",
    defaultBaud: 115200,
    description: "Smoothieboard and LPC17xx boards running Smoothieware (grbl_mode).",
  },
  {
    type: "marlin",
    label: "Marlin",
    defaultBaud: 250000,
    description: "Marlin 2.x CNC / laser builds (line numbers + checksums, M114 position).",
  },
  {
    type: "g2core",
    label: "g2core / TinyG",
    defaultBaud: 115200,
    description: "g2core (Arduino Due, gQuintic) and TinyG in JSON mode.",
  },
];

export function createController(type: FirmwareType, options: ControllerOptions = {}): Controller {
  switch (type) {
    case "grbl":
      return new GrblController("grbl", options);
    case "grblhal":
      return new GrblHalController(options);
    case "fluidnc":
      return new FluidNCController(options);
    case "smoothieware":
      return new SmoothieController(options);
    case "marlin":
      return new MarlinController(options);
    case "g2core":
      return new G2coreController(options);
    default:
      throw new Error(`Unsupported firmware: ${type as string}`);
  }
}

/** Guess firmware from a startup banner / first lines; undefined if unknown. */
export function detectFirmware(text: string): FirmwareType | undefined {
  if (!text) return undefined;
  if (/FluidNC/i.test(text)) return "fluidnc";
  if (/grbl\s*hal/i.test(text)) return "grblhal";
  if (/\bGrbl\s+v?\d/i.test(text)) return "grbl";
  if (/Smoothie|Build version:.*Build date:/i.test(text)) return "smoothieware";
  if (/FIRMWARE_NAME:\s*Marlin|\bMarlin\b/i.test(text) || /^\s*start\s*$/m.test(text)) return "marlin";
  if (/g2core|tinyg|SYSTEM READY|"fv"\s*:|"fb"\s*:/i.test(text)) return "g2core";
  return undefined;
}

export function alarmMessage(fw: FirmwareType, code: number | string): string {
  switch (fw) {
    case "grbl":
    case "grblhal":
    case "fluidnc":
      return grblAlarmMessage(fw, code);
    case "smoothieware": {
      const key = Object.keys(SMOOTHIE_ALARMS).find((k) => String(code).toLowerCase().includes(k.toLowerCase()));
      return key ? SMOOTHIE_ALARMS[key] : String(code);
    }
    case "g2core": {
      const n = Number(code);
      if (G2_ERRORS[n] && n >= 18) return G2_ERRORS[n];
      return G2_STAT[n] ? `Machine ${G2_STAT[n].label.toLowerCase()}` : `Alarm ${code}`;
    }
    case "marlin":
      return typeof code === "string" && !/^\d+$/.test(code) ? code : `Marlin alarm ${code}`;
  }
  return String(code);
}

export function errorMessage(fw: FirmwareType, code: number | string): string {
  switch (fw) {
    case "grbl":
    case "grblhal":
    case "fluidnc":
      return grblErrorMessage(fw, code);
    case "g2core":
      return G2_ERRORS[Number(code)] ?? `Status code ${code}`;
    case "smoothieware":
    case "marlin":
      return String(code);
  }
  return String(code);
}

export { BaseController, ControllerError, type ControllerOptions, type JobPauseReason } from "./BaseController";
export { GrblController, GrblHalController, FluidNCController, parseGrblBanner, type GrblFamily } from "./GrblController";
export { SmoothieController } from "./SmoothieController";
export { MarlinController } from "./MarlinController";
export { G2coreController, parseG2Status, flattenG2Settings } from "./G2coreController";
export {
  RT,
  computeOverrideSteps,
  applyOverrideSteps,
  parseStatusReport,
  parseSettingLine,
  parseGcState,
  parseProbeReport,
  cleanGcodeLine,
  type GrblStatusReport,
} from "./grblProtocol";
export { marlinChecksum, marlinNumberedLine, parseM114, parseM503 } from "./marlinProtocol";
export { GRBL_ALARMS, GRBL_ERRORS, GRBL_SETTINGS, GRBLHAL_SETTINGS } from "./grblTables";
