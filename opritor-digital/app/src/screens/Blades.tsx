import { useState } from 'react';
import { useFmt, useT } from '../i18n';
import { useData } from '../store/data';
import { uid } from '../store/db';
import type { Blade } from '../domain/types';
import { bladeHours, needsSharpening, sharpenProgress } from '../domain/stats';
import { Btn, Card, Modal, NumberField, TextField } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';

export function BladesScreen() {
  const t = useT();
  const f = useFmt();
  const blades = useData((s) => s.blades);
  const [edit, setEdit] = useState<Blade | null>(null);
  return (
    <div className="screen">
      <div className="screen-head">
        <div className="row gap center">
          <button className="icon-btn" onClick={() => navigate('/settings')} aria-label={t('common.back')}>
            <Icon name="back" />
          </button>
          <div>
            <h1>{t('blades.title')}</h1>
            <p className="sub">{t('blades.subtitle')}</p>
          </div>
        </div>
        <Btn kind="primary" icon="plus" onClick={() => setEdit({ id: uid(), name: '', diameter: 250, kerf: 3.2, teeth: 60, calibrationOffset: 0, usageSeconds: 0, sharpenEveryHours: 40 })}>
          {t('blades.add')}
        </Btn>
      </div>
      <div className="blade-grid">
        {blades.map((b) => {
          const pr = sharpenProgress(b);
          const warn = needsSharpening(b);
          return (
            <Card key={b.id} className={`blade-card ${warn ? 'warn' : ''}`}>
              <div className="blade-top">
                <div className="blade-icon">
                  <Icon name="blade" size={30} />
                </div>
                <div className="grow">
                  <h3>{b.name}</h3>
                  <div className="muted small tnum">
                    Ø{f.num(b.diameter)} · Z{b.teeth}
                  </div>
                </div>
              </div>
              <div className="kpis three">
                <div className="kpi">
                  <small>kerf</small>
                  <b className="tnum">{f.num(b.kerf, 2)}</b>
                </div>
                <div className="kpi">
                  <small>{t('blade.calOffset')}</small>
                  <b className="tnum">{b.calibrationOffset >= 0 ? '+' : ''}{f.num(b.calibrationOffset, 2)}</b>
                </div>
                <div className="kpi">
                  <small>{t('blade.hours')}</small>
                  <b className="tnum">{f.num(bladeHours(b), 1)} h</b>
                </div>
              </div>
              <div className="field">
                <span className="field-label">
                  {t('blade.sharpen')} ({f.num(bladeHours(b), 1)} / {b.sharpenEveryHours} h)
                </span>
                <div className={`progress ${warn ? 'bad' : pr > 0.8 ? 'warn' : ''}`}>
                  <span style={{ width: `${Math.min(100, pr * 100)}%` }} />
                </div>
                {warn && (
                  <div className="warn-text small">
                    <Icon name="alert" size={14} /> {t('blade.sharpenNow')}
                  </div>
                )}
              </div>
              <div className="row gap wrap">
                <Btn size="sm" icon="edit" onClick={() => setEdit(b)}>
                  {t('common.edit')}
                </Btn>
                <Btn size="sm" icon="check" onClick={() => useData.getState().saveBlade({ ...b, usageSeconds: 0, lastSharpened: Date.now() })}>
                  {t('blade.sharpened')}
                </Btn>
                {blades.length > 1 && (
                  <Btn size="sm" kind="ghost" icon="trash" onClick={() => useData.getState().deleteBlade(b.id)} label={`${t('common.delete')} ${b.name}`} />
                )}
              </div>
            </Card>
          );
        })}
      </div>
      {edit && <BladeEditor blade={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function BladeEditor({ blade, onClose }: { blade: Blade; onClose: () => void }) {
  const t = useT();
  const [b, setB] = useState(blade);
  return (
    <Modal
      open
      title={blade.name ? blade.name : t('blades.add')}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>{t('common.cancel')}</Btn>
          <Btn
            kind="primary"
            icon="check"
            onClick={async () => {
              await useData.getState().saveBlade({ ...b, name: b.name || `${b.diameter} × ${b.kerf} Z${b.teeth}` });
              onClose();
            }}
          >
            {t('common.save')}
          </Btn>
        </>
      }
    >
      <div className="form-grid two">
        <TextField label={t('blade.name')} value={b.name} onChange={(v) => setB({ ...b, name: v })} />
        <NumberField label={t('blade.diameter')} value={b.diameter} suffix="mm" onChange={(v) => setB({ ...b, diameter: v })} />
        <NumberField label={t('blade.kerf')} value={b.kerf} suffix="mm" step={0.05} onChange={(v) => setB({ ...b, kerf: v })} />
        <NumberField label={t('blade.teeth')} value={b.teeth} step={1} onChange={(v) => setB({ ...b, teeth: Math.round(v) })} />
        <NumberField label={t('blade.calOffset')} value={b.calibrationOffset} suffix="mm" step={0.01} onChange={(v) => setB({ ...b, calibrationOffset: v })} hint={t('blade.calHint')} />
        <NumberField label={t('blade.sharpenEvery')} value={b.sharpenEveryHours} suffix="h" step={1} onChange={(v) => setB({ ...b, sharpenEveryHours: v })} />
      </div>
    </Modal>
  );
}
