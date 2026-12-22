/**
 * App-side license keys (offline). Format: ODP-XXXX-XXXX-CCCC
 * where CCCC is a checksum of the payload. This is a convenience gate for the
 * app-only Pro features; the device-side `license` command is authoritative
 * when connected (`info.pro`).
 */
const ALPH = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function checksum(payload: string, salt = 'opritor-digital'): string {
  let h = 2166136261;
  const s = payload + salt;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += ALPH[h % ALPH.length];
    h = Math.floor(h / ALPH.length);
  }
  return out;
}

export function makeKey(payload8: string): string {
  const p = payload8.toUpperCase();
  return `ODP-${p.slice(0, 4)}-${p.slice(4, 8)}-${checksum(p)}`;
}

export function validateKey(key: string): boolean {
  const m = /^ODP-([2-9A-HJ-NP-Z]{4})-([2-9A-HJ-NP-Z]{4})-([2-9A-HJ-NP-Z]{4})$/.exec(key.trim().toUpperCase());
  if (!m) return false;
  return checksum(m[1] + m[2]) === m[3];
}
