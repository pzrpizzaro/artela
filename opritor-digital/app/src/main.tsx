import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/app.css';
import { useSettings } from './store/settings';
import { useData } from './store/data';
import { defaultHost, useDevice } from './store/device';
import { store } from './store/db';
import { initPwa } from './ui/pwa';

async function boot() {
  const firstRun = (await store.getKv('settings')) === undefined;
  await Promise.all([useSettings.getState().load(), useData.getState().load()]);
  const s = useSettings.getState();
  const servedFromDevice = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && !['localhost', '127.0.0.1', ''].includes(location.hostname);
  const params = new URLSearchParams(location.search);
  // VITE_DEMO_ONLY=1: build pentru prezentare online (fără placă) — pornește mereu în mod demo
  if (params.has('demo') || import.meta.env.VITE_DEMO_ONLY === '1') s.set({ connMode: 'demo' });
  else if (firstRun && servedFromDevice) s.set({ connMode: 'device', host: defaultHost() });
  const st = useSettings.getState();
  if (st.connMode === 'demo') useDevice.getState().connectDemo();
  else {
    const host = st.host || defaultHost();
    useDevice.getState().connectDevice(host, st.tokens[host]);
  }
}

createRoot(document.getElementById('root')!).render(<App />);
void boot();

// service worker + install prompt only where the browser allows them (https/localhost);
// over plain http from the board this is a silent no-op
initPwa(import.meta.env.PROD);
