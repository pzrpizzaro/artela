import qrcode from 'qrcode-generator';

const utf8 = (s: string) => Array.from(new TextEncoder().encode(s));

/** Build an SVG path for a QR code (UTF-8 byte mode). */
export function qrPath(text: string, ecc: 'L' | 'M' | 'Q' | 'H' = 'M'): { size: number; d: string } {
  const factory = qrcode as unknown as { stringToBytes: (s: string) => number[] };
  const prev = factory.stringToBytes;
  factory.stringToBytes = utf8;
  try {
    const qr = qrcode(0, ecc);
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) {
      let c = 0;
      while (c < n) {
        if (qr.isDark(r, c)) {
          let e = c;
          while (e < n && qr.isDark(r, e)) e++;
          d += `M${c} ${r}h${e - c}v1h-${e - c}z`;
          c = e;
        } else c++;
      }
    }
    return { size: n, d };
  } finally {
    factory.stringToBytes = prev;
  }
}

export function Qr({ text, size = 96, label }: { text: string; size?: number; label?: string }) {
  const { size: n, d } = qrPath(text);
  const m = 2;
  return (
    <svg width={size} height={size} viewBox={`${-m} ${-m} ${n + 2 * m} ${n + 2 * m}`} role="img" aria-label={label ?? 'QR'} shapeRendering="crispEdges">
      <rect x={-m} y={-m} width={n + 2 * m} height={n + 2 * m} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
