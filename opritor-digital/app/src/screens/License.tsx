import { useState } from 'react';
import { useT } from '../i18n';
import { useDevice } from '../store/device';
import { useSettings } from '../store/settings';
import { validateKey } from '../domain/license';
import { Btn, Card, TextField, ProBadge, toast } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';
import { usePro } from '../ui/deviceUi';

export function LicenseScreen() {
  const t = useT();
  const dev = useDevice();
  const savedKey = useSettings((s) => s.licenseKey);
  const setS = useSettings((s) => s.set);
  const pro = usePro();
  const [key, setKey] = useState(savedKey);
  const activate = async () => {
    const k = key.trim().toUpperCase();
    let ok = false;
    if (dev.conn === 'connected') {
      const a = await dev.cmd({ t: 'license', key: k });
      ok = a.ok;
    }
    if (validateKey(k)) {
      setS({ licenseKey: k });
      ok = true;
    }
    toast(ok ? t('lic.ok') : t('lic.bad'), ok ? 'ok' : 'error');
  };
  const features = ['lic.f1', 'lic.f2', 'lic.f3', 'lic.f4', 'lic.f5'] as const;
  return (
    <div className="screen narrow">
      <div className="screen-head">
        <div className="row gap center">
          <button className="icon-btn" onClick={() => navigate('/device')} aria-label={t('common.back')}>
            <Icon name="back" />
          </button>
          <div>
            <h1>
              {t('lic.title')} <ProBadge />
            </h1>
            <p className="sub">{pro ? t('lic.active') : t('lic.short')}</p>
          </div>
        </div>
      </div>
      <Card className={`license-card ${pro ? 'is-pro' : ''}`}>
        <div className="license-hero">
          <Icon name={pro ? 'check' : 'lock'} size={36} />
          <div>
            <b>{pro ? t('lic.active') : t('lic.inactive')}</b>
            <p className="small muted">
              {dev.info?.pro ? t('lic.byDevice') : validateKey(savedKey) ? t('lic.byApp') : dev.mode === 'demo' ? t('lic.byDemo') : ''}
            </p>
          </div>
        </div>
        <ul className="feature-list">
          {features.map((k) => (
            <li key={k}>
              <Icon name="check" size={18} /> {t(k)}
            </li>
          ))}
        </ul>
        <TextField label={t('lic.key')} value={key} onChange={setKey} placeholder="ODP-XXXX-XXXX-XXXX" hint={dev.info?.chipId ? `Chip ID: ${dev.info.chipId}` : undefined} />
        <Btn kind="primary" icon="zap" onClick={activate} disabled={!key.trim()}>
          {t('lic.activate')}
        </Btn>
      </Card>
    </div>
  );
}
