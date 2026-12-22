import { useEffect, useMemo, useState } from 'react';
import { useFmt, useT, type Key } from '../i18n';
import { useData, useProject } from '../store/data';
import { useDevice } from '../store/device';
import { orderedSteps, useExec } from '../store/exec';
import { useSettings } from '../store/settings';
import { Btn, Empty, Modal } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';
import { DeviceBanner, SoftEstopButton, StopButton } from '../ui/deviceUi';
import { projectProgress } from './Projects';
import { beep } from '../ui/sound';
import { DEFAULT_CONFIG } from '../device/protocol';

export function ExecuteScreen({ id }: { id?: string }) {
  const t = useT();
  const execId = useExec((s) => s.projectId);
  const projects = useData((s) => s.projects);
  const pid = id ?? execId ?? undefined;
  const p = useProject(pid);
  useEffect(() => {
    if (id && p) useExec.getState().start(id);
  }, [id, p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!id && execId) navigate(`/execute/${execId}`, true);
  }, [id, execId]);

  if (!p) {
    const open = projects.filter((x) => !x.archived && x.parts.length > 0 && projectProgress(x).pct < 100);
    return (
      <div className="screen">
        <div className="screen-head">
          <h1>{t('exec.choose')}</h1>
        </div>
        {open.length === 0 ? (
          <Empty icon="play" title={t('exec.nothing')} text={t('exec.nothingText')} action={<Btn kind="primary" onClick={() => navigate('/projects')}>{t('nav.projects')}</Btn>} />
        ) : (
          <ul className="pick-list">
            {open.map((x) => {
              const pr = projectProgress(x);
              return (
                <li key={x.id}>
                  <a href={`#/execute/${x.id}`} className="pick-item">
                    <Icon name="play" size={28} />
                    <div className="grow">
                      <b>{x.name}</b>
                      <div className="muted small">
                        {x.client} · {pr.done}/{pr.total}
                      </div>
                      <div className="progress">
                        <span style={{ width: `${pr.pct}%` }} />
                      </div>
                    </div>
                    <Icon name="next" />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }
  return <ExecRun projectId={p.id} />;
}

function ExecRun({ projectId }: { projectId: string }) {
  const t = useT();
  const f = useFmt();
  const p = useProject(projectId)!;
  const ex = useExec();
  const status = useDevice((s) => s.status);
  const conn = useDevice((s) => s.conn);
  const confirmSupported = useDevice((s) => s.confirmSupported);
  const cfg = useDevice((s) => s.cfg);
  const sound = useSettings((s) => s.sound);
  const [showHistory, setShowHistory] = useState(false);
  const steps = useMemo(() => (ex.projectId === projectId ? orderedSteps(p, ex.order) : []), [p, ex.order, ex.projectId, projectId]);
  const step = steps[ex.index];
  const allDone = steps.length > 0 && steps.every((s) => s.done >= s.quantity);
  const pieces = steps.reduce((a, s) => a + s.quantity, 0);
  const piecesDone = steps.reduce((a, s) => a + Math.min(s.done, s.quantity), 0);

  useEffect(() => {
    if (ex.phase === 'arrived' && sound) beep(880, 0.12);
    if (ex.phase === 'error' && sound) beep(220, 0.3);
  }, [ex.phase, sound]);

  if (ex.projectId !== projectId || !step) return <div className="screen" />;

  const ready = conn === 'connected' && status?.homed && status.state === 'idle';
  const pos = status?.pos;
  const atTarget = pos !== undefined && Math.abs(pos - step.position) < 0.05 && status?.homed;
  const phase = ex.phase === 'ready' && atTarget && status?.state === 'idle' ? 'arrived' : ex.phase;
  const moving = status?.state === 'moving';
  const outOfRange = !!cfg && (step.position < cfg.minPos - 1e-6 || step.position > cfg.maxPos + 1e-6);

  if (allDone) return <Completion projectId={projectId} />;

  const remainingHere = step.quantity - step.done;
  return (
    <div className={`exec phase-${phase}`}>
      <DeviceBanner />
      <div className="exec-grid">
        <section className="exec-main" aria-label={t('exec.current')}>
          <div className="exec-head">
            <div className="exec-title">
              <span className="exec-step tnum">{t('exec.piece', { i: ex.index + 1, n: steps.length })}</span>
              <h1>{step.name}</h1>
            </div>
            <div className="exec-qty tnum" aria-label={t('exec.piecesOfPart')}>
              <b>{step.done}</b>/{step.quantity} <small>{t('exec.pcs')}</small>
            </div>
          </div>
          <div className="exec-readouts">
          <div className="exec-target">
            <div className="label">{t('exec.target')}</div>
            <div className="target-val tnum" data-testid="target">
              {f.len(step.position, 2)}
              <small>{f.unit}</small>
            </div>
            <div className="muted small">
              {step.cut !== step.length && t('exec.finalCut', { final: f.lenU(step.length, 2), cut: f.lenU(step.cut, 2) })}
              {step.flip && <span className="badge warn"> flip</span>}
            </div>
          </div>
          <div className={`exec-live ${atTarget ? 'at' : ''} ${moving ? 'moving' : ''}`}>
            <div className="label">{t('exec.live')}</div>
            <div className="live-val tnum" data-testid="live-pos" aria-live="off">
              {pos !== undefined && status?.homed ? f.len(pos, 1) : '— — —'}
            </div>
            {pos !== undefined && ex.target !== null && <TravelBar from={pos} to={ex.target} min={cfg?.minPos ?? DEFAULT_CONFIG.minPos} max={cfg?.maxPos ?? DEFAULT_CONFIG.maxPos} />}
          </div>
          </div>

          <div className="exec-phase" role="status" aria-live="assertive">
            {phase === 'ready' && !outOfRange && <p>{t('exec.pressMove', { v: f.lenU(step.position, 2) })}</p>}
            {phase === 'ready' && outOfRange && cfg && (
              <div className="error-box">
                <Icon name="alert" size={36} />
                <div>
                  <b>{t('err.OUT_OF_RANGE')}</b>
                  <p className="small">{t('exec.rangeHint', { min: f.lenU(cfg.minPos), max: f.lenU(cfg.maxPos) })}</p>
                </div>
              </div>
            )}
            {phase === 'sending' && <p>{t('exec.sending')}</p>}
            {phase === 'awaitConfirm' && (
              <div className="confirm-box">
                <Icon name="hand" size={40} />
                <div>
                  <b>{t('exec.pressConfirm')}</b>
                  <p className="small">{t('exec.pressConfirmText')}</p>
                </div>
              </div>
            )}
            {phase === 'moving' && <p>{t('exec.moving')}</p>}
            {phase === 'arrived' && (
              <div className="arrived-box">
                <Icon name="check" size={40} />
                <div>
                  <b>{t('exec.arrived')}</b>
                  <p className="small">{t('exec.arrivedText', { n: remainingHere })}</p>
                </div>
              </div>
            )}
            {phase === 'error' && (
              <div className="error-box">
                <Icon name="alert" size={36} />
                <div>
                  <b>{t('exec.error')}</b>
                  <p className="small">{ex.lastAck?.err ? t(`err.${ex.lastAck.err}` as Key) : t(`state.${status?.state ?? 'offline'}` as Key)}</p>
                </div>
              </div>
            )}
          </div>

          <div className="exec-actions">
            {phase === 'awaitConfirm' ? (
              <>
                {confirmSupported && (
                  <Btn kind="warn" size="xl" icon="check" onClick={() => ex.confirmInApp()}>
                    {t('exec.confirmInApp')}
                  </Btn>
                )}
                <Btn size="xl" icon="x" onClick={() => ex.cancel()}>
                  {t('common.cancel')}
                </Btn>
              </>
            ) : phase === 'arrived' ? (
              <Btn kind="success" size="xl" icon="check" onClick={() => ex.markDone(1)} label={t('exec.markCut')}>
                {t('exec.markCut')} ({step.done + 1}/{step.quantity})
              </Btn>
            ) : moving ? (
              <>
                <StopButton big />
                <SoftEstopButton big />
              </>
            ) : (
              <Btn kind="primary" size="xl" icon="target" disabled={!ready || phase === 'sending' || outOfRange} onClick={() => ex.move()} label={t('exec.move')}>
                {t('exec.move')} → {f.len(step.position, 1)}
              </Btn>
            )}
          </div>
          <div className="exec-secondary">
            <div className="counter" role="group" aria-label={t('exec.counter')}>
              <Btn icon="minus" size="lg" onClick={() => ex.markDone(-1)} disabled={step.done === 0} label={t('exec.minus')} />
              <span className="counter-val tnum">
                <b>{step.done}</b>
                <small>
                  / {step.quantity} {t('exec.pcs')}
                </small>
              </span>
              <Btn icon="plus" size="lg" onClick={() => ex.markDone(1)} disabled={step.done >= step.quantity} label={t('exec.plus')} />
            </div>
            <div className="exec-nav">
              <Btn icon="back" size="lg" className="btn-stack" onClick={() => ex.setIndex(ex.index - 1)} disabled={ex.index === 0}>
                {t('exec.prev')}
              </Btn>
              <Btn icon="skip" size="lg" className="btn-stack" onClick={() => ex.skip()}>
                {t('exec.skip')}
              </Btn>
              <Btn icon="next" size="lg" className="btn-stack" onClick={() => ex.setIndex(ex.index + 1)} disabled={ex.index >= steps.length - 1}>
                {t('exec.next')}
              </Btn>
            </div>
          </div>
        </section>

        <aside className="exec-side">
          <div className="exec-progress">
            <div className="row between">
              <b>{p.name}</b>
              <span className="tnum">
                {piecesDone}/{pieces}
              </span>
            </div>
            <div className="progress big">
              <span style={{ width: `${pieces ? (piecesDone / pieces) * 100 : 0}%` }} />
            </div>
          </div>
          <div className="row between">
            <h3>{t('exec.queue')}</h3>
            <Btn size="sm" icon="history" onClick={() => setShowHistory(true)}>
              {t('exec.history')}
            </Btn>
          </div>
          <ol className="queue">
            {steps.map((s, i) => (
              <li key={s.partId} className={`${i === ex.index ? 'current' : ''} ${s.done >= s.quantity ? 'done' : ''}`}>
                <button onClick={() => ex.setIndex(i)} aria-label={`${s.name} ${f.len(s.position)}`}>
                  <span className="q-idx tnum">{s.done >= s.quantity ? <Icon name="check" size={16} /> : i + 1}</span>
                  <span className="q-name">{s.name}</span>
                  <span className="q-len tnum">{f.len(s.position, 1)}</span>
                  <span className="q-qty tnum">
                    {s.done}/{s.quantity}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>
      <Modal open={showHistory} title={t('exec.history')} onClose={() => setShowHistory(false)}>
        {ex.history.length === 0 ? (
          <p className="muted">{t('exec.noHistory')}</p>
        ) : (
          <ul className="history">
            {ex.history.map((h, i) => (
              <li key={i}>
                <span className="muted tnum">{new Date(h.ts).toLocaleTimeString(f.lang === 'ro' ? 'ro-RO' : 'en-GB')}</span>
                <b>{h.name}</b>
                <span className="tnum">{f.len(h.position, 1)}</span>
                <span className={`badge ${h.action === 'done' ? 'ok' : h.action === 'skip' ? 'warn' : ''}`}>{t(`hist.${h.action}` as Key)}</span>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}

function TravelBar({ from, to, min, max }: { from: number; to: number; min: number; max: number }) {
  const span = Math.max(1, max - min);
  const a = Math.max(0, Math.min(100, ((from - min) / span) * 100));
  const b = Math.max(0, Math.min(100, ((to - min) / span) * 100));
  return (
    <div className="travel" aria-hidden="true">
      <div className="travel-track" />
      <div className="travel-target" style={{ left: `${b}%` }} />
      <div className="travel-pos" style={{ left: `${a}%` }} />
    </div>
  );
}

function Completion({ projectId }: { projectId: string }) {
  const t = useT();
  const f = useFmt();
  const p = useProject(projectId)!;
  const allRecords = useData((s) => s.records);
  const records = useMemo(() => allRecords.filter((r) => r.projectId === projectId), [allRecords, projectId]);
  const pr = projectProgress(p);
  const metres = records.reduce((a, r) => a + r.length, 0) / 1000;
  return (
    <div className="completion" role="status">
      <div className="completion-icon">
        <Icon name="check" size={64} />
      </div>
      <h1>{t('exec.complete')}</h1>
      <p>{t('exec.completeText', { name: p.name })}</p>
      <div className="kpis three">
        <div className="kpi">
          <small>{t('projects.pieces')}</small>
          <b className="tnum">{pr.total}</b>
        </div>
        <div className="kpi">
          <small>{t('stats.metres')}</small>
          <b className="tnum">{f.num(metres, 2)} m</b>
        </div>
        <div className="kpi">
          <small>{t('projects.partsCount')}</small>
          <b className="tnum">{p.parts.length}</b>
        </div>
      </div>
      <div className="row gap wrap center-x">
        <Btn kind="primary" size="lg" icon="folder" onClick={() => (useExec.getState().reset(), navigate('/projects'))}>
          {t('nav.projects')}
        </Btn>
        <Btn size="lg" icon="printer" onClick={() => navigate(`/print/${p.id}`)}>
          {t('project.print')}
        </Btn>
      </div>
    </div>
  );
}
