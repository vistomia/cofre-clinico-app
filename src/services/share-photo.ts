import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import type { Photo, PhotoAnnotation } from '@/database';
import {
  base64ToBytes,
  bytesToBase64,
  generateEncryptedClinicalPdf,
  type ClinicalPdfPhotoInput,
} from './pdf-generator';

export interface SharePhotoContext {
  albumName?: string | null;
  patientName?: string | null;
  annotationsByPhoto?: Record<number, PhotoAnnotation[]>;
}

const EXPORT_CACHE_SUBDIR = 'exports/';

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

async function clearPreviousExports(): Promise<void> {
  if (!FileSystem.cacheDirectory) return;
  const exportDir = `${FileSystem.cacheDirectory}${EXPORT_CACHE_SUBDIR}`;
  try {
    const info = await FileSystem.getInfoAsync(exportDir);
    if (info.exists) {
      await FileSystem.deleteAsync(exportDir, { idempotent: true });
    }
  } catch {
    // Falha ao limpar cache anterior não deve impedir o compartilhamento.
  }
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
  await FileSystem.copyAsync({ from: photo.uri, to: targetUri });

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

  await clearPreviousExports();
  const prepared = await prepareExportFile(photo, context);

  const dialogTitle = context?.albumName
    ? `Compartilhar imagem • ${context.albumName}`
    : 'Compartilhar imagem clínica';

  await Sharing.shareAsync(prepared.uri, {
    mimeType: prepared.mimeType,
    UTI: prepared.uti,
    dialogTitle,
  });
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

  await clearPreviousExports();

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
      jpegBytes: base64ToBytes(base64Data),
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

  await clearPreviousExports();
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
}
