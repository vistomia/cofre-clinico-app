import { Paths } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import type { SQLiteDatabase } from 'expo-sqlite';

import { DATABASE_NAME, createTrashRepository, type TrashItemType } from '@/database';
import { obterTamanhoFoto } from './storage';

export interface PatientStorageUsage {
  id: number;
  name: string;
  avatarUri: string | null;
  albumCount: number;
  photoCount: number;
  totalBytes: number;
}

export interface TrashStoragePreview {
  key: string;
  type: TrashItemType;
  uri: string | null;
  sizeBytes: number;
}

export interface StorageMetrics {
  deviceTotalBytes: number;
  deviceFreeBytes: number;
  otherAppsBytes: number;
  appUsedBytes: number;
  activeMediaBytes: number;
  trashTotalBytes: number;
  trashItemsCount: number;
  trashPreviews: TrashStoragePreview[];
  patients: PatientStorageUsage[];
}

interface PatientSummaryRow {
  id: number;
  name: string;
  avatar_uri: string | null;
  trashed_at: string | null;
  album_count: number;
}

interface PhotoUsageRow {
  id: number;
  album_id: number;
  patient_id: number;
  uri: string;
  file_size: number | null;
  photo_trashed_at: string | null;
  album_trashed_at: string | null;
  patient_trashed_at: string | null;
}

function formatPtBrNumber(value: number, maxFractionDigits: number): string {
  const fixed =
    maxFractionDigits === 0 ? String(Math.round(value)) : value.toFixed(maxFractionDigits);
  return fixed.replace('.', ',');
}

export function formatBytesParts(bytes: number): { value: string; unit: string } {
  const safeBytes = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const KB = 1024;
  const MB = KB * 1024;
  const GB = MB * 1024;

  if (safeBytes >= GB) {
    const gb = safeBytes / GB;
    return {
      value: formatPtBrNumber(gb, gb >= 100 ? 0 : 1),
      unit: 'GB',
    };
  }

  if (safeBytes >= MB) {
    const mb = safeBytes / MB;
    return {
      value: formatPtBrNumber(mb, mb >= 100 ? 0 : 1),
      unit: 'MB',
    };
  }

  if (safeBytes >= KB) {
    const kb = safeBytes / KB;
    return {
      value: formatPtBrNumber(kb, kb >= 100 ? 0 : 1),
      unit: 'KB',
    };
  }

  return {
    value: String(Math.round(safeBytes)),
    unit: 'B',
  };
}

export function formatBytes(bytes: number): string {
  const { value, unit } = formatBytesParts(bytes);
  return `${value} ${unit}`;
}

function readDeviceDiskSpace(): { totalBytes: number; freeBytes: number } {
  try {
    const totalBytes = Number(Paths.totalDiskSpace);
    const freeBytes = Number(Paths.availableDiskSpace);
    if (
      Number.isFinite(totalBytes) &&
      totalBytes > 0 &&
      Number.isFinite(freeBytes) &&
      freeBytes >= 0
    ) {
      return {
        totalBytes,
        freeBytes: Math.min(freeBytes, totalBytes),
      };
    }
  } catch (error) {
    console.warn('Não foi possível ler capacidade de armazenamento do dispositivo:', error);
  }
  return { totalBytes: 0, freeBytes: 0 };
}

async function resolveDatabaseBytes(): Promise<number> {
  if (!FileSystem.documentDirectory) return 0;
  const basePath = `${FileSystem.documentDirectory}SQLite/${DATABASE_NAME}`;
  const sizes = await Promise.all([
    obterTamanhoFoto(basePath),
    obterTamanhoFoto(`${basePath}-wal`),
    obterTamanhoFoto(`${basePath}-shm`),
  ]);
  return sizes.reduce<number>((sum, size) => sum + (size ?? 0), 0);
}

export async function loadStorageMetrics(db: SQLiteDatabase): Promise<StorageMetrics> {
  const trashRepository = createTrashRepository(db);

  const [patientRows, photoRows, trashItems, databaseBytes] = await Promise.all([
    db.getAllAsync<PatientSummaryRow>(`
      SELECT
        p.id,
        p.name,
        p.avatar_uri,
        p.trashed_at,
        (SELECT COUNT(*) FROM albums a WHERE a.patient_id = p.id AND a.trashed_at IS NULL) AS album_count
      FROM patients p
    `),
    db.getAllAsync<PhotoUsageRow>(`
      SELECT
        ph.id,
        ph.album_id,
        a.patient_id,
        ph.uri,
        ph.file_size,
        ph.trashed_at AS photo_trashed_at,
        a.trashed_at AS album_trashed_at,
        p.trashed_at AS patient_trashed_at
      FROM photos ph
      INNER JOIN albums a ON a.id = ph.album_id
      INNER JOIN patients p ON p.id = a.patient_id
    `),
    trashRepository.list(),
    resolveDatabaseBytes(),
  ]);

  // Resolve tamanho real de fotos sem file_size salvo no banco
  const resolvedPhotoSizeById = new Map<number, number>();
  const missingSizePhotos = photoRows.filter(
    (row) => row.file_size === null || row.file_size < 0
  );

  if (missingSizePhotos.length > 0) {
    const measured = await Promise.all(
      missingSizePhotos.map(async (row) => ({
        id: row.id,
        size: (await obterTamanhoFoto(row.uri)) ?? 0,
      }))
    );
    for (const item of measured) {
      resolvedPhotoSizeById.set(item.id, item.size);
    }
  }

  // Resolve tamanho dos avatares dos pacientes
  const avatarSizeByPatientId = new Map<number, number>();
  const patientsWithAvatar = patientRows.filter((row) => Boolean(row.avatar_uri));
  if (patientsWithAvatar.length > 0) {
    const measuredAvatars = await Promise.all(
      patientsWithAvatar.map(async (row) => ({
        id: row.id,
        size: row.avatar_uri ? ((await obterTamanhoFoto(row.avatar_uri)) ?? 0) : 0,
      }))
    );
    for (const item of measuredAvatars) {
      avatarSizeByPatientId.set(item.id, item.size);
    }
  }

  const activePatientsMap = new Map<number, PatientStorageUsage>();
  let activeMediaBytes = 0;
  let trashTotalBytes = 0;

  for (const row of patientRows) {
    const avatarBytes = avatarSizeByPatientId.get(row.id) ?? 0;
    if (row.trashed_at === null) {
      activeMediaBytes += avatarBytes;
      activePatientsMap.set(row.id, {
        id: row.id,
        name: row.name,
        avatarUri: row.avatar_uri,
        albumCount: row.album_count ?? 0,
        photoCount: 0,
        totalBytes: avatarBytes,
      });
    } else {
      trashTotalBytes += avatarBytes;
    }
  }

  // Índices auxiliares para calcular tamanho real e miniatura de itens na lixeira
  const bytesByTrashedPatient = new Map<number, number>();
  const previewByTrashedPatient = new Map<number, string>();
  const bytesByTrashedAlbum = new Map<number, number>();
  const previewByTrashedAlbum = new Map<number, string>();
  const bytesByPhotoId = new Map<number, number>();

  for (const row of photoRows) {
    const sizeBytes =
      row.file_size !== null && row.file_size >= 0
        ? row.file_size
        : (resolvedPhotoSizeById.get(row.id) ?? 0);

    bytesByPhotoId.set(row.id, sizeBytes);

    const isTrashed =
      row.photo_trashed_at !== null ||
      row.album_trashed_at !== null ||
      row.patient_trashed_at !== null;

    if (!isTrashed) {
      activeMediaBytes += sizeBytes;
      const patient = activePatientsMap.get(row.patient_id);
      if (patient) {
        patient.photoCount += 1;
        patient.totalBytes += sizeBytes;
      }
    } else {
      trashTotalBytes += sizeBytes;

      if (row.patient_trashed_at !== null) {
        bytesByTrashedPatient.set(
          row.patient_id,
          (bytesByTrashedPatient.get(row.patient_id) ?? 0) + sizeBytes
        );
        if (!previewByTrashedPatient.has(row.patient_id)) {
          previewByTrashedPatient.set(row.patient_id, row.uri);
        }
      } else if (row.album_trashed_at !== null) {
        bytesByTrashedAlbum.set(
          row.album_id,
          (bytesByTrashedAlbum.get(row.album_id) ?? 0) + sizeBytes
        );
        if (!previewByTrashedAlbum.has(row.album_id)) {
          previewByTrashedAlbum.set(row.album_id, row.uri);
        }
      }
    }
  }

  const trashPreviews: TrashStoragePreview[] = trashItems.map((item) => {
    if (item.type === 'photo') {
      return {
        key: item.key,
        type: item.type,
        uri: item.uri,
        sizeBytes: bytesByPhotoId.get(item.id) ?? item.fileSize ?? 0,
      };
    }

    if (item.type === 'album') {
      return {
        key: item.key,
        type: item.type,
        uri: previewByTrashedAlbum.get(item.id) ?? null,
        sizeBytes: bytesByTrashedAlbum.get(item.id) ?? item.fileSize ?? 0,
      };
    }

    const avatarBytes = avatarSizeByPatientId.get(item.id) ?? 0;
    return {
      key: item.key,
      type: item.type,
      uri: item.uri ?? previewByTrashedPatient.get(item.id) ?? null,
      sizeBytes: (bytesByTrashedPatient.get(item.id) ?? item.fileSize ?? 0) + avatarBytes,
    };
  });

  const patients = Array.from(activePatientsMap.values()).sort((a, b) => {
    if (b.totalBytes !== a.totalBytes) {
      return b.totalBytes - a.totalBytes;
    }
    return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
  });

  const appUsedBytes = activeMediaBytes + trashTotalBytes + databaseBytes;
  const { totalBytes: deviceTotalBytes, freeBytes: deviceFreeBytes } = readDeviceDiskSpace();
  const deviceUsedBytes =
    deviceTotalBytes > 0 ? Math.max(0, deviceTotalBytes - deviceFreeBytes) : appUsedBytes;
  const otherAppsBytes = Math.max(0, deviceUsedBytes - appUsedBytes);

  return {
    deviceTotalBytes,
    deviceFreeBytes,
    otherAppsBytes,
    appUsedBytes,
    activeMediaBytes,
    trashTotalBytes,
    trashItemsCount: trashItems.length,
    trashPreviews,
    patients,
  };
}
