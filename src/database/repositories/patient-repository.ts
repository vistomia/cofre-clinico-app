import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import { DuplicateMedicalRecordError, isUniqueConstraintError } from '../errors';
import type {
  CreatePatientInput,
  NewLesionInput,
  Patient,
  PatientRow,
  PatientSortOrder,
  UpdatePatientInput,
} from '../types/patient';

export interface PatientRepository {
  list(search?: string, sortOrder?: PatientSortOrder): Promise<Patient[]>;
  findById(id: number): Promise<Patient | null>;
  /** Paciente ativo com este ID (sem diferenciar maiúsculas), ignorando `excludeId`. */
  findByMedicalRecord(medicalRecord: string, excludeId?: number): Promise<Patient | null>;
  /** Próximo ID numérico livre (maior ID numérico já usado + 1, inclusive na lixeira). */
  suggestNextMedicalRecord(): Promise<string>;
  /** @throws DuplicateMedicalRecordError se o ID já pertence a outro paciente ativo. */
  create(input: CreatePatientInput): Promise<Patient>;
  /** @throws DuplicateMedicalRecordError se o novo ID já pertence a outro paciente ativo. */
  update(id: number, input: UpdatePatientInput): Promise<Patient | null>;
  delete(id: number): Promise<void>;
}

const LESION_NAME_SEPARATOR = String.fromCharCode(31);

// Lesões = álbuns ativos do paciente. Calculadas na consulta para a lista e a
// busca nunca ficarem desatualizadas em relação aos álbuns.
const PATIENT_SELECT = `
  SELECT
    p.*,
    (SELECT COUNT(*) FROM albums a
       WHERE a.patient_id = p.id AND a.trashed_at IS NULL) AS lesion_count,
    (SELECT GROUP_CONCAT(a.name, char(31)) FROM albums a
       WHERE a.patient_id = p.id AND a.trashed_at IS NULL) AS lesion_names
  FROM patients p
`;

function normalizeAge(value?: number | null): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 0 || value > 130) {
    throw new Error('A idade deve ser um número inteiro entre 0 e 130.');
  }
  return value;
}

function normalizeLesions(lesions?: NewLesionInput[]): { name: string; description: string | null }[] {
  const seen = new Set<string>();
  const result: { name: string; description: string | null }[] = [];

  for (const lesion of lesions ?? []) {
    const name = lesion.name.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    result.push({ name, description: normalizeOptionalText(lesion.description) });
  }

  return result;
}

function normalizeOptionalText(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function mapRowToPatient(row: PatientRow): Patient {
  return {
    id: row.id,
    name: row.name,
    medicalRecord: row.medical_record,
    age: row.age ?? null,
    phone: row.phone ?? null,
    dob: row.dob,
    sector: row.sector,
    diagnosis: row.diagnosis,
    notes: row.notes,
    avatarUri: row.avatar_uri,
    consent: row.consent === 1,
    isFavorite: row.is_favorite === 1,
    lesionCount: row.lesion_count ?? 0,
    lesionNames: row.lesion_names ? row.lesion_names.split(LESION_NAME_SEPARATOR) : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastActivityAt: row.last_activity_at ?? row.updated_at,
  };
}

export function createPatientRepository(db: SQLiteDatabase): PatientRepository {
  /** Converte a violação do índice único em um erro tipado com o nome de quem já usa o ID. */
  async function toDuplicateErrorIfUnique(
    error: unknown,
    medicalRecord: string,
    excludeId?: number
  ): Promise<unknown> {
    if (!isUniqueConstraintError(error)) return error;

    const existing = await db.getFirstAsync<{ name: string }>(
      `SELECT name FROM patients
       WHERE medical_record = ? COLLATE NOCASE AND trashed_at IS NULL AND id <> ?
       LIMIT 1`,
      [medicalRecord, excludeId ?? -1]
    );
    return new DuplicateMedicalRecordError(medicalRecord, existing?.name ?? null);
  }

  return {
    async list(search?: string, sortOrder: PatientSortOrder = 'name'): Promise<Patient[]> {
      const trimmedSearch = search?.trim();

      if (trimmedSearch) {
        const pattern = `%${trimmedSearch}%`;
        const rows = await db.getAllAsync<PatientRow>(
          `${PATIENT_SELECT}
           WHERE p.trashed_at IS NULL AND (p.name LIKE ? COLLATE NOCASE
              OR p.medical_record LIKE ? COLLATE NOCASE)
           ORDER BY p.name COLLATE NOCASE ASC`,
          [pattern, pattern]
        );
        return rows.map(mapRowToPatient);
      }

      const rows = await db.getAllAsync<PatientRow>(
        `${PATIENT_SELECT} WHERE p.trashed_at IS NULL ORDER BY p.name COLLATE NOCASE ASC`
      );
      return rows.map(mapRowToPatient);
    },

    async findById(id: number): Promise<Patient | null> {
      const row = await db.getFirstAsync<PatientRow>(
        `${PATIENT_SELECT} WHERE p.id = ? AND p.trashed_at IS NULL`,
        [id]
      );
      return row ? mapRowToPatient(row) : null;
    },

    async findByMedicalRecord(medicalRecord: string, excludeId?: number): Promise<Patient | null> {
      const record = medicalRecord.trim();
      if (!record) return null;

      const row = await db.getFirstAsync<PatientRow>(
        `${PATIENT_SELECT}
         WHERE p.medical_record = ? COLLATE NOCASE AND p.trashed_at IS NULL AND p.id <> ?
         LIMIT 1`,
        [record, excludeId ?? -1]
      );
      return row ? mapRowToPatient(row) : null;
    },

    async suggestNextMedicalRecord(): Promise<string> {
      const row = await db.getFirstAsync<{ max_record: number | null }>(
        `SELECT MAX(CAST(medical_record AS INTEGER)) AS max_record
         FROM patients
         WHERE medical_record NOT GLOB '*[^0-9]*' AND LENGTH(medical_record) <= 15`
      );
      return String((row?.max_record ?? 0) + 1);
    },

    async create(input: CreatePatientInput): Promise<Patient> {
      const name = input.name.trim();
      const medicalRecord = input.medicalRecord.trim();
      if (!name) throw new Error('O nome do paciente não pode estar vazio.');
      if (!medicalRecord) throw new Error('O ID do paciente não pode estar vazio.');

      const age = normalizeAge(input.age);
      const lesions = normalizeLesions(input.lesions);
      let patientId = 0;

      try {
        // Paciente e lesões na mesma transação: ou grava tudo, ou nada.
        await db.withTransactionAsync(async () => {
          const result = await db.runAsync(
            `INSERT INTO patients (
              name,
              medical_record,
              age,
              phone,
              dob,
              sector,
              diagnosis,
              notes,
              avatar_uri,
              consent,
              is_favorite
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              name,
              medicalRecord,
              age,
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
          patientId = result.lastInsertRowId;

          for (const lesion of lesions) {
            await db.runAsync(
              'INSERT INTO albums (patient_id, name, description) VALUES (?, ?, ?)',
              [patientId, lesion.name, lesion.description]
            );
          }
        });
      } catch (error) {
        throw await toDuplicateErrorIfUnique(error, medicalRecord);
      }

      const created = await this.findById(patientId);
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
        if (!input.medicalRecord.trim()) {
          throw new Error('O ID do paciente não pode estar vazio.');
        }
        fields.push('medical_record = ?');
        values.push(input.medicalRecord.trim());
      }
      if (input.age !== undefined) {
        fields.push('age = ?');
        values.push(normalizeAge(input.age));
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

      try {
        await db.runAsync(
          `UPDATE patients SET ${fields.join(', ')} WHERE id = ?`,
          values
        );
      } catch (error) {
        throw await toDuplicateErrorIfUnique(error, input.medicalRecord?.trim() ?? '', id);
      }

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
