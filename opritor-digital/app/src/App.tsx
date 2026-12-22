import { Component, useEffect, type ReactNode } from 'react';
import { useT, type Key } from './i18n';
import { useSettings } from './store/settings';
import { useData } from './store/data';
import { useDevice } from './store/device';
import { Icon, type IconName } from './ui/Icon';
import { Toasts, toast } from './ui/kit';
import { navigate, useRoute } from './ui/router';
import { ConnPill, MiniPos, StopButton } from './ui/deviceUi';
import { ProjectsScreen } from './screens/Projects';
import { ProjectScreen } from './screens/Project';
import { ExecuteScreen } from './screens/Execute';
import { ManualScreen } from './screens/Manual';
import { DeviceScreen } from './screens/Device';
import { CalibrateScreen } from './screens/Calibrate';
import { ConfigScreen } from './screens/Config';
import { LicenseScreen } from './screens/License';
import { SettingsScreen } from './screens/Settings';
import { BladesScreen } from './screens/Blades';
import { SawsScreen } from './screens/Saws';
import { StatsScreen } from './screens/Stats';
import { PrintScreen } from './screens/Print';
import { LabelsScreen } from './screens/Labels';
import { Logo } from './ui/Logo';

const NAV: { path: string; icon: IconName; key: Key; match: string[]; phone?: boolean }[] = [
  { path: '/projects', icon: 'folder', key: 'nav.projects', match: ['projects', 'project', 'print', 'labels'], phone: true },
  { path: '/execute', icon: 'play', key: 'nav.execute', match: ['execute'], phone: true },
  { path: '/manual', icon: 'move', key: 'nav.manual', match: ['manual'], phone: true },
  { path: '/device', icon: 'device', key: 'nav.device', match: ['device'], phone: true },
  { path: '/stats', icon: 'chart', key: 'nav.stats', match: ['stats'] },
  { path: '/settings', icon: 'settings', key: 'nav.settings', match: ['settings'], phone: true },
];

export function App() {
  const t = useT();
  const route = useRoute();
  const theme = useSettings((s) => s.theme);
  const lang = useSettings((s) => s.lang);
  const sLoaded = useSettings((s) => s.loaded);
  const dLoaded = useData((s) => s.loaded);
  const loaded = sLoaded && dLoaded;
  const lastError = useDevice((s) => s.lastError);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', theme === 'light' ? '#f4f5f7' : theme === 'contrast' ? '#000000' : '#0e1116');
  }, [theme, lang]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.path]);

  useEffect(() => {
    if (!lastError) return;
    const code = lastError.err ?? 'FAULT';
    const known = ['NOT_HOMED', 'OUT_OF_RANGE', 'ESTOP', 'BUSY', 'BAD_REQUEST', 'FAULT', 'NOT_PRO', 'AUTH'];
    toast(known.includes(code) ? `${t(`err.${code}` as Key)}${lastError.msg && lastError.msg !== code ? ` (${lastError.msg})` : ''}` : String(lastError.msg), 'error');
    useDevice.getState().clearError();
  }, [lastError, t]);

  const [p0, p1, p2] = route.parts;
  if (!loaded) return <div className="splash"><Logo size={56} /></div>;
  if (p0 === 'print' && p1) return <PrintScreen id={p1} />;
  if (p0 === 'labels' && p1) return <LabelsScreen id={p1} />;

  let screen;
  switch (p0) {
    case 'project':
      screen = <ProjectScreen id={p1} tab={(p2 as 'parts' | 'optimize' | 'details') ?? 'parts'} />;
      break;
    case 'execute':
      screen = <ExecuteScreen id={p1} />;
      break;
    case 'manual':
      screen = <ManualScreen />;
      break;
    case 'device':
      screen = p1 === 'calibrate' ? <CalibrateScreen /> : p1 === 'config' ? <ConfigScreen /> : p1 === 'license' ? <LicenseScreen /> : <DeviceScreen />;
      break;
    case 'settings':
      screen = p1 === 'blades' ? <BladesScreen /> : p1 === 'saws' ? <SawsScreen /> : <SettingsScreen />;
      break;
    case 'stats':
      screen = <StatsScreen />;
      break;
    default:
      screen = <ProjectsScreen />;
  }
  const execMode = p0 === 'execute';
  return (
    <div className={`shell ${execMode ? 'exec-mode' : ''}`}>
      <nav className="rail" aria-label={t('nav.main')}>
        <div className="rail-logo" onClick={() => navigate('/projects')}>
          <Logo size={34} />
        </div>
        {NAV.map((n) => {
          const active = n.match.includes(p0 ?? 'projects');
          return (
            <a key={n.path} href={`#${n.path}`} className={`rail-item ${active ? 'active' : ''} ${n.phone ? '' : 'tablet-only'}`} aria-current={active ? 'page' : undefined}>
              <Icon name={n.icon} size={24} />
              <span>{t(n.key)}</span>
            </a>
          );
        })}
      </nav>
      <div className="main">
        <header className="topbar">
          <div className="brand">
            <Logo size={26} />
            <span className="brand-name">
              Opritor<b>Digital</b>
            </span>
          </div>
          <div className="topbar-right">
            <MiniPos />
            <ConnPill />
            <StopButton />
          </div>
        </header>
        <main className="content">
          <ErrorBoundary key={route.path}>{screen}</ErrorBoundary>
        </main>
      </div>
      <Toasts />
    </div>
  );
}

/** Keeps the shell alive if a screen throws; offers a reload. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="empty" role="alert" style={{ margin: 24 }}>
        <h3>Eroare neașteptată / Unexpected error</h3>
        <p className="mono small">{this.state.error.message}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          Reîncarcă / Reload
        </button>
      </div>
    );
  }
}
