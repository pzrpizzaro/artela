import { create } from 'zustand';
import type { ReferenceSide, SortStrategy, Units } from '../domain/types';
import { validateKey } from '../domain/license';
import { store } from './db';

export type Lang = 'ro' | 'en';
export type Theme = 'dark' | 'light' | 'contrast';

export interface Company {
  name: string;
  address: string;
  phone: string;
  email: string;
  logo: string; // data URL
}

export interface Settings {
  lang: Lang;
  units: Units;
  fractionDenom: 16 | 32 | 64;
  theme: Theme;
  company: Company;
  flipOffset: number;
  refSide: ReferenceSide;
  defaultSort: SortStrategy;
  autoAdvance: boolean;
  sound: boolean;
  connMode: 'demo' | 'device';
  host: string;
  /** pairing tokens remembered per device host */
  tokens: Record<string, string>;
  licenseKey: string;
  speedPct: number;
  favourites: number[];
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'ro',
  units: 'mm',
  fractionDenom: 32,
  theme: 'dark',
  company: { name: '', address: '', phone: '', email: '', logo: '' },
  flipOffset: 0,
  refSide: 'left',
  defaultSort: 'longToShort',
  autoAdvance: true,
  sound: true,
  connMode: 'demo',
  host: '',
  tokens: {},
  licenseKey: '',
  speedPct: 100,
  favourites: [200, 300, 500, 600, 800, 1000],
  onboarded: false,
};

interface SettingsState extends Settings {
  loaded: boolean;
  load: () => Promise<void>;
  set: (p: Partial<Settings>) => void;
  appPro: () => boolean;
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  loaded: false,
  async load() {
    const s = await store.getKv<Partial<Settings>>('settings');
    set({ ...DEFAULT_SETTINGS, ...(s ?? {}), company: { ...DEFAULT_SETTINGS.company, ...(s?.company ?? {}) }, loaded: true });
  },
  set(p) {
    set(p);
    const st = get();
    const toSave: Settings = Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((k) => [k, st[k as keyof Settings]])) as unknown as Settings;
    void store.setKv('settings', toSave);
  },
  appPro() {
    return validateKey(get().licenseKey);
  },
}));
