/**
 * Browser database: SQLite compiled to WebAssembly (sql.js), kept in memory and saved to IndexedDB
 * after every write. Works offline and without special server headers (GitHub Pages friendly).
 */
import type { Db, Param } from './db';

interface SqlJsStatement {
  bind(params: Param[]): boolean;
  step(): boolean;
  getAsObject(): Record<string, unknown>;
  free(): void;
}
interface SqlJsDatabase {
  exec(sql: string): unknown;
  run(sql: string, params?: Param[]): void;
  prepare(sql: string): SqlJsStatement;
  export(): Uint8Array;
}
interface SqlJsStatic {
  Database: new (data?: Uint8Array) => SqlJsDatabase;
}
declare global {
  interface Window {
    initSqlJs?: (config: { locateFile: (f: string) => string }) => Promise<SqlJsStatic>;
  }
}

const IDB_NAME = 'getswole';
const IDB_STORE = 'files';
const IDB_KEY = 'getswole.db';

function base(): string {
  return (process.env.EXPO_BASE_URL ?? '').replace(/\/$/, '');
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readSaved(): Promise<Uint8Array | undefined> {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const req = d.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(IDB_KEY);
    req.onsuccess = () => resolve(req.result as Uint8Array | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function writeSaved(data: Uint8Array): Promise<void> {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(data, IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function openWebDb(): Promise<Db> {
  if (!window.initSqlJs) await loadScript(`${base()}/sqljs/sql-wasm.js`);
  const SQL = await window.initSqlJs!({ locateFile: (f) => `${base()}/sqljs/${f}` });
  const raw = new SQL.Database(await readSaved());
  // Ask the browser not to evict our storage (best effort; installed home-screen apps are kept anyway).
  navigator.storage?.persist?.().catch(() => {});

  let inTx = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let saving: Promise<void> = Promise.resolve();
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const data = raw.export();
    saving = saving.then(() => writeSaved(data)).catch((e) => console.warn('save failed', e));
    return saving;
  };
  const changed = () => {
    if (inTx) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 250);
  };
  // Save right away when the app is backgrounded or closed.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer) flush();
  });
  window.addEventListener('pagehide', () => timer && flush());

  const all = <T,>(sql: string, params: Param[]): T[] => {
    const st = raw.prepare(sql);
    try {
      if (params.length) st.bind(params);
      const rows: T[] = [];
      while (st.step()) rows.push(st.getAsObject() as T);
      return rows;
    } finally {
      st.free();
    }
  };
  const isWrite = (sql: string) => !/^\s*(select|pragma\s+\w+\s*$)/i.test(sql);

  const db: Db = {
    async execAsync(sql) {
      raw.exec(sql);
      if (isWrite(sql)) changed();
    },
    async runAsync(sql, ...params) {
      raw.run(sql, params);
      changed();
    },
    async getAllAsync<T>(sql: string, ...params: Param[]) {
      return all<T>(sql, params);
    },
    async getFirstAsync<T>(sql: string, ...params: Param[]) {
      return all<T>(sql, params)[0] ?? null;
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      inTx = true;
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        inTx = false;
      }
      changed();
    },
  };
  return db;
}
