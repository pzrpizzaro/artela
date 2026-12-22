import { useEffect, useState } from 'react';
import { useT, type Key } from '../i18n';
import { useDevice } from '../store/device';
import { DEFAULT_CONFIG, ENCODER_PRESETS, type DeviceConfig } from '../device/protocol';
import { Btn, Card, NumberField, Select, TextField, Toggle, toast } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';

type NumKey = { [K in keyof DeviceConfig]-?: DeviceConfig[K] extends number ? K : never }[keyof DeviceConfig];
type BoolKey = { [K in keyof DeviceConfig]-?: DeviceConfig[K] extends boolean ? K : never }[keyof DeviceConfig];

const GROUPS: { title: Key; nums: [NumKey, string, number?][]; bools?: BoolKey[] }[] = [
  { title: 'cfg.g.motion', nums: [['maxSpeed', 'mm/s'], ['accel', 'mm/s²'], ['stepsPerMm', 'pași/mm', 0.0001], ['microsteps', '×', 1], ['motorCurrent', 'mA', 10]], bools: ['invertDir'] },
  { title: 'cfg.g.homing', nums: [['homingSpeed', 'mm/s'], ['homingDir', '±1', 1], ['homeOffset', 'mm', 0.01]] },
  { title: 'cfg.g.limits', nums: [['minPos', 'mm'], ['maxPos', 'mm']] },
  { title: 'cfg.g.precision', nums: [['backlash', 'mm', 0.01], ['approachDir', '±1', 1], ['approachDist', 'mm', 0.1]] },
  { title: 'cfg.g.encoder', nums: [['encoderMmPerCount', 'mm', 0.0001], ['maxFollowingError', 'mm', 0.01]], bools: ['useEncoder'] },
  { title: 'cfg.g.safety', nums: [], bools: ['requireConfirm', 'interlockEnabled'] },
];

export function ConfigScreen() {
  const t = useT();
  const dev = useDevice();
  const [draft, setDraft] = useState<DeviceConfig>(dev.cfg ?? DEFAULT_CONFIG);
  const connected = dev.conn === 'connected';
  useEffect(() => {
    if (connected) void dev.cmd({ t: 'getConfig' });
  }, [connected]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (dev.cfg) setDraft(dev.cfg);
  }, [dev.cfg]);
  const base = dev.cfg ?? DEFAULT_CONFIG;
  const diff = Object.fromEntries(Object.entries(draft).filter(([k, v]) => base[k as keyof DeviceConfig] !== v)) as Partial<DeviceConfig>;
  const changed = Object.keys(diff).length;
  const save = async () => {
    const a = await dev.cmd({ t: 'setConfig', cfg: diff });
    if (a.ok) toast(t('cfg.saved'), 'ok');
  };
  return (
    <div className="screen">
      <div className="screen-head">
        <div className="row gap center">
          <button className="icon-btn" onClick={() => navigate('/device')} aria-label={t('common.back')}>
            <Icon name="back" />
          </button>
          <div>
            <h1>{t('cfg.title')}</h1>
            <p className="sub">{t('cfg.short')}</p>
          </div>
        </div>
        <div className="row gap">
          <Btn icon="undo" disabled={!changed} onClick={() => setDraft(base)}>
            {t('common.revert')}
          </Btn>
          <Btn kind="primary" icon="check" disabled={!changed || !connected} onClick={save}>
            {t('cfg.save', { n: changed })}
          </Btn>
        </div>
      </div>
      {!connected && (
        <div className="banner warn">
          <Icon name="wifiOff" />
          <span>{t('cfg.offline')}</span>
        </div>
      )}
      <div className="cfg-grid">
        {GROUPS.map((g) => (
          <Card key={g.title} title={t(g.title)}>
            <div className="form-grid two">
              {g.nums.map(([k, unit, step]) => (
                <NumberField key={k} label={t(`cfg.${k}` as Key)} value={draft[k]} step={step ?? 0.1} suffix={unit} onChange={(v) => setDraft({ ...draft, [k]: v })} hint={draft[k] !== base[k] ? `${t('cfg.was')} ${base[k]}` : undefined} />
              ))}
            </div>
            {g.bools?.map((k) => <Toggle key={k} label={t(`cfg.${k}` as Key)} hint={t(`cfg.${k}Hint` as Key)} checked={draft[k]} onChange={(v) => setDraft({ ...draft, [k]: v })} />)}
            {g.title === 'cfg.g.encoder' && (
              <Select<string>
                label={t('cfg.encPreset')}
                value={ENCODER_PRESETS.find((p) => Math.abs(Math.abs(draft.encoderMmPerCount) - p.mmPerCount) < 1e-9)?.id ?? 'custom'}
                onChange={(v) => {
                  const p = ENCODER_PRESETS.find((x) => x.id === v);
                  if (p) setDraft({ ...draft, encoderMmPerCount: (draft.encoderMmPerCount < 0 ? -1 : 1) * p.mmPerCount });
                }}
                options={[...ENCODER_PRESETS.map((p) => ({ value: p.id as string, label: t(`cfg.encPreset.${p.id}` as Key) })), { value: 'custom', label: t('cfg.encPreset.custom') }]}
                hint={t('cfg.encPresetHint')}
              />
            )}
            {g.title === 'cfg.g.safety' && (
              <Select label={t('cfg.units')} value={draft.units} onChange={(v) => setDraft({ ...draft, units: v })} options={[{ value: 'mm', label: 'mm' }, { value: 'in', label: 'inch' }]} />
            )}
          </Card>
        ))}
        <Card title={t('cfg.g.network')}>
          <TextField label={t('cfg.staSsid')} value={draft.staSsid ?? ''} onChange={(v) => setDraft({ ...draft, staSsid: v })} placeholder="—" />
          <TextField label={t('cfg.staPass')} type="password" value={draft.staPass ?? ''} onChange={(v) => setDraft({ ...draft, staPass: v })} placeholder="—" hint={t('cfg.secretHint')} />
          <TextField label={t('cfg.apPass')} type="password" value={draft.apPass ?? ''} onChange={(v) => setDraft({ ...draft, apPass: v })} placeholder="—" hint={t('cfg.apPassHint')} />
        </Card>
        <Card title={t('cfg.g.advanced')}>
          <Toggle label={t('cfg.tempComp')} hint={t('cfg.tempCompHint')} checked={!!draft.tempComp} onChange={(v) => setDraft({ ...draft, tempComp: v })} />
          <div className="form-grid two">
            <NumberField label={t('cfg.tempCal')} value={draft.tempCal ?? 20} step={0.1} suffix="°C" onChange={(v) => setDraft({ ...draft, tempCal: v })} />
            <NumberField label={t('cfg.stallThreshold')} value={draft.stallThreshold ?? 60} step={1} suffix="0–255" onChange={(v) => setDraft({ ...draft, stallThreshold: v })} />
          </div>
          <Toggle label={t('cfg.stallGuard')} hint={t('cfg.stallGuardHint')} checked={!!draft.stallGuard} onChange={(v) => setDraft({ ...draft, stallGuard: v })} />
        </Card>
      </div>
    </div>
  );
}
