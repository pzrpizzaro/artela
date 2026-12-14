/**
 * Macros: small parameterised G-code snippets with ${expr} placeholders.
 * Expressions are evaluated by a tiny safe arithmetic evaluator
 * (numbers, variables, + - * / %, parentheses) — never eval/Function.
 */
import { fail, fmt } from "./common";

export interface MacroVar {
  name: string;
  label: string;
  default: number;
}

export interface Macro {
  id: string;
  name: string;
  description: string;
  /** Icon name hint for the UI (lucide icon name). */
  icon?: string;
  /** G-code lines; `${expr}` placeholders are replaced by evaluated numbers. */
  lines: string[];
  vars?: MacroVar[];
}

/* ------------------------------------------------------------------ */
/* Expression evaluator                                                */
/* ------------------------------------------------------------------ */

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(src.slice(i));
    if (num) {
      toks.push({ t: "num", v: parseFloat(num[0]) });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      toks.push({ t: "id", v: id[0] });
      i += id[0].length;
      continue;
    }
    if ("+-*/%()".includes(c)) {
      toks.push({ t: "op", v: c });
      i++;
      continue;
    }
    fail(`Unexpected character "${c}" in expression "${src}"`);
  }
  return toks;
}

/**
 * Evaluate an arithmetic expression. Supports numbers, variables from
 * `scope`, unary +/-, + - * / % and parentheses. Throws on anything else
 * (unknown identifiers, function calls, property access, ...).
 */
export function evaluateExpression(src: string, scope: Record<string, number>): number {
  if (typeof src !== "string" || src.length > 500) fail("Expression must be a string of at most 500 characters");
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;

  const primary = (depth: number): number => {
    if (depth > 50) fail("Expression nested too deeply");
    const tk = toks[p++];
    if (!tk) fail(`Unexpected end of expression "${src}"`);
    if (tk.t === "num") return tk.v;
    if (tk.t === "id") {
      if (isOp("(")) fail(`Function calls are not allowed ("${tk.v}(...)" in "${src}")`);
      if (!Object.prototype.hasOwnProperty.call(scope, tk.v)) fail(`Unknown variable "${tk.v}" in expression "${src}"`);
      const v = scope[tk.v];
      if (typeof v !== "number" || !Number.isFinite(v)) fail(`Variable "${tk.v}" is not a finite number`);
      return v;
    }
    if (tk.v === "(") {
      const v = expr(depth + 1);
      if (!isOp(")")) fail(`Missing ")" in expression "${src}"`);
      p++;
      return v;
    }
    if (tk.v === "-") return -primary(depth + 1);
    if (tk.v === "+") return primary(depth + 1);
    return fail(`Unexpected "${tk.v}" in expression "${src}"`);
  };
  const term = (depth: number): number => {
    let v = primary(depth);
    while (isOp("*") || isOp("/") || isOp("%")) {
      const op = toks[p++].v;
      const r = primary(depth);
      if ((op === "/" || op === "%") && r === 0) fail(`Division by zero in expression "${src}"`);
      v = op === "*" ? v * r : op === "/" ? v / r : v % r;
    }
    return v;
  };
  const expr = (depth: number): number => {
    let v = term(depth);
    while (isOp("+") || isOp("-")) {
      const op = toks[p++].v;
      const r = term(depth);
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };

  if (toks.length === 0) fail("Empty expression");
  const v = expr(0);
  if (p !== toks.length) fail(`Unexpected "${toks[p].v}" in expression "${src}"`);
  if (!Number.isFinite(v)) fail(`Expression "${src}" is not a finite number`);
  return v;
}

/** Expand a macro: substitute `${expr}` using defaults overridden by `vars`. */
export function expandMacro(m: Macro, vars: Record<string, number> = {}): string[] {
  const scope: Record<string, number> = Object.create(null);
  for (const v of m.vars ?? []) scope[v.name] = v.default;
  for (const [k, v] of Object.entries(vars)) scope[k] = v;
  return m.lines.map((line) => line.replace(/\$\{([^}]*)\}/g, (_, e: string) => fmt(evaluateExpression(e, scope), 4)));
}

/* ------------------------------------------------------------------ */
/* Built-in macros                                                     */
/* ------------------------------------------------------------------ */

const warmupSteps = 5;

export const DEFAULT_MACROS: Macro[] = [
  {
    id: "safe-z",
    name: "Go to safe Z",
    description: "Retract Z to a safe height in work coordinates.",
    icon: "arrow-up-to-line",
    lines: ["G90 G21", "G0 Z${safeZ}"],
    vars: [{ name: "safeZ", label: "Safe Z (work)", default: 10 }],
  },
  {
    id: "work-zero-xy",
    name: "Go to work zero XY",
    description: "Retract to safe Z, then rapid to X0 Y0 of the active work offset.",
    icon: "crosshair",
    lines: ["G90 G21", "G0 Z${safeZ}", "G0 X0 Y0"],
    vars: [{ name: "safeZ", label: "Safe Z (work)", default: 10 }],
  },
  {
    id: "park",
    name: "Park",
    description: "Raise Z to the top (machine coordinates) and move to the park position.",
    icon: "parking-square",
    lines: ["G21", "G53 G0 Z${machineZ}", "G53 G0 X${parkX} Y${parkY}"],
    vars: [
      { name: "machineZ", label: "Machine Z (top)", default: -1 },
      { name: "parkX", label: "Park X (machine)", default: -5 },
      { name: "parkY", label: "Park Y (machine)", default: -5 },
    ],
  },
  {
    id: "tool-change",
    name: "Tool change position",
    description: "Stop the spindle, move to the tool change position and pause (M0) until cycle start.",
    icon: "wrench",
    lines: ["M5", "G21", "G53 G0 Z${machineZ}", "G53 G0 X${toolX} Y${toolY}", "M0 (change tool, then cycle start)"],
    vars: [
      { name: "machineZ", label: "Machine Z (top)", default: -1 },
      { name: "toolX", label: "Tool change X (machine)", default: -150 },
      { name: "toolY", label: "Tool change Y (machine)", default: -50 },
    ],
  },
  {
    id: "probe-z",
    name: "Probe Z with touch plate",
    description: "Fast then slow G38.2 probe down onto a touch plate, set Z0 at the stock top and retract.",
    icon: "arrow-down-to-dot",
    lines: [
      "G21 G91",
      "G38.2 Z-${maxTravel} F${fastFeed}",
      "G0 Z${backoff}",
      "G38.2 Z-${backoff+1} F${slowFeed}",
      "G10 L20 P0 Z${plateThickness}",
      "G0 Z${retract}",
      "G90",
    ],
    vars: [
      { name: "plateThickness", label: "Plate thickness", default: 15 },
      { name: "maxTravel", label: "Max probe travel", default: 30 },
      { name: "fastFeed", label: "Fast probe feed", default: 150 },
      { name: "slowFeed", label: "Slow probe feed", default: 25 },
      { name: "backoff", label: "Back-off before slow probe", default: 2 },
      { name: "retract", label: "Retract after probing", default: 5 },
    ],
  },
  {
    id: "spindle-warmup",
    name: "Spindle warm-up",
    description: "Run the spindle in steps of increasing speed (bearing warm-up), then stop.",
    icon: "flame",
    lines: [
      "G21",
      ...Array.from({ length: warmupSteps }, (_, i) => [
        `M3 S\${rpmMin+(rpmMax-rpmMin)*${i}/${warmupSteps - 1}}`,
        "G4 P${stepSeconds}",
      ]).flat(),
      "M5",
    ],
    vars: [
      { name: "rpmMin", label: "Start RPM", default: 6000 },
      { name: "rpmMax", label: "Final RPM", default: 24000 },
      { name: "stepSeconds", label: "Seconds per step", default: 60 },
    ],
  },
  {
    id: "square-check",
    name: "Square check",
    description: "Trace a square above work zero at a slow feed to check axis squareness and scale.",
    icon: "square",
    lines: [
      "G90 G21",
      "G0 Z${safeZ}",
      "G0 X0 Y0",
      "G0 Z${height}",
      "G1 X${size} Y0 F${feed}",
      "G1 X${size} Y${size}",
      "G1 X0 Y${size}",
      "G1 X0 Y0",
      "G1 X${size} Y${size} (diagonal)",
      "G0 Z${safeZ}",
      "G0 X0 Y0",
    ],
    vars: [
      { name: "size", label: "Square size", default: 100 },
      { name: "height", label: "Trace height above Z0", default: 2 },
      { name: "safeZ", label: "Safe Z", default: 10 },
      { name: "feed", label: "Feed", default: 500 },
    ],
  },
  {
    id: "machine-home-xy",
    name: "Go to machine zero",
    description: "Raise Z and move to machine X0 Y0 (G53).",
    icon: "home",
    lines: ["G21", "G53 G0 Z${machineZ}", "G53 G0 X0 Y0"],
    vars: [{ name: "machineZ", label: "Machine Z (top)", default: -1 }],
  },
];
