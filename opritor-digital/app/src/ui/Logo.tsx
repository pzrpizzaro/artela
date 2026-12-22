export function Logo({ size = 32 }: { size?: number }) {
  // Stylised stop: a ruler bar with a stop block and a blade arc.
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="12" fill="var(--accent)" />
      <path d="M10 31h28" stroke="var(--accent-ink)" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M14 31v-4M19 31v-2.5M24 31v-4M29 31v-2.5M34 31v-4" stroke="var(--accent-ink)" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="27" y="13" width="9" height="13" rx="2" fill="var(--accent-ink)" />
      <path d="M12 23a7 7 0 0 1 7-7" stroke="var(--accent-ink)" strokeWidth="3" strokeLinecap="round" fill="none" />
    </svg>
  );
}
