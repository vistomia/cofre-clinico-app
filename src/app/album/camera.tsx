import { useCallback, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from 'react-native';

import { BatchPhotoReviewModal } from '@/components/batch-photo-review-modal';
import { ClinicalCamera, type CapturedPhotoMetadata } from '@/components/clinical-camera';
import {
  cleanupTempPhotoUri,
  createBatchPhotoItem,
  saveBatchPhotosToAlbum,
  type CapturedBatchPhoto,
} from '@/context/batch-capture-context';
import { usePhotoRepository } from '@/hooks/use-photos';

export default function AlbumCameraScreen() {
  const { album_id, albumName } = useLocalSearchParams<{
    album_id?: string;
    albumName?: string;
  }>();
  const router = useRouter();
  const photoRepository = usePhotoRepository();

  const albumId = Number(album_id);

  const [capturedPhotos, setCapturedPhotos] = useState<CapturedBatchPhoto[]>([]);
  const capturedPhotosRef = useRef<CapturedBatchPhoto[]>(capturedPhotos);
  capturedPhotosRef.current = capturedPhotos;

  const [reviewVisible, setReviewVisible] = useState(false);
  const [reviewInitialIndex, setReviewInitialIndex] = useState(0);
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  const cleanupAllCaptured = useCallback(async () => {
    const snapshot = capturedPhotosRef.current;
    setCapturedPhotos([]);
    if (snapshot.length > 0) {
      await Promise.allSettled(snapshot.map((item) => cleanupTempPhotoUri(item.tempUri)));
    }
  }, []);

  const handleClose = useCallback(() => {
    if (isSavingBatch) return;

    if (capturedPhotosRef.current.length === 0) {
      router.back();
      return;
    }

    const count = capturedPhotosRef.current.length;
    Alert.alert(
      'Descartar fotos?',
      count === 1
        ? 'Você tem 1 foto não salva. Deseja descartar e sair da câmera?'
        : `Você tem ${count} fotos não salvas. Deseja descartar e sair da câmera?`,
      [
        { text: 'Continuar capturando', style: 'cancel' },
        {
          text: 'Descartar e sair',
          style: 'destructive',
          onPress: async () => {
            await cleanupAllCaptured();
            router.back();
          },
        },
      ]
    );
  }, [cleanupAllCaptured, isSavingBatch, router]);

  const handlePhotoCaptured = useCallback((tempUri: string, metadata?: CapturedPhotoMetadata) => {
    const item = createBatchPhotoItem(tempUri, metadata);
    setCapturedPhotos((current) => [...current, item]);
  }, []);

  const handleRemovePhoto = useCallback(async (id: string) => {
    const target = capturedPhotosRef.current.find((item) => item.id === id);
    setCapturedPhotos((current) => current.filter((item) => item.id !== id));
    if (target) {
      await cleanupTempPhotoUri(target.tempUri);
    }
  }, []);

  const handleOpenReview = useCallback((initialIndex = 0) => {
    setReviewInitialIndex(initialIndex);
    setReviewVisible(true);
  }, []);

  const handleSaveBatch = useCallback(async () => {
    if (isSavingBatch || capturedPhotosRef.current.length === 0) return;

    if (!Number.isFinite(albumId)) {
      Alert.alert('Erro', 'Álbum inválido. Volte e tente novamente.');
      return;
    }

    try {
      setIsSavingBatch(true);
      await saveBatchPhotosToAlbum(capturedPhotosRef.current, albumId, photoRepository);
      setCapturedPhotos([]);
      setReviewVisible(false);
      router.back();
    } catch (error) {
      console.error('Erro ao salvar lote de fotos clínicas no álbum:', error);
      Alert.alert(
        'Erro ao salvar',
        'Não foi possível salvar as fotos com segurança no Cofre Clínico.'
      );
    } finally {
      setIsSavingBatch(false);
    }
  }, [albumId, isSavingBatch, photoRepository, router]);

  return (
    <>
      <ClinicalCamera
        caption={albumName}
        onClose={handleClose}
        onPhotoCaptured={handlePhotoCaptured}
        capturedPhotos={capturedPhotos}
        onRemovePhoto={handleRemovePhoto}
        onReviewPhotos={handleOpenReview}
        onSaveBatch={handleSaveBatch}
        isSavingBatch={isSavingBatch}
      />

      <BatchPhotoReviewModal
        visible={reviewVisible}
        photos={capturedPhotos}
        initialIndex={reviewInitialIndex}
        onClose={() => setReviewVisible(false)}
        onRemovePhoto={handleRemovePhoto}
        onDiscardAll={cleanupAllCaptured}
        onSave={handleSaveBatch}
        backLabel="Mais fotos"
        isSaving={isSavingBatch}
      />
    </>
  );
}
