import { create } from 'zustand';
import type { ReferenceSide, SawProfile, SortStrategy, Units } from '../domain/types';
import type { DeviceConfig } from '../device/protocol';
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
  /** saw profiles (mounting geometry per bench saw) and the active one */
  sawProfiles: SawProfile[];
  activeProfileId: string;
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

/** Typical rails (minPos 130): 1 / 1,5 / 2 / 3 m => maxPos. */
export const RAIL_PRESETS = [1130, 1630, 2130, 3130] as const;

export function defaultSawProfile(p: Partial<SawProfile> = {}): SawProfile {
  return {
    id: p.id ?? `saw-${Math.random().toString(36).slice(2, 9)}`,
    name: 'Circular 1',
    bladeId: 'blade-default',
    installSide: 'left',
    minPos: 130,
    maxPos: 2130,
    homeOffset: 130,
    invertDir: false,
    ...p,
  };
}

/**
 * Device configuration keys that a saw profile sets (PROTOCOL v1.1). Homing always runs
 * towards the blade and the final approach is towards the blade, on every installation.
 */
export function profileToCfg(p: SawProfile): Partial<DeviceConfig> {
  return { installSide: p.installSide, minPos: p.minPos, maxPos: p.maxPos, homeOffset: p.homeOffset, invertDir: p.invertDir, homingDir: -1, approachDir: -1 };
}

/** Geometry read back from the device into a profile (keeps name and blade). */
export function profileFromCfg(p: SawProfile, c: DeviceConfig): SawProfile {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return { ...p, installSide: c.installSide ?? p.installSide, minPos: r2(c.minPos), maxPos: r2(c.maxPos), homeOffset: r2(c.homeOffset), invertDir: c.invertDir };
}

/** True when the device already runs this profile's geometry. */
export function profileMatchesCfg(p: SawProfile, c: DeviceConfig | null | undefined): boolean {
  if (!c) return false;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
  return (c.installSide ?? 'left') === p.installSide && near(c.minPos, p.minPos) && near(c.maxPos, p.maxPos) && near(c.homeOffset, p.homeOffset) && c.invertDir === p.invertDir && c.homingDir === -1 && c.approachDir === -1;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'ro',
  units: 'mm',
  fractionDenom: 32,
  theme: 'dark',
  company: { name: '', address: '', phone: '', email: '', logo: '' },
  flipOffset: 0,
  sawProfiles: [],
  activeProfileId: '',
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
  activeProfile: () => SawProfile;
  saveProfile: (p: SawProfile) => void;
  deleteProfile: (id: string) => void;
}

/** The active saw profile (always defined once settings are loaded). */
export function useActiveProfile(): SawProfile {
  return useSettings((s) => s.sawProfiles.find((p) => p.id === s.activeProfileId) ?? s.sawProfiles[0] ?? FALLBACK_PROFILE);
}
const FALLBACK_PROFILE = defaultSawProfile({ id: 'saw-default' });

export const useSettings = create<SettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  loaded: false,
  async load() {
    const s = await store.getKv<Partial<Settings> & { refSide?: ReferenceSide }>('settings');
    const merged = { ...DEFAULT_SETTINGS, ...(s ?? {}), company: { ...DEFAULT_SETTINGS.company, ...(s?.company ?? {}) } };
    // migration (≤1.0): the single "refSide" preference becomes the first saw profile
    if (!Array.isArray(merged.sawProfiles) || merged.sawProfiles.length === 0) merged.sawProfiles = [defaultSawProfile({ installSide: s?.refSide ?? 'left' })];
    // keep only known fields (older drafts stored side/travel/homingDir)
    merged.sawProfiles = merged.sawProfiles.map((p) => {
      const o = p as SawProfile & { side?: 'left' | 'right'; travel?: number };
      const minPos = Number.isFinite(o.minPos) ? o.minPos : 130;
      return defaultSawProfile({
        id: o.id,
        name: o.name,
        bladeId: o.bladeId,
        installSide: o.installSide ?? o.side ?? 'left',
        minPos,
        maxPos: Number.isFinite(o.maxPos) ? o.maxPos : minPos + (o.travel ?? 2000),
        homeOffset: Number.isFinite(o.homeOffset) ? o.homeOffset : minPos,
        invertDir: !!o.invertDir,
      });
    });
    if (!merged.sawProfiles.some((p) => p.id === merged.activeProfileId)) merged.activeProfileId = merged.sawProfiles[0].id;
    delete (merged as { refSide?: unknown }).refSide;
    set({ ...merged, loaded: true });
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
  activeProfile() {
    const s = get();
    return s.sawProfiles.find((p) => p.id === s.activeProfileId) ?? s.sawProfiles[0] ?? FALLBACK_PROFILE;
  },
  saveProfile(p) {
    const list = get().sawProfiles;
    get().set({ sawProfiles: list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p] });
  },
  deleteProfile(id) {
    const list = get().sawProfiles.filter((x) => x.id !== id);
    if (list.length === 0) return;
    get().set({ sawProfiles: list, activeProfileId: get().activeProfileId === id ? list[0].id : get().activeProfileId });
  },
}));
