import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette } from '@/constants/theme';
import type { PhotoAnnotation } from '@/database';

export interface ContainedImageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Calcula o retângulo real ocupado por uma imagem com `contentFit="contain"`
 * dentro de um container de dimensões (containerWidth × containerHeight).
 */
export function computeContainedImageRect(
  containerWidth: number,
  containerHeight: number,
  imageWidth: number | null | undefined,
  imageHeight: number | null | undefined
): ContainedImageRect {
  if (
    !imageWidth ||
    !imageHeight ||
    imageWidth <= 0 ||
    imageHeight <= 0 ||
    containerWidth <= 0 ||
    containerHeight <= 0
  ) {
    return { left: 0, top: 0, width: containerWidth, height: containerHeight };
  }

  const containerRatio = containerWidth / containerHeight;
  const imageRatio = imageWidth / imageHeight;

  if (imageRatio > containerRatio) {
    const renderedWidth = containerWidth;
    const renderedHeight = containerWidth / imageRatio;
    return {
      left: 0,
      top: (containerHeight - renderedHeight) / 2,
      width: renderedWidth,
      height: renderedHeight,
    };
  }

  const renderedHeight = containerHeight;
  const renderedWidth = containerHeight * imageRatio;
  return {
    left: (containerWidth - renderedWidth) / 2,
    top: 0,
    width: renderedWidth,
    height: renderedHeight,
  };
}

interface PinMarkerItemProps {
  annotation: PhotoAnnotation;
  imageRect: ContainedImageRect;
  zoomScale?: SharedValue<number>;
  interactive: boolean;
  onPress?: (annotation: PhotoAnnotation) => void;
  onLongPress?: (annotation: PhotoAnnotation) => void;
}

function PinMarkerItem({
  annotation,
  imageRect,
  zoomScale,
  interactive,
  onPress,
  onLongPress,
}: PinMarkerItemProps) {
  const left = annotation.x * imageRect.width;
  const top = annotation.y * imageRect.height;

  const placeBelow = annotation.y < 0.16;
  const alignLeft = annotation.x < 0.22;
  const alignRight = annotation.x > 0.78;

  const counterScaleStyle = useAnimatedStyle(() => {
    const currentScale = zoomScale ? zoomScale.value : 1;
    const clampedScale = currentScale > 1 ? 1 / Math.pow(currentScale, 0.72) : 1;
    return {
      transform: [{ scale: clampedScale }],
    };
  });

  const horizontalPositionStyle = alignLeft
    ? styles.calloutAlignLeft
    : alignRight
      ? styles.calloutAlignRight
      : styles.calloutAlignCenter;

  const verticalPositionStyle = placeBelow ? styles.calloutBelow : styles.calloutAbove;

  const hasMeasurement = annotation.measurement.trim().length > 0;
  const hasLinkedAlbum = annotation.linkedAlbumId !== null;

  const calloutBody = (
    <>
      <View style={styles.calloutTitleRow}>
        {hasLinkedAlbum && <AppIcon name="folder" size={10} color={AppPalette.secondary} />}
        <Text style={styles.calloutName} numberOfLines={1}>
          {annotation.name}
        </Text>
        {hasLinkedAlbum && <AppIcon name="chevron.right" size={10} color={AppPalette.secondary} />}
      </View>
      {hasMeasurement && (
        <Text style={styles.calloutMeasurement} numberOfLines={1}>
          {annotation.measurement}
        </Text>
      )}
    </>
  );

  return (
    <Animated.View
      pointerEvents={interactive ? 'box-none' : 'none'}
      style={[styles.anchorOrigin, { left, top }, counterScaleStyle]}
    >
      {/* Ponto de âncora exato sobre a pinta/lesão */}
      <View pointerEvents="none" style={styles.anchorHalo}>
        <View style={styles.anchorDot} />
      </View>

      {/* Conector fino entre o ponto e a etiqueta */}
      <View
        pointerEvents="none"
        style={[styles.stemLine, placeBelow ? styles.stemBelow : styles.stemAbove]}
      />

      {/* Etiqueta com nome e medição */}
      <View
        pointerEvents={interactive ? 'box-none' : 'none'}
        style={[styles.calloutWrapper, verticalPositionStyle, horizontalPositionStyle]}
      >
        {interactive && onPress ? (
          <Pressable
            onPress={() => onPress(annotation)}
            onLongPress={onLongPress ? () => onLongPress(annotation) : undefined}
            delayLongPress={320}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              hasLinkedAlbum
                ? `Abrir álbum vinculado à marcação ${annotation.name}`
                : `Editar marcação ${annotation.name}${hasMeasurement ? `, ${annotation.measurement}` : ''}`
            }
            style={({ pressed }) => [styles.calloutPill, pressed && styles.calloutPillPressed]}
          >
            {calloutBody}
          </Pressable>
        ) : (
          <View style={styles.calloutPill}>{calloutBody}</View>
        )}
      </View>
    </Animated.View>
  );
}

interface PendingPinMarkerProps {
  point: { x: number; y: number };
  imageRect: ContainedImageRect;
  zoomScale?: SharedValue<number>;
}

function PendingPinMarker({ point, imageRect, zoomScale }: PendingPinMarkerProps) {
  const left = point.x * imageRect.width;
  const top = point.y * imageRect.height;

  const counterScaleStyle = useAnimatedStyle(() => {
    const currentScale = zoomScale ? zoomScale.value : 1;
    const clampedScale = currentScale > 1 ? 1 / Math.pow(currentScale, 0.72) : 1;
    return {
      transform: [{ scale: clampedScale }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.anchorOrigin, { left, top }, counterScaleStyle]}
    >
      <View style={styles.pendingRing}>
        <View style={styles.pendingDot} />
      </View>
    </Animated.View>
  );
}

export interface PhotoAnnotationsOverlayProps {
  annotations: PhotoAnnotation[];
  imageRect: ContainedImageRect;
  visible?: boolean;
  interactive?: boolean;
  zoomScale?: SharedValue<number>;
  pendingPoint?: { x: number; y: number } | null;
  onSelectAnnotation?: (annotation: PhotoAnnotation) => void;
  onLongPressAnnotation?: (annotation: PhotoAnnotation) => void;
}

export function PhotoAnnotationsOverlay({
  annotations,
  imageRect,
  visible = true,
  interactive = true,
  zoomScale,
  pendingPoint = null,
  onSelectAnnotation,
  onLongPressAnnotation,
}: PhotoAnnotationsOverlayProps) {
  if (!visible && !pendingPoint) return null;
  if (imageRect.width <= 0 || imageRect.height <= 0) return null;

  return (
    <View
      pointerEvents={interactive ? 'box-none' : 'none'}
      style={[
        styles.overlayContainer,
        {
          left: imageRect.left,
          top: imageRect.top,
          width: imageRect.width,
          height: imageRect.height,
        },
      ]}
    >
      {visible &&
        annotations.map((annotation) => (
          <PinMarkerItem
            key={annotation.id}
            annotation={annotation}
            imageRect={imageRect}
            zoomScale={zoomScale}
            interactive={interactive}
            onPress={onSelectAnnotation}
            onLongPress={onLongPressAnnotation}
          />
        ))}

      {pendingPoint && (
        <PendingPinMarker
          point={pendingPoint}
          imageRect={imageRect}
          zoomScale={zoomScale}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlayContainer: {
    position: 'absolute',
    overflow: 'visible',
  },
  anchorOrigin: {
    position: 'absolute',
    width: 0,
    height: 0,
    overflow: 'visible',
  },
  anchorHalo: {
    position: 'absolute',
    left: -10,
    top: -10,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(3, 98, 89, 0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  anchorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: AppPalette.primary,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  stemLine: {
    position: 'absolute',
    left: -1,
    width: 2,
    height: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  stemAbove: {
    top: -17,
  },
  stemBelow: {
    top: 6,
  },
  calloutWrapper: {
    position: 'absolute',
    width: 164,
  },
  calloutAbove: {
    bottom: 16,
  },
  calloutBelow: {
    top: 16,
  },
  calloutAlignCenter: {
    left: -82,
    alignItems: 'center',
  },
  calloutAlignLeft: {
    left: -14,
    alignItems: 'flex-start',
  },
  calloutAlignRight: {
    right: -14,
    alignItems: 'flex-end',
  },
  calloutPill: {
    maxWidth: 160,
    backgroundColor: 'rgba(3, 98, 89, 0.93)',
    borderRadius: 11,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(211, 231, 231, 0.85)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 4,
  },
  calloutPillPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
  calloutTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  calloutName: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
    flexShrink: 1,
  },
  calloutMeasurement: {
    color: AppPalette.secondary,
    fontSize: 10,
    fontWeight: '600',
    lineHeight: 13,
    marginTop: 1,
  },
  pendingRing: {
    position: 'absolute',
    left: -16,
    top: -16,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: 'rgba(3, 98, 89, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ffffff',
  },
});
