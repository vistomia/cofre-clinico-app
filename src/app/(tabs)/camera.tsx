import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';

import { BatchPhotoReviewModal } from '@/components/batch-photo-review-modal';
import { ClinicalCamera, type CapturedPhotoMetadata } from '@/components/clinical-camera';
import { BottomTabInset } from '@/constants/theme';
import { useBatchCapture } from '@/context/batch-capture-context';

export default function CameraScreen() {
  const router = useRouter();
  const { photos, addPhoto, removePhoto, clearBatch } = useBatchCapture();

  const [reviewVisible, setReviewVisible] = useState(false);
  const [reviewInitialIndex, setReviewInitialIndex] = useState(0);

  const handlePhotoCaptured = useCallback(
    (tempUri: string, metadata?: CapturedPhotoMetadata) => {
      addPhoto(tempUri, metadata);
    },
    [addPhoto]
  );

  const handleRemovePhoto = useCallback(
    (id: string) => {
      void removePhoto(id);
    },
    [removePhoto]
  );

  const handleOpenReview = useCallback((initialIndex = 0) => {
    setReviewInitialIndex(initialIndex);
    setReviewVisible(true);
  }, []);

  const handleDiscardAll = useCallback(async () => {
    await clearBatch(true);
  }, [clearBatch]);

  const handleProceedToContact = useCallback(() => {
    if (photos.length === 0) return;
    setReviewVisible(false);
    router.push('/camera/select-contact');
  }, [photos.length, router]);

  return (
    <>
      <ClinicalCamera
        caption="Câmera Clínica"
        onPhotoCaptured={handlePhotoCaptured}
        bottomOffset={BottomTabInset}
        capturedPhotos={photos}
        onRemovePhoto={handleRemovePhoto}
        onReviewPhotos={handleOpenReview}
        onSaveBatch={handleProceedToContact}
      />

      <BatchPhotoReviewModal
        visible={reviewVisible}
        photos={photos}
        initialIndex={reviewInitialIndex}
        onClose={() => setReviewVisible(false)}
        onRemovePhoto={handleRemovePhoto}
        onDiscardAll={handleDiscardAll}
        onSave={handleProceedToContact}
        backLabel="Mais fotos"
      />
    </>
  );
}
