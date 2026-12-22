import { useT } from '../i18n';
import type { ReferenceSide } from '../domain/types';

/**
 * Top view of a bench saw with the stop rail on the left or right of the blade.
 * The position is always measured from the blade to the stop face.
 */
export function SideDiagram({ side, compact }: { side: ReferenceSide; compact?: boolean }) {
  const t = useT();
  const flip = side === 'right';
  return (
    <svg viewBox="0 0 320 96" className={`side-svg ${compact ? 'compact' : ''}`} role="img" aria-label={t(flip ? 'saws.sideRight' : 'saws.sideLeft')}>
      <g transform={flip ? 'translate(320,0) scale(-1,1)' : undefined}>
        <rect x="8" y="40" width="226" height="12" rx="3" className="sd-rail" />
        <rect x="96" y="22" width="14" height="48" rx="3" className="sd-stop" />
        <rect x="110" y="34" width="124" height="24" className="sd-piece" />
        <rect x="236" y="10" width="76" height="76" rx="6" className="sd-table" />
        <rect x="270" y="20" width="6" height="56" rx="3" className="sd-blade" />
        <path d="M110 80h160M110 74v12M270 74v12" className="sd-dim" />
      </g>
      <text x={flip ? 130 : 190} y="94" textAnchor="middle" className="sd-text">
        {t('saws.distance')}
      </text>
      <text x={flip ? 274 : 46} y="16" textAnchor="middle" className="sd-text strong">
        {t('saws.stopLabel')}
      </text>
    </svg>
  );
}
