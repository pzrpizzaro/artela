/**
 * Pure parsing / encoding helpers for the GRBL protocol family
 * (GRBL 0.9/1.1, grblHAL, FluidNC; Smoothieware reuses the status format).
 */
import type { AxisPosition, MachineStatus, ModalState, OverrideKind } from "../types";

export const RT = {
  STATUS: 0x3f, // ?
  FEED_HOLD: 0x21, // !
  CYCLE_START: 0x7e, // ~
  RESET: 0x18, // ctrl-x
  SAFETY_DOOR: 0x84,
  JOG_CANCEL: 0x85,
  FEED_OV_RESET: 0x90,
  FEED_OV_COARSE_PLUS: 0x91,
  FEED_OV_COARSE_MINUS: 0x92,
  FEED_OV_FINE_PLUS: 0x93,
  FEED_OV_FINE_MINUS: 0x94,
  RAPID_OV_RESET: 0x95,
  RAPID_OV_MEDIUM: 0x96,
  RAPID_OV_LOW: 0x97,
  SPINDLE_OV_RESET: 0x99,
  SPINDLE_OV_COARSE_PLUS: 0x9a,
  SPINDLE_OV_COARSE_MINUS: 0x9b,
  SPINDLE_OV_FINE_PLUS: 0x9c,
  SPINDLE_OV_FINE_MINUS: 0x9d,
  SPINDLE_STOP: 0x9e,
  FLOOD_TOGGLE: 0xa0,
  MIST_TOGGLE: 0xa1,
} as const;

export interface GrblStatusReport {
  status: MachineStatus;
  /** Raw state name as reported, e.g. "Hold". */
  rawState: string;
  subState?: number;
  mpos?: AxisPosition;
  wpos?: AxisPosition;
  wco?: AxisPosition;
  feed?: number;
  spindle?: number;
  overrides?: { feed: number; rapid: number; spindle: number };
  /** Accessory flags "SCFM"; "" when Ov is present without A (=all off); undefined if unknown. */
  accessories?: string;
  pins?: string[];
  buffer?: { planner: number; rx: number };
  lineNumber?: number;
  tool?: number;
}

const STATUS_NAMES: MachineStatus[] = ["Idle", "Run", "Hold", "Jog", "Alarm", "Door", "Check", "Home", "Sleep", "Tool"];

export function mapStatusName(name: string): MachineStatus {
  const n = name.trim();
  const found = STATUS_NAMES.find((s) => s.toLowerCase() === n.toLowerCase());
  if (found) return found;
  if (/^queue$/i.test(n)) return "Run"; // GRBL 0.8 / Smoothie
  return "Unknown";
}

/** Parse "1.000,2.000,3.000[,a[,b[,c]]]" into a position. */
export function parseAxes(text: string): AxisPosition | undefined {
  const nums = text.split(",").map((s) => Number(s.trim()));
  if (nums.length < 1 || nums.some((n) => !Number.isFinite(n))) return undefined;
  const p: AxisPosition = { x: nums[0] ?? 0, y: nums[1] ?? 0, z: nums[2] ?? 0 };
  if (nums.length > 3) p.a = nums[3];
  if (nums.length > 4) p.b = nums[4];
  if (nums.length > 5) p.c = nums[5];
  return p;
}

/**
 * Parse a status report:
 *  - GRBL 1.1 / grblHAL / FluidNC / new Smoothie: `<Idle|MPos:0.000,0.000,0.000|FS:0,0|WCO:...>`
 *  - GRBL 0.9 / legacy Smoothie: `<Idle,MPos:0.000,0.000,0.000,WPos:0.000,0.000,0.000>`
 */
export function parseStatusReport(line: string): GrblStatusReport | undefined {
  const m = /^<(.*)>$/.exec(line.trim());
  if (!m) return undefined;
  const body = m[1];
  if (body.includes("|")) {
    const fields = body.split("|");
    const [stateName, sub] = fields[0].split(":");
    const r: GrblStatusReport = { status: mapStatusName(stateName), rawState: stateName };
    if (sub !== undefined && sub !== "" && Number.isFinite(Number(sub))) r.subState = Number(sub);
    let sawOv = false;
    let sawA = false;
    for (const f of fields.slice(1)) {
      const idx = f.indexOf(":");
      const key = idx >= 0 ? f.slice(0, idx) : f;
      const val = idx >= 0 ? f.slice(idx + 1) : "";
      switch (key) {
        case "MPos":
          r.mpos = parseAxes(val);
          break;
        case "WPos":
          r.wpos = parseAxes(val);
          break;
        case "WCO":
          r.wco = parseAxes(val);
          break;
        case "FS": {
          const [f1, s1] = val.split(",").map(Number);
          r.feed = f1;
          r.spindle = s1;
          break;
        }
        case "F": {
          // F:feed or (Smoothie) F:feed,override
          const parts = val.split(",").map(Number);
          r.feed = parts[0];
          break;
        }
        case "S":
          r.spindle = Number(val);
          break;
        case "Ov": {
          const [a, b, c] = val.split(",").map(Number);
          r.overrides = { feed: a, rapid: b, spindle: c };
          sawOv = true;
          break;
        }
        case "A":
          r.accessories = val;
          sawA = true;
          break;
        case "Pn":
          r.pins = val.split("");
          break;
        case "Bf": {
          const [p, rx] = val.split(",").map(Number);
          r.buffer = { planner: p, rx };
          break;
        }
        case "Ln":
          r.lineNumber = Number(val);
          break;
        case "T":
          r.tool = Number(val);
          break;
      }
    }
    if (sawOv && !sawA) r.accessories = "";
    return r;
  }
  // legacy comma format
  const firstComma = body.indexOf(",");
  const stateName = firstComma >= 0 ? body.slice(0, firstComma) : body;
  const r: GrblStatusReport = { status: mapStatusName(stateName), rawState: stateName };
  const re = /(MPos|WPos|WCO|Buf|RX|F|S|Ln):([-\d.,]+?)(?=,(?:[A-Za-z]+:)|$)/g;
  const rest = firstComma >= 0 ? body.slice(firstComma + 1) : "";
  let mm: RegExpExecArray | null;
  while ((mm = re.exec(rest))) {
    const [, key, val] = mm;
    if (key === "MPos") r.mpos = parseAxes(val);
    else if (key === "WPos") r.wpos = parseAxes(val);
    else if (key === "WCO") r.wco = parseAxes(val);
    else if (key === "F") r.feed = Number(val.split(",")[0]);
    else if (key === "S") r.spindle = Number(val);
    else if (key === "Ln") r.lineNumber = Number(val);
  }
  return r;
}

export interface SettingLine {
  key: string;
  value: string;
}

/** `$110=5000.000` → {key:"$110", value:"5000.000"}; also FluidNC `$/axes/x/max_rate_mm_per_min=5000`. */
export function parseSettingLine(line: string): SettingLine | undefined {
  const m = /^(\$[^=\s]+)=(.*?)\s*(?:\(.*\))?$/.exec(line.trim());
  if (!m) return undefined;
  if (/^\$N\d$/i.test(m[1])) return undefined; // startup lines are not settings
  return { key: m[1], value: m[2] };
}

/** `[GC:G0 G54 G17 G21 G90 G94 M5 M9 T0 F0 S0]` (also Smoothie `[G0 G54 ...]`). */
export function parseGcState(line: string): Partial<ModalState> | undefined {
  const m = /^\[(?:GC:)?((?:[GMTFS]\d[\d.]*\s*)+)\]$/.exec(line.trim());
  if (!m) return undefined;
  const modal: Partial<ModalState> = {};
  let mist = false;
  let flood = false;
  let sawCoolant = false;
  for (const w of m[1].trim().split(/\s+/)) {
    const letter = w[0];
    const num = w.slice(1);
    const v = Number(num);
    if (letter === "G") {
      const g = `G${num}`;
      if (["G0", "G1", "G2", "G3", "G38.2", "G80"].includes(g)) modal.motion = g as ModalState["motion"];
      else if (/^G38\.[345]$/.test(g)) modal.motion = "G38.2";
      else if (/^G5[4-9]$/.test(g)) modal.wcs = g as ModalState["wcs"];
      else if (["G17", "G18", "G19"].includes(g)) modal.plane = g as ModalState["plane"];
      else if (g === "G20" || g === "G21") modal.units = g;
      else if (g === "G90" || g === "G91") modal.distance = g;
      else if (g === "G90.1" || g === "G91.1") modal.arcDistance = g;
      else if (g === "G93" || g === "G94") modal.feedMode = g;
    } else if (letter === "M") {
      if (v === 3 || v === 4 || v === 5) modal.spindle = `M${v}` as ModalState["spindle"];
      else if (v === 7) (mist = true), (sawCoolant = true);
      else if (v === 8) (flood = true), (sawCoolant = true);
      else if (v === 9) sawCoolant = true;
    } else if (letter === "T") modal.tool = v;
    else if (letter === "F") modal.feed = v;
    else if (letter === "S") modal.spindleSpeed = v;
  }
  if (sawCoolant) modal.coolant = mist && flood ? "M7+M8" : mist ? "M7" : flood ? "M8" : "M9";
  return modal;
}

export interface ProbeReport {
  position: AxisPosition;
  success: boolean;
}

/** `[PRB:1.000,2.000,-3.000:1]` */
export function parseProbeReport(line: string): ProbeReport | undefined {
  const m = /^\[PRB:([-\d.,\s]+):([01])\]$/.exec(line.trim());
  if (!m) return undefined;
  const position = parseAxes(m[1]);
  if (!position) return undefined;
  return { position, success: m[2] === "1" };
}

/** `[G54:0.000,0.000,0.000]`, `[G92:...]`, `[TLO:0.000]` etc. */
export function parseParamReport(line: string): { name: string; value: AxisPosition | number } | undefined {
  const m = /^\[(G5[4-9]|G28|G30|G92|TLO):([-\d.,\s]+)\]$/.exec(line.trim());
  if (!m) return undefined;
  if (m[1] === "TLO") return { name: "TLO", value: Number(m[2]) };
  const p = parseAxes(m[2]);
  return p ? { name: m[1], value: p } : undefined;
}

/**
 * Compute the realtime byte sequence that moves an override from `current`
 * to `target` percent. Chooses the shorter of "step from current" and
 * "reset to 100% then step". Feed/spindle are clamped to 10..200 %;
 * rapid snaps to 25/50/100 %.
 */
export function computeOverrideSteps(kind: OverrideKind, current: number, target: number): number[] {
  if (kind === "rapid") {
    const t = target <= 37 ? 25 : target < 75 ? 50 : 100;
    if (t === current) return [];
    return [t === 100 ? RT.RAPID_OV_RESET : t === 50 ? RT.RAPID_OV_MEDIUM : RT.RAPID_OV_LOW];
  }
  const codes =
    kind === "feed"
      ? { reset: RT.FEED_OV_RESET, cp: RT.FEED_OV_COARSE_PLUS, cm: RT.FEED_OV_COARSE_MINUS, fp: RT.FEED_OV_FINE_PLUS, fm: RT.FEED_OV_FINE_MINUS }
      : {
          reset: RT.SPINDLE_OV_RESET,
          cp: RT.SPINDLE_OV_COARSE_PLUS,
          cm: RT.SPINDLE_OV_COARSE_MINUS,
          fp: RT.SPINDLE_OV_FINE_PLUS,
          fm: RT.SPINDLE_OV_FINE_MINUS,
        };
  const t = Math.max(10, Math.min(200, Math.round(target)));
  const cur = Math.max(10, Math.min(200, Math.round(current)));
  const steps = (from: number): number[] => {
    const diff = t - from;
    const out: number[] = [];
    const tens = Math.trunc(Math.abs(diff) / 10);
    const ones = Math.abs(diff) % 10;
    for (let i = 0; i < tens; i++) out.push(diff > 0 ? codes.cp : codes.cm);
    for (let i = 0; i < ones; i++) out.push(diff > 0 ? codes.fp : codes.fm);
    return out;
  };
  const direct = steps(cur);
  if (t === 100) return cur === 100 ? [] : direct.length <= 1 ? direct : [codes.reset];
  const viaReset = [codes.reset, ...steps(100)];
  return viaReset.length < direct.length ? viaReset : direct;
}

/** Simulate a sequence of override bytes (used for tests and optimistic UI updates). */
export function applyOverrideSteps(kind: OverrideKind, current: number, bytes: number[]): number {
  let v = current;
  const clamp = (x: number) => Math.max(10, Math.min(200, x));
  for (const b of bytes) {
    if (kind === "feed") {
      if (b === RT.FEED_OV_RESET) v = 100;
      else if (b === RT.FEED_OV_COARSE_PLUS) v = clamp(v + 10);
      else if (b === RT.FEED_OV_COARSE_MINUS) v = clamp(v - 10);
      else if (b === RT.FEED_OV_FINE_PLUS) v = clamp(v + 1);
      else if (b === RT.FEED_OV_FINE_MINUS) v = clamp(v - 1);
    } else if (kind === "spindle") {
      if (b === RT.SPINDLE_OV_RESET) v = 100;
      else if (b === RT.SPINDLE_OV_COARSE_PLUS) v = clamp(v + 10);
      else if (b === RT.SPINDLE_OV_COARSE_MINUS) v = clamp(v - 10);
      else if (b === RT.SPINDLE_OV_FINE_PLUS) v = clamp(v + 1);
      else if (b === RT.SPINDLE_OV_FINE_MINUS) v = clamp(v - 1);
    } else {
      if (b === RT.RAPID_OV_RESET) v = 100;
      else if (b === RT.RAPID_OV_MEDIUM) v = 50;
      else if (b === RT.RAPID_OV_LOW) v = 25;
    }
  }
  return v;
}

/** Format a number for G-code: up to 4 decimals, no exponent, no trailing zeros. */
export function fmtNum(n: number): string {
  const s = (Math.round(n * 10000) / 10000).toFixed(4);
  const t = s.replace(/\.?0+$/, "");
  return t === "-0" ? "0" : t;
}

/** Strip comments and normalise whitespace of a G-code line. */
export function cleanGcodeLine(raw: string): string {
  let out = "";
  let depth = 0;
  for (const ch of raw) {
    if (depth > 0) {
      if (ch === ")") depth--;
      continue;
    }
    if (ch === "(") {
      depth++;
      continue;
    }
    if (ch === ";") break;
    out += ch;
  }
  out = out.replace(/\s+/g, " ").trim();
  if (out === "%") return "";
  return out;
}
