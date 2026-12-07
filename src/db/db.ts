/**
 * The subset of expo-sqlite's SQLiteDatabase that the repository uses.
 * Keeping it small lets tests run the same code against Node's built-in `node:sqlite`.
 */
export type Param = string | number | null;

export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: Param[]): Promise<unknown>;
  getAllAsync<T>(sql: string, ...params: Param[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: Param[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
