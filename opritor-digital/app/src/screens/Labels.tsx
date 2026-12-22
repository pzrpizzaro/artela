import { useMemo } from 'react';
import { useFmt, useT } from '../i18n';
import { useProject } from '../store/data';
import { projectSteps } from '../store/exec';
import { Qr } from '../ui/Qr';
import { PrintToolbar } from './Print';

export function LabelsScreen({ id }: { id: string }) {
  const t = useT();
  const f = useFmt();
  const p = useProject(id);
  const steps = useMemo(() => (p ? projectSteps(p) : []), [p]);
  if (!p) return null;
  const labels = steps.flatMap((s) => Array.from({ length: s.quantity }, (_, i) => ({ s, i })));
  return (
    <div className="print-page">
      <PrintToolbar title={t('labels.title', { n: labels.length })} backTo={`/project/${p.id}`} />
      <div className="labels-sheet">
        {labels.map(({ s, i }) => {
          const part = p.parts.find((x) => x.id === s.partId)!;
          const code = `OD1|${p.name}|${part.name}|${s.length}x${part.width ?? ''}|${i + 1}/${s.quantity}|${p.id.slice(0, 8)}`;
          return (
            <div className="label-card" key={`${s.partId}-${i}`}>
              <Qr text={code} size={84} label={`QR ${part.name}`} />
              <div className="label-info">
                <b className="label-name">{part.name}</b>
                <div className="label-dim tnum">
                  {f.len(part.length, 1)}
                  {part.width ? ` × ${f.num(part.width)}` : ''} <small>{f.unit}</small>
                </div>
                <div className="small">
                  {p.name}
                  {p.client ? ` · ${p.client}` : ''}
                </div>
                <div className="small">
                  {part.material || p.material} · {i + 1}/{s.quantity}
                  {part.grain ? ` · ${part.grain}` : ''}
                  {part.bandA || part.bandB ? ` · ${t('part.banding')} ${f.num(part.bandA)}/${f.num(part.bandB)}` : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
