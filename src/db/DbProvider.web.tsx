import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { colors } from '../components/theme';
import type { Db } from './db';
import { discardDrafts } from './repo';
import { migrate } from './schema';
import { snapshotOnOpen } from './transfer';
import { openWebDb } from './webDb';

const DbContext = createContext<Db | null>(null);

let opening: Promise<Db> | null = null;
function openOnce(): Promise<Db> {
  opening ??= (async () => {
    const db = await openWebDb();
    await migrate(db);
    await discardDrafts(db);
    await snapshotOnOpen(db).catch((e) => console.warn('snapshot failed', e));
    return db;
  })();
  return opening;
}

/** Web: SQLite (sql.js) persisted to IndexedDB. */
export function DbProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    openOnce().then(setDb, (e) => setError(String(e)));
  }, []);
  if (error)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: colors.danger, textAlign: 'center' }}>Could not open the database: {error}</Text>
      </View>
    );
  if (!db)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  return <DbContext value={db}>{children}</DbContext>;
}

export function useDb(): Db {
  const db = use(DbContext);
  if (!db) throw new Error('useDb must be used inside DbProvider');
  return db;
}
