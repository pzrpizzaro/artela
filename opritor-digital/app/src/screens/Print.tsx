import { useEffect, useMemo } from 'react';
import { useFmt, useT, type Key } from '../i18n';
import { useData, useProject } from '../store/data';
import { useSettings } from '../store/settings';
import { cutSettingsFor, projectSteps } from '../store/exec';
import { totals } from '../domain/sequence';
import { expandPieces, optimize } from '../domain/optimizer';
import { Btn } from '../ui/kit';
import { Logo } from '../ui/Logo';
import { usePro } from '../ui/deviceUi';
import { BarSvg } from './Optimize';

export function PrintToolbar({ title, backTo }: { title: string; backTo: string }) {
  const t = useT();
  useEffect(() => {
    document.documentElement.classList.add('printing');
    return () => document.documentElement.classList.remove('printing');
  }, []);
  return (
    <div className="print-toolbar no-print">
      <Btn icon="back" onClick={() => history.length > 1 ? history.back() : (location.hash = backTo)}>
        {t('common.back')}
      </Btn>
      <b>{title}</b>
      <Btn kind="primary" icon="printer" onClick={() => window.print()}>
        {t('print.print')}
      </Btn>
    </div>
  );
}

export function PrintHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const company = useSettings((s) => s.company);
  const pro = usePro();
  const branded = pro && (company.name || company.logo);
  return (
    <header className="print-head">
      <div className="ph-brand">
        {branded && company.logo ? <img src={company.logo} alt="" className="ph-logo" /> : <Logo size={40} />}
        <div>
          <b>{branded ? company.name : 'Opritor Digital'}</b>
          {branded && <div className="small">{[company.address, company.phone, company.email].filter(Boolean).join(' · ')}</div>}
        </div>
      </div>
      <div className="ph-title">
        <h1>{title}</h1>
        {subtitle && <div className="small">{subtitle}</div>}
      </div>
    </header>
  );
}

export function PrintScreen({ id }: { id: string }) {
  const t = useT();
  const f = useFmt();
  const p = useProject(id);
  const blades = useData((s) => s.blades);
  const pro = usePro();
  const steps = useMemo(() => (p ? projectSteps(p) : []), [p]);
  const cs = p ? cutSettingsFor(p) : null;
  const opt = useMemo(() => {
    if (!p || !cs || !pro || p.stock.length === 0) return null;
    return optimize(expandPieces(steps.map((s) => ({ id: s.partId, name: s.name, cut: s.cut, quantity: s.quantity }))), p.stock, { kerf: cs.kerf, trimStart: p.trimStart, trimEnd: p.trimEnd });
  }, [p, steps, pro]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p || !cs) return null;
  const tot = totals(steps);
  const blade = blades.find((b) => b.id === p.bladeId);
  const colors = new Map(p.parts.map((x, i) => [x.id, ['#f5a524', '#38bdf8', '#a78bfa', '#34d399', '#f472b6', '#fb923c', '#60a5fa', '#facc15'][i % 8]]));
  return (
    <div className="print-page">
      <PrintToolbar title={t('print.cutList')} backTo={`/project/${p.id}`} />
      <article className="sheet">
        <PrintHeader title={t('print.cutList')} subtitle={new Date().toLocaleDateString(f.lang === 'ro' ? 'ro-RO' : 'en-GB')} />
        <section className="print-meta">
          <div>
            <small>{t('project.name')}</small>
            <b>{p.name}</b>
          </div>
          <div>
            <small>{t('project.client')}</small>
            <b>{p.client || '—'}</b>
          </div>
          <div>
            <small>{t('project.material')}</small>
            <b>
              {p.material} {p.thickness} mm
            </b>
          </div>
          <div>
            <small>{t('project.blade')}</small>
            <b>
              {blade?.name} (kerf {f.num(cs.kerf, 2)})
            </b>
          </div>
          <div>
            <small>{t('project.dimMode')}</small>
            <b>{t(`dim.${p.dimensionMode}` as Key)}</b>
          </div>
          <div>
            <small>{t('project.sort')}</small>
            <b>{t(`sort.${p.sortStrategy}` as Key)}</b>
          </div>
        </section>
        <table className="print-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{t('part.name')}</th>
              <th className="r">{t('part.length')}</th>
              <th className="r">{t('part.cut')}</th>
              <th className="r">{t('part.stop')}</th>
              <th className="r">{t('part.qty')}</th>
              <th>{t('part.info')}</th>
              <th>✓</th>
            </tr>
          </thead>
          <tbody>
            {steps.map((s, i) => {
              const part = p.parts.find((x) => x.id === s.partId)!;
              return (
                <tr key={s.partId}>
                  <td>{i + 1}</td>
                  <td>
                    <b>{part.name}</b>
                    {part.notes && <div className="small">{part.notes}</div>}
                  </td>
                  <td className="r tnum">{f.len(part.length, 2)}</td>
                  <td className="r tnum">{f.len(s.cut, 2)}</td>
                  <td className="r tnum strong">{f.len(s.position, 2)}</td>
                  <td className="r tnum">{part.quantity}</td>
                  <td className="small">
                    {[part.width ? `${t('part.w')} ${f.num(part.width)}` : '', part.bandA || part.bandB ? `${t('part.banding')} ${f.num(part.bandA)}/${f.num(part.bandB)}` : '', part.grain ?? '', part.material ?? ''].filter(Boolean).join(' · ')}
                  </td>
                  <td>
                    <span className="checkbox" />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>{t('project.totalPieces')}</td>
              <td className="r tnum">{tot.pieces}</td>
              <td colSpan={2} className="tnum">
                {t('project.totalLength')}: {f.num(tot.totalLength / 1000, 2)} m
              </td>
            </tr>
          </tfoot>
        </table>
        {opt && opt.bars.length > 0 && (
          <section className="print-opt">
            <h2>{t('opt.title')}</h2>
            <p className="small">
              {t('opt.bars')}: <b>{opt.bars.length}</b> · {t('opt.waste')}: <b>{f.num(opt.wastePct, 1)}%</b> · {t('opt.stockUsed')}: <b>{f.num(opt.totalStock / 1000, 2)} m</b>
              {opt.totalCost > 0 && (
                <>
                  {' '}
                  · {t('opt.cost')}: <b>{f.money(opt.totalCost)} lei</b>
                </>
              )}
            </p>
            {opt.bars.map((b, i) => (
              <div key={i} className="print-bar">
                <span className="small tnum">
                  {i + 1}. {f.num(b.stockLength, 0)} mm — {t('opt.offcut')} {f.num(b.offcut, 0)} mm
                </span>
                <BarSvg bar={b} colors={colors} trimStart={p.trimStart} trimEnd={p.trimEnd} kerf={cs.kerf} />
              </div>
            ))}
          </section>
        )}
        {p.notes && (
          <section className="print-notes">
            <h2>{t('project.notes')}</h2>
            <p>{p.notes}</p>
          </section>
        )}
        <footer className="print-foot small">
          {t('print.footer')} · Opritor Digital · {new Date().toLocaleString(f.lang === 'ro' ? 'ro-RO' : 'en-GB')}
        </footer>
      </article>
    </div>
  );
}
