import type { SQLiteDatabase } from 'expo-sqlite';

import type {
  CreatePhotoMetadata,
  PatientHistoryPhoto,
  PatientHistoryPhotoRow,
  Photo,
  PhotoRow,
  UpdatePhotoDetailsInput,
} from '../types/photo';
import { touchPatientActivityByPhoto } from '../activity';

export interface PhotoRepository {
  listByAlbum(albumId: number): Promise<Photo[]>;
  /** Todas as fotos ativas do paciente (de todas as lesões), da mais antiga para a mais recente. */
  listByPatient(patientId: number): Promise<PatientHistoryPhoto[]>;
  findById(id: number): Promise<Photo | null>;
  create(albumId: number, uri: string, metadata?: CreatePhotoMetadata): Promise<Photo>;
  updateDescription(id: number, description: string): Promise<Photo | null>;
  updateDetails(id: number, input: UpdatePhotoDetailsInput): Promise<Photo | null>;
  delete(id: number): Promise<void>;
  deleteMany(ids: number[]): Promise<void>;
  discard(id: number): Promise<void>;
}

const PHOTO_SELECT_COLUMNS =
  'id, album_id, uri, description, wound_size, width, height, file_size, camera_info, created_at';

function mapRowToPhoto(row: PhotoRow): Photo {
  return {
    id: row.id,
    albumId: row.album_id,
    uri: row.uri,
    description: row.description ?? null,
    woundSize: row.wound_size ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
    fileSize: row.file_size ?? null,
    cameraInfo: row.camera_info ?? null,
    createdAt: row.created_at,
  };
}

export function createPhotoRepository(db: SQLiteDatabase): PhotoRepository {
  return {
    async listByAlbum(albumId: number): Promise<Photo[]> {
      const rows = await db.getAllAsync<PhotoRow>(
        `SELECT ${PHOTO_SELECT_COLUMNS}
         FROM photos
         WHERE album_id = ? AND trashed_at IS NULL
           AND EXISTS (SELECT 1 FROM albums a JOIN patients pt ON pt.id = a.patient_id
                       WHERE a.id = photos.album_id AND a.trashed_at IS NULL AND pt.trashed_at IS NULL)
         ORDER BY created_at DESC, id DESC`,
        [albumId]
      );
      return rows.map(mapRowToPhoto);
    },

    async listByPatient(patientId: number): Promise<PatientHistoryPhoto[]> {
      const rows = await db.getAllAsync<PatientHistoryPhotoRow>(
        `SELECT p.id, p.album_id, p.uri, p.description, p.wound_size, p.width, p.height,
                p.file_size, p.camera_info, p.created_at, a.name AS album_name
         FROM photos p
         JOIN albums a ON a.id = p.album_id
         JOIN patients pt ON pt.id = a.patient_id
         WHERE pt.id = ? AND pt.trashed_at IS NULL
           AND a.trashed_at IS NULL AND p.trashed_at IS NULL
         ORDER BY p.created_at ASC, p.id ASC`,
        [patientId]
      );
      return rows.map((row) => ({ ...mapRowToPhoto(row), albumName: row.album_name }));
    },

    async findById(id: number): Promise<Photo | null> {
      const row = await db.getFirstAsync<PhotoRow>(
        `SELECT ${PHOTO_SELECT_COLUMNS} FROM photos WHERE id = ? AND trashed_at IS NULL`,
        [id]
      );
      return row ? mapRowToPhoto(row) : null;
    },

    async create(albumId: number, uri: string, metadata?: CreatePhotoMetadata): Promise<Photo> {
      const trimmedDescription = metadata?.description?.trim() || null;
      const trimmedWoundSize = metadata?.woundSize?.trim() || null;
      let photoId = 0;
      await db.withTransactionAsync(async () => {
        const result = await db.runAsync(
          `INSERT INTO photos (album_id, uri, description, wound_size, width, height, file_size, camera_info)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            albumId,
            uri,
            trimmedDescription,
            trimmedWoundSize,
            metadata?.width ?? null,
            metadata?.height ?? null,
            metadata?.fileSize ?? null,
            metadata?.cameraInfo ?? null,
          ]
        );
        photoId = result.lastInsertRowId;
        await touchPatientActivityByPhoto(db, photoId);
      });

      const created = await this.findById(photoId);
      if (!created) {
        throw new Error('Falha ao recuperar foto após inserção.');
      }

      return created;
    },

    async updateDescription(id: number, description: string): Promise<Photo | null> {
      const normalized = description.trim() || null;
      await db.withTransactionAsync(async () => {
        await db.runAsync('UPDATE photos SET description = ? WHERE id = ?', [normalized, id]);
        await touchPatientActivityByPhoto(db, id);
      });
      return this.findById(id);
    },

    async updateDetails(id: number, input: UpdatePhotoDetailsInput): Promise<Photo | null> {
      const normalizedDescription = input.description?.trim() || null;
      const normalizedWoundSize = input.woundSize?.trim() || null;
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          'UPDATE photos SET description = ?, wound_size = ? WHERE id = ?',
          [normalizedDescription, normalizedWoundSize, id]
        );
        await touchPatientActivityByPhoto(db, id);
      });
      return this.findById(id);
    },

    async delete(id: number): Promise<void> {
      await db.runAsync(
        "UPDATE photos SET trashed_at = datetime('now'), trashed_by_parent = 0 WHERE id = ? AND trashed_at IS NULL",
        [id]
      );
    },

    async deleteMany(ids: number[]): Promise<void> {
      const uniqueIds = Array.from(new Set(ids.filter((id) => Number.isInteger(id))));
      if (uniqueIds.length === 0) return;
      const placeholders = uniqueIds.map(() => '?').join(', ');
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE photos SET trashed_at = datetime('now'), trashed_by_parent = 0
           WHERE trashed_at IS NULL AND id IN (${placeholders})`,
          uniqueIds
        );
      });
    },

    async discard(id: number): Promise<void> {
      await db.runAsync('DELETE FROM photos WHERE id = ?', [id]);
    },
  };
}
