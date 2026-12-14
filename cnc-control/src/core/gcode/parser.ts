/**
 * G-code line parser.
 *
 * Hand-written character scanner (no regexes in the hot path) so that large
 * programs parse quickly. Never throws: problems are recorded in
 * `ParsedLine.error` and the line is kept.
 */
import type { GWord, ParsedLine } from "../types";

/** ParsedLine with a few extra, optional details produced by this parser. */
export interface GcodeLine extends ParsedLine {
  /** Line started with the block-delete character `/`. */
  blockDelete?: boolean;
  /** Line was a `%` program delimiter. */
  percent?: boolean;
  /** Marlin style checksum (`*nn`), if present. */
  checksum?: number;
}

const CH_SPACE = 32;
const CH_TAB = 9;
const CH_LPAREN = 40;
const CH_SEMI = 59;
const CH_SLASH = 47;
const CH_PERCENT = 37;
const CH_STAR = 42;
const CH_PLUS = 43;
const CH_MINUS = 45;
const CH_DOT = 46;
const CH_0 = 48;
const CH_9 = 57;

function isDigit(c: number): boolean {
  return c >= CH_0 && c <= CH_9;
}

function isWs(c: number): boolean {
  return c === CH_SPACE || c === CH_TAB || c === 13 || c === 11 || c === 12;
}

function isLetter(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

/**
 * Parse one line of G-code.
 * @param raw  the line text (a trailing `\r` is ignored)
 * @param lineNumber 1-based line number in the source program
 */
export function parseLine(raw: string, lineNumber: number): GcodeLine {
  let text = raw;
  if (text.length > 0 && text.charCodeAt(text.length - 1) === 13) text = text.slice(0, -1);

  const words: GWord[] = [];
  const cleanParts: string[] = [];
  let comment: string | undefined;
  let error: string | undefined;
  let blockDelete = false;
  let percent = false;
  let checksum: number | undefined;

  const n = text.length;
  let i = 0;
  // skip leading whitespace
  while (i < n && isWs(text.charCodeAt(i))) i++;

  if (i < n && text.charCodeAt(i) === CH_PERCENT) {
    percent = true;
    i++;
    // anything after % is treated as a comment
    const rest = text.slice(i).trim();
    if (rest.length > 0) comment = rest.replace(/^[(;]\s*|\s*\)$/g, "").trim() || undefined;
    i = n;
  } else if (i < n && text.charCodeAt(i) === CH_SLASH) {
    blockDelete = true;
    i++;
  }

  const addComment = (c: string) => {
    const t = c.trim();
    if (t.length === 0) return;
    comment = comment === undefined ? t : comment + " " + t;
  };
  const addError = (e: string) => {
    if (error === undefined) error = e;
  };

  while (i < n) {
    const c = text.charCodeAt(i);
    if (isWs(c)) {
      i++;
      continue;
    }
    if (c === CH_LPAREN) {
      const close = text.indexOf(")", i + 1);
      if (close < 0) {
        addComment(text.slice(i + 1));
        addError("Unterminated comment");
        i = n;
      } else {
        addComment(text.slice(i + 1, close));
        i = close + 1;
      }
      continue;
    }
    if (c === CH_SEMI) {
      addComment(text.slice(i + 1));
      i = n;
      continue;
    }
    if (c === CH_STAR) {
      // Marlin checksum: *nn at end of line; XOR of all bytes before '*'.
      let j = i + 1;
      while (j < n && isWs(text.charCodeAt(j))) j++;
      const s = j;
      while (j < n && isDigit(text.charCodeAt(j))) j++;
      if (j === s) {
        addError(`Invalid checksum at column ${i + 1}`);
        i = j;
        continue;
      }
      checksum = parseInt(text.slice(s, j), 10);
      let x = 0;
      for (let k = 0; k < i; k++) x ^= text.charCodeAt(k) & 0xff;
      if (x !== checksum) addError(`Checksum mismatch (expected ${x}, got ${checksum})`);
      i = j;
      continue;
    }
    if (isLetter(c)) {
      const letter = String.fromCharCode(c >= 97 ? c - 32 : c);
      let j = i + 1;
      while (j < n && isWs(text.charCodeAt(j))) j++;
      const s = j;
      let cj = j < n ? text.charCodeAt(j) : -1;
      if (cj === CH_PLUS || cj === CH_MINUS) {
        j++;
        while (j < n && isWs(text.charCodeAt(j))) j++;
      }
      let digits = 0;
      while (j < n && isDigit(text.charCodeAt(j))) {
        j++;
        digits++;
      }
      if (j < n && text.charCodeAt(j) === CH_DOT) {
        j++;
        while (j < n && isDigit(text.charCodeAt(j))) {
          j++;
          digits++;
        }
      }
      if (digits === 0) {
        cj = s < n ? text.charCodeAt(s) : -1;
        if (cj === 35 || cj === 91) addError(`Unsupported expression/parameter after ${letter}`);
        else addError(`Missing value for word ${letter}`);
        // skip to next letter / comment to keep parsing
        i = s;
        while (i < n) {
          const ck = text.charCodeAt(i);
          if (isLetter(ck) || ck === CH_LPAREN || ck === CH_SEMI) break;
          i++;
        }
        continue;
      }
      let numText = text.slice(s, j);
      if (numText.indexOf(" ") >= 0 || numText.indexOf("\t") >= 0) numText = numText.replace(/\s+/g, "");
      const value = Number(numText);
      if (!Number.isFinite(value)) {
        addError(`Invalid number for word ${letter}`);
      } else {
        words.push({ letter, value });
        cleanParts.push(letter + (numText.charCodeAt(0) === CH_PLUS ? numText.slice(1) : numText));
      }
      i = j;
      continue;
    }
    if (c === CH_PERCENT) {
      i++;
      continue;
    }
    if (c === 35 || c === 91) {
      addError("Unsupported expression/parameter");
    } else {
      addError(`Unexpected character '${text[i]}' at column ${i + 1}`);
    }
    i++;
  }

  const line: GcodeLine = {
    lineNumber,
    raw: text,
    clean: cleanParts.join(" "),
    words,
  };
  if (comment !== undefined) line.comment = comment;
  if (error !== undefined) line.error = error;
  if (blockDelete) line.blockDelete = true;
  if (percent) line.percent = true;
  if (checksum !== undefined) line.checksum = checksum;
  return line;
}

/** Split a program into lines and parse each one (1-based line numbers). */
export function parseProgram(text: string): GcodeLine[] {
  const lines = text.split("\n");
  // A trailing newline does not create an extra (empty) line.
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  const out: GcodeLine[] = new Array(lines.length);
  for (let k = 0; k < lines.length; k++) out[k] = parseLine(lines[k], k + 1);
  return out;
}
