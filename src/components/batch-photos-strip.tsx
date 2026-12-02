import { useState } from 'react';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { BatchPhotoReviewModal } from '@/components/batch-photo-review-modal';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { CapturedBatchPhoto } from '@/context/batch-capture-context';
import { useTheme } from '@/hooks/use-theme';

interface BatchPhotosStripProps {
  photos: CapturedBatchPhoto[];
  onRemovePhoto: (id: string) => Promise<void> | void;
  disabled?: boolean;
}

export function BatchPhotosStrip({
  photos,
  onRemovePhoto,
  disabled = false,
}: BatchPhotosStripProps) {
  const theme = useTheme();
  const [reviewVisible, setReviewVisible] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);

  if (photos.length === 0) return null;

  const handleOpenReview = (index: number) => {
    if (disabled) return;
    setReviewIndex(index);
    setReviewVisible(true);
  };

  return (
    <>
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: `${theme.text}14`,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <SymbolView
              name="photo.stack"
              size={16}
              tintColor="#0a7ea4"
              fallback={<ThemedText style={styles.fallbackIcon}>🖼️</ThemedText>}
            />
            <ThemedText type="smallBold" style={styles.countTitle}>
              {photos.length === 1
                ? '1 foto pronta para salvar'
                : `${photos.length} fotos prontas para salvar`}
            </ThemedText>
          </View>

          <Pressable
            onPress={() => handleOpenReview(0)}
            disabled={disabled}
            hitSlop={8}
            style={({ pressed }) => [pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Revisar fotos antes de salvar"
          >
            <ThemedText type="smallBold" style={styles.reviewLink}>
              Revisar
            </ThemedText>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.thumbRow}
        >
          {photos.map((photo, index) => (
            <View key={photo.id} style={styles.thumbWrapper}>
              <Pressable
                onPress={() => handleOpenReview(index)}
                disabled={disabled}
                style={({ pressed }) => [styles.thumbCard, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Visualizar foto ${index + 1}`}
              >
                <Image
                  source={{ uri: photo.tempUri }}
                  style={styles.thumbImage}
                  contentFit="cover"
                />
              </Pressable>

              <Pressable
                onPress={() => onRemovePhoto(photo.id)}
                disabled={disabled}
                hitSlop={6}
                style={({ pressed }) => [styles.removeButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Remover foto ${index + 1}`}
              >
                <SymbolView
                  name="xmark"
                  size={10}
                  tintColor="#ffffff"
                  fallback={<ThemedText style={styles.removeFallback}>✕</ThemedText>}
                />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      </View>

      <BatchPhotoReviewModal
        visible={reviewVisible}
        photos={photos}
        initialIndex={reviewIndex}
        onClose={() => setReviewVisible(false)}
        onRemovePhoto={onRemovePhoto}
        backLabel="Voltar"
        isSaving={disabled}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  fallbackIcon: {
    fontSize: 14,
  },
  countTitle: {
    fontSize: 13,
  },
  reviewLink: {
    fontSize: 13,
    color: '#0a7ea4',
  },
  thumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 6,
    paddingRight: 6,
  },
  thumbWrapper: {
    position: 'relative',
  },
  thumbCard: {
    width: 54,
    height: 54,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1a1a1a',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  removeButton: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  removeFallback: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
  },
  pressed: {
    opacity: 0.7,
  },
});
