import { useFmt, useT } from '../i18n';
import { useActiveProfile } from '../store/settings';

/** Explains the stop-position convention: piece = position, kerf on the waste side. */
export function KerfDiagram({ kerf, position }: { kerf: number; position?: number }) {
  const t = useT();
  const f = useFmt();
  const side = useActiveProfile().installSide;
  const flip = side === 'right';
  return (
    <svg viewBox="0 0 360 120" className="kerf-svg" role="img" aria-label={t('kerf.how')}>
      <g transform={flip ? 'translate(360,0) scale(-1,1)' : undefined}>
        <rect x="18" y="38" width="14" height="46" rx="2" className="k-stop" />
        <rect x="32" y="50" width="196" height="22" className="k-piece" />
        <rect x="228" y="50" width="10" height="22" className="k-kerf" />
        <rect x="238" y="50" width="104" height="22" className="k-waste" />
        <circle cx="233" cy="61" r="34" className="k-blade" />
        <path d="M32 96h196" className="k-dim" />
        <path d="M32 90v12M228 90v12" className="k-dim" />
      </g>
      <text x={flip ? 230 : 130} y="114" textAnchor="middle" className="k-text">
        {t('kerf.piece')} = {position !== undefined ? f.lenU(position) : t('kerf.position')}
      </text>
      <text x={flip ? 335 : 25} y="30" textAnchor={flip ? 'end' : 'start'} className="k-text small">
        {t('kerf.stop')}
      </text>
      <text x={flip ? 127 : 233} y="18" textAnchor="middle" className="k-text small">
        kerf {f.num(kerf, 2)}
      </text>
      <text x={flip ? 70 : 290} y="44" textAnchor="middle" className="k-text small">
        {t('kerf.waste')}
      </text>
    </svg>
  );
}
