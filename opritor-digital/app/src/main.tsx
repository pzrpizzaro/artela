import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/app.css';
import { useSettings } from './store/settings';
import { useData } from './store/data';
import { defaultHost, useDevice } from './store/device';
import { store } from './store/db';

async function boot() {
  const firstRun = (await store.getKv('settings')) === undefined;
  await Promise.all([useSettings.getState().load(), useData.getState().load()]);
  const s = useSettings.getState();
  const servedFromDevice = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && !['localhost', '127.0.0.1', ''].includes(location.hostname);
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) s.set({ connMode: 'demo' });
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

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
