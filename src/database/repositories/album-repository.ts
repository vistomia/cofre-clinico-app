import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import type { Album, AlbumRow, UpdateAlbumInput } from '../types/album';
import { touchPatientActivity, touchPatientActivityByAlbum } from '../activity';

export interface AlbumRepository {
  listByPatient(patientId: number): Promise<Album[]>;
  findById(id: number): Promise<Album | null>;
  create(patientId: number, name: string, description?: string | null): Promise<Album>;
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
          a.created_at,
          COUNT(p.id) AS photo_count
        FROM albums a
        LEFT JOIN photos p ON p.album_id = a.id
        WHERE a.patient_id = ?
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
          a.created_at,
          COUNT(p.id) AS photo_count
        FROM albums a
        LEFT JOIN photos p ON p.album_id = a.id
        WHERE a.id = ?
        GROUP BY a.id`,
        [id]
      );
      return row ? mapRowToAlbum(row) : null;
    },

    async create(
      patientId: number,
      name: string,
      description?: string | null
    ): Promise<Album> {
      const trimmedName = name.trim();
      if (!trimmedName) {
        throw new Error('O nome do álbum não pode estar vazio.');
      }

      let albumId = 0;
      await db.withTransactionAsync(async () => {
        const result = await db.runAsync(
          'INSERT INTO albums (patient_id, name, description) VALUES (?, ?, ?)',
          [patientId, trimmedName, normalizeOptionalText(description)]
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
        await touchPatientActivityByAlbum(db, id);
        await db.runAsync('DELETE FROM albums WHERE id = ?', [id]);
      });
    },
  };
}
