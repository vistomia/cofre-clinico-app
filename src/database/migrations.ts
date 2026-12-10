import type { SQLiteDatabase } from 'expo-sqlite';

export interface Migration {
  version: number;
  name: string;
  up: (db: SQLiteDatabase) => Promise<void>;
}

const TRASH_REQUIRED_COLUMNS: Array<{ table: string; column: string; definition: string }> = [
  { table: 'patients', column: 'trashed_at', definition: 'TEXT' },
  { table: 'patients', column: 'trashed_by_parent', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'albums', column: 'trashed_at', definition: 'TEXT' },
  { table: 'albums', column: 'trashed_by_parent', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'photos', column: 'trashed_at', definition: 'TEXT' },
  { table: 'photos', column: 'trashed_by_parent', definition: 'INTEGER NOT NULL DEFAULT 0' },
];

async function getTableColumns(db: SQLiteDatabase, table: string): Promise<Set<string>> {
  const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  return new Set(columns.map((column) => column.name));
}

async function addColumnIfMissing(
  db: SQLiteDatabase,
  table: string,
  column: string,
  definition: string
): Promise<void> {
  const columns = await getTableColumns(db, table);
  if (!columns.has(column)) {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

async function ensureTrashAndSettingsSchema(db: SQLiteDatabase): Promise<void> {
  const tableColumnsCache = new Map<string, Set<string>>();

  for (const { table, column, definition } of TRASH_REQUIRED_COLUMNS) {
    let columns = tableColumnsCache.get(table);
    if (!columns) {
      columns = await getTableColumns(db, table);
      tableColumnsCache.set(table, columns);
    }

    if (!columns.has(column)) {
      await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
      columns.add(column);
    }
  }

  await db.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_patients_trashed_at ON patients (trashed_at);
    CREATE INDEX IF NOT EXISTS idx_albums_trashed_at ON albums (trashed_at);
    CREATE INDEX IF NOT EXISTS idx_photos_trashed_at ON photos (trashed_at);
    CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  `);
}

async function hasMissingTrashSchema(db: SQLiteDatabase): Promise<boolean> {
  const tables = ['patients', 'albums', 'photos'] as const;
  for (const table of tables) {
    const columns = await getTableColumns(db, table);
    if (!columns.has('trashed_at') || !columns.has('trashed_by_parent')) {
      return true;
    }
  }

  const settingsTable = await db.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_settings'"
  );
  return !settingsTable;
}

/**
 * Lista ordenada de migrações do banco de dados.
 * Para estender o schema (ex: tabelas de álbuns, fotos, evolução clínica),
 * adicione uma nova migração com o próximo número de versão.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'create_patients_table',
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS patients (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          medical_record TEXT NOT NULL,
          dob TEXT,
          sector TEXT,
          diagnosis TEXT,
          notes TEXT,
          avatar_uri TEXT,
          consent INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_patients_name
          ON patients (name COLLATE NOCASE);

        CREATE INDEX IF NOT EXISTS idx_patients_medical_record
          ON patients (medical_record);
      `);
    },
  },
  {
    version: 2,
    name: 'create_albums_and_photos_tables',
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS albums (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          patient_id INTEGER NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_albums_patient_id
          ON albums (patient_id);

        CREATE TABLE IF NOT EXISTS photos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          album_id INTEGER NOT NULL,
          uri TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_photos_album_id
          ON photos (album_id);
      `);
    },
  },
  {
    version: 3,
    name: 'add_name_to_albums_table',
    up: async (db) => {
      await addColumnIfMissing(db, 'albums', 'name', "TEXT NOT NULL DEFAULT 'Álbum sem nome'");
    },
  },
  {
    version: 4,
    name: 'add_description_to_albums_table',
    up: async (db) => {
      await addColumnIfMissing(db, 'albums', 'description', 'TEXT');
    },
  },
  {
    version: 5,
    name: 'add_metadata_and_description_to_photos_table',
    up: async (db) => {
      await addColumnIfMissing(db, 'photos', 'description', 'TEXT');
      await addColumnIfMissing(db, 'photos', 'width', 'INTEGER');
      await addColumnIfMissing(db, 'photos', 'height', 'INTEGER');
      await addColumnIfMissing(db, 'photos', 'file_size', 'INTEGER');
      await addColumnIfMissing(db, 'photos', 'camera_info', 'TEXT');
    },
  },
  {
    version: 6,
    name: 'add_wound_size_to_photos_table',
    up: async (db) => {
      await addColumnIfMissing(db, 'photos', 'wound_size', 'TEXT');
    },
  },
  {
    version: 7,
    name: 'add_is_favorite_to_patients_table',
    up: async (db) => {
      await addColumnIfMissing(db, 'patients', 'is_favorite', 'INTEGER NOT NULL DEFAULT 0');
    },
  },
  {
    version: 8,
    name: 'create_photo_annotations_table',
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS photo_annotations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          photo_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          measurement TEXT NOT NULL,
          x REAL NOT NULL,
          y REAL NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (photo_id) REFERENCES photos(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_photo_annotations_photo_id
          ON photo_annotations (photo_id);
      `);
    },
  },
  {
    version: 9,
    name: 'add_phone_to_patients_table',
    up: async (db) => {
      await addColumnIfMissing(db, 'patients', 'phone', 'TEXT');
    },
  },
  {
    version: 10,
    name: 'add_linked_album_id_to_photo_annotations_table',
    up: async (db) => {
      await addColumnIfMissing(
        db,
        'photo_annotations',
        'linked_album_id',
        'INTEGER REFERENCES albums(id) ON DELETE SET NULL'
      );
    },
  },
  {
    version: 11,
    name: 'add_recoverable_trash_and_app_settings',
    up: async (db) => {
      await ensureTrashAndSettingsSchema(db);
    },
  },
];

let migrationQueue: Promise<void> = Promise.resolve();

export function runMigrations(db: SQLiteDatabase): Promise<void> {
  const nextRun = migrationQueue
    .catch(() => undefined)
    .then(async () => {
      const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      let currentVersion = versionRow?.user_version ?? 0;
      let ranTrashMigration = false;

      for (const migration of MIGRATIONS) {
        if (migration.version > currentVersion) {
          await db.withTransactionAsync(async () => {
            await migration.up(db);
            await db.execAsync(`PRAGMA user_version = ${migration.version};`);
          });
          currentVersion = migration.version;
          if (migration.version === 11) {
            ranTrashMigration = true;
          }
        }
      }

      if (!ranTrashMigration && (await hasMissingTrashSchema(db))) {
        await db.withTransactionAsync(async () => {
          await ensureTrashAndSettingsSchema(db);
        });
      }
    });

  migrationQueue = nextRun;
  return nextRun;
}
