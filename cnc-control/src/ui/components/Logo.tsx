export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo">
      <defs>
        <linearGradient id="axg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#0f1722" stroke="url(#axg)" strokeWidth="3" />
      <path d="M17 47 L32 15 L47 47" fill="none" stroke="url(#axg)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M23 36 H41" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" />
      <circle cx="32" cy="15" r="3.5" fill="#f59e0b" />
    </svg>
  );
}
