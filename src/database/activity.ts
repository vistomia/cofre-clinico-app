import type { SQLiteDatabase } from 'expo-sqlite';

export async function touchPatientActivity(db: SQLiteDatabase, patientId: number): Promise<void> {
  await db.runAsync("UPDATE patients SET updated_at = datetime('now') WHERE id = ?", [patientId]);
}

export async function touchPatientActivityByAlbum(
  db: SQLiteDatabase,
  albumId: number
): Promise<void> {
  await db.runAsync(
    `UPDATE patients
     SET updated_at = datetime('now')
     WHERE id = (SELECT patient_id FROM albums WHERE id = ?)`,
    [albumId]
  );
}

export async function touchPatientActivityByPhoto(
  db: SQLiteDatabase,
  photoId: number
): Promise<void> {
  await db.runAsync(
    `UPDATE patients
     SET updated_at = datetime('now')
     WHERE id = (
       SELECT a.patient_id
       FROM photos ph
       INNER JOIN albums a ON a.id = ph.album_id
       WHERE ph.id = ?
     )`,
    [photoId]
  );
}
