import type { SQLiteDatabase } from 'expo-sqlite';

import type { Album, AlbumRow } from '../types/album';

export interface AlbumRepository {
  listByPatient(patientId: number): Promise<Album[]>;
  findById(id: number): Promise<Album | null>;
  create(patientId: number, name: string): Promise<Album>;
  delete(id: number): Promise<void>;
}

function mapRowToAlbum(row: AlbumRow): Album {
  return {
    id: row.id,
    patientId: row.patient_id,
    name: row.name,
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

    async create(patientId: number, name: string): Promise<Album> {
      const trimmedName = name.trim();
      if (!trimmedName) {
        throw new Error('O nome do álbum não pode estar vazio.');
      }

      const result = await db.runAsync(
        'INSERT INTO albums (patient_id, name) VALUES (?, ?)',
        [patientId, trimmedName]
      );

      const created = await this.findById(result.lastInsertRowId);
      if (!created) {
        throw new Error('Falha ao recuperar álbum após inserção.');
      }

      return created;
    },

    async delete(id: number): Promise<void> {
      await db.runAsync('DELETE FROM albums WHERE id = ?', [id]);
    },
  };
}
