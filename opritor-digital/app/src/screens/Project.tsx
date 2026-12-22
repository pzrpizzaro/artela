import { useMemo, useState } from 'react';
import { useFmt, useT, type Key } from '../i18n';
import { useData, useProject } from '../store/data';
import { useSettings } from '../store/settings';
import { cutSettingsFor } from '../store/exec';
import type { DimensionMode, Part, Project, SortStrategy } from '../domain/types';
import { partCutLength, partStopPosition, planSequential } from '../domain/cutting';
import { buildSteps, sequenceTravel, sortSteps, totals } from '../domain/sequence';
import { exportParts, importParts } from '../domain/csv';
import { Btn, Card, Empty, Field, Modal, NumberField, Segmented, Select, Stepper, TextField, Toggle, downloadFile, pickFile, toast } from '../ui/kit';
import { LengthInput, NumPad } from '../ui/NumPad';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';
import { OptimizeTab } from './Optimize';
import { KerfDiagram } from '../ui/KerfDiagram';
import { useDevice } from '../store/device';
import { DEFAULT_CONFIG } from '../device/protocol';

type Tab = 'parts' | 'optimize' | 'details';

export const SORTS: SortStrategy[] = ['longToShort', 'shortToLong', 'minTravel', 'priority', 'asEntered'];

export function ProjectScreen({ id, tab }: { id?: string; tab: Tab }) {
  const t = useT();
  const p = useProject(id);
  if (!p)
    return (
      <div className="screen">
        <Empty icon="folder" title={t('project.notFound')} action={<Btn onClick={() => navigate('/projects')}>{t('common.back')}</Btn>} />
      </div>
    );
  return (
    <div className="screen">
      <div className="screen-head">
        <div className="row gap center">
          <button className="icon-btn" onClick={() => navigate('/projects')} aria-label={t('common.back')}>
            <Icon name="back" />
          </button>
          <div>
            <h1>{p.name || t('projects.untitled')}</h1>
            <p className="sub">
              {[p.client, p.material && `${p.material} ${p.thickness} mm`, p.date].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <Btn kind="primary" size="lg" icon="play" onClick={() => navigate(`/execute/${p.id}`)} disabled={p.parts.length === 0}>
          {t('project.startCutting')}
        </Btn>
      </div>
      <div className="tabs" role="tablist">
        {(['parts', 'optimize', 'details'] as Tab[]).map((k) => (
          <a key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} href={`#/project/${p.id}${k === 'parts' ? '' : '/' + k}`}>
            <Icon name={k === 'parts' ? 'ruler' : k === 'optimize' ? 'layers' : 'edit'} size={18} />
            {t(`project.tab.${k}` as Key)}
          </a>
        ))}
      </div>
      {tab === 'parts' && <PartsTab p={p} />}
      {tab === 'optimize' && <OptimizeTab p={p} />}
      {tab === 'details' && <DetailsTab p={p} />}
    </div>
  );
}

function PartsTab({ p }: { p: Project }) {
  const t = useT();
  const f = useFmt();
  const blades = useData((s) => s.blades);
  const { addPart, updatePart, deletePart, updateProject } = useData.getState();
  const [editing, setEditing] = useState<Part | null>(null);
  const [seqOpen, setSeqOpen] = useState(false);
  const [name, setName] = useState('');
  const [len, setLen] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [padOpen, setPadOpen] = useState(false);
  const [explain, setExplain] = useState(false);
  const cs = cutSettingsFor(p);
  const steps = useMemo(() => sortSteps(buildSteps(p.parts, cs), p.sortStrategy), [p, cs.kerf, cs.calibrationOffset, cs.flipOffset]); // eslint-disable-line react-hooks/exhaustive-deps
  const tot = totals(steps);
  const blade = blades.find((b) => b.id === p.bladeId) ?? blades[0];
  const range = useDevice((s) => s.cfg) ?? DEFAULT_CONFIG;

  const quickAdd = async () => {
    if (!len || len <= 0) {
      setPadOpen(true);
      return;
    }
    await addPart(p.id, { name: name.trim() || `P${p.parts.length + 1}`, length: len, quantity: qty, material: p.material });
    setName('');
    setLen(null);
    setQty(1);
  };

  const doImport = async () => {
    const file = await pickFile('.csv,text/csv,.txt');
    if (!file) return;
    const r = importParts(await file.text());
    for (const part of r.parts) await addPart(p.id, part);
    toast(t('project.imported', { n: r.parts.length, e: r.errors.length }), r.errors.length ? 'error' : 'ok');
  };

  return (
    <div className="parts-layout">
      <div className="parts-main">
        <Card className="quick-add">
          <form
            className="qa-row"
            onSubmit={(e) => {
              e.preventDefault();
              void quickAdd();
            }}
          >
            <div className="field grow">
              <label htmlFor="qa-name">{t('part.name')}</label>
              <input id="qa-name" className="input" value={name} placeholder={t('part.namePh')} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <span className="field-label">{t('part.length')}</span>
              <button type="button" className="input length-input big" aria-label={t('part.length')} onClick={() => setPadOpen(true)}>
                <span className="tnum">{len ? f.len(len, 2) : '—'}</span>
                <span className="unit">{f.unit}</span>
                <Icon name="keypad" size={18} />
              </button>
            </div>
            <div className="field">
              <span className="field-label">{t('part.qty')}</span>
              <Stepper label={t('part.qty')} value={qty} min={1} onChange={setQty} />
            </div>
            <Btn type="submit" kind="primary" size="lg" icon="plus" label={t('part.add')}>
              {t('part.add')}
            </Btn>
          </form>
          <NumPad open={padOpen} title={t('part.length')} initial={len} min={0.1} max={5000} onClose={() => setPadOpen(false)} onSubmit={(v) => setLen(v)} />
        </Card>

        {p.parts.length === 0 ? (
          <Empty icon="ruler" title={t('project.noParts')} text={t('project.noPartsText')} action={<Btn icon="upload" onClick={doImport}>{t('project.importCsv')}</Btn>} />
        ) : (
          <div className="table-wrap">
            <table className="parts-table" aria-label={t('project.cutList')}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t('part.name')}</th>
                  <th className="r hide-sm">{t('part.length')}</th>
                  <th className="r hide-sm">{t('part.cut')}</th>
                  <th className="r">{t('part.stop')}</th>
                  <th className="r">{t('part.qty')}</th>
                  <th className="hide-sm">{t('part.info')}</th>
                  <th className="r hide-sm">{t('part.done')}</th>
                  <th>
                    <span className="sr-only">{t('project.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {steps.map((s, i) => {
                  const part = p.parts.find((x) => x.id === s.partId)!;
                  const complete = s.done >= s.quantity;
                  return (
                    <tr key={s.partId} className={complete ? 'complete' : ''}>
                      <td className="muted tnum c-idx">{i + 1}</td>
                      <td className="c-name">
                        <button className="link-btn" onClick={() => setEditing(part)} aria-label={`${t('common.edit')} ${part.name}`}>
                          {part.name}
                        </button>
                        {part.notes && <div className="muted small">{part.notes}</div>}
                        <div className="muted small show-sm tnum">
                          {f.len(part.length, 2)}
                          {s.cut !== part.length ? ` → ${f.len(s.cut, 2)}` : ''}
                        </div>
                      </td>
                      <td className="r tnum hide-sm">{f.len(part.length, 2)}</td>
                      <td className="r tnum hide-sm">{f.len(s.cut, 2)}</td>
                      <td className="r tnum strong c-pos">{f.len(s.position, 2)}</td>
                      <td className="r tnum c-qty">
                        × {part.quantity}
                        <span className="show-sm muted small">
                          {' '}
                          · {s.done}/{s.quantity}
                        </span>
                      </td>
                      <td className="hide-sm">
                        <div className="badges">
                          {part.width ? <span className="badge">{t('part.w')} {f.num(part.width)}</span> : null}
                          {(part.bandA > 0 || part.bandB > 0) && (
                            <span className="badge band" title={t('part.banding')}>
                              ⎸{f.num(part.bandA)} / {f.num(part.bandB)}⎹
                            </span>
                          )}
                          {part.grain && <span className="badge">{part.grain}</span>}
                          {part.flip && <span className="badge warn">flip</span>}
                          {part.priority <= 2 && <span className="badge accent">P{part.priority}</span>}
                          {(s.position < range.minPos || s.position > range.maxPos) && (
                            <span className="badge bad" title={t('err.OUT_OF_RANGE')}>
                              ⚠ {f.num(range.minPos)}…{f.num(range.maxPos)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="r tnum hide-sm">
                        <span className={complete ? 'ok-text' : ''}>
                          {s.done}/{s.quantity}
                        </span>
                      </td>
                      <td className="r nowrap c-act">
                        <button className="icon-btn" onClick={() => setEditing(part)} aria-label={`${t('common.edit')} ${part.name}`}>
                          <Icon name="edit" size={18} />
                        </button>
                        <button className="icon-btn danger" onClick={() => deletePart(p.id, part.id)} aria-label={`${t('common.delete')} ${part.name}`}>
                          <Icon name="trash" size={18} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <aside className="parts-side">
        <Card title={t('project.summary')}>
          <div className="kpis">
            <div className="kpi">
              <small>{t('project.totalPieces')}</small>
              <b className="tnum">{tot.pieces}</b>
            </div>
            <div className="kpi">
              <small>{t('project.remaining')}</small>
              <b className="tnum">{tot.remaining}</b>
            </div>
            <div className="kpi">
              <small>{t('project.totalLength')}</small>
              <b className="tnum">
                {f.num(tot.totalLength / 1000, 2)} <small>m</small>
              </b>
            </div>
            <div className="kpi">
              <small>{t('project.travel')}</small>
              <b className="tnum">
                {f.num(sequenceTravel(steps) / 1000, 2)} <small>m</small>
              </b>
            </div>
          </div>
          <Select
            label={t('project.blade')}
            value={p.bladeId ?? ''}
            onChange={(v) => updateProject(p.id, { bladeId: v })}
            options={blades.map((b) => ({ value: b.id, label: `${b.name} — kerf ${f.num(b.kerf, 2)}` }))}
          />
          <Select label={t('project.sort')} value={p.sortStrategy} onChange={(v) => updateProject(p.id, { sortStrategy: v })} options={SORTS.map((s) => ({ value: s, label: t(`sort.${s}` as Key) }))} />
          <div className="mode-line">
            <span className="muted">{t('project.dimMode')}:</span> <b>{t(`dim.${p.dimensionMode}` as Key)}</b>
            {p.allowance ? (
              <>
                {' · '}
                <span className="muted">{t('project.allowance')}:</span> <b>+{f.num(p.allowance, 2)}</b>
              </>
            ) : null}
          </div>
          <button className="link-btn small" onClick={() => setExplain(!explain)} aria-expanded={explain}>
            <Icon name="info" size={16} /> {t('kerf.how')}
          </button>
          {explain && (
            <div className="explain">
              <KerfDiagram kerf={blade?.kerf ?? 3.2} />
              <p className="small">{t('kerf.explain', { kerf: f.num(blade?.kerf ?? 3.2, 2) })}</p>
            </div>
          )}
        </Card>
        <Card title={t('project.tools')}>
          <div className="tool-grid">
            <Btn icon="upload" onClick={doImport}>
              {t('project.importCsv')}
            </Btn>
            <Btn
              icon="download"
              disabled={!p.parts.length}
              onClick={() =>
                downloadFile(`${slug(p.name)}.csv`, exportParts(p.parts, f.lang, (x) => ({ [f.lang === 'ro' ? 'Cota opritor' : 'Stop position']: partStopPosition(x, cs), [f.lang === 'ro' ? 'Lungime debitare' : 'Cut length']: partCutLength(x, cs) })), 'text/csv;charset=utf-8')
              }
            >
              {t('project.exportCsv')}
            </Btn>
            <Btn icon="printer" disabled={!p.parts.length} onClick={() => navigate(`/print/${p.id}`)}>
              {t('project.print')}
            </Btn>
            <Btn icon="qr" disabled={!p.parts.length} onClick={() => navigate(`/labels/${p.id}`)}>
              {t('project.labels')}
            </Btn>
            <Btn icon="ruler" disabled={!p.parts.length} onClick={() => setSeqOpen(true)}>
              {t('seq.title')}
            </Btn>
            <Btn
              icon="undo"
              disabled={!p.parts.some((x) => x.done > 0)}
              onClick={() => updateProject(p.id, (pp) => ({ parts: pp.parts.map((x) => ({ ...x, done: 0 })), status: 'draft' }))}
            >
              {t('project.resetDone')}
            </Btn>
          </div>
        </Card>
      </aside>
      {editing && <PartEditor p={p} part={editing} onClose={() => setEditing(null)} onSave={(patch) => updatePart(p.id, editing.id, patch)} />}
      {seqOpen && <SequentialModal p={p} onClose={() => setSeqOpen(false)} />}
    </div>
  );
}

export const slug = (s: string) =>
  (s || 'proiect')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

function PartEditor({ p, part, onClose, onSave }: { p: Project; part: Part; onClose: () => void; onSave: (patch: Partial<Part>) => void }) {
  const t = useT();
  const f = useFmt();
  const [d, setD] = useState<Part>({ ...part });
  const cs = cutSettingsFor(p);
  const set = (patch: Partial<Part>) => setD({ ...d, ...patch });
  return (
    <Modal
      open
      title={t('part.edit')}
      onClose={onClose}
      wide
      footer={
        <>
          <Btn onClick={onClose}>{t('common.cancel')}</Btn>
          <Btn
            kind="primary"
            icon="check"
            onClick={() => {
              onSave(d);
              onClose();
            }}
          >
            {t('common.save')}
          </Btn>
        </>
      }
    >
      <div className="form-grid two">
        <TextField label={t('part.name')} value={d.name} onChange={(v) => set({ name: v })} />
        <LengthInput label={t('part.length')} value={d.length} onChange={(v) => set({ length: v })} min={0.1} max={5000} />
        <Field label={t('part.qty')}>
          <Stepper label={t('part.qty')} value={d.quantity} min={1} onChange={(v) => set({ quantity: v })} />
        </Field>
        <NumberField label={t('part.width')} value={d.width ?? 0} onChange={(v) => set({ width: v || undefined })} suffix="mm" />
        <NumberField label={t('part.bandA')} value={d.bandA} onChange={(v) => set({ bandA: v })} suffix="mm" step={0.1} />
        <NumberField label={t('part.bandB')} value={d.bandB} onChange={(v) => set({ bandB: v })} suffix="mm" step={0.1} />
        <TextField label={t('part.material')} value={d.material ?? ''} onChange={(v) => set({ material: v })} />
        <Select
          label={t('part.grain')}
          value={d.grain ?? ''}
          onChange={(v) => set({ grain: v || undefined })}
          options={[
            { value: '', label: t('part.grainNone') },
            { value: '↕', label: t('part.grainLength') },
            { value: '↔', label: t('part.grainWidth') },
          ]}
        />
        <Select
          label={t('part.priority')}
          value={String(d.priority)}
          onChange={(v) => set({ priority: Number(v) })}
          options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} — ${t(`prio.${n}` as Key)}` }))}
        />
        <TextField label={t('part.notes')} value={d.notes ?? ''} onChange={(v) => set({ notes: v })} />
      </div>
      <Toggle label={t('part.flip')} hint={t('part.flipHint')} checked={!!d.flip} onChange={(v) => set({ flip: v })} />
      <div className="calc-preview">
        <div>
          <small>{t('part.cut')}</small>
          <b className="tnum">{f.lenU(partCutLength(d, cs), 2)}</b>
        </div>
        <div>
          <small>{t('part.stop')}</small>
          <b className="tnum accent-text">{f.lenU(partStopPosition(d, cs), 2)}</b>
        </div>
        <div className="muted small">
          {p.dimensionMode === 'final' ? t('part.calcFinal', { a: f.num(d.bandA, 2), b: f.num(d.bandB, 2) }) : t('part.calcCut')}
          {p.allowance ? ` + ${t('project.allowance').toLowerCase()} ${f.num(p.allowance, 2)}` : ''}
          {cs.calibrationOffset ? ` + ${t('blade.calOffset').toLowerCase()} ${f.num(cs.calibrationOffset, 2)}` : ''}
        </div>
      </div>
    </Modal>
  );
}

function SequentialModal({ p, onClose }: { p: Project; onClose: () => void }) {
  const t = useT();
  const f = useFmt();
  const cs = cutSettingsFor(p);
  const [board, setBoard] = useState<number>(p.stock[0]?.length ?? 2800);
  const [trim, setTrim] = useState<number>(p.trimStart);
  const steps = sortSteps(buildSteps(p.parts, cs), p.sortStrategy).filter((s) => s.done < s.quantity);
  const [sel, setSel] = useState<string>(steps[0]?.partId ?? '');
  const step = steps.find((s) => s.partId === sel);
  const [count, setCount] = useState(Math.max(1, (step?.quantity ?? 1) - (step?.done ?? 0)));
  const lengths = step ? Array.from({ length: count }, () => step.cut) : [];
  const plan = planSequential(board, lengths, cs.kerf, trim, cs);
  return (
    <Modal open title={t('seq.title')} onClose={onClose} wide footer={<Btn onClick={onClose}>{t('common.close')}</Btn>}>
      <p className="muted small">{t('seq.text')}</p>
      <div className="form-grid two">
        <LengthInput label={t('seq.board')} value={board} onChange={setBoard} min={1} max={10000} />
        <NumberField label={t('seq.trim')} value={trim} onChange={setTrim} suffix="mm" />
        <Select label={t('seq.part')} value={sel} onChange={setSel} options={steps.map((s) => ({ value: s.partId, label: `${s.name} — ${f.len(s.cut)} ${f.unit}` }))} />
        <Field label={t('seq.count')}>
          <Stepper label={t('seq.count')} value={count} min={1} max={500} onChange={setCount} />
        </Field>
      </div>
      <div className={`banner ${plan.fits ? 'ok' : 'bad'}`}>
        <Icon name={plan.fits ? 'check' : 'alert'} />
        <span>
          {plan.fits ? t('seq.fits', { used: f.lenU(plan.consumed), rest: f.lenU(plan.remaining) }) : t('seq.noFit', { n: plan.fitCount, total: count })}
        </span>
      </div>
      <svg className="seq-svg" viewBox={`0 0 1000 60`} preserveAspectRatio="none" role="img" aria-label={t('seq.title')}>
        <rect x="0" y="10" width="1000" height="40" rx="4" className="bar-bg" />
        {trim > 0 && <rect x="0" y="10" width={((trim + cs.kerf) / board) * 1000} height="40" className="bar-waste" />}
        {plan.cuts.map((c, i) => {
          const end = c.boardOffset;
          const start = end - c.length;
          if (start >= board) return null;
          return <rect key={i} x={(start / board) * 1000} y="10" width={(Math.min(c.length, board - start) / board) * 1000} height="40" className={`bar-piece ${c.remaining < 0 ? 'over' : ''}`} />;
        })}
      </svg>
      <div className="table-wrap">
        <table className="mini-table">
          <thead>
            <tr>
              <th>#</th>
              <th className="r">{t('part.stop')}</th>
              <th className="r">{t('seq.mark')}</th>
              <th className="r">{t('seq.left')}</th>
            </tr>
          </thead>
          <tbody>
            {plan.cuts.map((c) => (
              <tr key={c.index} className={c.remaining < -1e-6 ? 'bad-row' : ''}>
                <td className="tnum">{c.index + 1}</td>
                <td className="r tnum strong">{f.len(c.position, 2)}</td>
                <td className="r tnum">{f.len(c.boardOffset, 1)}</td>
                <td className="r tnum">
                  {f.len(c.remaining, 1)}
                  {c.lastWithoutKerf ? ' ✓' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

function DetailsTab({ p }: { p: Project }) {
  const t = useT();
  const f = useFmt();
  const blades = useData((s) => s.blades);
  const flipOffset = useSettings((s) => s.flipOffset);
  const up = (patch: Partial<Project>) => useData.getState().updateProject(p.id, patch);
  return (
    <div className="details-grid">
      <Card title={t('project.info')}>
        <div className="form-grid two">
          <TextField label={t('project.name')} value={p.name} onChange={(v) => up({ name: v })} />
          <TextField label={t('project.client')} value={p.client} onChange={(v) => up({ client: v })} />
          <TextField label={t('project.date')} type="date" value={p.date} onChange={(v) => up({ date: v })} />
          <Select label={t('project.status')} value={p.status} onChange={(v) => up({ status: v, archived: v === 'archived' })} options={(['draft', 'inProgress', 'done', 'archived'] as const).map((s) => ({ value: s, label: t(`status.${s}` as Key) }))} />
          <TextField label={t('project.material')} value={p.material} onChange={(v) => up({ material: v })} />
          <NumberField label={t('project.thickness')} value={p.thickness} onChange={(v) => up({ thickness: v })} suffix="mm" />
        </div>
        <Field label={t('project.notes')} htmlFor="pnotes">
          <textarea id="pnotes" className="input" rows={3} value={p.notes} onChange={(e) => up({ notes: e.target.value })} />
        </Field>
      </Card>
      <Card title={t('project.cutting')}>
        <Field label={t('project.dimMode')} hint={t(`dim.${p.dimensionMode}Hint` as Key)}>
          <Segmented<DimensionMode> label={t('project.dimMode')} value={p.dimensionMode} onChange={(v) => up({ dimensionMode: v })} options={[{ value: 'final', label: t('dim.final') }, { value: 'cut', label: t('dim.cut') }]} />
        </Field>
        <div className="form-grid two">
          <NumberField label={t('project.allowance')} value={p.allowance} onChange={(v) => up({ allowance: v })} suffix="mm" hint={t('project.allowanceHint')} />
          <Select label={t('project.blade')} value={p.bladeId ?? ''} onChange={(v) => up({ bladeId: v })} options={blades.map((b) => ({ value: b.id, label: `${b.name} (kerf ${f.num(b.kerf, 2)})` }))} />
          <NumberField label={t('project.trimStart')} value={p.trimStart} onChange={(v) => up({ trimStart: v })} suffix="mm" />
          <NumberField label={t('project.trimEnd')} value={p.trimEnd} onChange={(v) => up({ trimEnd: v })} suffix="mm" />
          <Select label={t('project.sort')} value={p.sortStrategy} onChange={(v) => up({ sortStrategy: v })} options={SORTS.map((s) => ({ value: s, label: t(`sort.${s}` as Key) }))} />
          <div className="field">
            <span className="field-label">{t('settings.flipOffset')}</span>
            <div className="static-val tnum">
              {f.lenU(flipOffset, 2)} <a href="#/settings">{t('common.change')}</a>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
