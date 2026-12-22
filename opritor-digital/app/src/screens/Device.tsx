import { useEffect, useState } from 'react';
import { useFmt, useT, type Key } from '../i18n';
import { defaultHost, useDevice, wsUrl } from '../store/device';
import { useSettings } from '../store/settings';
import { Btn, Card, Segmented, TextField, ProBadge } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';
import { ProtoWarning, SoftEstopButton, stateLabelKey } from '../ui/deviceUi';

export function DeviceScreen() {
  const t = useT();
  const f = useFmt();
  const dev = useDevice();
  const connMode = useSettings((s) => s.connMode);
  const host = useSettings((s) => s.host);
  const tokens = useSettings((s) => s.tokens);
  const setS = useSettings((s) => s.set);
  const [mode, setMode] = useState<'demo' | 'device'>(connMode);
  const [h, setH] = useState(host || defaultHost());
  const [token, setToken] = useState(tokens[host || defaultHost()] ?? '');
  const st = dev.status;
  const connected = dev.conn === 'connected';

  const connect = () => {
    if (mode === 'demo') {
      setS({ connMode: mode });
      dev.connectDemo();
    } else {
      const tk = token.trim();
      const nt = { ...tokens };
      if (tk) nt[h] = tk;
      else delete nt[h];
      setS({ connMode: mode, host: h, tokens: nt });
      dev.connectDevice(h, tk || undefined);
    }
  };

  return (
    <div className="screen">
      <div className="screen-head">
        <div>
          <h1>{t('device.title')}</h1>
          <p className="sub">{t('device.subtitle')}</p>
        </div>
      </div>
      <div className="device-grid">
        <Card title={t('device.connection')}>
          <Segmented<'demo' | 'device'>
            label={t('device.mode')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'demo', label: t('device.demo'), icon: 'zap' },
              { value: 'device', label: t('device.real'), icon: 'wifi' },
            ]}
          />
          {mode === 'device' ? (
            <>
              <TextField
                label={t('device.host')}
                value={h}
                onChange={(v) => {
                  setH(v);
                  setToken(tokens[v] ?? '');
                }}
                placeholder="192.168.4.1 / opritor.local"
                hint={`${t('device.url')}: ${wsUrl(h)}`}
              />
              <TextField label={t('device.token')} value={token} onChange={setToken} placeholder="—" hint={t('device.tokenHint')} type="password" />
              <p className="muted small auth-help" data-testid="auth-help">
                <Icon name="lock" size={14} /> {t('device.authHelp')}
              </p>
            </>
          ) : (
            <p className="muted small">{t('device.demoText')}</p>
          )}
          {dev.authError && (
            <div className="banner bad" role="alert">
              <Icon name="lock" />
              <span>{t('banner.auth')}</span>
            </div>
          )}
          {connected && <ProtoWarning />}
          <div className={`conn-status c-${dev.conn}`}>
            <span className="dot" />
            <div className="grow">
              <b>{t(`conn.${dev.conn}` as Key)}</b>
              <div className="muted small">{dev.mode === 'demo' ? t('device.demo') : dev.url}</div>
            </div>
          </div>
          <div className="row gap wrap">
            <Btn kind="primary" icon={mode === 'demo' ? 'zap' : 'wifi'} onClick={connect}>
              {connected && dev.mode === mode ? t('device.reconnect') : t('device.connect')}
            </Btn>
            {dev.conn !== 'disconnected' && (
              <Btn icon="wifiOff" onClick={() => dev.disconnect()}>
                {t('device.disconnect')}
              </Btn>
            )}
          </div>
        </Card>

        <Card title={t('device.status')}>
          <dl className="kv">
            <dt>{t('device.state')}</dt>
            <dd>
              <span className={`state-chip st-${st?.state ?? 'offline'}`}>{t(stateLabelKey(connected ? st?.state : undefined))}</span>
            </dd>
            <dt>{t('device.pos')}</dt>
            <dd className="tnum">{st ? f.lenU(st.pos, 2) : '—'}</dd>
            <dt>{t('device.target')}</dt>
            <dd className="tnum">{st?.target != null ? f.lenU(st.target, 2) : '—'}</dd>
            {st?.msg && (st.state === 'fault' || st.state === 'estop') && (
              <>
                <dt>{t('device.reason')}</dt>
                <dd className="bad-text" data-testid="device-reason">
                  {st.msg}
                </dd>
              </>
            )}
            <dt>{t('device.homed')}</dt>
            <dd>{st ? (st.homed ? t('common.yes') : t('common.no')) : '—'}</dd>
            <dt>{t('device.interlock')}</dt>
            <dd>{st ? (st.interlock ? t('device.bladeOn') : t('device.bladeOff')) : '—'}</dd>
            <dt>{t('device.confirmReq')}</dt>
            <dd>{st ? (st.confirmRequired ? t('common.yes') : t('common.no')) : '—'}</dd>
            <dt>{t('device.encoder')}</dt>
            <dd className="tnum">{st?.encPos !== undefined ? `${f.lenU(st.encPos, 3)} (Δ ${f.num(st.err ?? 0, 3)})` : t('device.noEncoder')}</dd>
            {st?.vin !== undefined && (
              <>
                <dt>{t('device.vin')}</dt>
                <dd className={`tnum ${st.vin < 20 || st.vin > 28 ? 'warn-text' : ''}`}>{f.num(st.vin, 1)} V</dd>
              </>
            )}
            {st?.temp !== undefined && (
              <>
                <dt>{t('device.temp')}</dt>
                <dd className={`tnum ${st.temp > 70 ? 'warn-text' : ''}`}>{f.num(st.temp, 1)} °C</dd>
              </>
            )}
          </dl>
          <div className="row gap wrap">
            <Btn icon="home" disabled={!connected} onClick={() => dev.cmd({ t: 'home' })}>
              {t('common.home')}
            </Btn>
            <Btn icon="undo" disabled={!connected || !(st?.state === 'estop' || st?.state === 'fault')} onClick={() => dev.cmd({ t: 'estopReset' })}>
              {t('banner.reset')}
            </Btn>
            <SoftEstopButton />
          </div>
          {connected && <p className="muted small">{t('estop.hint')}</p>}
        </Card>

        <Card title={t('device.tools')}>
          <div className="tool-list">
            <button className="tool-item" onClick={() => navigate('/device/calibrate')}>
              <Icon name="target" size={26} />
              <div>
                <b>{t('cal.title')}</b>
                <small>{t('cal.short')}</small>
              </div>
              <Icon name="next" />
            </button>
            <button className="tool-item" onClick={() => navigate('/device/config')}>
              <Icon name="sliders" size={26} />
              <div>
                <b>{t('cfg.title')}</b>
                <small>{t('cfg.short')}</small>
              </div>
              <Icon name="next" />
            </button>
            <button className="tool-item" onClick={() => navigate('/device/license')}>
              <Icon name="lock" size={26} />
              <div>
                <b>
                  {t('lic.title')} <ProBadge />
                </b>
                <small>{dev.info?.pro ? t('lic.active') : t('lic.short')}</small>
              </div>
              <Icon name="next" />
            </button>
          </div>
        </Card>

        <Card title={t('device.info')}>
          <dl className="kv">
            <dt>{t('device.fw')}</dt>
            <dd>{dev.info?.fw ?? '—'}</dd>
            <dt>{t('device.hw')}</dt>
            <dd>{dev.info?.hw ?? '—'}</dd>
            <dt>Chip ID</dt>
            <dd className="mono">{dev.info?.chipId ?? '—'}</dd>
            <dt>{t('device.proto')}</dt>
            <dd className={dev.info && dev.info.proto !== 1 ? 'warn-text' : ''}>{dev.info ? (dev.info.proto ?? '—') : '—'}</dd>
            <dt>Pro</dt>
            <dd>{dev.info ? (dev.info.pro ? t('common.yes') : t('common.no')) : '—'}</dd>
            <dt>{t('cfg.stepsPerMm')}</dt>
            <dd className="tnum">{dev.cfg ? f.num(dev.cfg.stepsPerMm, 4) : '—'}</dd>
            <dt>{t('cfg.range')}</dt>
            <dd className="tnum">{dev.cfg ? `${f.num(dev.cfg.minPos)} … ${f.num(dev.cfg.maxPos)} mm` : '—'}</dd>
          </dl>
        </Card>

        <Card title={t('device.diag')}>
          <div className="row gap wrap center">
            <b className="grow">{t('device.safetyLog')}</b>
            <Btn size="sm" icon="file" disabled={!connected} onClick={() => void dev.readSafetyLog()}>
              {t('device.safetyLogRead')}
            </Btn>
          </div>
          <p className="muted small">{t('device.safetyLogHint')}</p>
          {dev.safetyLog &&
            (dev.safetyLog.length ? (
              <ol className="log safety-log" aria-label={t('device.safetyLog')} data-testid="safety-log">
                {[...dev.safetyLog].reverse().map((l, i) => (
                  <li key={i} className={/estop|fault|limit|stall|eroare|FAULT|E-STOP/i.test(l) ? 'lv-warn' : 'lv-info'}>
                    <span className="mono small">{l}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted small">{t('device.safetyLogEmpty')}</p>
            ))}
        </Card>

        {dev.sim && <DemoPanel />}

        <Card title={t('device.log')} className="span-2">
          <ol className="log" aria-label={t('device.log')}>
            {[...dev.log].reverse().slice(0, 60).map((l, i) => (
              <li key={i} className={`lv-${l.level}`}>
                <span className="muted tnum">{new Date(l.ts).toLocaleTimeString(f.lang === 'ro' ? 'ro-RO' : 'en-GB')}</span>
                <span className="lv">{l.level}</span>
                <span>{l.msg}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

/** Simulated physical controls of the demo device. */
function DemoPanel() {
  const t = useT();
  const sim = useDevice((s) => s.sim)!;
  const st = useDevice((s) => s.status);
  const [, force] = useState(0);
  useEffect(() => {
    const i = setInterval(() => force((x) => x + 1), 500);
    return () => clearInterval(i);
  }, []);
  return (
    <Card title={t('demo.title')} className="demo-panel">
      <p className="muted small">{t('demo.text')}</p>
      <div className="demo-buttons">
        <button className={`hw-btn confirm ${st?.confirmRequired ? 'blink' : ''}`} onClick={() => sim.pressConfirm()} aria-label={t('demo.confirm')}>
          CONFIRM
        </button>
        <button className={`hw-btn estop ${sim.estopButton ? 'pressed' : ''}`} onClick={() => sim.setEstop(!sim.estopButton)} aria-label={t('demo.estop')} aria-pressed={sim.estopButton}>
          E-STOP
        </button>
      </div>
      <div className="row gap wrap">
        <Btn size="sm" icon="blade" kind={sim.interlockInput ? 'warn' : 'default'} onClick={() => sim.setInterlock(!sim.interlockInput)}>
          {sim.interlockInput ? t('demo.bladeStop') : t('demo.bladeStart')}
        </Btn>
        <Btn size="sm" icon="alert" onClick={() => sim.injectFault('stall')}>
          {t('demo.fault')}
        </Btn>
      </div>
      <div className="muted small tnum">
        {t('demo.real')}: {sim.real.toFixed(3)} mm
      </div>
    </Card>
  );
}
