import { useState } from 'react';
import { useFmt, useT } from '../i18n';
import { useDevice } from '../store/device';
import { useData } from '../store/data';
import { Btn, Card, Segmented, Select, toast } from '../ui/kit';
import { LengthInput } from '../ui/NumPad';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';
import { DeviceBanner } from '../ui/deviceUi';
import { KerfDiagram } from '../ui/KerfDiagram';
import { DEFAULT_CONFIG } from '../device/protocol';

type Step = 0 | 1 | 2 | 3 | 4;

export function CalibrateScreen() {
  const t = useT();
  const f = useFmt();
  const dev = useDevice();
  const blades = useData((s) => s.blades);
  const st = dev.status;
  const [step, setStep] = useState<Step>(0);
  const minPos = dev.cfg?.minPos ?? DEFAULT_CONFIG.minPos;
  const maxPos = dev.cfg?.maxPos ?? DEFAULT_CONFIG.maxPos;
  // test positions derived from the device's travel range (never hardcoded)
  const [p1, setP1] = useState(() => Math.round(minPos + 70));
  const [p2, setP2] = useState(() => Math.round(maxPos - 300));
  const [m1, setM1] = useState<number | null>(null);
  const [m2, setM2] = useState<number | null>(null);
  const [pz, setPz] = useState(() => Math.round(minPos + 170));
  const [mz, setMz] = useState<number | null>(null);
  const [zeroMode, setZeroMode] = useState<'device' | 'blade'>('device');
  const [bladeId, setBladeId] = useState(blades[0]?.id ?? '');
  const ready = dev.conn === 'connected' && st?.homed && st.state === 'idle';
  const atPos = (p: number) => !!st && Math.abs(st.pos - p) < 0.05 && st.state === 'idle';

  const moveTo = (p: number) => dev.cmd({ t: 'move', pos: p });
  const simMeasure = (set: (v: number) => void) => {
    if (dev.sim) set(Math.round(dev.sim.real * 100) / 100);
  };

  const applyScale = async () => {
    if (m1 === null || m2 === null) return;
    const commanded = p2 - p1;
    const measured = m2 - m1;
    const a = await dev.cmd({ t: 'calibrate', commanded, measured });
    if (a.ok) {
      toast(t('cal.scaleDone', { v: f.num(a.cfg?.stepsPerMm ?? dev.cfg?.stepsPerMm ?? 0, 4) }), 'ok');
      setStep(3);
    }
  };
  const applyZero = async () => {
    if (mz === null || !st) return;
    if (zeroMode === 'device') {
      const a = await dev.cmd({ t: 'setZero', pos: mz });
      if (!a.ok) return;
    } else {
      const b = blades.find((x) => x.id === bladeId);
      if (b) await useData.getState().saveBlade({ ...b, calibrationOffset: Math.round((b.calibrationOffset + (pz - mz)) * 100) / 100 });
    }
    toast(t('cal.zeroDone'), 'ok');
    setStep(4);
  };

  const measure = (label: string, value: number | null, onChange: (v: number) => void) => (
    <div className="measure-row">
      <LengthInput label={label} value={value} onChange={onChange} min={1} max={3000} />
      {dev.sim && (
        <Btn size="sm" icon="ruler" onClick={() => simMeasure(onChange)}>
          {t('cal.simMeasure')}
        </Btn>
      )}
    </div>
  );

  const moveBtn = (p: number) => (
    <Btn kind={atPos(p) ? 'success' : 'primary'} icon={atPos(p) ? 'check' : 'target'} disabled={!ready && !atPos(p)} onClick={() => moveTo(p)}>
      {atPos(p) ? t('cal.atPos', { v: f.lenU(p) }) : t('cal.moveTo', { v: f.lenU(p) })}
    </Btn>
  );

  return (
    <div className="screen narrow">
      <div className="screen-head">
        <div className="row gap center">
          <button className="icon-btn" onClick={() => navigate('/device')} aria-label={t('common.back')}>
            <Icon name="back" />
          </button>
          <div>
            <h1>{t('cal.title')}</h1>
            <p className="sub">{t('cal.short')}</p>
          </div>
        </div>
      </div>
      <DeviceBanner />
      <ol className="wizard-steps" aria-label={t('cal.title')}>
        {[t('cal.s0'), t('cal.s1'), t('cal.s2'), t('cal.s3'), t('cal.s4')].map((s, i) => (
          <li key={i} className={i === step ? 'on' : i < step ? 'done' : ''}>
            <span className="tnum">{i < step ? <Icon name="check" size={14} /> : i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <Card>
        {step === 0 && (
          <div className="wizard-body">
            <h2>{t('cal.s0')}</h2>
            <p>{t('cal.introText')}</p>
            <KerfDiagram kerf={blades[0]?.kerf ?? 3.2} />
            <ul className="check-list">
              <li>{t('cal.need1')}</li>
              <li>{t('cal.need2')}</li>
              <li>{t('cal.need3')}</li>
            </ul>
            <div className="row gap wrap">
              <Btn kind="primary" icon="next" disabled={!st?.homed} onClick={() => setStep(1)}>
                {t('cal.startScale')}
              </Btn>
              <Btn icon="skip" disabled={!st?.homed} onClick={() => setStep(3)}>
                {t('cal.onlyZero')}
              </Btn>
            </div>
          </div>
        )}
        {step === 1 && (
          <div className="wizard-body">
            <h2>{t('cal.s1')}</h2>
            <p>{t('cal.s1Text', { v: f.lenU(p1) })}</p>
            <LengthInput label={t('cal.testPos')} value={p1} onChange={setP1} min={minPos} max={maxPos} />
            {moveBtn(p1)}
            {measure(t('cal.measured'), m1, setM1)}
            <div className="row gap">
              <Btn icon="back" onClick={() => setStep(0)}>
                {t('common.back')}
              </Btn>
              <Btn kind="primary" icon="next" disabled={m1 === null} onClick={() => setStep(2)}>
                {t('common.next')}
              </Btn>
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="wizard-body">
            <h2>{t('cal.s2')}</h2>
            <p>{t('cal.s2Text', { v: f.lenU(p2) })}</p>
            <LengthInput label={t('cal.testPos')} value={p2} onChange={setP2} min={p1 + 200} max={maxPos} />
            {moveBtn(p2)}
            {measure(t('cal.measured'), m2, setM2)}
            {m1 !== null && m2 !== null && (
              <div className="calc-preview">
                <div>
                  <small>{t('cal.commanded')}</small>
                  <b className="tnum">{f.lenU(p2 - p1, 2)}</b>
                </div>
                <div>
                  <small>{t('cal.actual')}</small>
                  <b className="tnum">{f.lenU(m2 - m1, 2)}</b>
                </div>
                <div>
                  <small>{t('cal.newSteps')}</small>
                  <b className="tnum accent-text">{f.num(((dev.cfg?.stepsPerMm ?? 80) * (p2 - p1)) / (m2 - m1), 4)}</b>
                </div>
              </div>
            )}
            <div className="row gap">
              <Btn icon="back" onClick={() => setStep(1)}>
                {t('common.back')}
              </Btn>
              <Btn kind="primary" icon="check" disabled={m1 === null || m2 === null || m2 <= m1} onClick={applyScale}>
                {t('cal.applyScale')}
              </Btn>
            </div>
          </div>
        )}
        {step === 3 && (
          <div className="wizard-body">
            <h2>{t('cal.s3')}</h2>
            <p>{t('cal.s3Text', { v: f.lenU(pz) })}</p>
            <LengthInput label={t('cal.testPos')} value={pz} onChange={setPz} min={minPos} max={maxPos} />
            {moveBtn(pz)}
            {measure(t('cal.measured'), mz, setMz)}
            <Segmented<'device' | 'blade'>
              label={t('cal.zeroMode')}
              value={zeroMode}
              onChange={setZeroMode}
              options={[
                { value: 'device', label: t('cal.zeroDevice') },
                { value: 'blade', label: t('cal.zeroBlade') },
              ]}
            />
            {zeroMode === 'blade' && <Select label={t('project.blade')} value={bladeId} onChange={setBladeId} options={blades.map((b) => ({ value: b.id, label: b.name }))} />}
            {mz !== null && (
              <p className="muted">
                {t('cal.deviation')}: <b className="tnum">{f.num(mz - pz, 2)} mm</b>
              </p>
            )}
            <div className="row gap">
              <Btn icon="back" onClick={() => setStep(0)}>
                {t('common.back')}
              </Btn>
              <Btn kind="primary" icon="check" disabled={mz === null || !atPos(pz)} onClick={applyZero}>
                {t('cal.applyZero')}
              </Btn>
            </div>
          </div>
        )}
        {step === 4 && (
          <div className="wizard-body center-text">
            <div className="completion-icon small">
              <Icon name="check" size={40} />
            </div>
            <h2>{t('cal.s4')}</h2>
            <p>{t('cal.doneText')}</p>
            <div className="row gap center-x">
              <Btn kind="primary" onClick={() => navigate('/device')}>
                {t('common.done')}
              </Btn>
              <Btn onClick={() => setStep(3)}>{t('cal.verify')}</Btn>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
