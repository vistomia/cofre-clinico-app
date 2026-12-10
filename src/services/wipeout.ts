import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';

import { createTrashRepository } from '@/database';
import { clearExportCache } from './share-photo';
import { loadStorageMetrics } from './storage-metrics';
import { resetTutorialStatus } from './tutorial';

const PRIVATE_MEDIA_SUBDIRS = ['albuns/', 'avatares/', 'pacientes/', 'rascunhos/'] as const;

const CACHE_SUBDIRS = ['Camera/', 'ImagePicker/'] as const;

const SECURE_STORE_KEYS = ['user_name', 'user_register', 'user_pin', 'use_biometrics'] as const;

export interface WipeoutSummary {
  patientsCount: number;
  albumsCount: number;
  photosCount: number;
  annotationsCount: number;
  trashItemsCount: number;
  totalUsedBytes: number;
}

interface CountRow {
  count: number;
}

interface UriRow {
  uri: string;
}

export async function loadWipeoutSummary(db: SQLiteDatabase): Promise<WipeoutSummary> {
  const trashRepository = createTrashRepository(db);

  const [
    patientsRow,
    albumsRow,
    photosRow,
    annotationsRow,
    trashItems,
    storageMetrics,
  ] = await Promise.all([
    db.getFirstAsync<CountRow>(
      'SELECT COUNT(*) AS count FROM patients WHERE trashed_at IS NULL'
    ),
    db.getFirstAsync<CountRow>(
      `SELECT COUNT(*) AS count
       FROM albums a
       INNER JOIN patients p ON p.id = a.patient_id
       WHERE a.trashed_at IS NULL AND p.trashed_at IS NULL`
    ),
    db.getFirstAsync<CountRow>(
      `SELECT COUNT(*) AS count
       FROM photos ph
       INNER JOIN albums a ON a.id = ph.album_id
       INNER JOIN patients p ON p.id = a.patient_id
       WHERE ph.trashed_at IS NULL AND a.trashed_at IS NULL AND p.trashed_at IS NULL`
    ),
    db.getFirstAsync<CountRow>(
      `SELECT COUNT(*) AS count
       FROM photo_annotations pa
       INNER JOIN photos ph ON ph.id = pa.photo_id
       INNER JOIN albums a ON a.id = ph.album_id
       INNER JOIN patients p ON p.id = a.patient_id
       WHERE ph.trashed_at IS NULL AND a.trashed_at IS NULL AND p.trashed_at IS NULL`
    ),
    trashRepository.list(),
    loadStorageMetrics(db),
  ]);

  return {
    patientsCount: patientsRow?.count ?? 0,
    albumsCount: albumsRow?.count ?? 0,
    photosCount: photosRow?.count ?? 0,
    annotationsCount: annotationsRow?.count ?? 0,
    trashItemsCount: trashItems.length,
    totalUsedBytes: storageMetrics.appUsedBytes,
  };
}

async function deletePathIfExists(path: string): Promise<void> {
  try {
    const info = await FileSystem.getInfoAsync(path);
    if (info.exists) {
      await FileSystem.deleteAsync(path, { idempotent: true });
    }
  } catch (error) {
    console.warn(`Não foi possível remover caminho durante wipeout (${path}):`, error);
  }
}

export async function executeAppWipeout(db: SQLiteDatabase): Promise<void> {
  // 1. Coleta todos os caminhos de arquivos referenciados no banco antes de limpar as tabelas
  const [photoUriRows, avatarUriRows] = await Promise.all([
    db.getAllAsync<UriRow>('SELECT uri FROM photos'),
    db.getAllAsync<UriRow>(
      'SELECT avatar_uri AS uri FROM patients WHERE avatar_uri IS NOT NULL'
    ),
  ]);

  const storedUris = new Set<string>();
  for (const row of photoUriRows) {
    if (row.uri) storedUris.add(row.uri);
  }
  for (const row of avatarUriRows) {
    if (row.uri) storedUris.add(row.uri);
  }

  // 2. Apaga todos os registros do banco relacional em uma transação atômica
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM photo_annotations;
      DELETE FROM photos;
      DELETE FROM albums;
      DELETE FROM patients;
      DELETE FROM app_settings;
    `);

    const sequenceTable = await db.getFirstAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'"
    );
    if (sequenceTable) {
      await db.execAsync('DELETE FROM sqlite_sequence;');
    }
  });

  // 3. Compacta e sobrescreve páginas livres e WAL do SQLite (fora de transação)
  try {
    await db.execAsync('PRAGMA wal_checkpoint(TRUNCATE);');
    await db.execAsync('VACUUM;');
  } catch (error) {
    console.warn('Falha ao compactar banco SQLite após wipeout:', error);
  }

  // 4. Notifica estado em memória do tutorial para voltar ao estado inicial
  await resetTutorialStatus(db);

  // 5. Remove diretórios privados de mídia no sandbox do aplicativo
  if (FileSystem.documentDirectory) {
    await Promise.allSettled(
      PRIVATE_MEDIA_SUBDIRS.map((subdir) =>
        deletePathIfExists(`${FileSystem.documentDirectory}${subdir}`)
      )
    );
  }

  // Remove eventuais arquivos individuais salvos fora dos subdiretórios padrão
  if (storedUris.size > 0) {
    await Promise.allSettled(Array.from(storedUris, (uri) => deletePathIfExists(uri)));
  }

  // 6. Limpa cache temporário de exportações (fotos e PDFs) e capturas
  await clearExportCache();
  if (FileSystem.cacheDirectory) {
    await Promise.allSettled(
      CACHE_SUBDIRS.map((subdir) =>
        deletePathIfExists(`${FileSystem.cacheDirectory}${subdir}`)
      )
    );
  }

  // 7. Remove credenciais e preferências armazenadas no SecureStore / Keystore
  await Promise.allSettled(
    SECURE_STORE_KEYS.map((key) => SecureStore.deleteItemAsync(key))
  );
}
