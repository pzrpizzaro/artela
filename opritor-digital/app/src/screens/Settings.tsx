import { useT, type Key } from '../i18n';
import { useActiveProfile, useSettings, type Lang, type Theme } from '../store/settings';
import { useData } from '../store/data';
import type { Units } from '../domain/types';
import { Btn, Card, NumberField, Segmented, Select, TextField, Toggle, downloadFile, pickFile, toast, ProBadge } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';
import { usePro } from '../ui/deviceUi';
import { SORTS } from './Project';
import { KerfDiagram } from '../ui/KerfDiagram';
import { swSupported, usePwa } from '../ui/pwa';

export function SettingsScreen() {
  const t = useT();
  const s = useSettings();
  const set = s.set;
  const pro = usePro();
  const blades = useData((d) => d.blades);
  const pwa = usePwa();
  const profile = useActiveProfile();
  const kerf = blades.find((b) => b.id === profile.bladeId)?.kerf ?? blades[0]?.kerf ?? 3.2;

  const uploadLogo = async () => {
    const file = await pickFile('image/*');
    if (!file) return;
    if (file.size > 300_000) return toast(t('settings.logoTooBig'), 'error');
    const r = new FileReader();
    r.onload = () => set({ company: { ...s.company, logo: String(r.result) } });
    r.readAsDataURL(file);
  };

  return (
    <div className="screen">
      <div className="screen-head">
        <div>
          <h1>{t('settings.title')}</h1>
          <p className="sub">{t('settings.subtitle')}</p>
        </div>
      </div>
      <div className="settings-grid">
        <Card title={t('settings.display')}>
          <div className="field">
            <span className="field-label">{t('settings.language')}</span>
            <Segmented<Lang> label={t('settings.language')} value={s.lang} onChange={(v) => set({ lang: v })} options={[{ value: 'ro', label: 'Română' }, { value: 'en', label: 'English' }]} />
          </div>
          <div className="field">
            <span className="field-label">{t('settings.theme')}</span>
            <Segmented<Theme>
              label={t('settings.theme')}
              value={s.theme}
              onChange={(v) => set({ theme: v })}
              options={[
                { value: 'dark', label: t('settings.dark') },
                { value: 'light', label: t('settings.light') },
                { value: 'contrast', label: t('settings.contrast') },
              ]}
            />
          </div>
          <div className="field">
            <span className="field-label">{t('settings.units')}</span>
            <Segmented<Units> label={t('settings.units')} value={s.units} onChange={(v) => set({ units: v })} options={[{ value: 'mm', label: 'mm' }, { value: 'in', label: 'inch' }]} />
          </div>
          {s.units === 'in' && (
            <Select label={t('settings.fraction')} value={String(s.fractionDenom) as '16' | '32' | '64'} onChange={(v) => set({ fractionDenom: Number(v) as 16 | 32 | 64 })} options={['16', '32', '64'].map((v) => ({ value: v as '16', label: `1/${v}″` }))} />
          )}
          <Toggle label={t('settings.sound')} checked={s.sound} onChange={(v) => set({ sound: v })} />
        </Card>

        <Card title={t('settings.cutting')}>
          <button className="tool-item" onClick={() => navigate('/settings/saws')}>
            <Icon name="saw" size={26} />
            <div>
              <b>{t('saws.title')}</b>
              <small>
                {t('saws.activeShort', { name: profile.name, side: t(profile.installSide === 'left' ? 'saws.sideLeftShort' : 'saws.sideRightShort') })}
              </small>
            </div>
            <Icon name="next" />
          </button>
          <KerfDiagram kerf={kerf} />
          <NumberField label={t('settings.flipOffset')} value={s.flipOffset} onChange={(v) => set({ flipOffset: v })} suffix="mm" hint={t('settings.flipHint')} />
          <Select label={t('settings.defaultSort')} value={s.defaultSort} onChange={(v) => set({ defaultSort: v })} options={SORTS.map((x) => ({ value: x, label: t(`sort.${x}` as Key) }))} />
          <Toggle label={t('settings.autoAdvance')} hint={t('settings.autoAdvanceHint')} checked={s.autoAdvance} onChange={(v) => set({ autoAdvance: v })} />
          <button className="tool-item" onClick={() => navigate('/settings/blades')}>
            <Icon name="blade" size={26} />
            <div>
              <b>{t('blades.title')}</b>
              <small>{t('blades.count', { n: blades.length })}</small>
            </div>
            <Icon name="next" />
          </button>
        </Card>

        <Card
          title={
            <>
              {t('settings.company')} <ProBadge />
            </>
          }
        >
          {!pro && <p className="muted small">{t('settings.brandingPro')}</p>}
          <div className="form-grid two">
            <TextField label={t('settings.companyName')} value={s.company.name} onChange={(v) => set({ company: { ...s.company, name: v } })} />
            <TextField label={t('settings.phone')} value={s.company.phone} onChange={(v) => set({ company: { ...s.company, phone: v } })} inputMode="tel" />
            <TextField label={t('settings.email')} value={s.company.email} onChange={(v) => set({ company: { ...s.company, email: v } })} inputMode="email" />
            <TextField label={t('settings.address')} value={s.company.address} onChange={(v) => set({ company: { ...s.company, address: v } })} />
          </div>
          <div className="logo-row">
            {s.company.logo ? <img src={s.company.logo} alt={t('settings.logo')} className="logo-preview" /> : <div className="logo-preview empty">{t('settings.noLogo')}</div>}
            <Btn icon="upload" onClick={uploadLogo}>
              {t('settings.uploadLogo')}
            </Btn>
            {s.company.logo && (
              <Btn icon="trash" kind="ghost" onClick={() => set({ company: { ...s.company, logo: '' } })} label={t('common.delete')} />
            )}
          </div>
        </Card>

        <Card title={t('settings.data')}>
          <p className="muted small">{t('settings.backupText')}</p>
          <div className="row gap wrap">
            <Btn
              icon="download"
              onClick={async () => downloadFile(`opritor-backup-${new Date().toISOString().slice(0, 10)}.json`, await useData.getState().exportAll(), 'application/json')}
            >
              {t('settings.export')}
            </Btn>
            <Btn
              icon="upload"
              onClick={async () => {
                const f = await pickFile('application/json,.json');
                if (!f) return;
                try {
                  const r = await useData.getState().importAll(await f.text());
                  await useSettings.getState().load();
                  toast(t('settings.imported', { p: r.projects, b: r.blades }), 'ok');
                } catch {
                  toast(t('settings.importBad'), 'error');
                }
              }}
            >
              {t('settings.import')}
            </Btn>
            <Btn icon="chart" onClick={() => navigate('/stats')}>
              {t('nav.stats')}
            </Btn>
            {pwa.canInstall && !pwa.installed && (
              <Btn icon="download" kind="primary" onClick={() => void pwa.install()} title={t('settings.installHint')}>
                {t('settings.install')}
              </Btn>
            )}
          </div>
          {!pwa.installed && !swSupported() && typeof location !== 'undefined' && location.protocol === 'http:' && <p className="muted small">{t('settings.installUnavailable')}</p>}
          <div className="about">
            <b>Opritor Digital</b> · v1.0.0 · <span className="muted">{t('settings.about')}</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
