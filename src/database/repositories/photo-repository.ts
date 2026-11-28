import type { SQLiteDatabase } from 'expo-sqlite';

import type { Photo, PhotoRow } from '../types/photo';

export interface PhotoRepository {
  listByAlbum(albumId: number): Promise<Photo[]>;
  findById(id: number): Promise<Photo | null>;
  create(albumId: number, uri: string): Promise<Photo>;
  delete(id: number): Promise<void>;
}

function mapRowToPhoto(row: PhotoRow): Photo {
  return {
    id: row.id,
    albumId: row.album_id,
    uri: row.uri,
    createdAt: row.created_at,
  };
}

export function createPhotoRepository(db: SQLiteDatabase): PhotoRepository {
  return {
    async listByAlbum(albumId: number): Promise<Photo[]> {
      const rows = await db.getAllAsync<PhotoRow>(
        `SELECT id, album_id, uri, created_at
         FROM photos
         WHERE album_id = ?
         ORDER BY created_at DESC, id DESC`,
        [albumId]
      );
      return rows.map(mapRowToPhoto);
    },

    async findById(id: number): Promise<Photo | null> {
      const row = await db.getFirstAsync<PhotoRow>(
        'SELECT id, album_id, uri, created_at FROM photos WHERE id = ?',
        [id]
      );
      return row ? mapRowToPhoto(row) : null;
    },

    async create(albumId: number, uri: string): Promise<Photo> {
      const result = await db.runAsync(
        'INSERT INTO photos (album_id, uri) VALUES (?, ?)',
        [albumId, uri]
      );

      const created = await this.findById(result.lastInsertRowId);
      if (!created) {
        throw new Error('Falha ao recuperar foto após inserção.');
      }

      return created;
    },

    async delete(id: number): Promise<void> {
      await db.runAsync('DELETE FROM photos WHERE id = ?', [id]);
    },
  };
}
