/** Small pure helpers shared by the UI. */
import type { Units } from "../core/types";

export const MM_PER_INCH = 25.4;

/** Convert a millimetre value to the display unit. */
export function toDisplay(mm: number, units: Units): number {
  return units === "inch" ? mm / MM_PER_INCH : mm;
}

/** Convert a value typed in display units back to millimetres. */
export function fromDisplay(v: number, units: Units): number {
  return units === "inch" ? v * MM_PER_INCH : v;
}

/** Format a length for the DRO / labels. */
export function fmtLen(mm: number | undefined, units: Units, digits?: number): string {
  const v = toDisplay(mm ?? 0, units);
  const d = digits ?? (units === "inch" ? 4 : 3);
  const s = (Object.is(v, -0) ? 0 : v).toFixed(d);
  return s === `-${(0).toFixed(d)}` ? (0).toFixed(d) : s;
}

/** Format seconds as H:MM:SS (or M:SS). */
export function fmtDuration(totalSeconds: number | undefined): string {
  if (totalSeconds === undefined || !isFinite(totalSeconds) || totalSeconds < 0) return "--:--";
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function fmtClock(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function fmtTime(ts: number): string {
  const d = new Date(ts);
  return (
    `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:` +
    `${String(d.getSeconds()).padStart(2, "0")}.${String(d.getMilliseconds()).padStart(3, "0")}`
  );
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export interface Throttled<T> {
  (value: T): void;
  flush(): void;
  cancel(): void;
}

/**
 * Leading + trailing throttle. The first call is applied immediately, further
 * calls inside the window are coalesced and the latest value is applied at the
 * end of the window. Used to keep React renders bounded for high-rate status.
 */
export function throttle<T>(fn: (value: T) => void, ms: number): Throttled<T> {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { v: T } | null = null;
  const run = () => {
    timer = null;
    if (pending) {
      const p = pending;
      pending = null;
      last = Date.now();
      fn(p.v);
    }
  };
  const t = ((value: T) => {
    const now = Date.now();
    if (now < last) last = 0; // clock moved backwards
    if (!timer && now - last >= ms) {
      last = now;
      fn(value);
      return;
    }
    pending = { v: value };
    if (!timer) timer = setTimeout(run, Math.max(0, ms - (now - last)));
  }) as Throttled<T>;
  t.flush = () => {
    if (timer) clearTimeout(timer);
    run();
  };
  t.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    pending = null;
  };
  return t;
}

/** localStorage JSON helpers that never throw. */
export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full / unavailable — ignore */
  }
}

/** Trigger a browser download of a text file. */
export function downloadText(filename: string, text: string, mime = "text/plain"): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** True when the keyboard event target is a text-editing element. */
export function isEditableTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") {
    const type = (el as HTMLInputElement).type;
    return !["checkbox", "radio", "button", "range", "submit"].includes(type);
  }
  return el.isContentEditable === true;
}

export const G_FILE_EXTENSIONS = [".nc", ".gcode", ".tap", ".ngc", ".txt", ".gc", ".cnc"];
