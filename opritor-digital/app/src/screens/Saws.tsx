import { useState } from 'react';
import { useFmt, useT } from '../i18n';
import { useData } from '../store/data';
import { useDevice } from '../store/device';
import { defaultSawProfile, profileFromCfg, profileMatchesCfg, profileToCfg, RAIL_PRESETS, useSettings } from '../store/settings';
import type { ReferenceSide, SawProfile } from '../domain/types';
import { Btn, Card, Field, Modal, NumberField, Segmented, Select, TextField, toast } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';
import { SideDiagram } from '../ui/SideDiagram';

/** Saw profiles: one stop, any number of bench saws (side, rail length, zero, blade). */
export function SawsScreen() {
  const t = useT();
  const f = useFmt();
  const profiles = useSettings((s) => s.sawProfiles);
  const activeId = useSettings((s) => s.activeProfileId);
  const blades = useData((s) => s.blades);
  const dev = useDevice();
  const [edit, setEdit] = useState<SawProfile | null>(null);
  const connected = dev.conn === 'connected';
  const busy = !!dev.status && ['moving', 'jogging', 'homing'].includes(dev.status.state);

  const activate = async (p: SawProfile) => {
    useSettings.getState().set({ activeProfileId: p.id });
    if (!connected || !dev.cfg) return toast(t('saws.activatedOffline', { name: p.name }), 'ok');
    if (profileMatchesCfg(p, dev.cfg)) return toast(t('saws.activated', { name: p.name }), 'ok');
    const a = await dev.cmd({ t: 'setConfig', cfg: profileToCfg(p) });
    if (a.ok) toast(t('saws.applied', { name: p.name }), 'ok');
  };
  const readFromDevice = (p: SawProfile) => {
    if (!dev.cfg) return;
    useSettings.getState().saveProfile(profileFromCfg(p, dev.cfg));
    toast(t('saws.readDone', { name: p.name }), 'ok');
  };

  return (
    <div className="screen">
      <div className="screen-head">
        <div className="row gap center">
          <button className="icon-btn" onClick={() => navigate('/settings')} aria-label={t('common.back')}>
            <Icon name="back" />
          </button>
          <div>
            <h1>{t('saws.title')}</h1>
            <p className="sub">{t('saws.subtitle')}</p>
          </div>
        </div>
        <Btn kind="primary" icon="plus" onClick={() => setEdit(defaultSawProfile({ name: `${t('saws.defaultName')} ${profiles.length + 1}`, bladeId: blades[0]?.id ?? 'blade-default' }))}>
          {t('saws.add')}
        </Btn>
      </div>
      <p className="explain">{t('saws.explain')}</p>
      <div className="saw-grid">
        {profiles.map((p) => {
          const blade = blades.find((b) => b.id === p.bladeId);
          const active = p.id === activeId;
          const onDevice = profileMatchesCfg(p, dev.cfg);
          return (
            <Card key={p.id} className={`saw-card ${active ? 'active' : ''}`}>
              <div className="saw-top">
                <div className="saw-icon">
                  <Icon name="saw" size={30} />
                </div>
                <div className="grow min0">
                  <h3 className="ellipsis">{p.name}</h3>
                  <div className="badges">
                    {active && <span className="badge accent">{t('saws.active')}</span>}
                    {connected && onDevice && <span className="badge ok">{t('saws.onDevice')}</span>}
                  </div>
                </div>
              </div>
              <SideDiagram side={p.installSide} compact />
              <dl className="kv saw-kv">
                <dt>{t('saws.blade')}</dt>
                <dd>{blade ? `${blade.name}` : '—'}</dd>
                <dt>{t('saws.bladeData')}</dt>
                <dd className="tnum">{blade ? `Ø${f.num(blade.diameter)} · kerf ${f.num(blade.kerf, 2)} mm` : '—'}</dd>
                <dt>{t('saws.side')}</dt>
                <dd>{t(p.installSide === 'left' ? 'saws.sideLeft' : 'saws.sideRight')}</dd>
                <dt>{t('saws.motor')}</dt>
                <dd>{t(p.invertDir ? 'saws.motorFar' : 'saws.motorBlade')}</dd>
                <dt>{t('saws.range')}</dt>
                <dd className="tnum">
                  {f.num(p.minPos)} … {f.lenU(p.maxPos, 0)} <span className="muted">({t('saws.travelShort')} {f.num(p.maxPos - p.minPos)})</span>
                </dd>
                <dt>{t('saws.zero')}</dt>
                <dd className="tnum">{f.lenU(p.homeOffset, 2)}</dd>
              </dl>
              <div className="btn-row">
                {!active || (connected && !onDevice) ? (
                  <Btn kind="primary" icon="check" disabled={busy} onClick={() => void activate(p)}>
                    {active ? t('saws.applyToDevice') : t('saws.activate')}
                  </Btn>
                ) : null}
                <Btn icon="edit" onClick={() => setEdit(p)}>
                  {t('common.edit')}
                </Btn>
                {connected && dev.cfg && (
                  <Btn icon="download" onClick={() => readFromDevice(p)}>
                    {t('saws.readDevice')}
                  </Btn>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <Btn icon="target" onClick={() => navigate('/device/calibrate')}>
        {t('saws.calibrate')}
      </Btn>
      {edit && <ProfileEditor profile={edit} onClose={() => setEdit(null)} canDelete={profiles.length > 1 && profiles.some((x) => x.id === edit.id)} />}
    </div>
  );
}

function ProfileEditor({ profile, onClose, canDelete }: { profile: SawProfile; onClose: () => void; canDelete: boolean }) {
  const t = useT();
  const f = useFmt();
  const blades = useData((s) => s.blades);
  const [p, setP] = useState<SawProfile>(profile);
  const preset = (RAIL_PRESETS as readonly number[]).includes(p.maxPos) ? String(p.maxPos) : 'custom';
  const [custom, setCustom] = useState(preset === 'custom');
  const set = (patch: Partial<SawProfile>) => setP((x) => ({ ...x, ...patch }));
  const blade = blades.find((b) => b.id === p.bladeId);
  const save = () => {
    if (!p.name.trim()) return toast(t('saws.nameRequired'), 'error');
    useSettings.getState().saveProfile({ ...p, name: p.name.trim() });
    onClose();
  };
  return (
    <Modal
      open
      title={t('saws.edit')}
      onClose={onClose}
      footer={
        <>
          {canDelete && (
            <Btn kind="danger" icon="trash" onClick={() => (useSettings.getState().deleteProfile(p.id), onClose())}>
              {t('common.delete')}
            </Btn>
          )}
          <span className="grow" />
          <Btn onClick={onClose}>{t('common.cancel')}</Btn>
          <Btn kind="primary" icon="check" onClick={save}>
            {t('common.save')}
          </Btn>
        </>
      }
    >
      <div className="form-col">
        <TextField label={t('saws.name')} value={p.name} onChange={(v) => set({ name: v })} placeholder={t('saws.namePh')} />
        <Select label={t('saws.blade')} value={p.bladeId} onChange={(v) => set({ bladeId: v })} options={blades.map((b) => ({ value: b.id, label: b.name }))} hint={blade ? `Ø${f.num(blade.diameter)} mm · kerf ${f.num(blade.kerf, 2)} mm · Z${blade.teeth}` : undefined} />
        <Field label={t('saws.side')}>
          <Segmented<ReferenceSide>
            label={t('saws.side')}
            value={p.installSide}
            onChange={(v) => set({ installSide: v })}
            options={[
              { value: 'left', label: t('saws.sideLeft') },
              { value: 'right', label: t('saws.sideRight') },
            ]}
          />
        </Field>
        <SideDiagram side={p.installSide} compact />
        <Field label={t('saws.motor')} hint={t('saws.motorHint')}>
          <Segmented<'blade' | 'far'>
            label={t('saws.motor')}
            value={p.invertDir ? 'far' : 'blade'}
            onChange={(v) => set({ invertDir: v === 'far' })}
            options={[
              { value: 'blade', label: t('saws.motorBlade') },
              { value: 'far', label: t('saws.motorFar') },
            ]}
          />
        </Field>
        <Field label={t('saws.rail')} hint={t('saws.railHint')}>
          <Segmented<string>
            label={t('saws.rail')}
            value={custom ? 'custom' : preset}
            onChange={(v) => {
              if (v === 'custom') return setCustom(true);
              setCustom(false);
              set({ maxPos: Number(v) });
            }}
            options={[...RAIL_PRESETS.map((v) => ({ value: String(v), label: `${v}` })), { value: 'custom', label: t('saws.custom') }]}
          />
        </Field>
        {custom && <NumberField label={t('saws.maxPos')} value={p.maxPos} onChange={(v) => set({ maxPos: Math.max(p.minPos + 1, Math.min(5000, v)) })} suffix="mm" />}
        <div className="form-grid two">
          <NumberField label={t('saws.minPos')} value={p.minPos} onChange={(v) => set({ minPos: v })} suffix="mm" hint={t('saws.minPosHint')} />
          <NumberField label={t('saws.zero')} value={p.homeOffset} onChange={(v) => set({ homeOffset: v })} suffix="mm" hint={t('saws.zeroHint')} />
        </div>
      </div>
    </Modal>
  );
}
