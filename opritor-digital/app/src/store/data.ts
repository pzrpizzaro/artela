import { create } from 'zustand';
import type { Blade, Part, Project, StockItem } from '../domain/types';
import type { CutRecord } from '../domain/stats';
import { store, uid } from './db';
import { useSettings } from './settings';

export const DEFAULT_BLADES: Blade[] = [
  { id: 'blade-default', name: 'Universală 250 × 3,2 Z60', diameter: 250, kerf: 3.2, teeth: 60, calibrationOffset: 0, usageSeconds: 0, sharpenEveryHours: 40 },
  { id: 'blade-thin', name: 'Subțire 300 × 2,4 Z96', diameter: 300, kerf: 2.4, teeth: 96, calibrationOffset: 0, usageSeconds: 0, sharpenEveryHours: 30 },
];

export function newProject(p: Partial<Project> = {}): Project {
  const now = Date.now();
  return {
    id: uid(),
    name: '',
    client: '',
    date: new Date(now).toISOString().slice(0, 10),
    material: 'PAL',
    thickness: 18,
    notes: '',
    status: 'draft',
    archived: false,
    createdAt: now,
    updatedAt: now,
    parts: [],
    bladeId: 'blade-default',
    dimensionMode: 'final',
    allowance: 0,
    sortStrategy: 'longToShort',
    stock: [
      { id: uid(), length: 2800, quantity: null, price: 0, label: '' },
    ],
    trimStart: 10,
    trimEnd: 10,
    ...p,
  };
}

export function newPart(p: Partial<Part> = {}): Part {
  return { id: uid(), name: '', length: 0, quantity: 1, bandA: 0, bandB: 0, priority: 3, done: 0, ...p };
}

interface DataState {
  loaded: boolean;
  projects: Project[];
  blades: Blade[];
  records: CutRecord[];
  load: () => Promise<void>;
  saveProject: (p: Project) => Promise<void>;
  updateProject: (id: string, patch: Partial<Project> | ((p: Project) => Partial<Project>)) => Promise<void>;
  createProject: (p?: Partial<Project>) => Promise<Project>;
  duplicateProject: (id: string) => Promise<Project | undefined>;
  deleteProject: (id: string) => Promise<void>;
  setArchived: (id: string, archived: boolean) => Promise<void>;
  addPart: (projectId: string, part: Partial<Part>) => Promise<Part>;
  updatePart: (projectId: string, partId: string, patch: Partial<Part>) => Promise<void>;
  deletePart: (projectId: string, partId: string) => Promise<void>;
  setStock: (projectId: string, stock: StockItem[]) => Promise<void>;
  saveBlade: (b: Blade) => Promise<void>;
  deleteBlade: (id: string) => Promise<void>;
  addRecord: (r: Omit<CutRecord, 'id'>) => Promise<void>;
  exportAll: () => Promise<string>;
  importAll: (json: string) => Promise<{ projects: number; blades: number }>;
}

export const useData = create<DataState>((set, get) => ({
  loaded: false,
  projects: [],
  blades: [],
  records: [],
  async load() {
    let [projects, blades, records] = await Promise.all([store.all('projects'), store.all('blades'), store.all('records')]);
    if (blades.length === 0) {
      blades = DEFAULT_BLADES.map((b) => ({ ...b }));
      await Promise.all(blades.map((b) => store.put('blades', b)));
    }
    projects.sort((a, b) => b.updatedAt - a.updatedAt);
    set({ projects, blades, records, loaded: true });
  },
  async saveProject(p) {
    const np = { ...p, updatedAt: Date.now() };
    set({ projects: [np, ...get().projects.filter((x) => x.id !== p.id)] });
    await store.put('projects', np);
  },
  async updateProject(id, patch) {
    const p = get().projects.find((x) => x.id === id);
    if (!p) return;
    const pp = typeof patch === 'function' ? patch(p) : patch;
    const np = { ...p, ...pp, updatedAt: Date.now() };
    set({ projects: get().projects.map((x) => (x.id === id ? np : x)) });
    await store.put('projects', np);
  },
  async createProject(p) {
    // new projects use the blade of the active saw profile
    const bladeId = useSettings.getState().loaded ? useSettings.getState().activeProfile().bladeId : undefined;
    const np = newProject({ ...(bladeId && get().blades.some((b) => b.id === bladeId) ? { bladeId } : {}), ...p });
    await get().saveProject(np);
    return np;
  },
  async duplicateProject(id) {
    const p = get().projects.find((x) => x.id === id);
    if (!p) return undefined;
    const copy = newProject({
      ...structuredClone(p),
      id: uid(),
      name: `${p.name} (copie)`,
      status: 'draft',
      archived: false,
      createdAt: Date.now(),
      parts: p.parts.map((x) => ({ ...x, id: uid(), done: 0 })),
    });
    await get().saveProject(copy);
    return copy;
  },
  async deleteProject(id) {
    set({ projects: get().projects.filter((x) => x.id !== id) });
    await store.del('projects', id);
  },
  async setArchived(id, archived) {
    await get().updateProject(id, { archived, status: archived ? 'archived' : 'draft' });
  },
  async addPart(projectId, part) {
    const np = newPart(part);
    await get().updateProject(projectId, (p) => ({ parts: [...p.parts, np] }));
    return np;
  },
  async updatePart(projectId, partId, patch) {
    await get().updateProject(projectId, (p) => ({ parts: p.parts.map((x) => (x.id === partId ? { ...x, ...patch } : x)) }));
  },
  async deletePart(projectId, partId) {
    await get().updateProject(projectId, (p) => ({ parts: p.parts.filter((x) => x.id !== partId) }));
  },
  async setStock(projectId, stock) {
    await get().updateProject(projectId, { stock });
  },
  async saveBlade(b) {
    const exists = get().blades.some((x) => x.id === b.id);
    set({ blades: exists ? get().blades.map((x) => (x.id === b.id ? b : x)) : [...get().blades, b] });
    await store.put('blades', b);
  },
  async deleteBlade(id) {
    set({ blades: get().blades.filter((x) => x.id !== id) });
    await store.del('blades', id);
  },
  async addRecord(r) {
    const rec = { ...r, id: uid() };
    set({ records: [...get().records, rec] });
    await store.put('records', rec);
    if (r.bladeId) {
      const b = get().blades.find((x) => x.id === r.bladeId);
      if (b) await get().saveBlade({ ...b, usageSeconds: b.usageSeconds + r.seconds });
    }
  },
  async exportAll() {
    const settings = await store.getKv('settings');
    const { projects, blades, records } = get();
    return JSON.stringify({ format: 'opritor-digital-backup', version: 1, exportedAt: new Date().toISOString(), projects, blades, records, settings }, null, 1);
  },
  async importAll(json) {
    const data = JSON.parse(json);
    if (data?.format !== 'opritor-digital-backup') throw new Error('format');
    const projects: Project[] = Array.isArray(data.projects) ? data.projects : [];
    const blades: Blade[] = Array.isArray(data.blades) ? data.blades : [];
    const records: CutRecord[] = Array.isArray(data.records) ? data.records : [];
    await Promise.all([store.clear('projects'), store.clear('blades'), store.clear('records')]);
    for (const p of projects) await store.put('projects', newProject(p));
    for (const b of blades) await store.put('blades', b);
    for (const r of records) await store.put('records', r);
    if (data.settings) await store.setKv('settings', data.settings);
    await get().load();
    return { projects: projects.length, blades: blades.length };
  },
}));

export function useProject(id: string | undefined): Project | undefined {
  return useData((s) => s.projects.find((p) => p.id === id));
}
