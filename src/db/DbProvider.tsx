import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import type { ReactNode } from 'react';
import type { Db } from './db';
import { discardDrafts } from './repo';
import { migrate } from './schema';
import { snapshotOnOpen } from './transfer';

/** Native: expo-sqlite database stored on the device. See DbProvider.web.tsx for the browser version. */
export function DbProvider({ children }: { children: ReactNode }) {
  return (
    <SQLiteProvider
      databaseName="getswole.db"
      onInit={async (db) => {
        await migrate(db as unknown as Db);
        await discardDrafts(db as unknown as Db);
        await snapshotOnOpen(db as unknown as Db).catch((e) => console.warn('snapshot failed', e));
      }}
    >
      {children}
    </SQLiteProvider>
  );
}

export function useDb(): Db {
  return useSQLiteContext() as unknown as Db;
}
