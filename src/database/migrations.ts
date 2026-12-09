import type { SQLiteDatabase } from 'expo-sqlite';

export interface Migration {
  version: number;
  name: string;
  up: (db: SQLiteDatabase) => Promise<void>;
}

/**
 * Migração 12 — preenche `age` dos pacientes que já têm data de nascimento
 * válida (dd/mm/aaaa). Autocontida de propósito: uma migração não deve mudar
 * quando as regras do app evoluírem.
 */
async function backfillAgeFromBirthDate(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; dob: string }>(
    "SELECT id, dob FROM patients WHERE dob IS NOT NULL AND TRIM(dob) <> ''"
  );
  const today = new Date();

  for (const row of rows) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(row.dob.trim());
    if (!match) continue;

    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const birth = new Date(year, month - 1, day);
    const isRealDate =
      birth.getFullYear() === year && birth.getMonth() === month - 1 && birth.getDate() === day;
    if (!isRealDate || birth.getTime() > today.getTime()) continue;

    let age = today.getFullYear() - year;
    if (today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day)) {
      age -= 1;
    }
    if (age < 0 || age > 130) continue;

    await db.runAsync('UPDATE patients SET age = ? WHERE id = ?', [age, row.id]);
  }
}

/**
 * Migração 12 — antes de criar o índice único, resolve IDs repetidos entre
 * pacientes ativos sem perder dados: o cadastro mais antigo mantém o ID e os
 * demais recebem sufixo (-2, -3, ...), sempre livre de colisão.
 */
async function resolveDuplicateMedicalRecords(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; medical_record: string }>(
    'SELECT id, medical_record FROM patients WHERE trashed_at IS NULL ORDER BY id ASC'
  );

  const taken = new Set(rows.map((row) => row.medical_record.trim().toLowerCase()));
  const seen = new Set<string>();

  for (const row of rows) {
    const record = row.medical_record.trim();
    const key = record.toLowerCase();

    if (!seen.has(key)) {
      seen.add(key);
      continue;
    }

    let suffix = 2;
    let candidate = `${record}-${suffix}`;
    while (taken.has(candidate.toLowerCase())) {
      suffix += 1;
      candidate = `${record}-${suffix}`;
    }

    taken.add(candidate.toLowerCase());
    seen.add(candidate.toLowerCase());
    await db.runAsync('UPDATE patients SET medical_record = ? WHERE id = ?', [candidate, row.id]);
  }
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
      await db.execAsync(`
        ALTER TABLE albums ADD COLUMN name TEXT NOT NULL DEFAULT 'Álbum sem nome';
      `);
    },
  },
  {
    version: 4,
    name: 'add_description_to_albums_table',
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE albums ADD COLUMN description TEXT;
      `);
    },
  },
  {
    version: 5,
    name: 'add_metadata_and_description_to_photos_table',
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE photos ADD COLUMN description TEXT;
        ALTER TABLE photos ADD COLUMN width INTEGER;
        ALTER TABLE photos ADD COLUMN height INTEGER;
        ALTER TABLE photos ADD COLUMN file_size INTEGER;
        ALTER TABLE photos ADD COLUMN camera_info TEXT;
      `);
    },
  },
  {
    version: 6,
    name: 'add_wound_size_to_photos_table',
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE photos ADD COLUMN wound_size TEXT;
      `);
    },
  },
  {
    version: 7,
    name: 'add_is_favorite_to_patients_table',
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE patients ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;
      `);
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
      await db.execAsync(`
        ALTER TABLE patients ADD COLUMN phone TEXT;
      `);
    },
  },
  {
    version: 10,
    name: 'add_linked_album_id_to_photo_annotations_table',
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE photo_annotations
        ADD COLUMN linked_album_id INTEGER REFERENCES albums(id) ON DELETE SET NULL;
      `);
    },
  },
  {
    version: 11,
    name: 'add_recoverable_trash_and_app_settings',
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE patients ADD COLUMN trashed_at TEXT;
        ALTER TABLE patients ADD COLUMN trashed_by_parent INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE albums ADD COLUMN trashed_at TEXT;
        ALTER TABLE albums ADD COLUMN trashed_by_parent INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE photos ADD COLUMN trashed_at TEXT;
        ALTER TABLE photos ADD COLUMN trashed_by_parent INTEGER NOT NULL DEFAULT 0;

        CREATE INDEX IF NOT EXISTS idx_patients_trashed_at ON patients (trashed_at);
        CREATE INDEX IF NOT EXISTS idx_albums_trashed_at ON albums (trashed_at);
        CREATE INDEX IF NOT EXISTS idx_photos_trashed_at ON photos (trashed_at);
        CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      `);
    },
  },
  {
    version: 12,
    name: 'add_age_and_unique_active_medical_record_to_patients',
    up: async (db) => {
      await db.execAsync('ALTER TABLE patients ADD COLUMN age INTEGER;');
      await backfillAgeFromBirthDate(db);
      await resolveDuplicateMedicalRecords(db);
      // Único apenas entre pacientes ativos: um paciente na lixeira não bloqueia
      // o reaproveitamento do ID (a restauração verifica o conflito).
      await db.execAsync(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_medical_record_active_unique
          ON patients (medical_record COLLATE NOCASE)
          WHERE trashed_at IS NULL;
      `);
    },
  },
];

export async function runMigrations(db: SQLiteDatabase): Promise<void> {
  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let currentVersion = versionRow?.user_version ?? 0;

  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      await db.withTransactionAsync(async () => {
        await migration.up(db);
        await db.execAsync(`PRAGMA user_version = ${migration.version};`);
      });
      currentVersion = migration.version;
    }
  }
}
