import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useFmt, useT, type Key } from '../i18n';
import { useDevice } from '../store/device';
import { useSettings } from '../store/settings';
import { validateKey } from '../domain/license';
import { Icon } from './Icon';
import { navigate } from './router';
import { Btn, ProBadge, toast } from './kit';
import { PROTOCOL_VERSION } from '../device/protocol';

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

const HOLD_MS = 600;

/**
 * Software E-STOP (`{"t":"estop"}`): immediate stop, driver disabled. Deliberately
 * separate from STOP (`stop`, decelerated) and armed by a 0.6 s press-and-hold so it is
 * never triggered by a stray tap. It never replaces the physical E-STOP button.
 */
export function SoftEstopButton({ big }: { big?: boolean }) {
  const t = useT();
  const conn = useDevice((s) => s.conn);
  const state = useDevice((s) => s.status?.state);
  const cmd = useDevice((s) => s.cmd);
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  const start = () => {
    if (timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      void cmd({ t: 'estop' }).then((a) => a.ok && toast(t('estop.done'), 'error'));
    }, HOLD_MS);
  };
  useEffect(() => cancel, []);
  if (conn !== 'connected' || state === 'estop') return null;
  return (
    <button
      type="button"
      className={`estop-soft-btn ${big ? 'big' : ''} ${holding ? 'holding' : ''}`}
      onPointerDown={(e) => {
        e.preventDefault();
        start();
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start();
      }}
      onKeyUp={cancel}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={`${t('estop.soft')} (${t('estop.hold')})`}
      title={t('estop.hint')}
      data-testid="soft-estop"
    >
      <span className="fill" style={{ animationDuration: `${HOLD_MS}ms` }} />
      <Icon name="alert" size={big ? 22 : 16} />
      <span className="lbl">
        {t('estop.soft')}
        <small>{t('estop.hold')}</small>
      </span>
    </button>
  );
}

/** Warning when the board speaks another protocol version than this app (info.proto ≠ 1). */
export function ProtoWarning() {
  const t = useT();
  const info = useDevice((s) => s.info);
  if (!info || info.proto === PROTOCOL_VERSION) return null;
  return (
    <div className="banner warn" role="status" data-testid="proto-warning">
      <Icon name="alert" />
      <span>{info.proto === undefined ? t('banner.protoMissing') : t('banner.proto', { v: String(info.proto) })}</span>
    </div>
  );
}

/** Banner with the action needed to make the device usable (connect, home, reset). */
export function DeviceBanner() {
  const t = useT();
  const conn = useDevice((s) => s.conn);
  const st = useDevice((s) => s.status);
  const cmd = useDevice((s) => s.cmd);
  const authError = useDevice((s) => s.authError);
  const lastEstop = useDevice((s) => s.lastEstopSrc);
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
        <span className="grow">
          {t(st.state === 'estop' ? 'banner.estop' : 'banner.fault')}
          {st.state === 'estop' && lastEstop === 'hw' && <span className="banner-sub">{t('banner.estopHw')}</span>}
          {st.msg && (
            <span className="banner-sub" data-testid="fault-reason">
              {t('banner.reason')}: {st.msg}
            </span>
          )}
        </span>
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
