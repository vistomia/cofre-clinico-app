import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import type {
  CreatePatientInput,
  Patient,
  PatientRow,
  PatientSortOrder,
  UpdatePatientInput,
} from '../types/patient';

export interface PatientRepository {
  list(search?: string, sortOrder?: PatientSortOrder): Promise<Patient[]>;
  findById(id: number): Promise<Patient | null>;
  create(input: CreatePatientInput): Promise<Patient>;
  update(id: number, input: UpdatePatientInput): Promise<Patient | null>;
  delete(id: number): Promise<void>;
}

function normalizeOptionalText(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mapRowToPatient(row: PatientRow): Patient {
  return {
    id: row.id,
    name: row.name,
    medicalRecord: row.medical_record,
    phone: row.phone ?? null,
    dob: row.dob,
    sector: row.sector,
    diagnosis: row.diagnosis,
    notes: row.notes,
    avatarUri: row.avatar_uri,
    consent: row.consent === 1,
    isFavorite: row.is_favorite === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastActivityAt: row.last_activity_at ?? row.updated_at,
  };
}

export function createPatientRepository(db: SQLiteDatabase): PatientRepository {
  return {
    async list(search?: string, sortOrder: PatientSortOrder = 'name'): Promise<Patient[]> {
      const trimmedSearch = search?.trim();

      if (trimmedSearch) {
        const pattern = `%${trimmedSearch}%`;
        const rows = await db.getAllAsync<PatientRow>(
          `SELECT * FROM patients
           WHERE trashed_at IS NULL AND (name LIKE ? COLLATE NOCASE
              OR medical_record LIKE ? COLLATE NOCASE)
           ORDER BY name COLLATE NOCASE ASC`,
          [pattern, pattern]
        );
        return rows.map(mapRowToPatient);
      }

      const rows = await db.getAllAsync<PatientRow>(
        'SELECT * FROM patients WHERE trashed_at IS NULL ORDER BY name COLLATE NOCASE ASC'
      );
      return rows.map(mapRowToPatient);
    },

    async findById(id: number): Promise<Patient | null> {
      const row = await db.getFirstAsync<PatientRow>(
        'SELECT * FROM patients WHERE id = ? AND trashed_at IS NULL',
        [id]
      );
      return row ? mapRowToPatient(row) : null;
    },

    async create(input: CreatePatientInput): Promise<Patient> {
      const result = await db.runAsync(
        `INSERT INTO patients (
          name,
          medical_record,
          phone,
          dob,
          sector,
          diagnosis,
          notes,
          avatar_uri,
          consent,
          is_favorite
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.name.trim(),
          input.medicalRecord.trim(),
          normalizeOptionalText(input.phone),
          normalizeOptionalText(input.dob),
          normalizeOptionalText(input.sector),
          normalizeOptionalText(input.diagnosis),
          normalizeOptionalText(input.notes),
          normalizeOptionalText(input.avatarUri),
          input.consent ? 1 : 0,
          input.isFavorite ? 1 : 0,
        ]
      );

      const created = await this.findById(result.lastInsertRowId);
      if (!created) {
        throw new Error('Falha ao recuperar paciente após inserção.');
      }

      return created;
    },

    async update(id: number, input: UpdatePatientInput): Promise<Patient | null> {
      const fields: string[] = [];
      const values: SQLiteBindValue[] = [];

      if (input.name !== undefined) {
        fields.push('name = ?');
        values.push(input.name.trim());
      }
      if (input.medicalRecord !== undefined) {
        fields.push('medical_record = ?');
        values.push(input.medicalRecord.trim());
      }
      if (input.phone !== undefined) {
        fields.push('phone = ?');
        values.push(normalizeOptionalText(input.phone));
      }
      if (input.dob !== undefined) {
        fields.push('dob = ?');
        values.push(normalizeOptionalText(input.dob));
      }
      if (input.sector !== undefined) {
        fields.push('sector = ?');
        values.push(normalizeOptionalText(input.sector));
      }
      if (input.diagnosis !== undefined) {
        fields.push('diagnosis = ?');
        values.push(normalizeOptionalText(input.diagnosis));
      }
      if (input.notes !== undefined) {
        fields.push('notes = ?');
        values.push(normalizeOptionalText(input.notes));
      }
      if (input.avatarUri !== undefined) {
        fields.push('avatar_uri = ?');
        values.push(normalizeOptionalText(input.avatarUri));
      }
      if (input.consent !== undefined) {
        fields.push('consent = ?');
        values.push(input.consent ? 1 : 0);
      }
      if (input.isFavorite !== undefined) {
        fields.push('is_favorite = ?');
        values.push(input.isFavorite ? 1 : 0);
      }

      if (fields.length === 0) {
        return this.findById(id);
      }

      const hasPatientDetailsChanged = Object.keys(input).some((key) => key !== 'isFavorite');
      if (hasPatientDetailsChanged) {
        fields.push("updated_at = datetime('now')");
      }
      values.push(id);

      await db.runAsync(
        `UPDATE patients SET ${fields.join(', ')} WHERE id = ?`,
        values
      );

      return this.findById(id);
    },

    async delete(id: number): Promise<void> {
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          "UPDATE photos SET trashed_at = datetime('now'), trashed_by_parent = 1 WHERE trashed_at IS NULL AND album_id IN (SELECT id FROM albums WHERE patient_id = ?)",
          [id]
        );
        await db.runAsync(
          "UPDATE albums SET trashed_at = datetime('now'), trashed_by_parent = 1 WHERE trashed_at IS NULL AND patient_id = ?",
          [id]
        );
        await db.runAsync(
          "UPDATE patients SET trashed_at = datetime('now'), trashed_by_parent = 0 WHERE id = ? AND trashed_at IS NULL",
          [id]
        );
      });
    },
  };
}
