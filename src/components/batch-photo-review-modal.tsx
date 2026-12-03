import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Alert,
  type LayoutChangeEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette } from '@/constants/theme';
import type { CapturedBatchPhoto } from '@/context/batch-capture-context';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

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

  const stageWidth = useSharedValue(0);
  const stageHeight = useSharedValue(0);
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const resetZoom = useCallback(
    (animated = false) => {
      if (animated) {
        scale.value = withTiming(1, { duration: 180 });
        translateX.value = withTiming(0, { duration: 180 });
        translateY.value = withTiming(0, { duration: 180 });
      } else {
        scale.value = 1;
        translateX.value = 0;
        translateY.value = 0;
      }
      savedScale.value = 1;
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
    },
    [savedScale, savedTranslateX, savedTranslateY, scale, translateX, translateY]
  );

  useEffect(() => {
    if (visible) {
      const safeIndex = Math.max(0, Math.min(initialIndex, Math.max(photos.length - 1, 0)));
      setActiveIndex(safeIndex);
      resetZoom(false);
    }
  }, [visible, initialIndex, photos.length, resetZoom]);

  useEffect(() => {
    resetZoom(false);
  }, [activeIndex, resetZoom]);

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

  const handleStageLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      stageWidth.value = width;
      stageHeight.value = height;
    },
    [stageHeight, stageWidth]
  );

  const imageGesture = useMemo(() => {
    const clampTranslation = (x: number, y: number, currentScale: number) => {
      'worklet';
      const maxX = Math.max(0, (stageWidth.value * (currentScale - 1)) / 2);
      const maxY = Math.max(0, (stageHeight.value * (currentScale - 1)) / 2);
      return {
        x: Math.min(Math.max(x, -maxX), maxX),
        y: Math.min(Math.max(y, -maxY), maxY),
      };
    };

    const pinch = Gesture.Pinch()
      .onStart(() => {
        savedScale.value = scale.value;
        savedTranslateX.value = translateX.value;
        savedTranslateY.value = translateY.value;
      })
      .onUpdate((event) => {
        const nextScale = Math.min(Math.max(savedScale.value * event.scale, 0.85), MAX_SCALE);
        scale.value = nextScale;
        const clamped = clampTranslation(translateX.value, translateY.value, Math.max(nextScale, 1));
        translateX.value = clamped.x;
        translateY.value = clamped.y;
      })
      .onEnd(() => {
        if (scale.value <= MIN_SCALE + 0.02) {
          scale.value = withTiming(1, { duration: 180 });
          translateX.value = withTiming(0, { duration: 180 });
          translateY.value = withTiming(0, { duration: 180 });
          savedScale.value = 1;
          savedTranslateX.value = 0;
          savedTranslateY.value = 0;
        } else {
          const finalScale = Math.min(scale.value, MAX_SCALE);
          savedScale.value = finalScale;
          const clamped = clampTranslation(translateX.value, translateY.value, finalScale);
          translateX.value = withTiming(clamped.x, { duration: 140 });
          translateY.value = withTiming(clamped.y, { duration: 140 });
          savedTranslateX.value = clamped.x;
          savedTranslateY.value = clamped.y;
        }
      });

    const pan = Gesture.Pan()
      .maxPointers(2)
      .onStart(() => {
        savedTranslateX.value = translateX.value;
        savedTranslateY.value = translateY.value;
      })
      .onUpdate((event) => {
        if (scale.value <= 1.01) return;
        const clamped = clampTranslation(
          savedTranslateX.value + event.translationX,
          savedTranslateY.value + event.translationY,
          scale.value
        );
        translateX.value = clamped.x;
        translateY.value = clamped.y;
      })
      .onEnd(() => {
        savedTranslateX.value = translateX.value;
        savedTranslateY.value = translateY.value;
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDuration(250)
      .onEnd(() => {
        if (scale.value > 1.1) {
          scale.value = withTiming(1, { duration: 200 });
          translateX.value = withTiming(0, { duration: 200 });
          translateY.value = withTiming(0, { duration: 200 });
          savedScale.value = 1;
          savedTranslateX.value = 0;
          savedTranslateY.value = 0;
        } else {
          scale.value = withTiming(DOUBLE_TAP_SCALE, { duration: 200 });
          savedScale.value = DOUBLE_TAP_SCALE;
        }
      });

    return Gesture.Simultaneous(doubleTap, pinch, pan);
  }, [
    savedScale,
    savedTranslateX,
    savedTranslateY,
    scale,
    stageHeight,
    stageWidth,
    translateX,
    translateY,
  ]);

  const animatedImageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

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

  const resolvedTopPadding = Math.max(insets.top, 12) + 8;
  const resolvedBottomPadding = Math.max(insets.bottom, 16) + 4;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.container}>
        <StatusBar style="light" />

        {/* Visualização em Tela Cheia com Zoom e Pan */}
        <GestureDetector gesture={imageGesture}>
          <View style={styles.previewStage} onLayout={handleStageLayout}>
            {currentPhoto && (
              <Animated.View style={[styles.previewAnimatedWrap, animatedImageStyle]}>
                <Image
                  source={{ uri: currentPhoto.tempUri }}
                  style={styles.previewImage}
                  contentFit="contain"
                  transition={120}
                />
              </Animated.View>
            )}
          </View>
        </GestureDetector>

        {/* Gradiente superior */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(0, 0, 0, 0.62)', 'rgba(0, 0, 0, 0)']}
          style={[styles.topScrim, { height: resolvedTopPadding + 72 }]}
        />

        {/* Cabeçalho Flutuante */}
        <View
          pointerEvents="box-none"
          style={[styles.topOverlay, { paddingTop: resolvedTopPadding }]}
        >
          <Pressable
            onPress={onClose}
            disabled={isSaving}
            style={({ pressed }) => [styles.headerPillButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={backLabel}
          >
            <Text style={styles.headerPillText}>{backLabel}</Text>
          </Pressable>

          <View style={styles.counterPill}>
            <Text style={styles.counterText}>
              {photos.length > 0
                ? `${Math.min(activeIndex + 1, photos.length)} de ${photos.length}`
                : ''}
            </Text>
          </View>

          <Pressable
            onPress={handleRemoveCurrent}
            disabled={!currentPhoto || isSaving}
            style={({ pressed }) => [styles.removeHeaderButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Remover foto atual"
          >
            <AppIcon name="trash" size={15} color="#ff8a8a" />
            <Text style={styles.removeHeaderText}>Remover</Text>
          </Pressable>
        </View>

        {/* Gradiente inferior */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.78)']}
          style={[styles.bottomScrim, { height: resolvedBottomPadding + 175 }]}
        />

        {/* Controles Inferiores Flutuantes */}
        <View
          pointerEvents="box-none"
          style={[styles.bottomOverlay, { paddingBottom: resolvedBottomPadding }]}
        >
          <View style={styles.thumbStripBox}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbStrip}
            >
              {photos.map((photo, index) => {
                const isSelected = index === activeIndex;
                return (
                  <View
                    key={photo.id}
                    style={[styles.thumbCard, isSelected && styles.thumbCardActive]}
                  >
                    <Pressable
                      onPress={() => setActiveIndex(index)}
                      style={StyleSheet.absoluteFill}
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
                      <AppIcon name="xmark" size={13} color="#ffffff" />
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>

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
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  previewStage: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewAnimatedWrap: {
    width: '100%',
    height: '100%',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },

  /* Overlay Superior */
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 10,
  },
  headerPillButton: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  headerPillText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  counterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  counterText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  removeHeaderButton: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(201, 42, 42, 0.26)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 138, 138, 0.38)',
  },
  removeHeaderText: {
    color: '#ff9e9e',
    fontSize: 14,
    fontWeight: '700',
  },

  /* Overlay Inferior */
  bottomScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  bottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    gap: 12,
  },
  thumbStripBox: {
    padding: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(10, 20, 19, 0.66)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  thumbStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  thumbCard: {
    position: 'relative',
    width: 62,
    height: 62,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    backgroundColor: '#111111',
  },
  thumbCardActive: {
    borderColor: AppPalette.secondary,
    borderWidth: 2,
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
    borderRadius: 6,
    paddingHorizontal: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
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
    top: 0,
    right: 0,
    width: 26,
    height: 26,
    borderBottomLeftRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  primaryButton: {
    flex: 1.3,
    height: 48,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 14,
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
    opacity: 0.72,
  },
});
