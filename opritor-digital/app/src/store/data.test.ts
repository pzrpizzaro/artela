import { describe, it, expect, beforeEach } from 'vitest';
import { useData } from './data';
import { useSettings } from './settings';
import { resetDb } from './db';
import { makeKey } from '../domain/license';

beforeEach(async () => {
  await resetDb();
  await useData.getState().load();
  await useSettings.getState().load();
});

describe('data store', () => {
  it('seeds default blades and persists projects in IndexedDB', async () => {
    expect(useData.getState().blades.length).toBeGreaterThan(0);
    const p = await useData.getState().createProject({ name: 'Persist' });
    await useData.getState().addPart(p.id, { name: 'A', length: 500, quantity: 3 });
    useData.setState({ projects: [], loaded: false });
    await useData.getState().load();
    const loaded = useData.getState().projects.find((x) => x.id === p.id)!;
    expect(loaded.parts[0]).toMatchObject({ name: 'A', length: 500, quantity: 3 });
  });
  it('duplicate resets progress, archive and delete', async () => {
    const p = await useData.getState().createProject({ name: 'Orig' });
    const part = await useData.getState().addPart(p.id, { name: 'A', length: 500, quantity: 3 });
    await useData.getState().updatePart(p.id, part.id, { done: 2 });
    const c = (await useData.getState().duplicateProject(p.id))!;
    expect(c.name).toBe('Orig (copie)');
    expect(c.parts[0].done).toBe(0);
    expect(c.parts[0].id).not.toBe(part.id);
    await useData.getState().setArchived(p.id, true);
    expect(useData.getState().projects.find((x) => x.id === p.id)!.archived).toBe(true);
    await useData.getState().deleteProject(p.id);
    expect(useData.getState().projects.some((x) => x.id === p.id)).toBe(false);
  });
  it('records accumulate blade usage', async () => {
    const b = useData.getState().blades[0];
    await useData.getState().addRecord({ ts: Date.now(), partName: 'A', length: 500, position: 500, bladeId: b.id, seconds: 30 });
    expect(useData.getState().blades.find((x) => x.id === b.id)!.usageSeconds).toBe(b.usageSeconds + 30);
  });
  it('backup export/import round-trip', async () => {
    await useData.getState().createProject({ name: 'Backup me' });
    useSettings.getState().set({ lang: 'en' });
    await new Promise((r) => setTimeout(r, 10));
    const json = await useData.getState().exportAll();
    await resetDb();
    await useData.getState().load();
    expect(useData.getState().projects).toHaveLength(0);
    const r = await useData.getState().importAll(json);
    expect(r.projects).toBe(1);
    expect(useData.getState().projects[0].name).toBe('Backup me');
    await useSettings.getState().load();
    expect(useSettings.getState().lang).toBe('en');
    await expect(useData.getState().importAll('{"x":1}')).rejects.toThrow();
  });
  it('settings persist and app license key validates', async () => {
    useSettings.getState().set({ units: 'in', licenseKey: makeKey('AB23CD45') });
    expect(useSettings.getState().appPro()).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    useSettings.setState({ units: 'mm' });
    await useSettings.getState().load();
    expect(useSettings.getState().units).toBe('in');
    useSettings.getState().set({ licenseKey: 'ODP-XXXX-XXXX-XXXX' });
    expect(useSettings.getState().appPro()).toBe(false);
  });
});
