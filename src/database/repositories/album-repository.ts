import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import { touchPatientActivity, touchPatientActivityByAlbum } from '../activity';
import type { Album, AlbumRow, LesionDetailsInput, UpdateAlbumInput } from '../types/album';

export interface AlbumRepository {
  listByPatient(patientId: number): Promise<Album[]>;
  findById(id: number): Promise<Album | null>;
  create(
    patientId: number,
    name: string,
    description?: string | null,
    lesionDetails?: LesionDetailsInput
  ): Promise<Album>;
  update(id: number, input: UpdateAlbumInput): Promise<Album | null>;
  delete(id: number): Promise<void>;
}

function normalizeOptionalText(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mapRowToAlbum(row: AlbumRow): Album {
  return {
    id: row.id,
    patientId: row.patient_id,
    name: row.name,
    description: row.description ?? null,
    anatomicalSite: row.anatomical_site ?? null,
    laterality: row.laterality ?? 'unspecified',
    status: row.status ?? 'monitoring',
    createdAt: row.created_at,
    photoCount: row.photo_count ?? 0,
  };
}

export function createAlbumRepository(db: SQLiteDatabase): AlbumRepository {
  return {
    async listByPatient(patientId: number): Promise<Album[]> {
      const rows = await db.getAllAsync<AlbumRow>(
        `SELECT
          a.id,
          a.patient_id,
          a.name,
          a.description,
          a.anatomical_site,
          a.laterality,
          a.status,
          a.created_at,
          COUNT(CASE WHEN p.trashed_at IS NULL THEN p.id END) AS photo_count
        FROM albums a
        LEFT JOIN photos p ON p.album_id = a.id
        WHERE a.patient_id = ? AND a.trashed_at IS NULL
          AND EXISTS (SELECT 1 FROM patients pt WHERE pt.id = a.patient_id AND pt.trashed_at IS NULL)
        GROUP BY a.id
        ORDER BY a.created_at DESC, a.id DESC`,
        [patientId]
      );
      return rows.map(mapRowToAlbum);
    },

    async findById(id: number): Promise<Album | null> {
      const row = await db.getFirstAsync<AlbumRow>(
        `SELECT
          a.id,
          a.patient_id,
          a.name,
          a.description,
          a.anatomical_site,
          a.laterality,
          a.status,
          a.created_at,
          COUNT(CASE WHEN p.trashed_at IS NULL THEN p.id END) AS photo_count
        FROM albums a
        LEFT JOIN photos p ON p.album_id = a.id
        WHERE a.id = ? AND a.trashed_at IS NULL
          AND EXISTS (SELECT 1 FROM patients pt WHERE pt.id = a.patient_id AND pt.trashed_at IS NULL)
        GROUP BY a.id`,
        [id]
      );
      return row ? mapRowToAlbum(row) : null;
    },

    async create(
      patientId: number,
      name: string,
      description?: string | null,
      lesionDetails: LesionDetailsInput = {}
    ): Promise<Album> {
      const trimmedName = name.trim();
      if (!trimmedName) {
        throw new Error('O nome do álbum não pode estar vazio.');
      }

      let albumId = 0;
      await db.withTransactionAsync(async () => {
        const result = await db.runAsync(
          `INSERT INTO albums (patient_id, name, description, anatomical_site, laterality, status)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            patientId,
            trimmedName,
            normalizeOptionalText(description),
            normalizeOptionalText(lesionDetails.anatomicalSite),
            lesionDetails.laterality ?? 'unspecified',
            lesionDetails.status ?? 'monitoring',
          ]
        );
        albumId = result.lastInsertRowId;
        await touchPatientActivity(db, patientId);
      });

      const created = await this.findById(albumId);
      if (!created) {
        throw new Error('Falha ao recuperar álbum após inserção.');
      }

      return created;
    },

    async update(id: number, input: UpdateAlbumInput): Promise<Album | null> {
      const fields: string[] = [];
      const values: SQLiteBindValue[] = [];

      if (input.name !== undefined) {
        const trimmedName = input.name.trim();
        if (!trimmedName) {
          throw new Error('O nome do álbum não pode estar vazio.');
        }
        fields.push('name = ?');
        values.push(trimmedName);
      }

      if (input.description !== undefined) {
        fields.push('description = ?');
        values.push(normalizeOptionalText(input.description));
      }
      if (input.anatomicalSite !== undefined) {
        fields.push('anatomical_site = ?');
        values.push(normalizeOptionalText(input.anatomicalSite));
      }
      if (input.laterality !== undefined) {
        fields.push('laterality = ?');
        values.push(input.laterality);
      }
      if (input.status !== undefined) {
        fields.push('status = ?');
        values.push(input.status);
      }

      if (fields.length === 0) {
        return this.findById(id);
      }

      values.push(id);

      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE albums SET ${fields.join(', ')} WHERE id = ?`,
          values
        );
        await touchPatientActivityByAlbum(db, id);
      });

      return this.findById(id);
    },

    async delete(id: number): Promise<void> {
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          "UPDATE photos SET trashed_at = datetime('now'), trashed_by_parent = 1 WHERE trashed_at IS NULL AND album_id = ?",
          [id]
        );
        await db.runAsync(
          "UPDATE albums SET trashed_at = datetime('now'), trashed_by_parent = 0 WHERE id = ? AND trashed_at IS NULL",
          [id]
        );
      });
    },
  };
}
