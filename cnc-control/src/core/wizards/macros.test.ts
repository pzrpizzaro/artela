import { describe, expect, it } from "vitest";
import { DEFAULT_MACROS, evaluateExpression, expandMacro, type Macro } from "./index";

describe("evaluateExpression", () => {
  const s = { a: 2, b: 3, safeZ: 10 };
  it("evaluates arithmetic with precedence, parentheses and unary minus", () => {
    expect(evaluateExpression("safeZ+5", s)).toBe(15);
    expect(evaluateExpression("2+3*4", s)).toBe(14);
    expect(evaluateExpression("(2+3)*4", s)).toBe(20);
    expect(evaluateExpression("-(a-b)*2", s)).toBe(2);
    expect(evaluateExpression("b/a", s)).toBe(1.5);
    expect(evaluateExpression("7 % 4", s)).toBe(3);
    expect(evaluateExpression("1.5e2", s)).toBe(150);
    expect(evaluateExpression("--a", s)).toBe(2);
  });

  it("rejects unknown identifiers, function calls and anything else", () => {
    expect(() => evaluateExpression("c+1", s)).toThrow(/Unknown variable "c"/);
    expect(() => evaluateExpression("constructor", s)).toThrow(/Unknown variable/);
    expect(() => evaluateExpression("__proto__", s)).toThrow(/Unknown variable/);
    expect(() => evaluateExpression("toString", s)).toThrow(/Unknown variable/);
    expect(() => evaluateExpression("a(1)", s)).toThrow(/Function calls/);
    expect(() => evaluateExpression("alert(1)", s)).toThrow(/Function calls/);
    expect(() => evaluateExpression("Math.max(1,2)", s)).toThrow();
    expect(() => evaluateExpression("a;b", s)).toThrow(/Unexpected character/);
    expect(() => evaluateExpression("'x'", s)).toThrow(/Unexpected character/);
    expect(() => evaluateExpression("a[0]", s)).toThrow(/Unexpected character/);
    expect(() => evaluateExpression("a=1", s)).toThrow(/Unexpected character/);
    expect(() => evaluateExpression("a b", s)).toThrow(/Unexpected/);
    expect(() => evaluateExpression("(a", s)).toThrow(/Missing/);
    expect(() => evaluateExpression("a/0", s)).toThrow(/Division by zero/);
    expect(() => evaluateExpression("", s)).toThrow(/Empty/);
  });

  it("only uses own properties of the scope", () => {
    const scope = Object.create({ inherited: 5 }) as Record<string, number>;
    expect(() => evaluateExpression("inherited", scope)).toThrow(/Unknown variable/);
  });
});

describe("expandMacro", () => {
  const m: Macro = {
    id: "t",
    name: "Test",
    description: "test",
    lines: ["G0 Z${safeZ}", "G0 Z${safeZ+5} X${x*2}", "(no placeholders)"],
    vars: [
      { name: "safeZ", label: "Safe Z", default: 10 },
      { name: "x", label: "X", default: 1.23456 },
    ],
  };

  it("substitutes defaults and overrides, formatting numbers", () => {
    expect(expandMacro(m, {})).toEqual(["G0 Z10", "G0 Z15 X2.4691", "(no placeholders)"]);
    expect(expandMacro(m, { safeZ: 20, x: 5 })).toEqual(["G0 Z20", "G0 Z25 X10", "(no placeholders)"]);
  });

  it("throws for identifiers that are not macro variables", () => {
    expect(() => expandMacro({ ...m, lines: ["G0 Z${window}"] }, {})).toThrow(/Unknown variable "window"/);
  });

  it("expands every default macro with its defaults", () => {
    const ids = DEFAULT_MACROS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["safe-z", "park", "work-zero-xy", "tool-change", "probe-z", "spindle-warmup", "square-check"]) expect(ids).toContain(id);
    for (const d of DEFAULT_MACROS) {
      const lines = expandMacro(d, {});
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) expect(l).not.toContain("${");
    }
  });

  it("probe macro uses G38.2 and sets Z to the plate thickness", () => {
    const probe = DEFAULT_MACROS.find((d) => d.id === "probe-z")!;
    const lines = expandMacro(probe, { plateThickness: 19.5 });
    expect(lines).toContain("G10 L20 P0 Z19.5");
    expect(lines.filter((l) => l.startsWith("G38.2"))).toHaveLength(2);
    expect(lines[lines.length - 1]).toBe("G90");
  });

  it("spindle warm-up ramps the RPM up over several minutes", () => {
    const w = DEFAULT_MACROS.find((d) => d.id === "spindle-warmup")!;
    const lines = expandMacro(w, { rpmMin: 8000, rpmMax: 24000, stepSeconds: 60 });
    const rpms = lines.filter((l) => l.startsWith("M3")).map((l) => Number(/S(\d+)/.exec(l)![1]));
    expect(rpms[0]).toBe(8000);
    expect(rpms[rpms.length - 1]).toBe(24000);
    for (let i = 1; i < rpms.length; i++) expect(rpms[i]).toBeGreaterThan(rpms[i - 1]);
    const seconds = lines.filter((l) => l.startsWith("G4")).reduce((a, l) => a + Number(/P([\d.]+)/.exec(l)![1]), 0);
    expect(seconds).toBeGreaterThanOrEqual(180);
    expect(lines[lines.length - 1]).toBe("M5");
  });
});
