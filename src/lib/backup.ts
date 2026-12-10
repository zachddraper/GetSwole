import type { Db } from '../db/db';
import { markBackupExported } from '../db/repo';
import { exportBackup } from '../db/transfer';
import { toLocalDate } from './dates';
import { sharePack } from './files';

/** Export everything to a backup file via the share sheet / download, and remember when. */
export async function exportBackupFile(db: Db): Promise<void> {
  const pack = await exportBackup(db);
  await sharePack(pack, `getswole-backup-${toLocalDate()}`);
  await markBackupExported(db);
}
