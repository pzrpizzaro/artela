import type { ReactNode } from 'react';
import { useFmt, useT, type Key } from '../i18n';
import { useDevice } from '../store/device';
import { useSettings } from '../store/settings';
import { validateKey } from '../domain/license';
import { Icon } from './Icon';
import { navigate } from './router';
import { Btn, ProBadge } from './kit';

export function usePro(): boolean {
  const devPro = useDevice((s) => s.info?.pro ?? false);
  const demo = useDevice((s) => s.mode === 'demo');
  const key = useSettings((s) => s.licenseKey);
  return devPro || demo || validateKey(key);
}

export function ProGate({ children, feature }: { children: ReactNode; feature: string }) {
  const pro = usePro();
  const t = useT();
  if (pro) return <>{children}</>;
  return (
    <div className="pro-gate">
      <Icon name="lock" size={32} />
      <h3>
        {feature} <ProBadge />
      </h3>
      <p>{t('pro.locked')}</p>
      <Btn kind="primary" icon="zap" onClick={() => navigate('/device/license')}>
        {t('pro.activate')}
      </Btn>
    </div>
  );
}

export function stateLabelKey(state: string | undefined): Key {
  return (`state.${state ?? 'offline'}` as Key);
}

export function ConnPill({ compact }: { compact?: boolean }) {
  const t = useT();
  const conn = useDevice((s) => s.conn);
  const mode = useDevice((s) => s.mode);
  const state = useDevice((s) => s.status?.state);
  const cls = conn !== 'connected' ? (conn === 'disconnected' ? 'off' : 'warn') : state === 'estop' || state === 'fault' ? 'bad' : state === 'needsHoming' ? 'warn' : state === 'moving' || state === 'homing' || state === 'jogging' ? 'busy' : 'ok';
  const text = conn === 'connected' ? t(stateLabelKey(state)) : t(`conn.${conn}` as Key);
  return (
    <button className={`conn-pill ${cls}`} onClick={() => navigate('/device')} aria-label={`${t('nav.device')}: ${text}`}>
      <span className="dot" />
      {!compact && <span className="conn-text">{text}</span>}
      {mode === 'demo' && conn === 'connected' && <span className="demo-tag">DEMO</span>}
    </button>
  );
}

export function MiniPos() {
  const f = useFmt();
  const pos = useDevice((s) => s.status?.pos);
  const homed = useDevice((s) => s.status?.homed);
  if (pos === undefined || !homed) return null;
  return (
    <div className="mini-pos tnum" aria-label="pos">
      {f.len(pos, 1)} <small>{f.unit}</small>
    </div>
  );
}

export function StopButton({ big }: { big?: boolean }) {
  const t = useT();
  const conn = useDevice((s) => s.conn);
  const cmd = useDevice((s) => s.cmd);
  if (conn !== 'connected') return null;
  return (
    <button className={`stop-btn ${big ? 'big' : ''}`} onClick={() => cmd({ t: 'stop' })} aria-label={t('common.stop')}>
      <Icon name="stop" size={big ? 28 : 18} />
      <span>{t('common.stop')}</span>
    </button>
  );
}

/** Banner with the action needed to make the device usable (connect, home, reset). */
export function DeviceBanner() {
  const t = useT();
  const conn = useDevice((s) => s.conn);
  const st = useDevice((s) => s.status);
  const cmd = useDevice((s) => s.cmd);
  const authError = useDevice((s) => s.authError);
  if (authError)
    return (
      <div className="banner bad" role="alert">
        <Icon name="lock" />
        <span>{t('banner.auth')}</span>
        <Btn size="sm" kind="primary" onClick={() => navigate('/device')}>
          {t('banner.connect')}
        </Btn>
      </div>
    );
  if (conn !== 'connected')
    return (
      <div className="banner warn">
        <Icon name="wifiOff" />
        <span>{t(conn === 'disconnected' ? 'banner.disconnected' : 'banner.reconnecting')}</span>
        <Btn size="sm" kind="primary" onClick={() => navigate('/device')}>
          {t('banner.connect')}
        </Btn>
      </div>
    );
  if (!st) return null;
  if (st.state === 'estop' || st.state === 'fault')
    return (
      <div className="banner bad" role="alert">
        <Icon name="alert" />
        <span>{t(st.state === 'estop' ? 'banner.estop' : 'banner.fault')}</span>
        <Btn size="sm" kind="warn" onClick={() => cmd({ t: 'estopReset' })}>
          {t('banner.reset')}
        </Btn>
      </div>
    );
  if (st.state === 'needsHoming' || !st.homed)
    return (
      <div className="banner warn">
        <Icon name="home" />
        <span>{t(st.state === 'homing' ? 'banner.homing' : 'banner.needsHoming')}</span>
        {st.state !== 'homing' && (
          <Btn size="sm" kind="primary" icon="home" onClick={() => cmd({ t: 'home' })}>
            {t('common.home')}
          </Btn>
        )}
      </div>
    );
  if (st.interlock)
    return (
      <div className="banner info">
        <Icon name="blade" />
        <span>{t('banner.interlock')}</span>
      </div>
    );
  return null;
}
