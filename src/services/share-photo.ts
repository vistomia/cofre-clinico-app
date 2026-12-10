import { AppState, Platform, type NativeEventSubscription } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import type { Photo, PhotoAnnotation } from '@/database';
import {
  base64ToBytes,
  bytesToBase64,
  generateEncryptedClinicalPdf,
  type ClinicalPdfPhotoInput,
} from './pdf-generator';
import { stripImageMetadata } from './image-sanitizer';

export const PDF_PASSWORD_MIN_LENGTH = 8;

export interface PdfPasswordPolicyResult {
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  isValid: boolean;
}

export function evaluatePdfPassword(password: string): PdfPasswordPolicyResult {
  const trimmed = password.trim();
  const hasMinLength = trimmed.length >= PDF_PASSWORD_MIN_LENGTH;
  const hasLetter = /[A-Za-z]/.test(trimmed);
  const hasNumber = /[0-9]/.test(trimmed);

  return {
    hasMinLength,
    hasLetter,
    hasNumber,
    isValid: hasMinLength && hasLetter && hasNumber,
  };
}

export interface SharePhotoContext {
  albumName?: string | null;
  patientName?: string | null;
  annotationsByPhoto?: Record<number, PhotoAnnotation[]>;
}

const EXPORT_CACHE_SUBDIR = 'exports/';
const ANDROID_POST_SHARE_CLEANUP_DELAY_MS = 12_000;
const ANDROID_LOCK_DURING_SHARE_DELAY_MS = 5_000;

let activeShareOperations = 0;
let pendingCleanupTimer: ReturnType<typeof setTimeout> | null = null;
let pendingAppStateSubscription: NativeEventSubscription | null = null;

function cancelScheduledExportCacheCleanup(): void {
  if (pendingCleanupTimer) {
    clearTimeout(pendingCleanupTimer);
    pendingCleanupTimer = null;
  }
  if (pendingAppStateSubscription) {
    pendingAppStateSubscription.remove();
    pendingAppStateSubscription = null;
  }
}

export async function clearExportCache(): Promise<void> {
  cancelScheduledExportCacheCleanup();
  if (!FileSystem.cacheDirectory) return;
  const exportDir = `${FileSystem.cacheDirectory}${EXPORT_CACHE_SUBDIR}`;
  try {
    const info = await FileSystem.getInfoAsync(exportDir);
    if (info.exists) {
      await FileSystem.deleteAsync(exportDir, { idempotent: true });
    }
  } catch {
    // Falha ao limpar cache anterior não deve impedir o fluxo do aplicativo.
  }
}

function scheduleExportCacheCleanup(delayMs = ANDROID_POST_SHARE_CLEANUP_DELAY_MS): void {
  if (Platform.OS === 'ios') {
    void clearExportCache();
    return;
  }

  cancelScheduledExportCacheCleanup();

  pendingCleanupTimer = setTimeout(() => {
    if (activeShareOperations === 0) {
      void clearExportCache();
    }
  }, delayMs);

  pendingAppStateSubscription = AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active' && activeShareOperations === 0) {
      void clearExportCache();
    }
  });
}

/**
 * Limpa o cache de exportações quando o aplicativo é bloqueado.
 * Se um compartilhamento estiver em andamento no Android, aguarda uma curta janela
 * para que o aplicativo externo conclua a leitura da URI do FileProvider.
 */
export function clearExportCacheOnAppLock(): void {
  if (activeShareOperations > 0 && Platform.OS === 'android') {
    scheduleExportCacheCleanup(ANDROID_LOCK_DURING_SHARE_DELAY_MS);
    return;
  }

  void clearExportCache();
}

function sanitizeFileSegment(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
    .slice(0, 32);
}

function formatDateSegment(createdAt: string): string {
  const normalized = createdAt.includes('T') ? createdAt : `${createdAt.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return String(Date.now());
  }

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  return `${year}${month}${day}_${hours}${minutes}`;
}

function resolveImageFormat(uri: string): { extension: string; mimeType: string; uti: string } {
  const cleanUri = uri.split('?')[0]?.toLowerCase() ?? '';
  if (cleanUri.endsWith('.png')) {
    return { extension: 'png', mimeType: 'image/png', uti: 'public.png' };
  }
  if (cleanUri.endsWith('.webp')) {
    return { extension: 'webp', mimeType: 'image/webp', uti: 'org.webmproject.webp' };
  }
  if (cleanUri.endsWith('.heic') || cleanUri.endsWith('.heif')) {
    return { extension: 'heic', mimeType: 'image/heic', uti: 'public.heic' };
  }
  return { extension: 'jpg', mimeType: 'image/jpeg', uti: 'public.jpeg' };
}

async function prepareExportFile(
  photo: Photo,
  context?: SharePhotoContext
): Promise<{ uri: string; mimeType: string; uti: string }> {
  const sourceInfo = await FileSystem.getInfoAsync(photo.uri);
  if (!sourceInfo.exists) {
    throw new Error('O arquivo desta imagem não foi encontrado no armazenamento seguro.');
  }

  const format = resolveImageFormat(photo.uri);
  if (!FileSystem.cacheDirectory) {
    return { uri: photo.uri, mimeType: format.mimeType, uti: format.uti };
  }

  const exportDir = `${FileSystem.cacheDirectory}${EXPORT_CACHE_SUBDIR}`;
  await FileSystem.makeDirectoryAsync(exportDir, { intermediates: true });

  const parts = ['cofre_clinico'];
  const albumSlug = context?.albumName ? sanitizeFileSegment(context.albumName) : '';
  if (albumSlug) {
    parts.push(albumSlug);
  }
  parts.push(formatDateSegment(photo.createdAt));
  parts.push(String(photo.id));

  const targetUri = `${exportDir}${parts.join('_')}.${format.extension}`;
  if (format.extension === 'jpg' || format.extension === 'png') {
    const rawBase64 = await FileSystem.readAsStringAsync(photo.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const sanitizedBytes = stripImageMetadata(base64ToBytes(rawBase64));
    await FileSystem.writeAsStringAsync(targetUri, bytesToBase64(sanitizedBytes), {
      encoding: FileSystem.EncodingType.Base64,
    });
  } else {
    await FileSystem.copyAsync({ from: photo.uri, to: targetUri });
  }

  return { uri: targetUri, mimeType: format.mimeType, uti: format.uti };
}

export async function shareClinicalPhoto(
  photo: Photo,
  context?: SharePhotoContext
): Promise<void> {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('O compartilhamento de imagens não está disponível neste dispositivo.');
  }

  activeShareOperations += 1;
  try {
    await clearExportCache();
    const prepared = await prepareExportFile(photo, context);

    const dialogTitle = context?.albumName
      ? `Compartilhar imagem • ${context.albumName}`
      : 'Compartilhar imagem clínica';

    await Sharing.shareAsync(prepared.uri, {
      mimeType: prepared.mimeType,
      UTI: prepared.uti,
      dialogTitle,
    });
  } finally {
    activeShareOperations = Math.max(0, activeShareOperations - 1);
    if (activeShareOperations === 0) {
      scheduleExportCacheCleanup();
    }
  }
}

export async function shareClinicalPhotos(
  photos: Photo[],
  context?: SharePhotoContext
): Promise<void> {
  if (photos.length === 0) return;

  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('O compartilhamento de imagens não está disponível neste dispositivo.');
  }

  activeShareOperations += 1;
  try {
    await clearExportCache();

    for (let index = 0; index < photos.length; index += 1) {
      const photo = photos[index];
      const prepared = await prepareExportFile(photo, context);
      const progressLabel =
        photos.length > 1 ? ` (${index + 1}/${photos.length})` : '';
      const dialogTitle = context?.albumName
        ? `Compartilhar imagem${progressLabel} • ${context.albumName}`
        : `Compartilhar imagem clínica${progressLabel}`;

      await Sharing.shareAsync(prepared.uri, {
        mimeType: prepared.mimeType,
        UTI: prepared.uti,
        dialogTitle,
      });
    }
  } finally {
    activeShareOperations = Math.max(0, activeShareOperations - 1);
    if (activeShareOperations === 0) {
      scheduleExportCacheCleanup();
    }
  }
}

function formatPtBrTimestamp(dateInput: Date | string): string {
  const date =
    typeof dateInput === 'string'
      ? new Date(dateInput.includes('T') ? dateInput : `${dateInput.replace(' ', 'T')}Z`)
      : dateInput;

  if (Number.isNaN(date.getTime())) {
    return typeof dateInput === 'string' ? dateInput : '';
  }

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} às ${hours}:${minutes}`;
}

export async function shareClinicalPhotosAsProtectedPdf(
  photos: Photo[],
  password: string,
  context?: SharePhotoContext
): Promise<void> {
  if (photos.length === 0) {
    throw new Error('Selecione ao menos uma foto para gerar o PDF.');
  }

  const passwordPolicy = evaluatePdfPassword(password);
  if (!passwordPolicy.isValid) {
    throw new Error(
      `A senha do PDF deve ter no mínimo ${PDF_PASSWORD_MIN_LENGTH} caracteres, incluindo letras e números.`
    );
  }

  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('O compartilhamento de arquivos não está disponível neste dispositivo.');
  }

  if (!FileSystem.cacheDirectory) {
    throw new Error('Diretório temporário indisponível para gerar o PDF.');
  }

  const pdfPhotos: ClinicalPdfPhotoInput[] = [];
  for (const photo of photos) {
    const info = await FileSystem.getInfoAsync(photo.uri);
    if (!info.exists) {
      throw new Error('Um dos arquivos de imagem não foi encontrado no armazenamento seguro.');
    }

    const base64Data = await FileSystem.readAsStringAsync(photo.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const photoAnnotations = context?.annotationsByPhoto?.[photo.id]?.map((item) => ({
      name: item.name,
      measurement: item.measurement,
    }));

    pdfPhotos.push({
      id: photo.id,
      jpegBytes: stripImageMetadata(base64ToBytes(base64Data)),
      createdAtLabel: formatPtBrTimestamp(photo.createdAt),
      description: photo.description,
      woundSize: photo.woundSize,
      annotations: photoAnnotations,
      fallbackWidth: photo.width,
      fallbackHeight: photo.height,
    });
  }

  const title = context?.albumName
    ? `Cofre Clínico - ${context.albumName}`
    : 'Cofre Clínico - Registro Fotográfico';

  const pdfBytes = generateEncryptedClinicalPdf({
    title,
    patientName: context?.patientName,
    albumName: context?.albumName,
    exportedAtLabel: formatPtBrTimestamp(new Date()),
    userPassword: password,
    photos: pdfPhotos,
  });

  activeShareOperations += 1;
  try {
    await clearExportCache();
    const exportDir = `${FileSystem.cacheDirectory}${EXPORT_CACHE_SUBDIR}`;
    await FileSystem.makeDirectoryAsync(exportDir, { intermediates: true });

    const parts = ['cofre_clinico'];
    const albumSlug = context?.albumName ? sanitizeFileSegment(context.albumName) : '';
    if (albumSlug) {
      parts.push(albumSlug);
    }
    const now = new Date();
    const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    parts.push(datePart);

    const targetUri = `${exportDir}${parts.join('_')}.pdf`;
    await FileSystem.writeAsStringAsync(targetUri, bytesToBase64(pdfBytes), {
      encoding: FileSystem.EncodingType.Base64,
    });

    const dialogTitle = context?.albumName
      ? `Compartilhar PDF protegido • ${context.albumName}`
      : 'Compartilhar PDF protegido por senha';

    await Sharing.shareAsync(targetUri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle,
    });
  } finally {
    activeShareOperations = Math.max(0, activeShareOperations - 1);
    if (activeShareOperations === 0) {
      scheduleExportCacheCleanup();
    }
  }
}
