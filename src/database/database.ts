import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { runMigrations } from './migrations';

export const DATABASE_NAME = 'cofre_clinico.db';

let databasePromise: Promise<SQLiteDatabase> | null = null;
let initQueue: Promise<void> = Promise.resolve();

/**
 * Configura PRAGMAs e executa as migrações pendentes.
 * Pode ser passada diretamente para o `onInit` do `<SQLiteProvider>`.
 */
export function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  const nextInit = initQueue
    .catch(() => undefined)
    .then(async () => {
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
      `);

      await runMigrations(db);
    });

  initQueue = nextInit;
  return nextInit;
}

/**
 * Abre (ou reutiliza) a instância singleton do banco para uso fora de componentes React.
 */
export function getDatabase(): Promise<SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await openDatabaseAsync(DATABASE_NAME);
      await initializeDatabase(db);
      return db;
    })().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }

  return databasePromise;
}
