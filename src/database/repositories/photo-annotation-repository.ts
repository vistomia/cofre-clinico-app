import type { SQLiteDatabase } from 'expo-sqlite';

import type {
  CreatePhotoAnnotationInput,
  PhotoAnnotation,
  PhotoAnnotationRow,
  UpdatePhotoAnnotationInput,
} from '../types/photo-annotation';
import { touchPatientActivityByPhoto } from '../activity';

export interface PhotoAnnotationRepository {
  listByPhoto(photoId: number): Promise<PhotoAnnotation[]>;
  listByPhotoIds(photoIds: number[]): Promise<Record<number, PhotoAnnotation[]>>;
  findById(id: number): Promise<PhotoAnnotation | null>;
  create(input: CreatePhotoAnnotationInput): Promise<PhotoAnnotation>;
  update(id: number, input: UpdatePhotoAnnotationInput): Promise<PhotoAnnotation | null>;
  delete(id: number): Promise<void>;
}

const SELECT_COLUMNS =
  'id, photo_id, name, measurement, x, y, linked_album_id, created_at, updated_at';

function clampNormalized(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(Math.max(value, 0), 1);
}

function mapRowToAnnotation(row: PhotoAnnotationRow): PhotoAnnotation {
  return {
    id: row.id,
    photoId: row.photo_id,
    name: row.name,
    measurement: row.measurement,
    x: row.x,
    y: row.y,
    linkedAlbumId: row.linked_album_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createPhotoAnnotationRepository(db: SQLiteDatabase): PhotoAnnotationRepository {
  return {
    async listByPhoto(photoId: number): Promise<PhotoAnnotation[]> {
      const rows = await db.getAllAsync<PhotoAnnotationRow>(
        `SELECT ${SELECT_COLUMNS}
         FROM photo_annotations
         WHERE photo_id = ?
         ORDER BY created_at ASC, id ASC`,
        [photoId]
      );
      return rows.map(mapRowToAnnotation);
    },

    async listByPhotoIds(photoIds: number[]): Promise<Record<number, PhotoAnnotation[]>> {
      const uniqueIds = Array.from(new Set(photoIds.filter((id) => Number.isFinite(id))));
      if (uniqueIds.length === 0) return {};

      const placeholders = uniqueIds.map(() => '?').join(', ');
      const rows = await db.getAllAsync<PhotoAnnotationRow>(
        `SELECT ${SELECT_COLUMNS}
         FROM photo_annotations
         WHERE photo_id IN (${placeholders})
         ORDER BY created_at ASC, id ASC`,
        uniqueIds
      );

      const grouped: Record<number, PhotoAnnotation[]> = {};
      for (const row of rows) {
        const mapped = mapRowToAnnotation(row);
        if (!grouped[mapped.photoId]) {
          grouped[mapped.photoId] = [];
        }
        grouped[mapped.photoId].push(mapped);
      }
      return grouped;
    },

    async findById(id: number): Promise<PhotoAnnotation | null> {
      const row = await db.getFirstAsync<PhotoAnnotationRow>(
        `SELECT ${SELECT_COLUMNS} FROM photo_annotations WHERE id = ?`,
        [id]
      );
      return row ? mapRowToAnnotation(row) : null;
    },

    async create(input: CreatePhotoAnnotationInput): Promise<PhotoAnnotation> {
      const normalizedName = input.name.trim();
      const normalizedMeasurement = input.measurement.trim();

      if (!normalizedName) {
        throw new Error('O nome da marcação é obrigatório.');
      }

      let annotationId = 0;
      await db.withTransactionAsync(async () => {
        const result = await db.runAsync(
          `INSERT INTO photo_annotations (photo_id, name, measurement, x, y, linked_album_id)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            input.photoId,
            normalizedName,
            normalizedMeasurement,
            clampNormalized(input.x),
            clampNormalized(input.y),
            input.linkedAlbumId ?? null,
          ]
        );
        annotationId = result.lastInsertRowId;
        await touchPatientActivityByPhoto(db, input.photoId);
      });

      const created = await this.findById(annotationId);
      if (!created) {
        throw new Error('Falha ao recuperar marcação após inserção.');
      }
      return created;
    },

    async update(id: number, input: UpdatePhotoAnnotationInput): Promise<PhotoAnnotation | null> {
      const current = await this.findById(id);
      if (!current) return null;

      const normalizedName = input.name.trim();
      const normalizedMeasurement = input.measurement.trim();

      if (!normalizedName) {
        throw new Error('O nome da marcação é obrigatório.');
      }

      const linkedAlbumId =
        input.linkedAlbumId !== undefined ? input.linkedAlbumId : undefined;

      await db.withTransactionAsync(async () => {
        if (input.x !== undefined && input.y !== undefined) {
          if (linkedAlbumId !== undefined) {
            await db.runAsync(
              `UPDATE photo_annotations
               SET name = ?, measurement = ?, x = ?, y = ?, linked_album_id = ?, updated_at = datetime('now')
               WHERE id = ?`,
              [
                normalizedName,
                normalizedMeasurement,
                clampNormalized(input.x),
                clampNormalized(input.y),
                linkedAlbumId,
                id,
              ]
            );
          } else {
            await db.runAsync(
              `UPDATE photo_annotations
               SET name = ?, measurement = ?, x = ?, y = ?, updated_at = datetime('now')
               WHERE id = ?`,
              [
                normalizedName,
                normalizedMeasurement,
                clampNormalized(input.x),
                clampNormalized(input.y),
                id,
              ]
            );
          }
        } else if (linkedAlbumId !== undefined) {
          await db.runAsync(
            `UPDATE photo_annotations
             SET name = ?, measurement = ?, linked_album_id = ?, updated_at = datetime('now')
             WHERE id = ?`,
            [normalizedName, normalizedMeasurement, linkedAlbumId, id]
          );
        } else {
          await db.runAsync(
            `UPDATE photo_annotations
             SET name = ?, measurement = ?, updated_at = datetime('now')
             WHERE id = ?`,
            [normalizedName, normalizedMeasurement, id]
          );
        }
        await touchPatientActivityByPhoto(db, current.photoId);
      });

      return this.findById(id);
    },

    async delete(id: number): Promise<void> {
      const annotation = await this.findById(id);
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM photo_annotations WHERE id = ?', [id]);
        if (annotation) await touchPatientActivityByPhoto(db, annotation.photoId);
      });
    },
  };
}
