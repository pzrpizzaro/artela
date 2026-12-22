import { useMemo, useState } from 'react';
import { useFmt, useT } from '../i18n';
import type { Project, StockItem } from '../domain/types';
import { useData } from '../store/data';
import { uid } from '../store/db';
import { cutSettingsFor } from '../store/exec';
import { buildSteps } from '../domain/sequence';
import { expandPieces, optimize, type Bar, type OptResult } from '../domain/optimizer';
import { Btn, Card, Empty, NumberField, ProBadge } from '../ui/kit';
import { ProGate } from '../ui/deviceUi';
import { Icon } from '../ui/Icon';

const PALETTE = ['#f5a524', '#38bdf8', '#a78bfa', '#34d399', '#f472b6', '#fb923c', '#60a5fa', '#facc15', '#4ade80', '#e879f9'];

export function OptimizeTab({ p }: { p: Project }) {
  const t = useT();
  return (
    <ProGate feature={t('opt.title')}>
      <OptimizeInner p={p} />
    </ProGate>
  );
}

function OptimizeInner({ p }: { p: Project }) {
  const t = useT();
  const f = useFmt();
  const cs = cutSettingsFor(p);
  const setStock = (stock: StockItem[]) => useData.getState().setStock(p.id, stock);
  const [onlyRemaining, setOnlyRemaining] = useState(false);
  const pieces = useMemo(() => {
    const steps = buildSteps(p.parts, cs);
    return expandPieces(steps.map((s) => ({ id: s.partId, name: s.name, cut: s.cut, quantity: onlyRemaining ? s.quantity - s.done : s.quantity })));
  }, [p.parts, cs.dimensionMode, cs.allowance, onlyRemaining]); // eslint-disable-line react-hooks/exhaustive-deps
  const result: OptResult = useMemo(
    () => optimize(pieces, p.stock.map((s) => ({ ...s })), { kerf: cs.kerf, trimStart: p.trimStart, trimEnd: p.trimEnd }),
    [pieces, p.stock, cs.kerf, p.trimStart, p.trimEnd],
  );
  const colors = new Map<string, string>();
  p.parts.forEach((x, i) => colors.set(x.id, PALETTE[i % PALETTE.length]));

  // group identical bars for compact display
  const groups = useMemo(() => {
    const m = new Map<string, { bar: Bar; count: number }>();
    for (const b of result.bars) {
      const k = `${b.stockLength}|${b.pieces.map((x) => x.id + ':' + x.length).join(',')}`;
      const g = m.get(k);
      if (g) g.count++;
      else m.set(k, { bar: b, count: 1 });
    }
    return [...m.values()];
  }, [result]);

  const stockUse = new Map<number, number>();
  for (const b of result.bars) stockUse.set(b.stockLength, (stockUse.get(b.stockLength) ?? 0) + 1);

  return (
    <div className="opt-layout">
      <Card
        title={
          <>
            {t('opt.stock')} <ProBadge />
          </>
        }
        actions={<Btn size="sm" icon="plus" onClick={() => setStock([...p.stock, { id: uid(), length: 2440, quantity: null, price: 0 }])}>{t('opt.addStock')}</Btn>}
      >
        <div className="stock-list">
          {p.stock.map((s, i) => (
            <div className="stock-row" key={s.id}>
              <NumberField label={t('opt.length')} value={s.length} suffix="mm" onChange={(v) => setStock(p.stock.map((x) => (x.id === s.id ? { ...x, length: v } : x)))} />
              <NumberField label={t('opt.qty')} value={s.quantity ?? 0} onChange={(v) => setStock(p.stock.map((x) => (x.id === s.id ? { ...x, quantity: v > 0 ? Math.round(v) : null } : x)))} />
              <NumberField label={t('opt.price')} value={s.price} onChange={(v) => setStock(p.stock.map((x) => (x.id === s.id ? { ...x, price: v } : x)))} />
              <button className="icon-btn danger" aria-label={`${t('common.delete')} ${t('opt.stock')} ${i + 1}`} onClick={() => setStock(p.stock.filter((x) => x.id !== s.id))}>
                <Icon name="trash" size={18} />
              </button>
            </div>
          ))}
        </div>
        <div className="form-grid three">
          <NumberField label={t('project.trimStart')} value={p.trimStart} suffix="mm" onChange={(v) => useData.getState().updateProject(p.id, { trimStart: v })} />
          <NumberField label={t('project.trimEnd')} value={p.trimEnd} suffix="mm" onChange={(v) => useData.getState().updateProject(p.id, { trimEnd: v })} />
          <div className="field">
            <span className="field-label">kerf</span>
            <div className="static-val tnum">{f.num(cs.kerf, 2)} mm</div>
          </div>
        </div>
        <label className="check-row">
          <input type="checkbox" checked={onlyRemaining} onChange={(e) => setOnlyRemaining(e.target.checked)} /> {t('opt.onlyRemaining')}
        </label>
        <p className="muted small">{t('opt.model')}</p>
      </Card>

      <Card title={t('opt.result')}>
        {pieces.length === 0 ? (
          <Empty icon="layers" title={t('opt.noPieces')} />
        ) : (
          <>
            <div className="kpis four">
              <div className="kpi">
                <small>{t('opt.bars')}</small>
                <b className="tnum">{result.bars.length}</b>
              </div>
              <div className="kpi">
                <small>{t('opt.waste')}</small>
                <b className={`tnum ${result.wastePct > 20 ? 'warn-text' : 'ok-text'}`}>{f.num(result.wastePct, 1)}%</b>
              </div>
              <div className="kpi">
                <small>{t('opt.stockUsed')}</small>
                <b className="tnum">
                  {f.num(result.totalStock / 1000, 2)} <small>m</small>
                </b>
              </div>
              <div className="kpi">
                <small>{t('opt.cost')}</small>
                <b className="tnum">
                  {f.money(result.totalCost)} <small>lei</small>
                </b>
              </div>
            </div>
            <div className="opt-meta">
              <span className={`badge ${result.exact ? 'ok' : ''}`}>{result.exact ? t('opt.exact') : t('opt.heuristic')}</span>
              {[...stockUse.entries()].map(([len, n]) => (
                <span key={len} className="badge">
                  {n} × {f.num(len, 0)} mm
                </span>
              ))}
            </div>
            {result.unplaced.length > 0 && (
              <div className="banner bad">
                <Icon name="alert" />
                <span>{t('opt.unplaced', { n: result.unplaced.length, list: [...new Set(result.unplaced.map((x) => `${x.label} ${f.num(x.length)}`))].join(', ') })}</span>
              </div>
            )}
            <ol className="bars" aria-label={t('opt.diagram')}>
              {groups.map((g, gi) => (
                <li key={gi} className="bar-item">
                  <div className="bar-head">
                    <b>
                      {g.count > 1 ? `${g.count} × ` : ''}
                      {f.num(g.bar.stockLength, 0)} mm
                    </b>
                    <span className="muted small tnum">
                      {t('opt.offcut')}: {f.num(g.bar.offcut, 1)} mm · {f.num(((g.bar.stockLength - g.bar.used) / g.bar.stockLength) * 100, 1)}%
                    </span>
                  </div>
                  <BarSvg bar={g.bar} colors={colors} trimStart={p.trimStart} trimEnd={p.trimEnd} kerf={cs.kerf} />
                </li>
              ))}
            </ol>
          </>
        )}
      </Card>
    </div>
  );
}

export function BarSvg({ bar, colors, trimStart, trimEnd, kerf }: { bar: Bar; colors: Map<string, string>; trimStart: number; trimEnd: number; kerf: number }) {
  const f = useFmt();
  const W = 1000;
  const sc = W / bar.stockLength;
  const pct = (mm: number) => `${(mm / bar.stockLength) * 100}%`;
  return (
    <div className="bar-wrap">
      <svg className="bar-svg" viewBox={`0 0 ${W} 44`} preserveAspectRatio="none" role="img" aria-label={bar.pieces.map((p) => `${p.label} ${p.length}`).join(', ')}>
        <rect x="0" y="0" width={W} height="44" className="bar-bg" />
        <rect x="0" y="0" width={trimStart * sc} height="44" className="bar-waste" />
        <rect x={W - trimEnd * sc} y="0" width={trimEnd * sc} height="44" className="bar-waste" />
        {bar.pieces.map((pc, i) => {
          const x = (trimStart + pc.offset) * sc;
          const w = pc.length * sc;
          return (
            <g key={i}>
              <rect x={x} y="0" width={w} height="44" fill={colors.get(pc.id) ?? '#888'} />
              {i < bar.pieces.length - 1 && <rect x={x + w} y="0" width={Math.max(1.5, kerf * sc)} height="44" className="bar-kerf" />}
            </g>
          );
        })}
      </svg>
      {bar.pieces.map((pc, i) => (
        <span key={i} className="bar-label" style={{ left: pct(trimStart + pc.offset), width: pct(pc.length) }} title={`${pc.label} ${pc.length}`}>
          <b>{f.num(pc.length, 1)}</b> <em>{pc.label}</em>
        </span>
      ))}
    </div>
  );
}
