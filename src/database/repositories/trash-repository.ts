import type { SQLiteDatabase } from 'expo-sqlite';

import { DuplicateMedicalRecordError } from '../errors';
import type { TrashItem, TrashItemType } from '../types/trash';

export interface TrashRepository {
  list(): Promise<TrashItem[]>;
  fileUris(item: TrashItem): Promise<string[]>;
  restore(item: TrashItem): Promise<void>;
  restoreMany(items: TrashItem[]): Promise<void>;
  permanentlyDelete(item: TrashItem): Promise<void>;
  permanentlyDeleteMany(items: TrashItem[]): Promise<void>;
}

interface TrashRow {
  type: TrashItemType;
  id: number;
  title: string;
  patient_name: string;
  deleted_at: string;
  uri: string | null;
  file_size: number | null;
}

export function createTrashRepository(db: SQLiteDatabase): TrashRepository {
  async function list(): Promise<TrashItem[]> {
    const rows = await db.getAllAsync<TrashRow>(`
      SELECT 'patient' AS type, p.id, p.name AS title, p.name AS patient_name,
             p.trashed_at AS deleted_at, p.avatar_uri AS uri,
             (SELECT SUM(ph.file_size) FROM photos ph JOIN albums a ON a.id = ph.album_id WHERE a.patient_id = p.id) AS file_size
      FROM patients p
      WHERE p.trashed_at IS NOT NULL
      UNION ALL
      SELECT 'album' AS type, a.id, a.name AS title, p.name AS patient_name,
             a.trashed_at AS deleted_at, NULL AS uri,
             (SELECT SUM(ph.file_size) FROM photos ph WHERE ph.album_id = a.id) AS file_size
      FROM albums a JOIN patients p ON p.id = a.patient_id
      WHERE a.trashed_at IS NOT NULL AND p.trashed_at IS NULL
      UNION ALL
      SELECT 'photo' AS type, ph.id, COALESCE(ph.description, 'Foto clínica') AS title,
             p.name AS patient_name, ph.trashed_at AS deleted_at, ph.uri, ph.file_size
      FROM photos ph
      JOIN albums a ON a.id = ph.album_id
      JOIN patients p ON p.id = a.patient_id
      WHERE ph.trashed_at IS NOT NULL AND a.trashed_at IS NULL AND p.trashed_at IS NULL
      ORDER BY deleted_at DESC, id DESC
    `);
    return rows.map((row) => ({
      key: `${row.type}:${row.id}`,
      type: row.type,
      id: row.id,
      title: row.title,
      patientName: row.patient_name,
      deletedAt: row.deleted_at,
      uri: row.uri,
      fileSize: row.file_size,
    }));
  }

  async function permanentDeleteMany(items: TrashItem[]): Promise<void> {
    if (items.length === 0) return;
    await db.withTransactionAsync(async () => {
      for (const item of items) {
        if (item.type === 'patient') {
          await db.runAsync('DELETE FROM patients WHERE id = ? AND trashed_at IS NOT NULL', [item.id]);
        } else if (item.type === 'album') {
          await db.runAsync('DELETE FROM albums WHERE id = ? AND trashed_at IS NOT NULL', [item.id]);
        } else {
          await db.runAsync('DELETE FROM photos WHERE id = ? AND trashed_at IS NOT NULL', [item.id]);
        }
      }
    });
  }

  async function restoreMany(items: TrashItem[]): Promise<void> {
    if (items.length === 0) return;
    await db.withTransactionAsync(async () => {
      for (const item of items) {
        if (item.type === 'patient') {
          // O ID pode ter sido reaproveitado por outro paciente enquanto este estava
          // na lixeira. Nesse caso a restauração falha inteira (transação) e nada muda.
          const trashed = await db.getFirstAsync<{ medical_record: string }>(
            'SELECT medical_record FROM patients WHERE id = ?',
            [item.id]
          );
          if (trashed) {
            const conflict = await db.getFirstAsync<{ name: string }>(
              `SELECT name FROM patients
               WHERE medical_record = ? COLLATE NOCASE AND trashed_at IS NULL AND id <> ?
               LIMIT 1`,
              [trashed.medical_record, item.id]
            );
            if (conflict) {
              throw new DuplicateMedicalRecordError(trashed.medical_record, conflict.name);
            }
          }

          await db.runAsync(
            'UPDATE patients SET trashed_at = NULL, trashed_by_parent = 0 WHERE id = ?',
            [item.id]
          );
          await db.runAsync(
            'UPDATE albums SET trashed_at = NULL, trashed_by_parent = 0 WHERE patient_id = ? AND trashed_by_parent = 1',
            [item.id]
          );
          await db.runAsync(
            'UPDATE photos SET trashed_at = NULL, trashed_by_parent = 0 WHERE album_id IN (SELECT id FROM albums WHERE patient_id = ?) AND trashed_by_parent = 1',
            [item.id]
          );
        } else if (item.type === 'album') {
          await db.runAsync(
            'UPDATE albums SET trashed_at = NULL, trashed_by_parent = 0 WHERE id = ?',
            [item.id]
          );
          await db.runAsync(
            'UPDATE photos SET trashed_at = NULL, trashed_by_parent = 0 WHERE album_id = ? AND trashed_by_parent = 1',
            [item.id]
          );
        } else {
          await db.runAsync(
            'UPDATE photos SET trashed_at = NULL, trashed_by_parent = 0 WHERE id = ?',
            [item.id]
          );
        }
      }
    });
  }

  return {
    list,
    async fileUris(item) {
      if (item.type === 'photo') {
        const row = await db.getFirstAsync<{ uri: string }>(
          'SELECT uri FROM photos WHERE id = ?',
          [item.id]
        );
        return row ? [row.uri] : [];
      }
      const rows = item.type === 'album'
        ? await db.getAllAsync<{ uri: string }>('SELECT uri FROM photos WHERE album_id = ?', [item.id])
        : await db.getAllAsync<{ uri: string }>(
            `SELECT uri FROM photos WHERE album_id IN (SELECT id FROM albums WHERE patient_id = ?)
             UNION ALL SELECT avatar_uri AS uri FROM patients WHERE id = ? AND avatar_uri IS NOT NULL`,
            [item.id, item.id]
          );
      return rows.map((row) => row.uri);
    },
    restore: (item) => restoreMany([item]),
    restoreMany,
    permanentlyDelete: (item) => permanentDeleteMany([item]),
    permanentlyDeleteMany: permanentDeleteMany,
  };
}
