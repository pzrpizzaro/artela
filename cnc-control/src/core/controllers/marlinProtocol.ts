/**
 * Marlin protocol helpers: line numbering + checksums, M114 and M503 parsing.
 * (M503 parsing is shared with Smoothieware, which prints the same format.)
 */
import type { AxisPosition, ControllerSetting } from "../types";

/** XOR checksum of every byte of `text` (the part before '*'). */
export function marlinChecksum(text: string): number {
  let cs = 0;
  for (let i = 0; i < text.length; i++) cs ^= text.charCodeAt(i) & 0xff;
  return cs & 0xff;
}

/** `N12 G1 X10*cs` as sent by Pronterface/OctoPrint. */
export function marlinNumberedLine(n: number, text: string): string {
  const prefix = `N${n} ${text}`;
  return `${prefix}*${marlinChecksum(prefix)}`;
}

/** Validate a numbered line (used by the fake firmware in tests). */
export function verifyNumberedLine(line: string): { n: number; text: string } | undefined {
  const m = /^N(\d+)\s(.*)\*(\d+)$/.exec(line);
  if (!m) return undefined;
  const prefix = line.slice(0, line.lastIndexOf("*"));
  if (marlinChecksum(prefix) !== Number(m[3])) return undefined;
  return { n: Number(m[1]), text: m[2] };
}

/** Parse `X:10.00 Y:0.00 Z:0.00 E:0.00 Count X:800 Y:0 Z:0` (also "ok C: X:..."). */
export function parseM114(line: string): AxisPosition | undefined {
  const head = line.split(/\bCount\b/)[0];
  const get = (axis: string) => {
    const m = new RegExp(`(?:^|\\s|:)${axis}:\\s*(-?\\d+(?:\\.\\d+)?)`).exec(head);
    return m ? Number(m[1]) : undefined;
  };
  const x = get("X");
  const y = get("Y");
  const z = get("Z");
  if (x === undefined || y === undefined || z === undefined) return undefined;
  const p: AxisPosition = { x, y, z };
  const a = get("A");
  if (a !== undefined) p.a = a;
  return p;
}

export const MARLIN_SETTING_DESCRIPTIONS: Record<string, { description: string; units?: string; group: string }> = {
  M92: { description: "Steps per unit", units: "steps/mm", group: "Motion" },
  M203: { description: "Maximum feedrates", units: "mm/s", group: "Motion" },
  M201: { description: "Maximum acceleration", units: "mm/s²", group: "Motion" },
  M204: { description: "Acceleration (P print, R retract, T travel)", units: "mm/s²", group: "Motion" },
  M205: { description: "Advanced: min segment time, min feedrates, jerk / junction deviation", group: "Motion" },
  M206: { description: "Home offset", units: "mm", group: "Homing" },
  M211: { description: "Software endstops", group: "Limits" },
  M851: { description: "Probe offset", units: "mm", group: "Probe" },
  M420: { description: "Bed leveling state", group: "Leveling" },
  M906: { description: "Stepper driver current", units: "mA", group: "Drivers" },
  M907: { description: "Digital motor current", group: "Drivers" },
  M913: { description: "Hybrid threshold", units: "mm/s", group: "Drivers" },
  M914: { description: "StallGuard threshold", group: "Drivers" },
  M569: { description: "Stepper driver mode (stealthChop)", group: "Drivers" },
  M301: { description: "Hotend PID", group: "Temperature" },
  M304: { description: "Bed PID", group: "Temperature" },
  M145: { description: "Material heatup preset", group: "Temperature" },
  M149: { description: "Temperature units", group: "Temperature" },
  M200: { description: "Filament diameter", units: "mm", group: "Extruder" },
  M900: { description: "Linear advance K", group: "Extruder" },
  M217: { description: "Tool change parameters", group: "Tool change" },
  M218: { description: "Hotend offset", units: "mm", group: "Tool change" },
  M413: { description: "Power-loss recovery", group: "General" },
  M250: { description: "LCD contrast", group: "General" },
  M22: { description: "SD card", group: "General" },
  G21: { description: "Units (G21 = mm)", group: "General" },
  // Smoothieware M503 output
  M208: { description: "Axis max travel / homing offset", units: "mm", group: "Homing" },
  M221: { description: "Flow rate", units: "%", group: "Extruder" },
  M220: { description: "Feed rate override", units: "%", group: "Motion" },
  M306: { description: "Homing offset (absolute)", units: "mm", group: "Homing" },
  M305: { description: "Thermistor parameters", group: "Temperature" },
  M500: { description: "Saved config-override", group: "General" },
};

/**
 * Parse M503 output lines (`echo:  M92 X80.00 Y80.00 Z400.00`, `;comments`)
 * into settings. Key = command (made unique with its first word when repeated).
 */
export function parseM503(lines: string[]): ControllerSetting[] {
  const out: ControllerSetting[] = [];
  const seen = new Set<string>();
  let lastComment: string | undefined;
  for (const raw of lines) {
    let l = raw.trim().replace(/^echo:\s*/i, "");
    if (!l) continue;
    if (l.startsWith(";")) {
      lastComment = l.replace(/^;\s*/, "").replace(/:$/, "");
      continue;
    }
    l = l.replace(/\s*;.*$/, "");
    const m = /^([GM]\d+(?:\.\d+)?)\s*(.*)$/i.exec(l);
    if (!m) continue;
    const cmd = m[1].toUpperCase();
    let key = cmd;
    let value = m[2].trim();
    if (seen.has(key)) {
      const first = value.split(/\s+/)[0];
      key = `${cmd} ${first}`;
      value = value.slice(first.length).trim();
    }
    seen.add(key);
    const meta = MARLIN_SETTING_DESCRIPTIONS[cmd];
    out.push({ key, value, description: meta?.description ?? lastComment, units: meta?.units, group: meta?.group ?? "Other" });
  }
  return out;
}
