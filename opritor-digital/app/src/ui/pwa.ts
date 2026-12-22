/**
 * PWA helpers that degrade gracefully. The board serves the app over plain
 * http://192.168.4.1 — not a secure context — so there is no service worker and no
 * install prompt there; nothing is registered, nothing is logged, no button is shown.
 */
import { create } from 'zustand';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** browser offered installation (beforeinstallprompt fired) */
  canInstall: boolean;
  installed: boolean;
  install: () => Promise<void>;
}

let deferred: InstallEvent | null = null;

export const usePwa = create<PwaState>((set) => ({
  canInstall: false,
  installed: typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches,
  async install() {
    const e = deferred;
    if (!e) return;
    deferred = null;
    set({ canInstall: false });
    try {
      await e.prompt();
      const c = await e.userChoice;
      if (c.outcome === 'accepted') set({ installed: true });
    } catch {
      /* the browser refused (e.g. already installed) */
    }
  },
}));

/** Service workers (offline cache) need a secure context: https or localhost. */
export function swSupported(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext === true && 'serviceWorker' in navigator;
}

export function initPwa(prod: boolean) {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    usePwa.setState({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    usePwa.setState({ canInstall: false, installed: true });
  });
  if (prod && swSupported()) {
    const reg = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (document.readyState === 'complete') void reg();
    else window.addEventListener('load', () => void reg(), { once: true });
  }
}
