import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { migrateLegacyImages } from '@/services/image-encryption';

import { runMigrations } from './migrations';

export const DATABASE_NAME = 'cofre_clinico.db';

let databasePromise: Promise<SQLiteDatabase> | null = null;

/**
 * Configura PRAGMAs e executa as migrações pendentes.
 * Pode ser passada diretamente para o `onInit` do `<SQLiteProvider>`.
 */
export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);

  await runMigrations(db);
  await migrateLegacyImages(db);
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
    })();
  }

  return databasePromise;
}
