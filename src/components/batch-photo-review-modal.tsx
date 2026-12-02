import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette } from '@/constants/theme';
import type { CapturedBatchPhoto } from '@/context/batch-capture-context';

export interface BatchPhotoReviewModalProps {
  visible: boolean;
  photos: CapturedBatchPhoto[];
  initialIndex?: number;
  onClose: () => void;
  onRemovePhoto: (id: string) => Promise<void> | void;
  onDiscardAll?: () => Promise<void> | void;
  onSave?: () => void;
  saveLabel?: string;
  backLabel?: string;
  isSaving?: boolean;
}

export function BatchPhotoReviewModal({
  visible,
  photos,
  initialIndex = 0,
  onClose,
  onRemovePhoto,
  onDiscardAll,
  onSave,
  saveLabel,
  backLabel = 'Mais fotos',
  isSaving = false,
}: BatchPhotoReviewModalProps) {
  const insets = useSafeAreaInsets();
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  useEffect(() => {
    if (visible) {
      const safeIndex = Math.max(0, Math.min(initialIndex, Math.max(photos.length - 1, 0)));
      setActiveIndex(safeIndex);
    }
  }, [visible, initialIndex, photos.length]);

  useEffect(() => {
    if (!visible) return;
    if (photos.length === 0) {
      onClose();
      return;
    }
    if (activeIndex >= photos.length) {
      setActiveIndex(photos.length - 1);
    }
  }, [visible, photos.length, activeIndex, onClose]);

  const currentPhoto = photos[activeIndex] ?? photos[0];

  const handleRemoveCurrent = () => {
    if (!currentPhoto || isSaving) return;
    onRemovePhoto(currentPhoto.id);
  };

  const handleDiscardAllPress = () => {
    if (!onDiscardAll || isSaving) return;

    if (photos.length <= 1) {
      onDiscardAll();
      onClose();
      return;
    }

    Alert.alert(
      'Descartar fotos',
      `Tem certeza que deseja descartar todas as ${photos.length} fotos capturadas?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Descartar tudo',
          style: 'destructive',
          onPress: () => {
            onDiscardAll();
            onClose();
          },
        },
      ]
    );
  };

  const resolvedSaveLabel =
    saveLabel ?? (photos.length === 1 ? 'Salvar (1)' : `Salvar (${photos.length})`);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top + 8,
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <StatusBar style="dark" />

        {/* Cabeçalho */}
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            disabled={isSaving}
            style={({ pressed }) => [styles.headerPillButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={backLabel}
          >
            <AppIcon name="chevron.left" size={16} color={AppPalette.primary} />
            <Text style={styles.headerPillText}>{backLabel}</Text>
          </Pressable>

          <Text style={styles.counterText}>
            {photos.length > 0 ? `${Math.min(activeIndex + 1, photos.length)} de ${photos.length}` : ''}
          </Text>

          <Pressable
            onPress={handleRemoveCurrent}
            disabled={!currentPhoto || isSaving}
            style={({ pressed }) => [styles.removeHeaderButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Remover foto atual"
          >
            <AppIcon name="trash" size={16} color="#c92a2a" />
            <Text style={styles.removeHeaderText}>Remover</Text>
          </Pressable>
        </View>

        {/* Visualização Principal */}
        <View style={styles.previewStage}>
          {currentPhoto && (
            <Image
              source={{ uri: currentPhoto.tempUri }}
              style={styles.previewImage}
              contentFit="contain"
              transition={120}
            />
          )}
        </View>

        {/* Tira de Miniaturas + Ações */}
        <View style={styles.footer}>
          <Text style={styles.helperHint}>
            Toque no × de qualquer miniatura ou em Remover para descartar fotos indesejadas.
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbStrip}
          >
            {photos.map((photo, index) => {
              const isSelected = index === activeIndex;
              return (
                <View key={photo.id} style={styles.thumbItemWrapper}>
                  <Pressable
                    onPress={() => setActiveIndex(index)}
                    style={[styles.thumbCard, isSelected && styles.thumbCardActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`Visualizar foto ${index + 1}`}
                  >
                    <Image
                      source={{ uri: photo.tempUri }}
                      style={styles.thumbImage}
                      contentFit="cover"
                    />
                    <View style={styles.thumbIndexBadge}>
                      <Text style={styles.thumbIndexText}>{index + 1}</Text>
                    </View>
                  </Pressable>

                  <Pressable
                    onPress={() => onRemovePhoto(photo.id)}
                    disabled={isSaving}
                    hitSlop={6}
                    style={({ pressed }) => [styles.thumbRemoveBadge, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover foto ${index + 1}`}
                  >
                    <AppIcon name="xmark" size={12} color="#ffffff" />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.actionsRow}>
            {onDiscardAll ? (
              <Pressable
                onPress={handleDiscardAllPress}
                disabled={isSaving}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryButtonText}>Descartar tudo</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={onClose}
                disabled={isSaving}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryButtonText}>Fechar</Text>
              </Pressable>
            )}

            {onSave && (
              <Pressable
                onPress={onSave}
                disabled={isSaving || photos.length === 0}
                style={({ pressed }) => [
                  styles.primaryButton,
                  (isSaving || photos.length === 0) && styles.disabledButton,
                  pressed && !isSaving && styles.pressed,
                ]}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <AppIcon name="checkmark" size={16} color="#ffffff" />
                    <Text style={styles.primaryButtonText}>{resolvedSaveLabel}</Text>
                  </>
                )}
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppPalette.background,
    paddingHorizontal: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerPillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  headerPillText: {
    color: AppPalette.text,
    fontSize: 14,
    fontWeight: '700',
  },
  counterText: {
    color: AppPalette.text,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  removeHeaderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(201, 42, 42, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(201, 42, 42, 0.25)',
  },
  removeHeaderText: {
    color: '#c92a2a',
    fontSize: 14,
    fontWeight: '700',
  },
  previewStage: {
    flex: 1,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#061a18',
    borderWidth: 1.5,
    borderColor: AppPalette.surfaceSelected,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  footer: {
    gap: 12,
  },
  helperHint: {
    color: AppPalette.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
  thumbStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 8,
    paddingRight: 8,
  },
  thumbItemWrapper: {
    position: 'relative',
  },
  thumbCard: {
    width: 64,
    height: 64,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: AppPalette.surfaceSelected,
    backgroundColor: '#061a18',
  },
  thumbCardActive: {
    borderColor: AppPalette.primary,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbIndexBadge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: 'rgba(6, 26, 24, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbIndexText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
  thumbRemoveBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#d93838',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: AppPalette.background,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  secondaryButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: AppPalette.text,
    fontSize: 15,
    fontWeight: '700',
  },
  primaryButton: {
    flex: 1.3,
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.75,
  },
});
