/**
 * G-code interpreter: walks parsed lines, tracks the full modal state and
 * produces a tessellated toolpath plus statistics.
 *
 * Coordinate frame of the output: positions are expressed in the frame that
 * was active at program start (all work offsets zero), i.e. "machine"
 * coordinates relative to `opts.start`'s frame. For the common program that
 * never changes offsets this is identical to program (work) coordinates.
 * G10/G92/G54..G59 offset changes are tracked so that subsequent moves land
 * where the machine would really move them, and G53/G28/G30 moves are
 * expressed consistently in the same frame.
 *
 * Segment `from` objects are shared with the previous segment's `to` to keep
 * allocations low: treat segment positions as immutable.
 */
import type {
  AxisPosition,
  Bounds,
  InterpretOptions,
  ModalState,
  MotionKind,
  ParsedLine,
  Toolpath,
  ToolpathSegment,
} from "../types";
import { parseProgram, type GcodeLine } from "./parser";

export type CannedCycle = "G73" | "G81" | "G82" | "G83";

/** ModalState plus details the shared type has no room for. */
export interface GcodeModalState extends ModalState {
  /** Active canned cycle (when set, `motion` reads "G80"). */
  cannedCycle?: CannedCycle;
  /** Canned cycle retract mode. */
  retractMode: "G98" | "G99";
}

export interface GcodeInterpretOptions extends InterpretOptions {
  /** Skip lines starting with `/` (block delete switch on). Default false. */
  blockDelete?: boolean;
  /** Maximum number of warnings kept (a summary line is added). Default 200. */
  maxWarnings?: number;
}

export interface GcodeToolpath extends Toolpath {
  finalState: GcodeModalState;
}

const TWO_PI = Math.PI * 2;
const INCH = 25.4;
/** Clearance used by peck drilling (G83) and chip-break retract (G73), mm. */
export const PECK_CLEARANCE = 0.25;
const MAX_ARC_SEGMENTS = 100000;

export function initialModalState(): ModalState {
  return {
    motion: "G0",
    wcs: "G54",
    plane: "G17",
    units: "G21",
    distance: "G90",
    arcDistance: "G91.1",
    feedMode: "G94",
    spindle: "M5",
    coolant: "M9",
    tool: 0,
    feed: 0,
    spindleSpeed: 0,
  };
}

const WCS_NAMES = ["G54", "G55", "G56", "G57", "G58", "G59"] as const;

// Motion codes (G value * 10)
const MOT_RAPID = 0;
const MOT_FEED = 10;
const MOT_CW = 20;
const MOT_CCW = 30;
const MOT_PROBE = 382;
const MOT_G81 = 810;
const MOT_G82 = 820;
const MOT_G83 = 830;
const MOT_G73 = 730;

function isCycle(m: number): boolean {
  return m === MOT_G81 || m === MOT_G82 || m === MOT_G83 || m === MOT_G73;
}

// Bit masks for axis words
const AX_LETTERS = "XYZABC";

/** Plane axis mapping: [first, second, linear]. */
const PLANES: Record<ModalState["plane"], [number, number, number]> = {
  G17: [0, 1, 2],
  G18: [2, 0, 1],
  G19: [1, 2, 0],
};

function fmtCode(letter: string, code10: number): string {
  return code10 % 10 === 0 ? `${letter}${code10 / 10}` : `${letter}${(code10 / 10).toFixed(1)}`;
}

class Interpreter {
  // options
  private readonly res: number;
  private readonly rapidRate: number;
  private readonly blockDeleteOn: boolean;
  private readonly maxWarnings: number;

  // modal
  private motion = MOT_RAPID;
  private wcsIndex = 0;
  private plane: ModalState["plane"] = "G17";
  private inch = false;
  private incremental = false;
  private arcAbsolute = false;
  private inverseTime = false;
  private spindle: ModalState["spindle"] = "M5";
  private mist = false;
  private flood = false;
  private tool = 0;
  private pendingTool = 0;
  private feedRaw = 0; // in program units/min (G94)
  private spindleSpeed = 0;
  private retractG98 = true;

  // canned cycle sticky values (mm, raw meaning depends on G90/G91)
  private cycR = NaN;
  private cycZ = NaN;
  private cycQ = 0;
  private cycP = 0;
  private cycOldZ = 0;

  // positions (machine frame, mm / deg)
  private readonly pos = new Float64Array(6);
  private readonly wcs: Float64Array[] = [];
  private readonly g92 = new Float64Array(6);
  private g92Active = false;
  private readonly home28 = new Float64Array(6);
  private readonly home30 = new Float64Array(6);
  private useRotary = false;
  private cur: AxisPosition;

  // per-line scratch
  private readonly ax = new Float64Array(6);
  private axMask = 0;
  private readonly ijk = new Float64Array(3);
  private ijkMask = 0;
  private readonly tgt = new Float64Array(6);
  private readonly gcodes: number[] = [];
  private readonly mcodes: number[] = [];

  // output
  readonly segments: ToolpathSegment[] = [];
  private rapidDistance = 0;
  private feedDistance = 0;
  private seconds = 0;
  private motionLines = 0;
  private lineProducedMotion = false;
  private readonly tools = new Set<number>();
  private feedMin = Infinity;
  private feedMax = -Infinity;
  private sMin = Infinity;
  private sMax = -Infinity;
  private bMinX = Infinity;
  private bMinY = Infinity;
  private bMinZ = Infinity;
  private bMaxX = -Infinity;
  private bMaxY = -Infinity;
  private bMaxZ = -Infinity;
  private cMinX = Infinity;
  private cMinY = Infinity;
  private cMinZ = Infinity;
  private cMaxX = -Infinity;
  private cMaxY = -Infinity;
  private cMaxZ = -Infinity;
  private readonly warnings: string[] = [];
  private suppressedWarnings = 0;
  private readonly warnedKeys = new Set<string>();
  private lastF0Line = -1;
  private ended = false;
  private warnedAfterEnd = false;

  constructor(opts: GcodeInterpretOptions) {
    this.res = opts.arcResolution && opts.arcResolution > 0 ? opts.arcResolution : 0.5;
    this.rapidRate = opts.rapidRate && opts.rapidRate > 0 ? opts.rapidRate : 5000;
    this.blockDeleteOn = !!opts.blockDelete;
    this.maxWarnings = opts.maxWarnings ?? 200;
    for (let k = 0; k < 6; k++) this.wcs.push(new Float64Array(6));
    const s = opts.start;
    if (s) {
      this.pos[0] = s.x || 0;
      this.pos[1] = s.y || 0;
      this.pos[2] = s.z || 0;
      this.pos[3] = s.a || 0;
      this.pos[4] = s.b || 0;
      this.pos[5] = s.c || 0;
      if (s.a !== undefined || s.b !== undefined || s.c !== undefined) this.useRotary = true;
    }
    this.cur = this.point(this.pos);
  }

  /* ------------------------------ helpers ------------------------------ */

  private point(p: ArrayLike<number>): AxisPosition {
    if (this.useRotary) return { x: p[0], y: p[1], z: p[2], a: p[3], b: p[4], c: p[5] };
    return { x: p[0], y: p[1], z: p[2] };
  }

  warn(msg: string): void {
    if (this.warnings.length < this.maxWarnings) this.warnings.push(msg);
    else this.suppressedWarnings++;
  }

  private warnOnce(key: string, msg: string): void {
    if (this.warnedKeys.has(key)) return;
    this.warnedKeys.add(key);
    this.warn(msg);
  }

  /** Effective work offset of an axis (machine = work + offset). */
  private off(k: number): number {
    return this.wcs[this.wcsIndex][k] + (this.g92Active ? this.g92[k] : 0);
  }

  private uf(k: number): number {
    return k < 3 && this.inch ? INCH : 1;
  }

  /** Current feed in mm/min (G94). */
  private feedMm(): number {
    return this.inch ? this.feedRaw * INCH : this.feedRaw;
  }

  /** Fill this.tgt with the programmed target (machine frame). */
  private computeTarget(machine: boolean): void {
    const t = this.tgt;
    const p = this.pos;
    for (let k = 0; k < 6; k++) {
      if (this.axMask & (1 << k)) {
        const v = this.ax[k] * this.uf(k);
        if (machine) t[k] = v;
        else if (this.incremental) t[k] = p[k] + v;
        else t[k] = v + this.off(k);
      } else t[k] = p[k];
    }
  }

  /* ------------------------------ emit ------------------------------ */

  private emit(kind: MotionKind, line: number, feed: number, t: ArrayLike<number>): void {
    const p = this.pos;
    const dx = t[0] - p[0];
    const dy = t[1] - p[1];
    const dz = t[2] - p[2];
    const da = t[3] - p[3];
    const db = t[4] - p[4];
    const dc = t[5] - p[5];
    if (dx === 0 && dy === 0 && dz === 0 && da === 0 && db === 0 && dc === 0) return;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const travel = len > 0 ? len : Math.sqrt(da * da + db * db + dc * dc);
    const from = this.cur;
    if (this.segments.length === 0) this.addBounds(from.x, from.y, from.z);
    for (let k = 0; k < 6; k++) p[k] = t[k];
    const to = this.point(p);
    this.addBounds(to.x, to.y, to.z);
    if (kind === "rapid") {
      this.rapidDistance += len;
      this.seconds += (travel / this.rapidRate) * 60;
    } else {
      this.feedDistance += len;
      if (feed > 0) {
        this.seconds += (travel / feed) * 60;
        if (feed < this.feedMin) this.feedMin = feed;
        if (feed > this.feedMax) this.feedMax = feed;
      } else if (this.lastF0Line !== line) {
        this.lastF0Line = line;
        this.warn(`Line ${line}: feed move with zero feed rate (F0)`);
      }
      this.addCut(from.x, from.y, from.z);
      this.addCut(to.x, to.y, to.z);
    }
    this.segments.push({ kind, from, to, lineNumber: line, feed, tool: this.tool });
    this.cur = to;
    this.lineProducedMotion = true;
  }

  private addBounds(x: number, y: number, z: number): void {
    if (x < this.bMinX) this.bMinX = x;
    if (x > this.bMaxX) this.bMaxX = x;
    if (y < this.bMinY) this.bMinY = y;
    if (y > this.bMaxY) this.bMaxY = y;
    if (z < this.bMinZ) this.bMinZ = z;
    if (z > this.bMaxZ) this.bMaxZ = z;
  }

  private addCut(x: number, y: number, z: number): void {
    if (x < this.cMinX) this.cMinX = x;
    if (x > this.cMaxX) this.cMaxX = x;
    if (y < this.cMinY) this.cMinY = y;
    if (y > this.cMaxY) this.cMaxY = y;
    if (z < this.cMinZ) this.cMinZ = z;
    if (z > this.cMaxZ) this.cMaxZ = z;
  }

  private rapidAxis(line: number, k: number, v: number): void {
    const t = this.tgt;
    for (let i = 0; i < 6; i++) t[i] = this.pos[i];
    t[k] = v;
    this.emit("rapid", line, this.rapidRate, t);
  }

  private feedAxis(line: number, k: number, v: number, feed: number): void {
    const t = this.tgt;
    for (let i = 0; i < 6; i++) t[i] = this.pos[i];
    t[k] = v;
    this.emit("feed", line, feed, t);
  }

  /* ------------------------------ lines ------------------------------ */

  run(lines: ParsedLine[]): void {
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li] as GcodeLine;
      if (this.ended) {
        if (line.words.length > 0 && !this.warnedAfterEnd) {
          this.warnedAfterEnd = true;
          this.warn(`Line ${line.lineNumber}: code after program end (M2/M30) ignored`);
        }
        continue;
      }
      if (line.error) {
        this.warn(`Line ${line.lineNumber}: ${line.error} (line ignored)`);
        continue;
      }
      if (line.blockDelete && this.blockDeleteOn) continue;
      if (line.words.length === 0) continue;
      this.lineProducedMotion = false;
      this.execLine(line);
      if (this.lineProducedMotion) this.motionLines++;
    }
  }

  private execLine(line: ParsedLine): void {
    const n = line.lineNumber;
    const words = line.words;
    const gcodes = this.gcodes;
    const mcodes = this.mcodes;
    gcodes.length = 0;
    mcodes.length = 0;
    this.axMask = 0;
    this.ijkMask = 0;
    let hasF = false,
      F = 0,
      hasS = false,
      S = 0,
      hasT = false,
      T = 0,
      hasP = false,
      P = 0,
      hasR = false,
      R = 0,
      hasQ = false,
      Q = 0,
      hasL = false,
      L = 0;

    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      const v = word.value;
      switch (word.letter) {
        case "G": {
          const c10 = Math.round(v * 10);
          if (Math.abs(v * 10 - c10) > 1e-6) this.warnOnce(`G${v}`, `Line ${n}: unsupported G-code G${v} ignored`);
          else gcodes.push(c10);
          break;
        }
        case "M": {
          const m = Math.round(v);
          if (Math.abs(v - m) > 1e-6) this.warnOnce(`M${v}`, `Line ${n}: unsupported M-code M${v} ignored`);
          else mcodes.push(m);
          break;
        }
        case "X":
        case "Y":
        case "Z":
        case "A":
        case "B":
        case "C": {
          const k = AX_LETTERS.indexOf(word.letter);
          this.ax[k] = v;
          this.axMask |= 1 << k;
          if (k >= 3 && !this.useRotary) {
            this.useRotary = true;
            this.cur = this.point(this.pos);
          }
          break;
        }
        case "I":
          this.ijk[0] = v;
          this.ijkMask |= 1;
          break;
        case "J":
          this.ijk[1] = v;
          this.ijkMask |= 2;
          break;
        case "K":
          this.ijk[2] = v;
          this.ijkMask |= 4;
          break;
        case "F":
          hasF = true;
          F = v;
          break;
        case "S":
          hasS = true;
          S = v;
          break;
        case "T":
          hasT = true;
          T = v;
          break;
        case "P":
          hasP = true;
          P = v;
          break;
        case "R":
          hasR = true;
          R = v;
          break;
        case "Q":
          hasQ = true;
          Q = v;
          break;
        case "L":
          hasL = true;
          L = v;
          break;
        case "N":
        case "H":
        case "D":
          break;
        default:
          this.warnOnce(`letter:${word.letter}`, `Line ${n}: unsupported word ${word.letter}${v} ignored`);
      }
    }

    // Classify G codes
    let motionCode = -1;
    let g53 = false;
    let nonModal = -1; // 40 G4, 100 G10, 280.., 920..
    let hasDwell = false;
    for (let g = 0; g < gcodes.length; g++) {
      const c = gcodes[g];
      switch (c) {
        case 0:
        case 10:
        case 20:
        case 30:
        case 800:
        case 810:
        case 820:
        case 830:
        case 730:
          motionCode = c;
          break;
        case 382:
        case 383:
        case 384:
        case 385:
        case 310: // Mach3 G31 probe
          motionCode = MOT_PROBE;
          break;
        case 40:
          hasDwell = true;
          break;
        case 170:
          this.plane = "G17";
          break;
        case 180:
          this.plane = "G18";
          break;
        case 190:
          this.plane = "G19";
          break;
        case 200:
          this.inch = true;
          break;
        case 210:
          this.inch = false;
          break;
        case 900:
          this.incremental = false;
          break;
        case 910:
          this.incremental = true;
          break;
        case 901:
          this.arcAbsolute = true;
          break;
        case 911:
          this.arcAbsolute = false;
          break;
        case 930:
          this.inverseTime = true;
          break;
        case 940:
          this.inverseTime = false;
          break;
        case 540:
        case 550:
        case 560:
        case 570:
        case 580:
        case 590:
          this.wcsIndex = (c - 540) / 10;
          break;
        case 980:
          this.retractG98 = true;
          break;
        case 990:
          this.retractG98 = false;
          break;
        case 530:
          g53 = true;
          break;
        case 100:
        case 280:
        case 281:
        case 300:
        case 301:
        case 920:
        case 921:
        case 922:
        case 923:
          nonModal = c;
          break;
        // Accepted and ignored (no effect on the toolpath preview)
        case 400: // G40 cutter comp off
        case 430: // G43 tool length offset
        case 431:
        case 490:
        case 610:
        case 611:
        case 640:
          break;
        case 410:
        case 420:
          this.warnOnce(
            `G${c}`,
            `Line ${n}: cutter radius compensation (${fmtCode("G", c)}) is not simulated; path shown uncompensated`,
          );
          break;
        default:
          this.warnOnce(`G${c}`, `Line ${n}: unsupported G-code ${fmtCode("G", c)} ignored`);
      }
    }

    // 1-3: feed mode set above; F, S
    if (hasF) {
      if (F < 0) this.warn(`Line ${n}: negative feed rate F${F}`);
      else if (!this.inverseTime) this.feedRaw = F;
    }
    if (hasS) {
      this.spindleSpeed = S;
      if (S > 0) {
        if (S < this.sMin) this.sMin = S;
        if (S > this.sMax) this.sMax = S;
      }
    }
    // 4-5: tool select / change
    if (hasT) {
      const t = Math.round(T);
      this.pendingTool = t;
      this.tools.add(t);
    }
    let stopCode = -1;
    for (let m = 0; m < mcodes.length; m++) {
      const c = mcodes[m];
      switch (c) {
        case 6:
          this.tool = this.pendingTool;
          this.tools.add(this.tool);
          break;
        case 3:
          this.spindle = "M3";
          break;
        case 4:
          this.spindle = "M4";
          break;
        case 5:
          this.spindle = "M5";
          break;
        case 7:
          this.mist = true;
          break;
        case 8:
          this.flood = true;
          break;
        case 9:
          this.mist = false;
          this.flood = false;
          break;
        case 0:
        case 1:
        case 2:
        case 30:
          stopCode = c;
          break;
        case 48:
        case 49:
        case 50:
        case 51:
        case 52:
        case 53:
          break;
        default:
          this.warnOnce(`M${c}`, `Line ${n}: unsupported M-code M${c} ignored`);
      }
    }

    // Dwell
    if (hasDwell) {
      if (hasP && P > 0) this.seconds += P;
      else if (!hasP) this.warn(`Line ${n}: G4 dwell without P word`);
    }

    // Motion mode change
    if (motionCode >= 0) {
      if (isCycle(motionCode) && !isCycle(this.motion)) this.cycOldZ = this.pos[2];
      this.motion = motionCode;
    }

    // Non-modal codes that consume axis words
    if (nonModal >= 0) {
      this.execNonModal(n, nonModal, hasP, P, hasL, L);
      if (nonModal === 100 || nonModal === 280 || nonModal === 300 || nonModal === 920) {
        this.finishLine(stopCode);
        return;
      }
    }

    const hasAxes = this.axMask !== 0;
    const mode = motionCode >= 0 ? motionCode : this.motion;

    if (isCycle(mode)) {
      // Sticky cycle parameters
      if (hasR) this.cycR = R * this.uf(2);
      if (this.axMask & 4) this.cycZ = this.ax[2] * this.uf(2);
      if (hasQ) this.cycQ = Math.abs(Q) * this.uf(2);
      if (hasP) this.cycP = P;
      if (hasAxes) this.cannedCycle(n, mode, hasL ? L : 1);
    } else if (hasAxes) {
      if (mode === MOT_RAPID || mode === MOT_FEED || mode === MOT_PROBE) {
        this.computeTarget(g53);
        if (mode === MOT_RAPID) this.emit("rapid", n, this.rapidRate, this.tgt);
        else this.linearFeed(n, hasF ? F : 0);
      } else if (mode === MOT_CW || mode === MOT_CCW) {
        if (g53) this.warn(`Line ${n}: G53 is not allowed with arcs; ignored`);
        this.computeTarget(false);
        this.arc(n, mode === MOT_CW, hasR, R, hasP ? P : 1, hasF ? F : 0);
      } else {
        this.warn(`Line ${n}: axis words with no active motion mode (G80) ignored`);
      }
    }

    this.finishLine(stopCode);
  }

  private finishLine(stopCode: number): void {
    if (stopCode === 2 || stopCode === 30) {
      this.ended = true;
      // Program end resets (RS274NGC)
      this.motion = MOT_FEED;
      this.plane = "G17";
      this.incremental = false;
      this.inverseTime = false;
      this.wcsIndex = 0;
      this.spindle = "M5";
      this.mist = false;
      this.flood = false;
      this.g92Active = false;
      this.g92.fill(0);
    }
  }

  private feedForLine(n: number, len: number, inverseF: number): number {
    if (this.inverseTime) {
      if (!(inverseF > 0)) {
        this.warn(`Line ${n}: inverse time (G93) move without F word`);
        return 0;
      }
      // F = 1/minutes for the whole move
      return len * inverseF;
    }
    return this.feedMm();
  }

  private linearFeed(n: number, inverseF: number): void {
    const t = this.tgt;
    const p = this.pos;
    let feed: number;
    if (this.inverseTime) {
      const dx = t[0] - p[0],
        dy = t[1] - p[1],
        dz = t[2] - p[2];
      let len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len === 0) {
        const da = t[3] - p[3],
          db = t[4] - p[4],
          dc = t[5] - p[5];
        len = Math.sqrt(da * da + db * db + dc * dc);
      }
      feed = this.feedForLine(n, len, inverseF);
    } else feed = this.feedMm();
    this.emit("feed", n, feed, t);
  }

  /* ------------------------------ arcs ------------------------------ */

  private arc(n: number, cw: boolean, hasR: boolean, R: number, turns: number, inverseF: number): void {
    const [a0, a1, lin] = PLANES[this.plane];
    const p = this.pos;
    const t = this.tgt;
    const sx = p[a0],
      sy = p[a1];
    const ex = t[a0],
      ey = t[a1];
    let cx: number, cy: number;
    const chord = Math.hypot(ex - sx, ey - sy);
    const full = chord < 1e-6;

    if (hasR) {
      let r = R * this.uf(a0);
      if (full) {
        this.warn(`Line ${n}: R-format arc with identical start and end point cannot be a full circle; treated as no-op`);
        return;
      }
      const dx = ex - sx,
        dy = ey - sy;
      let disc = 4 * r * r - dx * dx - dy * dy;
      if (disc < 0) {
        if (Math.sqrt(dx * dx + dy * dy) / 2 - Math.abs(r) > Math.max(0.005, Math.abs(r) * 0.001)) {
          this.warn(
            `Line ${n}: arc radius R${R} is too small for the endpoints (radius mismatch); using a semicircle`,
          );
        }
        disc = 0;
      }
      let h = -Math.sqrt(disc) / chord;
      if (!cw) h = -h;
      if (r < 0) {
        h = -h;
        r = -r;
      }
      cx = sx + 0.5 * (dx - dy * h);
      cy = sy + 0.5 * (dy + dx * h);
    } else {
      const m0 = 1 << a0,
        m1 = 1 << a1;
      if ((this.ijkMask & (m0 | m1)) === 0) {
        this.warn(`Line ${n}: arc without I/J/K or R words; treated as linear move`);
        this.linearFeed(n, inverseF);
        return;
      }
      const o0 = this.ijkMask & m0 ? this.ijk[a0] * this.uf(a0) : 0;
      const o1 = this.ijkMask & m1 ? this.ijk[a1] * this.uf(a1) : 0;
      if (this.arcAbsolute) {
        cx = this.ijkMask & m0 ? o0 + this.off(a0) : sx;
        cy = this.ijkMask & m1 ? o1 + this.off(a1) : sy;
      } else {
        cx = sx + o0;
        cy = sy + o1;
      }
    }

    const vsx = sx - cx,
      vsy = sy - cy,
      vex = ex - cx,
      vey = ey - cy;
    const r0 = Math.hypot(vsx, vsy);
    const r1 = Math.hypot(vex, vey);
    if (r0 < 1e-9) {
      this.warn(`Line ${n}: arc with zero radius; treated as linear move`);
      this.linearFeed(n, inverseF);
      return;
    }
    if (!hasR && Math.abs(r0 - r1) > 0.005 && Math.abs(r0 - r1) > 0.001 * r0) {
      this.warn(
        `Line ${n}: arc radius mismatch (start radius ${r0.toFixed(4)} mm, end radius ${r1.toFixed(4)} mm)`,
      );
    }
    const ang0 = Math.atan2(vsy, vsx);
    let sweep: number;
    if (full) sweep = cw ? -TWO_PI : TWO_PI;
    else {
      sweep = Math.atan2(vey, vex) - ang0;
      if (cw) {
        if (sweep >= 0) sweep -= TWO_PI;
      } else if (sweep <= 0) sweep += TWO_PI;
    }
    const extraTurns = Math.max(0, Math.round(turns) - 1);
    if (extraTurns > 0) sweep += (cw ? -TWO_PI : TWO_PI) * extraTurns;

    const rMax = Math.max(r0, r1);
    const arcLen = Math.abs(sweep) * rMax;
    const dLin = t[lin] - p[lin];
    let nSeg = Math.ceil(arcLen / this.res);
    const minSeg = Math.ceil(Math.abs(sweep) / (Math.PI / 6)); // >= 12 per revolution
    if (nSeg < minSeg) nSeg = minSeg;
    if (nSeg < 2) nSeg = 2;
    if (nSeg > MAX_ARC_SEGMENTS) nSeg = MAX_ARC_SEGMENTS;

    let feed: number;
    if (this.inverseTime) {
      // length of the tessellated path, so the time comes out exactly 1/F
      const chordLen = nSeg * 2 * rMax * Math.sin(Math.abs(sweep) / (2 * nSeg));
      feed = this.feedForLine(n, Math.sqrt(chordLen * chordLen + dLin * dLin), inverseF);
    }
    else feed = this.feedMm();

    const kind: MotionKind = cw ? "arc-cw" : "arc-ccw";
    // Copy start/end: emit() updates this.pos as we go.
    const s3 = p[3],
      s4 = p[4],
      s5 = p[5];
    const e0 = t[0],
      e1 = t[1],
      e2 = t[2],
      e3 = t[3],
      e4 = t[4],
      e5 = t[5];
    const sl = p[lin];
    const q = new Float64Array(6);
    const dr = r1 - r0;
    for (let i = 1; i < nSeg; i++) {
      const f = i / nSeg;
      const ang = ang0 + sweep * f;
      const r = r0 + dr * f;
      q[3] = s3 + (e3 - s3) * f;
      q[4] = s4 + (e4 - s4) * f;
      q[5] = s5 + (e5 - s5) * f;
      q[a0] = cx + r * Math.cos(ang);
      q[a1] = cy + r * Math.sin(ang);
      q[lin] = sl + dLin * f;
      this.emit(kind, n, feed, q);
    }
    q[0] = e0;
    q[1] = e1;
    q[2] = e2;
    q[3] = e3;
    q[4] = e4;
    q[5] = e5;
    this.emit(kind, n, feed, q);
  }

  /* --------------------------- canned cycles --------------------------- */

  private cannedCycle(n: number, mode: number, Lraw: number): void {
    if (Number.isNaN(this.cycZ)) {
      this.warn(`Line ${n}: canned cycle without Z depth; ignored`);
      return;
    }
    if (Number.isNaN(this.cycR)) {
      this.warn(`Line ${n}: canned cycle without R plane; ignored`);
      return;
    }
    const reps = Math.max(1, Math.round(Lraw));
    const p = this.pos;
    const initZ = p[2];
    const offZ = this.off(2);
    const rM = this.incremental ? initZ + this.cycR : this.cycR + offZ;
    const zM = this.incremental ? rM + this.cycZ : this.cycZ + offZ;
    const clearZ = this.retractG98 ? Math.max(this.cycOldZ, rM) : rM;
    const feed = this.feedMm();
    if (zM > rM) this.warn(`Line ${n}: canned cycle Z depth is above the R plane`);
    if ((mode === MOT_G83 || mode === MOT_G73) && !(this.cycQ > 0)) {
      this.warnOnce(`Q:${n}`, `Line ${n}: peck cycle without positive Q; drilled in one pass`);
    }

    if (p[2] < rM) this.rapidAxis(n, 2, rM);

    const hasX = (this.axMask & 1) !== 0;
    const hasY = (this.axMask & 2) !== 0;
    const xv = this.ax[0] * this.uf(0);
    const yv = this.ax[1] * this.uf(1);
    const t = this.tgt;
    for (let rep = 0; rep < reps; rep++) {
      // XY positioning
      for (let i = 0; i < 6; i++) t[i] = p[i];
      if (hasX) t[0] = this.incremental ? p[0] + xv : xv + this.off(0);
      if (hasY) t[1] = this.incremental ? p[1] + yv : yv + this.off(1);
      for (let k = 3; k < 6; k++) {
        if (this.axMask & (1 << k)) t[k] = this.incremental ? p[k] + this.ax[k] : this.ax[k] + this.off(k);
      }
      this.emit("rapid", n, this.rapidRate, t);
      if (p[2] !== rM) this.rapidAxis(n, 2, rM);

      if ((mode === MOT_G83 || mode === MOT_G73) && this.cycQ > 0) {
        let depth = rM;
        while (depth > zM + 1e-9) {
          const next = Math.max(depth - this.cycQ, zM);
          if (mode === MOT_G83 && depth < rM) {
            // rapid back down to just above the previous depth
            this.rapidAxis(n, 2, Math.min(rM, depth + PECK_CLEARANCE));
          }
          this.feedAxis(n, 2, next, feed);
          depth = next;
          if (depth > zM + 1e-9) {
            if (mode === MOT_G83) this.rapidAxis(n, 2, rM);
            else this.rapidAxis(n, 2, Math.min(rM, depth + PECK_CLEARANCE));
          }
        }
      } else {
        this.feedAxis(n, 2, zM, feed);
      }
      if (mode === MOT_G82 && this.cycP > 0) this.seconds += this.cycP;
      this.rapidAxis(n, 2, clearZ);
    }
  }

  /* --------------------------- non-modal codes --------------------------- */

  private execNonModal(n: number, code: number, hasP: boolean, P: number, hasL: boolean, L: number): void {
    switch (code) {
      case 100: {
        if (!hasL) {
          this.warn(`Line ${n}: G10 without L word ignored`);
          return;
        }
        const l = Math.round(L);
        if (l === 1 || l === 10 || l === 11) return; // tool table: not simulated
        if (l !== 2 && l !== 20) {
          this.warnOnce(`G10L${l}`, `Line ${n}: unsupported G10 L${l} ignored`);
          return;
        }
        const pi = hasP ? Math.round(P) : 0;
        if (pi < 0 || pi > 6) {
          this.warn(`Line ${n}: G10 P${pi} coordinate system not supported`);
          return;
        }
        const idx = pi === 0 ? this.wcsIndex : pi - 1;
        const o = this.wcs[idx];
        for (let k = 0; k < 6; k++) {
          if (!(this.axMask & (1 << k))) continue;
          const v = this.ax[k] * this.uf(k);
          if (l === 2) o[k] = v;
          else o[k] = this.pos[k] - (this.g92Active ? this.g92[k] : 0) - v;
        }
        return;
      }
      case 280:
      case 300: {
        const home = code === 280 ? this.home28 : this.home30;
        const t = this.tgt;
        if (this.axMask !== 0) {
          this.computeTarget(false);
          this.emit("rapid", n, this.rapidRate, t);
          for (let k = 0; k < 6; k++) t[k] = this.axMask & (1 << k) ? home[k] : this.pos[k];
        } else {
          for (let k = 0; k < 6; k++) t[k] = home[k];
        }
        this.emit("rapid", n, this.rapidRate, t);
        return;
      }
      case 281:
        this.home28.set(this.pos);
        return;
      case 301:
        this.home30.set(this.pos);
        return;
      case 920: {
        if (this.axMask === 0) {
          this.warn(`Line ${n}: G92 without axis words ignored`);
          return;
        }
        if (!this.g92Active) this.g92.fill(0);
        for (let k = 0; k < 6; k++) {
          if (!(this.axMask & (1 << k))) continue;
          this.g92[k] = this.pos[k] - this.wcs[this.wcsIndex][k] - this.ax[k] * this.uf(k);
        }
        this.g92Active = true;
        return;
      }
      case 921:
        this.g92.fill(0);
        this.g92Active = false;
        return;
      case 922:
        this.g92Active = false;
        return;
      case 923:
        this.g92Active = true;
        return;
    }
  }

  /* ------------------------------ results ------------------------------ */

  finalState(): GcodeModalState {
    let motion: ModalState["motion"];
    let cannedCycle: CannedCycle | undefined;
    switch (this.motion) {
      case MOT_RAPID:
        motion = "G0";
        break;
      case MOT_FEED:
        motion = "G1";
        break;
      case MOT_CW:
        motion = "G2";
        break;
      case MOT_CCW:
        motion = "G3";
        break;
      case MOT_PROBE:
        motion = "G38.2";
        break;
      default:
        motion = "G80";
        if (this.motion === MOT_G81) cannedCycle = "G81";
        else if (this.motion === MOT_G82) cannedCycle = "G82";
        else if (this.motion === MOT_G83) cannedCycle = "G83";
        else if (this.motion === MOT_G73) cannedCycle = "G73";
    }
    const st: GcodeModalState = {
      motion,
      wcs: WCS_NAMES[this.wcsIndex],
      plane: this.plane,
      units: this.inch ? "G20" : "G21",
      distance: this.incremental ? "G91" : "G90",
      arcDistance: this.arcAbsolute ? "G90.1" : "G91.1",
      feedMode: this.inverseTime ? "G93" : "G94",
      spindle: this.spindle,
      coolant: this.mist && this.flood ? "M7+M8" : this.mist ? "M7" : this.flood ? "M8" : "M9",
      tool: this.tool,
      feed: this.feedMm(),
      spindleSpeed: this.spindleSpeed,
      retractMode: this.retractG98 ? "G98" : "G99",
    };
    if (cannedCycle) st.cannedCycle = cannedCycle;
    return st;
  }

  result(lineCount: number): GcodeToolpath {
    const warnings = this.warnings.slice();
    if (this.suppressedWarnings > 0) warnings.push(`... and ${this.suppressedWarnings} more warnings`);
    const box = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): Bounds =>
      ax === Infinity
        ? { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } }
        : { min: { x: ax, y: ay, z: az }, max: { x: bx, y: by, z: bz } };
    return {
      segments: this.segments,
      finalState: this.finalState(),
      stats: {
        lineCount,
        motionLineCount: this.motionLines,
        bounds: box(this.bMinX, this.bMinY, this.bMinZ, this.bMaxX, this.bMaxY, this.bMaxZ),
        cutBounds: box(this.cMinX, this.cMinY, this.cMinZ, this.cMaxX, this.cMaxY, this.cMaxZ),
        rapidDistance: this.rapidDistance,
        feedDistance: this.feedDistance,
        estimatedSeconds: this.seconds,
        toolsUsed: Array.from(this.tools).sort((a, b) => a - b),
        feedRange: this.feedMin === Infinity ? { min: 0, max: 0 } : { min: this.feedMin, max: this.feedMax },
        spindleRange: this.sMin === Infinity ? { min: 0, max: 0 } : { min: this.sMin, max: this.sMax },
        warnings,
      },
    };
  }
}

/**
 * Interpret a program (text or already parsed lines) into a toolpath.
 * Never throws on bad G-code: problems are reported in `stats.warnings`.
 */
export function interpret(program: string | ParsedLine[], opts: GcodeInterpretOptions = {}): GcodeToolpath {
  const lines = typeof program === "string" ? parseProgram(program) : program;
  const it = new Interpreter(opts);
  it.run(lines);
  return it.result(lines.length);
}
