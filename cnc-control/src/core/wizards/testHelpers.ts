/**
 * Tiny G-code reader for the wizard tests: extracts absolute XYZ moves
 * (G0/G1, G2/G3 in G17 tessellated) from generated programs.
 */
export interface P3 {
  x: number;
  y: number;
  z: number;
}
export interface Move {
  kind: "rapid" | "feed";
  from: P3;
  to: P3;
  line: number;
}

export function extractMoves(gcode: string, start: P3 = { x: 0, y: 0, z: 0 }, arcStep = 0.2): Move[] {
  const moves: Move[] = [];
  const pos = { ...start };
  let motion = 0;
  let rel = false;
  gcode.split(/\r?\n/).forEach((raw, idx) => {
    const code = raw.replace(/\([^)]*\)/g, "").replace(/;.*$/, "").toUpperCase();
    const words: Record<string, number> = {};
    const gs: number[] = [];
    for (const m of code.matchAll(/([A-Z])\s*([-+]?(?:\d+\.?\d*|\.\d+))/g)) {
      const v = parseFloat(m[2]);
      if (m[1] === "G") gs.push(v);
      else words[m[1]] = v;
    }
    let skip = false;
    for (const g of gs) {
      if (g === 90) rel = false;
      else if (g === 91) rel = true;
      else if (g >= 0 && g <= 3 && Number.isInteger(g)) motion = g;
      else if (g === 38.2 || g === 4 || g === 10 || g === 53) skip = true;
    }
    if (skip) return;
    if (!("X" in words || "Y" in words || "Z" in words)) return;
    const ax = (k: "X" | "Y" | "Z", cur: number) => (k in words ? (rel ? cur + words[k] : words[k]) : cur);
    const to = { x: ax("X", pos.x), y: ax("Y", pos.y), z: ax("Z", pos.z) };
    if (motion <= 1) {
      moves.push({ kind: motion === 0 ? "rapid" : "feed", from: { ...pos }, to, line: idx + 1 });
    } else {
      const cx = pos.x + (words.I ?? 0);
      const cy = pos.y + (words.J ?? 0);
      const r = Math.hypot(pos.x - cx, pos.y - cy);
      const a0 = Math.atan2(pos.y - cy, pos.x - cx);
      let a1 = Math.atan2(to.y - cy, to.x - cx);
      if (motion === 2) while (a1 >= a0 - 1e-9) a1 -= 2 * Math.PI;
      else while (a1 <= a0 + 1e-9) a1 += 2 * Math.PI;
      const n = Math.max(1, Math.ceil((Math.abs(a1 - a0) * r) / arcStep));
      let prev = { ...pos };
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const a = a0 + (a1 - a0) * t;
        const p = i === n ? to : { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), z: pos.z + (to.z - pos.z) * t };
        moves.push({ kind: "feed", from: prev, to: p, line: idx + 1 });
        prev = p;
      }
    }
    Object.assign(pos, to);
  });
  return moves;
}

export const feedMoves = (g: string) => extractMoves(g).filter((m) => m.kind === "feed");

export function minZ(moves: Move[]): number {
  return Math.min(...moves.map((m) => m.to.z));
}

/** Distance from point p to segment ab (XY). */
export function distToSeg(p: { x: number; y: number }, a: P3, b: P3): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
