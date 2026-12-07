import { useIsFocused } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import type { Db } from '../db/db';

// A tiny "something changed" bus. Mutations call invalidate(); loaded screens refetch.
let version = 0;
const listeners = new Set<() => void>();
export function invalidate() {
  version++;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
const getVersion = () => version;

export function useDb(): Db {
  return useSQLiteContext() as unknown as Db;
}

/**
 * Load data from the database. Reloads when the screen gains focus, when `key` changes,
 * and whenever invalidate() is called.
 */
export function useData<T>(load: (db: Db) => Promise<T>, key = ''): { data: T | undefined } {
  const db = useDb();
  const v = useSyncExternalStore(subscribe, getVersion);
  const [data, setData] = useState<T>();
  const run = useEffectEvent(() => {
    let alive = true;
    load(db).then(
      (d) => {
        if (alive) setData(d);
      },
      (e) => console.warn('load failed', e),
    );
    return () => {
      alive = false;
    };
  });
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) return run();
  }, [db, key, v, focused]);
  return { data };
}

/** Run a mutation then notify all screens. */
export function useMutate() {
  const db = useDb();
  return useCallback(
    async <R,>(fn: (db: Db) => Promise<R>): Promise<R> => {
      const r = await fn(db);
      invalidate();
      return r;
    },
    [db],
  );
}
