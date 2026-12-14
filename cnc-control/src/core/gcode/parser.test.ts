import { describe, expect, it } from "vitest";
import { parseLine, parseProgram } from "./index";

function xorChecksum(s: string): number {
  let x = 0;
  for (let i = 0; i < s.length; i++) x ^= s.charCodeAt(i) & 0xff;
  return x;
}

describe("parseLine", () => {
  it("parses a simple line", () => {
    const l = parseLine("G1 X10 Y-2.5 F300", 1);
    expect(l.lineNumber).toBe(1);
    expect(l.words).toEqual([
      { letter: "G", value: 1 },
      { letter: "X", value: 10 },
      { letter: "Y", value: -2.5 },
      { letter: "F", value: 300 },
    ]);
    expect(l.clean).toBe("G1 X10 Y-2.5 F300");
    expect(l.error).toBeUndefined();
  });

  it("parses lines without spaces and lowercase", () => {
    const l = parseLine("g1x10y-2.5f300", 3);
    expect(l.words.map((w) => w.letter).join("")).toBe("GXYF");
    expect(l.words.map((w) => w.value)).toEqual([1, 10, -2.5, 300]);
    expect(l.clean).toBe("G1 X10 Y-2.5 F300");
  });

  it("handles decimal forms .5 -.5 5. +3 and leading zeros", () => {
    const l = parseLine("X.5 Y-.5 Z5. A+3 G01 G90.1", 1);
    expect(l.words.map((w) => w.value)).toEqual([0.5, -0.5, 5, 3, 1, 90.1]);
    expect(l.clean).toBe("X.5 Y-.5 Z5. A3 G01 G90.1");
  });

  it("allows whitespace between letter and number", () => {
    const l = parseLine("G 1 X - 4", 1);
    expect(l.words).toEqual([
      { letter: "G", value: 1 },
      { letter: "X", value: -4 },
    ]);
  });

  it("strips parenthesis comments and keeps the text", () => {
    const l = parseLine("G0 (rapid move) X1 (second)", 1);
    expect(l.clean).toBe("G0 X1");
    expect(l.comment).toBe("rapid move second");
  });

  it("strips semicolon comments", () => {
    const l = parseLine("G0 X1 ; to the left (not a paren comment)", 1);
    expect(l.clean).toBe("G0 X1");
    expect(l.comment).toBe("to the left (not a paren comment)");
    expect(l.words).toHaveLength(2);
  });

  it("comment-only and empty lines", () => {
    expect(parseLine("(only a comment)", 1)).toMatchObject({ clean: "", words: [], comment: "only a comment" });
    expect(parseLine("", 2)).toMatchObject({ clean: "", words: [] });
    expect(parseLine("   \t ", 2)).toMatchObject({ clean: "", words: [] });
    expect(parseLine("", 2).comment).toBeUndefined();
  });

  it("reports unterminated comments without throwing", () => {
    const l = parseLine("G0 X1 (oops", 1);
    expect(l.error).toMatch(/Unterminated/);
    expect(l.comment).toBe("oops");
    expect(l.words).toHaveLength(2);
  });

  it("handles block delete", () => {
    const l = parseLine("/G0 X5", 4);
    expect(l.blockDelete).toBe(true);
    expect(l.clean).toBe("G0 X5");
    expect(l.words).toHaveLength(2);
  });

  it("keeps N line numbers as words", () => {
    const l = parseLine("N0010 G1 X1", 1);
    expect(l.words[0]).toEqual({ letter: "N", value: 10 });
    expect(l.clean).toBe("N0010 G1 X1");
  });

  it("handles % program delimiters", () => {
    const l = parseLine("%", 1);
    expect(l.percent).toBe(true);
    expect(l.words).toEqual([]);
    expect(l.clean).toBe("");
    expect(l.error).toBeUndefined();
  });

  it("validates Marlin checksums", () => {
    const body = "N10 G1 X10";
    const ok = parseLine(`${body}*${xorChecksum(body)}`, 1);
    expect(ok.error).toBeUndefined();
    expect(ok.checksum).toBe(xorChecksum(body));
    expect(ok.clean).toBe("N10 G1 X10");
    const bad = parseLine(`${body}*${(xorChecksum(body) + 1) & 0xff}`, 1);
    expect(bad.error).toMatch(/Checksum mismatch/);
  });

  it("records errors for missing values, expressions and junk but keeps the line", () => {
    expect(parseLine("G1 X", 1).error).toMatch(/Missing value/);
    expect(parseLine("G1 X#1", 1).error).toMatch(/Unsupported expression/);
    expect(parseLine("G1 X[1+2]", 1).error).toMatch(/Unsupported expression/);
    const junk = parseLine("G1 X1 $ Y2", 7);
    expect(junk.error).toMatch(/Unexpected character/);
    expect(junk.words.map((w) => w.letter)).toEqual(["G", "X", "Y"]);
    expect(junk.raw).toBe("G1 X1 $ Y2");
  });

  it("strips trailing carriage return from raw", () => {
    expect(parseLine("G0 X1\r", 1).raw).toBe("G0 X1");
  });
});

describe("parseProgram", () => {
  it("splits lines with LF and CRLF and numbers them from 1", () => {
    const p = parseProgram("G21\r\nG0 X1\n\nG1 Y2\n");
    expect(p).toHaveLength(4);
    expect(p.map((l) => l.lineNumber)).toEqual([1, 2, 3, 4]);
    expect(p[0].raw).toBe("G21");
    expect(p[3].clean).toBe("G1 Y2");
  });
});
