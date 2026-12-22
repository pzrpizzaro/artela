import { useEffect, useRef, useState } from 'react';
import { useFmt, useT } from '../i18n';
import { client, useDevice } from '../store/device';
import { useSettings } from '../store/settings';
import { Btn, Card, Segmented } from '../ui/kit';
import { NumPad } from '../ui/NumPad';
import { Icon } from '../ui/Icon';
import { DeviceBanner, SoftEstopButton, StopButton } from '../ui/deviceUi';
import { DEFAULT_CONFIG } from '../device/protocol';

const STEPS = ['0.1', '1', '10', '100'] as const;

export function ManualScreen() {
  const t = useT();
  const f = useFmt();
  const status = useDevice((s) => s.status);
  const cfg = useDevice((s) => s.cfg);
  const conn = useDevice((s) => s.conn);
  const cmd = useDevice((s) => s.cmd);
  const confirmSupported = useDevice((s) => s.confirmSupported);
  const favourites = useSettings((s) => s.favourites);
  const speedPct = useSettings((s) => s.speedPct);
  const setS = useSettings((s) => s.set);
  const [step, setStep] = useState<(typeof STEPS)[number]>('10');
  const [padOpen, setPadOpen] = useState(false);
  const [lastTarget, setLastTarget] = useState<number | null>(null);
  const [editFav, setEditFav] = useState(false);
  const jogging = useRef<0 | 1 | -1>(0);

  const connected = conn === 'connected';
  const idle = status?.state === 'idle' || status?.state === 'needsHoming';
  const homed = !!status?.homed;
  const speed = cfg ? Math.max(5, Math.round((cfg.maxSpeed * speedPct) / 100)) : undefined;

  const goTo = async (pos: number) => {
    setLastTarget(pos);
    await cmd(speed && speedPct < 100 ? { t: 'move', pos, speed } : { t: 'move', pos });
  };
  const jog = (dir: 1 | -1) => cmd({ t: 'jog', dist: dir * Number(step), speed: Math.min(speed ?? 100, 100) });

  const holdStart = (dir: 1 | -1) => {
    if (!connected || jogging.current) return;
    jogging.current = dir;
    void client.jogStart(dir, Math.min(speed ?? 60, homed ? 150 : 20));
  };
  const holdEnd = () => {
    if (!jogging.current) return;
    const d = jogging.current;
    jogging.current = 0;
    void client.jogStop(d);
  };
  useEffect(() => {
    const up = () => holdEnd();
    window.addEventListener('pointerup', up);
    window.addEventListener('blur', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('blur', up);
      holdEnd();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="screen manual">
      <DeviceBanner />
      <div className="manual-grid">
        <Card className="manual-readout">
          <div className="label">{t('manual.position')}</div>
          <div className="live-val tnum" data-testid="manual-pos">
            {status && homed ? f.len(status.pos, 2) : '— — —'}
            <small>{f.unit}</small>
          </div>
          <div className="readout-meta">
            <span className={`badge ${homed ? 'ok' : 'warn'}`}>{homed ? t('manual.homed') : t('manual.notHomed')}</span>
            {status?.target !== null && status?.target !== undefined && (
              <span className="badge">
                → {f.len(status.target, 2)} {f.unit}
              </span>
            )}
            {status?.encPos !== undefined && (
              <span className="badge">
                enc {f.len(status.encPos, 2)} · Δ {f.num(status.err ?? 0, 3)}
              </span>
            )}
          </div>
          {status?.confirmRequired && (
            <div className="confirm-box">
              <Icon name="hand" size={36} />
              <div className="grow">
                <b>{t('exec.pressConfirm')}</b>
                <p className="small">{t('exec.pressConfirmText')}</p>
              </div>
              <div className="col gap-sm">
                {confirmSupported && (
                  <Btn kind="warn" icon="check" onClick={() => cmd({ t: 'confirm' })}>
                    {t('exec.confirmInApp')}
                  </Btn>
                )}
                <Btn icon="x" onClick={() => cmd({ t: 'stop' })}>
                  {t('common.cancel')}
                </Btn>
              </div>
            </div>
          )}
          <div className="manual-actions">
            <Btn kind="primary" size="xl" icon="keypad" className="manual-goto" disabled={!connected || !homed || !idle} onClick={() => setPadOpen(true)}>
              {t('manual.goto')}
            </Btn>
            <Btn size="xl" icon="home" disabled={!connected || !idle} onClick={() => cmd({ t: 'home' })} label={t('common.home')}>
              {t('common.home')}
            </Btn>
            <StopButton big />
          </div>
          <div className="estop-row">
            <SoftEstopButton />
            <span className="muted small">{t('estop.hint')}</span>
          </div>
          <NumPad
            open={padOpen}
            title={t('manual.goto')}
            initial={lastTarget}
            min={cfg?.minPos ?? DEFAULT_CONFIG.minPos}
            max={cfg?.maxPos ?? DEFAULT_CONFIG.maxPos}
            onClose={() => setPadOpen(false)}
            onSubmit={(v) => void goTo(v)}
            submitLabel={t('manual.goto')}
          />
        </Card>

        <Card title={t('manual.jog')} className="manual-jog">
          <Segmented label={t('manual.step')} value={step} onChange={setStep} options={STEPS.map((s) => ({ value: s, label: `${f.lang === 'ro' ? s.replace('.', ',') : s} mm` }))} />
          <div className="jog-pad">
            <Btn size="xl" icon="back" disabled={!connected || !idle} onClick={() => jog(-1)} label={t('manual.jogMinus', { s: step })}>
              −{f.lang === 'ro' ? step.replace('.', ',') : step}
            </Btn>
            <Btn size="xl" icon="next" disabled={!connected || !idle} onClick={() => jog(1)} label={t('manual.jogPlus', { s: step })}>
              +{f.lang === 'ro' ? step.replace('.', ',') : step}
            </Btn>
          </div>
          <div className="hold-hint muted small">{t('manual.holdHint')}</div>
          <div className="jog-pad">
            {([-1, 1] as const).map((d) => (
              <button
                key={d}
                className="btn btn-xl hold-btn"
                disabled={!connected}
                aria-label={d < 0 ? t('manual.holdMinus') : t('manual.holdPlus')}
                onPointerDown={(e) => {
                  (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                  holdStart(d);
                }}
                onPointerUp={holdEnd}
                onPointerCancel={holdEnd}
                onContextMenu={(e) => e.preventDefault()}
              >
                <Icon name={d < 0 ? 'back' : 'next'} size={30} />
                <span>{d < 0 ? t('manual.holdMinus') : t('manual.holdPlus')}</span>
              </button>
            ))}
          </div>
          <div className="field">
            <label htmlFor="speed">
              {t('manual.speed')}: <b className="tnum">{speedPct}%</b>
              {speed ? <span className="muted"> ({speed} mm/s)</span> : null}
            </label>
            <input id="speed" type="range" min={10} max={100} step={10} value={speedPct} onChange={(e) => setS({ speedPct: Number(e.target.value) })} />
          </div>
        </Card>

        <Card
          className="manual-fav"
          title={t('manual.favourites')}
          actions={
            <Btn size="sm" icon={editFav ? 'check' : 'edit'} onClick={() => setEditFav(!editFav)}>
              {editFav ? t('common.done') : t('common.edit')}
            </Btn>
          }
        >
          <div className="fav-grid">
            {favourites.map((v, i) => (
              <div key={`${v}-${i}`} className={`fav ${editFav ? 'editing' : ''}`}>
                <button className="fav-btn tnum" disabled={!connected || !homed || !idle || editFav} onClick={() => goTo(v)} aria-label={`${t('manual.goto')} ${f.len(v)}`}>
                  {f.len(v, 1)}
                  <small>{f.unit}</small>
                </button>
                {editFav && (
                  <button className="icon-btn danger fav-x" aria-label={`${t('common.delete')} ${f.len(v)}`} onClick={() => setS({ favourites: favourites.filter((_, j) => j !== i) })}>
                    <Icon name="trash" size={18} />
                  </button>
                )}
              </div>
            ))}
            {status && homed && editFav && (
              <button className="fav-btn add" onClick={() => setS({ favourites: [...favourites, Math.round(status.pos * 10) / 10].sort((a, b) => a - b) })}>
                <Icon name="plus" />
                <small>{t('manual.addCurrent')}</small>
              </button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
