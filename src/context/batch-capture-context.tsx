import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

import type { CapturedPhotoMetadata } from '@/components/clinical-camera';
import type { PhotoRepository } from '@/database';
import { eliminarFoto, obterTamanhoFoto, salvarFotoAlbum } from '@/services/storage';

export interface CapturedBatchPhoto {
  id: string;
  tempUri: string;
  width?: number;
  height?: number;
  cameraInfo?: string;
}

interface BatchCaptureContextValue {
  photos: CapturedBatchPhoto[];
  addPhoto: (tempUri: string, metadata?: CapturedPhotoMetadata) => CapturedBatchPhoto;
  removePhoto: (id: string) => Promise<void>;
  clearBatch: (deleteTempFiles?: boolean) => Promise<void>;
}

const BatchCaptureContext = createContext<BatchCaptureContextValue | null>(null);

let captureCounter = 0;

export function createBatchPhotoItem(
  tempUri: string,
  metadata?: CapturedPhotoMetadata
): CapturedBatchPhoto {
  captureCounter += 1;
  return {
    id: `capture_${Date.now()}_${captureCounter}`,
    tempUri,
    width: metadata?.width,
    height: metadata?.height,
    cameraInfo: metadata?.cameraInfo,
  };
}

export async function cleanupTempPhotoUri(uri: string): Promise<void> {
  try {
    await eliminarFoto(uri);
  } catch {
    // Ignora erro caso o arquivo temporário já tenha sido removido pelo sistema
  }
}

export async function saveBatchPhotosToAlbum(
  photos: CapturedBatchPhoto[],
  albumId: number,
  photoRepository: PhotoRepository
): Promise<number> {
  if (photos.length === 0) return 0;

  const savedEntries: { photoId: number; secureUri: string }[] = [];

  try {
    for (const item of photos) {
      const secureUri = await salvarFotoAlbum(item.tempUri, albumId);
      const fileSize = await obterTamanhoFoto(secureUri);

      const created = await photoRepository.create(albumId, secureUri, {
        width: item.width ?? null,
        height: item.height ?? null,
        fileSize,
        cameraInfo: item.cameraInfo ?? null,
      });

      savedEntries.push({ photoId: created.id, secureUri });
    }

    return savedEntries.length;
  } catch (error) {
    // Em caso de falha parcial, remove arquivos e registros órfãos criados nessa operação
    for (const entry of savedEntries) {
      try {
        await photoRepository.discard(entry.photoId);
      } catch (dbCleanupError) {
        console.error('Erro ao reverter registro de foto no banco:', dbCleanupError);
      }
      await cleanupTempPhotoUri(entry.secureUri);
    }
    throw error;
  }
}

export function BatchCaptureProvider({ children }: { children: React.ReactNode }) {
  const [photos, setPhotos] = useState<CapturedBatchPhoto[]>([]);
  const photosRef = useRef<CapturedBatchPhoto[]>(photos);

  const addPhoto = useCallback(
    (tempUri: string, metadata?: CapturedPhotoMetadata): CapturedBatchPhoto => {
      const nextItem = createBatchPhotoItem(tempUri, metadata);
      const nextPhotos = [...photosRef.current, nextItem];
      photosRef.current = nextPhotos;
      setPhotos(nextPhotos);
      return nextItem;
    },
    []
  );

  const removePhoto = useCallback(async (id: string) => {
    const target = photosRef.current.find((item) => item.id === id);
    const nextPhotos = photosRef.current.filter((item) => item.id !== id);
    photosRef.current = nextPhotos;
    setPhotos(nextPhotos);
    if (target) {
      await cleanupTempPhotoUri(target.tempUri);
    }
  }, []);

  const clearBatch = useCallback(async (deleteTempFiles = false) => {
    const snapshot = photosRef.current;
    photosRef.current = [];
    setPhotos([]);
    if (deleteTempFiles && snapshot.length > 0) {
      await Promise.allSettled(snapshot.map((item) => cleanupTempPhotoUri(item.tempUri)));
    }
  }, []);

  const value = useMemo(
    () => ({
      photos,
      addPhoto,
      removePhoto,
      clearBatch,
    }),
    [photos, addPhoto, removePhoto, clearBatch]
  );

  return <BatchCaptureContext.Provider value={value}>{children}</BatchCaptureContext.Provider>;
}

export function useBatchCapture(): BatchCaptureContextValue {
  const context = useContext(BatchCaptureContext);
  if (!context) {
    throw new Error('useBatchCapture deve ser usado dentro de um BatchCaptureProvider.');
  }
  return context;
}
