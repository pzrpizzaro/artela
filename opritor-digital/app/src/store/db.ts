import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Blade, Project } from '../domain/types';
import type { CutRecord } from '../domain/stats';

interface OdDB extends DBSchema {
  projects: { key: string; value: Project };
  blades: { key: string; value: Blade };
  records: { key: string; value: CutRecord; indexes: { ts: number } };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<OdDB>> | null = null;

export function db(): Promise<IDBPDatabase<OdDB>> {
  if (!dbp) {
    dbp = openDB<OdDB>('opritor-digital', 1, {
      upgrade(d) {
        d.createObjectStore('projects', { keyPath: 'id' });
        d.createObjectStore('blades', { keyPath: 'id' });
        const r = d.createObjectStore('records', { keyPath: 'id' });
        r.createIndex('ts', 'ts');
        d.createObjectStore('kv');
      },
    });
  }
  return dbp;
}

/** test helper */
export async function resetDb() {
  if (dbp) (await dbp).close();
  dbp = null;
  await new Promise<void>((res) => {
    const r = indexedDB.deleteDatabase('opritor-digital');
    r.onsuccess = r.onerror = r.onblocked = () => res();
  });
}

export const store = {
  async all<K extends 'projects' | 'blades' | 'records'>(name: K): Promise<OdDB[K]['value'][]> {
    return (await db()).getAll(name);
  },
  async put<K extends 'projects' | 'blades' | 'records'>(name: K, v: OdDB[K]['value']) {
    await (await db()).put(name, v as never);
  },
  async del(name: 'projects' | 'blades' | 'records', key: string) {
    await (await db()).delete(name, key);
  },
  async clear(name: 'projects' | 'blades' | 'records' | 'kv') {
    await (await db()).clear(name);
  },
  async getKv<T>(key: string): Promise<T | undefined> {
    return (await (await db()).get('kv', key)) as T | undefined;
  },
  async setKv(key: string, v: unknown) {
    await (await db()).put('kv', v, key);
  },
};

export const uid = (): string =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
