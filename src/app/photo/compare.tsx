import { type ImageLoadEventData } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Pressable,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import {
    computeContainedImageRect,
    PhotoAnnotationsOverlay,
} from '@/components/photo-annotations-overlay';
import { SecureImage } from '@/components/secure-image';
import { AppIcon } from '@/components/ui/app-icon';
import { Spacing } from '@/constants/theme';
import type { Photo, PhotoAnnotation } from '@/database';
import { usePhotoAnnotationRepository } from '@/hooks/use-photo-annotations';
import { usePhotoRepository } from '@/hooks/use-photos';

type ActiveSide = 'left' | 'right' | 'both';

const MIN_SCALE = 1;
const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.5;
const ZOOM_STEP = 0.5;
const DIVIDER_MARGIN = 28;
const HANDLE_HIT_WIDTH = 44;

function clampWorklet(value: number, min: number, max: number) {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

function parseSqliteDate(value: string): Date {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatShortDate(createdAt: string): string {
  const photoDate = parseSqliteDate(createdAt);
  const now = new Date();

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfPhotoDay = new Date(
    photoDate.getFullYear(),
    photoDate.getMonth(),
    photoDate.getDate()
  );

  const diffDays = Math.round(
    (startOfToday.getTime() - startOfPhotoDay.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 0) {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(photoDate);
  }
  if (diffDays === 1) return 'Ontem';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
  }).format(photoDate);
}

export default function PhotoCompareScreen() {
  const { leftId, rightId, albumName } = useLocalSearchParams<{
    leftId?: string;
    rightId?: string;
    albumName?: string;
  }>();

  const router = useRouter();
  const safeAreaInsets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const photoRepository = usePhotoRepository();
  const annotationRepository = usePhotoAnnotationRepository();

  const parsedLeftId = Number(leftId);
  const parsedRightId = Number(rightId);

  const [leftPhoto, setLeftPhoto] = useState<Photo | null>(null);
  const [rightPhoto, setRightPhoto] = useState<Photo | null>(null);
  const [annotationsByPhoto, setAnnotationsByPhoto] = useState<Record<number, PhotoAnnotation[]>>(
    {}
  );
  const [measuredDimensions, setMeasuredDimensions] = useState<
    Record<number, { width: number; height: number }>
  >({});
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [loading, setLoading] = useState(true);
  const [activeSide, setActiveSide] = useState<ActiveSide>('left');
  const [leftZoomLabel, setLeftZoomLabel] = useState(1);
  const [rightZoomLabel, setRightZoomLabel] = useState(1);

  // Lado ativo compartilhado com a UI thread (0 = left, 1 = right, 2 = both)
  const activeSideCode = useSharedValue(0);

  // Separador arrastável no meio
  const dividerX = useSharedValue(width / 2);
  const savedDividerX = useSharedValue(width / 2);

  // Transformações independentes da imagem da ESQUERDA
  const leftScale = useSharedValue(1);
  const leftSavedScale = useSharedValue(1);
  const leftTranslateX = useSharedValue(0);
  const leftTranslateY = useSharedValue(0);
  const leftSavedTranslateX = useSharedValue(0);
  const leftSavedTranslateY = useSharedValue(0);

  // Transformações independentes da imagem da DIREITA
  const rightScale = useSharedValue(1);
  const rightSavedScale = useSharedValue(1);
  const rightTranslateX = useSharedValue(0);
  const rightTranslateY = useSharedValue(0);
  const rightSavedTranslateX = useSharedValue(0);
  const rightSavedTranslateY = useSharedValue(0);

  const selectSide = useCallback(
    (side: ActiveSide) => {
      setActiveSide(side);
      activeSideCode.value = side === 'left' ? 0 : side === 'right' ? 1 : 2;
    },
    [activeSideCode]
  );

  useEffect(() => {
    dividerX.value = width / 2;
    savedDividerX.value = width / 2;
  }, [dividerX, savedDividerX, width]);

  useEffect(() => {
    let isMounted = true;

    const loadPhotos = async () => {
      if (!Number.isFinite(parsedLeftId) || !Number.isFinite(parsedRightId)) {
        if (isMounted) setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const [first, second, groupedAnnotations] = await Promise.all([
          photoRepository.findById(parsedLeftId),
          photoRepository.findById(parsedRightId),
          annotationRepository.listByPhotoIds([parsedLeftId, parsedRightId]),
        ]);

        if (isMounted) {
          setLeftPhoto(first);
          setRightPhoto(second);
          setAnnotationsByPhoto(groupedAnnotations);
        }
      } catch (error) {
        console.error('Erro ao carregar fotos para comparação:', error);
        if (isMounted) {
          Alert.alert('Erro', 'Não foi possível carregar as fotos selecionadas para comparação.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadPhotos();

    return () => {
      isMounted = false;
    };
  }, [annotationRepository, parsedLeftId, parsedRightId, photoRepository]);

  const handleResetAll = useCallback(() => {
    dividerX.value = withTiming(width / 2, { duration: 200 });
    savedDividerX.value = width / 2;

    leftScale.value = withTiming(1, { duration: 200 });
    leftSavedScale.value = 1;
    leftTranslateX.value = withTiming(0, { duration: 200 });
    leftTranslateY.value = withTiming(0, { duration: 200 });
    leftSavedTranslateX.value = 0;
    leftSavedTranslateY.value = 0;

    rightScale.value = withTiming(1, { duration: 200 });
    rightSavedScale.value = 1;
    rightTranslateX.value = withTiming(0, { duration: 200 });
    rightTranslateY.value = withTiming(0, { duration: 200 });
    rightSavedTranslateX.value = 0;
    rightSavedTranslateY.value = 0;

    setLeftZoomLabel(1);
    setRightZoomLabel(1);
  }, [
    dividerX,
    leftSavedScale,
    leftSavedTranslateX,
    leftSavedTranslateY,
    leftScale,
    leftTranslateX,
    leftTranslateY,
    rightSavedScale,
    rightSavedTranslateX,
    rightSavedTranslateY,
    rightScale,
    rightTranslateX,
    rightTranslateY,
    savedDividerX,
    width,
  ]);

  const handleSwapPhotos = useCallback(() => {
    setLeftPhoto(rightPhoto);
    setRightPhoto(leftPhoto);
  }, [leftPhoto, rightPhoto]);

  const handleStepZoom = useCallback(
    (side: 'left' | 'right', delta: number) => {
      if (side === 'left') {
        const next = Math.min(
          MAX_SCALE,
          Math.max(MIN_SCALE, Number((leftZoomLabel + delta).toFixed(1)))
        );
        leftScale.value = withTiming(next, { duration: 160 });
        leftSavedScale.value = next;
        if (next === MIN_SCALE) {
          leftTranslateX.value = withTiming(0, { duration: 160 });
          leftTranslateY.value = withTiming(0, { duration: 160 });
          leftSavedTranslateX.value = 0;
          leftSavedTranslateY.value = 0;
        }
        setLeftZoomLabel(next);
      } else {
        const next = Math.min(
          MAX_SCALE,
          Math.max(MIN_SCALE, Number((rightZoomLabel + delta).toFixed(1)))
        );
        rightScale.value = withTiming(next, { duration: 160 });
        rightSavedScale.value = next;
        if (next === MIN_SCALE) {
          rightTranslateX.value = withTiming(0, { duration: 160 });
          rightTranslateY.value = withTiming(0, { duration: 160 });
          rightSavedTranslateX.value = 0;
          rightSavedTranslateY.value = 0;
        }
        setRightZoomLabel(next);
      }
    },
    [
      leftSavedScale,
      leftSavedTranslateX,
      leftSavedTranslateY,
      leftScale,
      leftTranslateX,
      leftTranslateY,
      leftZoomLabel,
      rightSavedScale,
      rightSavedTranslateX,
      rightSavedTranslateY,
      rightScale,
      rightTranslateX,
      rightTranslateY,
      rightZoomLabel,
    ]
  );

  // Gestos em tela cheia aplicados ao lado selecionado (Antes, Depois ou Ambas)
  const stageGesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onBegin(() => {
        leftSavedScale.value = leftScale.value;
        rightSavedScale.value = rightScale.value;
      })
      .onUpdate((event) => {
        const mode = activeSideCode.value;
        if (mode === 0 || mode === 2) {
          leftScale.value = clampWorklet(leftSavedScale.value * event.scale, MIN_SCALE, MAX_SCALE);
        }
        if (mode === 1 || mode === 2) {
          rightScale.value = clampWorklet(
            rightSavedScale.value * event.scale,
            MIN_SCALE,
            MAX_SCALE
          );
        }
      })
      .onEnd(() => {
        const mode = activeSideCode.value;

        if (mode === 0 || mode === 2) {
          const finalLeft = leftScale.value < 1.05 ? MIN_SCALE : leftScale.value;
          leftScale.value = withTiming(finalLeft, { duration: 140 });
          leftSavedScale.value = finalLeft;
          const maxX = (width * finalLeft) / 2;
          const maxY = (height * finalLeft) / 2;
          const clampedX =
            finalLeft === MIN_SCALE ? 0 : clampWorklet(leftTranslateX.value, -maxX, maxX);
          const clampedY =
            finalLeft === MIN_SCALE ? 0 : clampWorklet(leftTranslateY.value, -maxY, maxY);
          leftTranslateX.value = withTiming(clampedX, { duration: 140 });
          leftTranslateY.value = withTiming(clampedY, { duration: 140 });
          leftSavedTranslateX.value = clampedX;
          leftSavedTranslateY.value = clampedY;
          scheduleOnRN(setLeftZoomLabel, Number(finalLeft.toFixed(1)));
        }

        if (mode === 1 || mode === 2) {
          const finalRight = rightScale.value < 1.05 ? MIN_SCALE : rightScale.value;
          rightScale.value = withTiming(finalRight, { duration: 140 });
          rightSavedScale.value = finalRight;
          const maxX = (width * finalRight) / 2;
          const maxY = (height * finalRight) / 2;
          const clampedX =
            finalRight === MIN_SCALE ? 0 : clampWorklet(rightTranslateX.value, -maxX, maxX);
          const clampedY =
            finalRight === MIN_SCALE ? 0 : clampWorklet(rightTranslateY.value, -maxY, maxY);
          rightTranslateX.value = withTiming(clampedX, { duration: 140 });
          rightTranslateY.value = withTiming(clampedY, { duration: 140 });
          rightSavedTranslateX.value = clampedX;
          rightSavedTranslateY.value = clampedY;
          scheduleOnRN(setRightZoomLabel, Number(finalRight.toFixed(1)));
        }
      });

    const pan = Gesture.Pan()
      .minDistance(4)
      .onBegin(() => {
        leftSavedTranslateX.value = leftTranslateX.value;
        leftSavedTranslateY.value = leftTranslateY.value;
        rightSavedTranslateX.value = rightTranslateX.value;
        rightSavedTranslateY.value = rightTranslateY.value;
      })
      .onUpdate((event) => {
        const mode = activeSideCode.value;
        if (mode === 0 || mode === 2) {
          const maxX = (width * leftScale.value) / 2;
          const maxY = (height * leftScale.value) / 2;
          leftTranslateX.value = clampWorklet(
            leftSavedTranslateX.value + event.translationX,
            -maxX,
            maxX
          );
          leftTranslateY.value = clampWorklet(
            leftSavedTranslateY.value + event.translationY,
            -maxY,
            maxY
          );
        }
        if (mode === 1 || mode === 2) {
          const maxX = (width * rightScale.value) / 2;
          const maxY = (height * rightScale.value) / 2;
          rightTranslateX.value = clampWorklet(
            rightSavedTranslateX.value + event.translationX,
            -maxX,
            maxX
          );
          rightTranslateY.value = clampWorklet(
            rightSavedTranslateY.value + event.translationY,
            -maxY,
            maxY
          );
        }
      })
      .onEnd(() => {
        leftSavedTranslateX.value = leftTranslateX.value;
        leftSavedTranslateY.value = leftTranslateY.value;
        rightSavedTranslateX.value = rightTranslateX.value;
        rightSavedTranslateY.value = rightTranslateY.value;
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((event) => {
        const mode = activeSideCode.value;
        const tappedLeft = event.x < dividerX.value;

        if (mode === 2) {
          const nextScale =
            leftScale.value > 1.05 || rightScale.value > 1.05 ? MIN_SCALE : DOUBLE_TAP_SCALE;
          leftScale.value = withTiming(nextScale, { duration: 180 });
          leftSavedScale.value = nextScale;
          rightScale.value = withTiming(nextScale, { duration: 180 });
          rightSavedScale.value = nextScale;
          if (nextScale === MIN_SCALE) {
            leftTranslateX.value = withTiming(0, { duration: 180 });
            leftTranslateY.value = withTiming(0, { duration: 180 });
            leftSavedTranslateX.value = 0;
            leftSavedTranslateY.value = 0;
            rightTranslateX.value = withTiming(0, { duration: 180 });
            rightTranslateY.value = withTiming(0, { duration: 180 });
            rightSavedTranslateX.value = 0;
            rightSavedTranslateY.value = 0;
          }
          scheduleOnRN(setLeftZoomLabel, nextScale);
          scheduleOnRN(setRightZoomLabel, nextScale);
          return;
        }

        if (tappedLeft) {
          activeSideCode.value = 0;
          scheduleOnRN(setActiveSide, 'left');
          const nextScale = leftScale.value > 1.05 ? MIN_SCALE : DOUBLE_TAP_SCALE;
          leftScale.value = withTiming(nextScale, { duration: 180 });
          leftSavedScale.value = nextScale;
          if (nextScale === MIN_SCALE) {
            leftTranslateX.value = withTiming(0, { duration: 180 });
            leftTranslateY.value = withTiming(0, { duration: 180 });
            leftSavedTranslateX.value = 0;
            leftSavedTranslateY.value = 0;
          }
          scheduleOnRN(setLeftZoomLabel, nextScale);
        } else {
          activeSideCode.value = 1;
          scheduleOnRN(setActiveSide, 'right');
          const nextScale = rightScale.value > 1.05 ? MIN_SCALE : DOUBLE_TAP_SCALE;
          rightScale.value = withTiming(nextScale, { duration: 180 });
          rightSavedScale.value = nextScale;
          if (nextScale === MIN_SCALE) {
            rightTranslateX.value = withTiming(0, { duration: 180 });
            rightTranslateY.value = withTiming(0, { duration: 180 });
            rightSavedTranslateX.value = 0;
            rightSavedTranslateY.value = 0;
          }
          scheduleOnRN(setRightZoomLabel, nextScale);
        }
      });

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .onEnd((event) => {
        if (activeSideCode.value === 2) return;
        const tappedLeft = event.x < dividerX.value;
        activeSideCode.value = tappedLeft ? 0 : 1;
        scheduleOnRN(setActiveSide, tappedLeft ? 'left' : 'right');
      });

    return Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));
  }, [
    activeSideCode,
    dividerX,
    height,
    leftSavedScale,
    leftSavedTranslateX,
    leftSavedTranslateY,
    leftScale,
    leftTranslateX,
    leftTranslateY,
    rightSavedScale,
    rightSavedTranslateX,
    rightSavedTranslateY,
    rightScale,
    rightTranslateX,
    rightTranslateY,
    width,
  ]);

  // Gesto de arrastar o separador vertical
  const dividerGesture = useMemo(
    () =>
      Gesture.Pan()
        .onBegin(() => {
          savedDividerX.value = dividerX.value;
        })
        .onUpdate((event) => {
          dividerX.value = clampWorklet(
            savedDividerX.value + event.translationX,
            DIVIDER_MARGIN,
            width - DIVIDER_MARGIN
          );
        }),
    [dividerX, savedDividerX, width]
  );

  const leftImageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: leftTranslateX.value },
      { translateY: leftTranslateY.value },
      { scale: leftScale.value },
    ],
  }));

  const rightImageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: rightTranslateX.value },
      { translateY: rightTranslateY.value },
      { scale: rightScale.value },
    ],
  }));

  const leftClipStyle = useAnimatedStyle(() => ({
    width: dividerX.value,
  }));

  const dividerHandleStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dividerX.value - HANDLE_HIT_WIDTH / 2 }],
  }));

  const handleImageLoad = useCallback((targetPhotoId: number, event: ImageLoadEventData) => {
    const sourceWidth = event.source?.width;
    const sourceHeight = event.source?.height;
    if (sourceWidth > 0 && sourceHeight > 0) {
      setMeasuredDimensions((prev) => {
        const existing = prev[targetPhotoId];
        if (existing && existing.width === sourceWidth && existing.height === sourceHeight) {
          return prev;
        }
        return { ...prev, [targetPhotoId]: { width: sourceWidth, height: sourceHeight } };
      });
    }
  }, []);

  const leftAnnotations = leftPhoto ? annotationsByPhoto[leftPhoto.id] ?? [] : [];
  const rightAnnotations = rightPhoto ? annotationsByPhoto[rightPhoto.id] ?? [] : [];
  const hasAnyAnnotations = leftAnnotations.length > 0 || rightAnnotations.length > 0;

  const leftImageRect = useMemo(() => {
    const measured = leftPhoto ? measuredDimensions[leftPhoto.id] : undefined;
    return computeContainedImageRect(
      width,
      height,
      leftPhoto?.width ?? measured?.width,
      leftPhoto?.height ?? measured?.height
    );
  }, [height, leftPhoto, measuredDimensions, width]);

  const rightImageRect = useMemo(() => {
    const measured = rightPhoto ? measuredDimensions[rightPhoto.id] : undefined;
    return computeContainedImageRect(
      width,
      height,
      rightPhoto?.width ?? measured?.width,
      rightPhoto?.height ?? measured?.height
    );
  }, [height, measuredDimensions, rightPhoto, width]);

  const isLeftActive = activeSide === 'left' || activeSide === 'both';
  const isRightActive = activeSide === 'right' || activeSide === 'both';

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {loading ? (
        <View style={styles.centeredState}>
          <ActivityIndicator size="large" color="#ffffff" />
        </View>
      ) : !leftPhoto || !rightPhoto ? (
        <View style={styles.centeredState}>
          <Text style={styles.emptyText}>Não foi possível carregar as duas fotos selecionadas.</Text>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.emptyBackButton, pressed && styles.pressed]}
          >
            <Text style={styles.emptyBackText}>Voltar</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.stage}>
          {/* Área principal com gestos de pinça/arrastar em tela cheia para o lado selecionado */}
          <GestureDetector gesture={stageGesture}>
            <View style={styles.stage}>
              {/* Camada de fundo: imagem da DIREITA (Depois) */}
              <View style={[styles.imageFrame, { width, height }]}>
                <Animated.View style={[styles.imageFrame, { width, height }, rightImageStyle]}>
                  <SecureImage
                    uri={rightPhoto.uri}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                    onLoad={(event) => handleImageLoad(rightPhoto.id, event)}
                  />
                  <PhotoAnnotationsOverlay
                    annotations={rightAnnotations}
                    imageRect={rightImageRect}
                    visible={showAnnotations}
                    interactive={false}
                    zoomScale={rightScale}
                  />
                </Animated.View>
              </View>

              {/* Camada recortada à esquerda do separador: imagem da ESQUERDA (Antes) */}
              <Animated.View style={[styles.leftClipContainer, leftClipStyle]}>
                <Animated.View style={[styles.imageFrame, { width, height }, leftImageStyle]}>
                  <SecureImage
                    uri={leftPhoto.uri}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                    onLoad={(event) => handleImageLoad(leftPhoto.id, event)}
                  />
                  <PhotoAnnotationsOverlay
                    annotations={leftAnnotations}
                    imageRect={leftImageRect}
                    visible={showAnnotations}
                    interactive={false}
                    zoomScale={leftScale}
                  />
                </Animated.View>
              </Animated.View>
            </View>
          </GestureDetector>

          {/* Separador vertical arrastável (acima da área de zoom) */}
          <GestureDetector gesture={dividerGesture}>
            <Animated.View
              style={[styles.dividerHitArea, dividerHandleStyle]}
              accessibilityRole="adjustable"
              accessibilityLabel="Separador de comparação"
            >
              <View style={styles.dividerLine} />
              <View style={styles.dividerKnob}>
                <AppIcon name="chevron.left.chevron.right" size={16} color="#000000" />
              </View>
            </Animated.View>
          </GestureDetector>

          {/* Selos flutuantes (Antes / Depois) indicando qual imagem está ativa para zoom */}
          <View
            pointerEvents="box-none"
            style={[styles.cornerBadgesRow, { top: safeAreaInsets.top + 68 }]}
          >
            <Pressable
              onPress={() => selectSide('left')}
              style={[styles.sideBadge, isLeftActive && styles.sideBadgeActive]}
            >
              <Text style={styles.sideBadgeTitle}>Antes</Text>
              <Text style={styles.sideBadgeMeta}>
                {formatShortDate(leftPhoto.createdAt)} • {leftZoomLabel.toFixed(1)}x
              </Text>
              {Boolean(leftPhoto.woundSize?.trim()) && (
                <Text style={styles.sideBadgeMeta} numberOfLines={1}>
                  {leftPhoto.woundSize?.trim()}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => selectSide('right')}
              style={[
                styles.sideBadge,
                styles.sideBadgeRight,
                isRightActive && styles.sideBadgeActive,
              ]}
            >
              <Text style={styles.sideBadgeTitle}>Depois</Text>
              <Text style={styles.sideBadgeMeta}>
                {formatShortDate(rightPhoto.createdAt)} • {rightZoomLabel.toFixed(1)}x
              </Text>
              {Boolean(rightPhoto.woundSize?.trim()) && (
                <Text style={styles.sideBadgeMeta} numberOfLines={1}>
                  {rightPhoto.woundSize?.trim()}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {/* Barra superior */}
      <View
        pointerEvents="box-none"
        style={[styles.topOverlay, { paddingTop: safeAreaInsets.top + Spacing.two }]}
      >
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Voltar para o álbum"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <AppIcon name="chevron.left" size={22} color="#ffffff" />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Comparar Fotos</Text>
          {Boolean(albumName) && (
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {albumName}
            </Text>
          )}
        </View>

        <View style={styles.headerActions}>
          {leftPhoto && rightPhoto && (
            <>
              {hasAnyAnnotations && (
                <Pressable
                  onPress={() => setShowAnnotations((visible) => !visible)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showAnnotations ? 'Ocultar marcações' : 'Mostrar marcações'
                  }
                  style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                >
                  <AppIcon
                    name={showAnnotations ? 'eye' : 'eye.slash'}
                    size={18}
                    color="#ffffff"
                  />
                </Pressable>
              )}

              <Pressable
                onPress={handleSwapPhotos}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Inverter lado das fotos"
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              >
                <AppIcon name="arrow.left.arrow.right" size={18} color="#ffffff" />
              </Pressable>

              <Pressable
                onPress={handleResetAll}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Resetar zoom e separador"
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              >
                <AppIcon name="arrow.counterclockwise" size={18} color="#ffffff" />
              </Pressable>
            </>
          )}
        </View>
      </View>

      {/* Barra inferior com seletor de alvo do zoom (Antes / Depois / Ambas) + botões rápidos */}
      {leftPhoto && rightPhoto && (
        <View
          style={[styles.bottomOverlay, { paddingBottom: safeAreaInsets.bottom + Spacing.three }]}
        >
          <View style={styles.segmentedControl}>
            {(
              [
                { key: 'left', label: 'Zoom: Antes' },
                { key: 'right', label: 'Zoom: Depois' },
                { key: 'both', label: 'Ambas' },
              ] as const
            ).map((option) => {
              const selected = activeSide === option.key;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => selectSide(option.key)}
                  style={[styles.segmentButton, selected && styles.segmentButtonActive]}
                >
                  <Text
                    style={[styles.segmentButtonText, selected && styles.segmentButtonTextActive]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.zoomControlsRow}>
            <View style={styles.zoomGroup}>
              <Text style={styles.zoomGroupLabel}>Antes</Text>
              <View style={styles.zoomStepper}>
                <Pressable
                  onPress={() => handleStepZoom('left', -ZOOM_STEP)}
                  disabled={leftZoomLabel <= MIN_SCALE}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir zoom da foto da esquerda"
                  style={({ pressed }) => [
                    styles.zoomButton,
                    leftZoomLabel <= MIN_SCALE && styles.zoomButtonDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.zoomButtonText}>−</Text>
                </Pressable>
                <Text style={styles.zoomValue}>{leftZoomLabel.toFixed(1)}x</Text>
                <Pressable
                  onPress={() => handleStepZoom('left', ZOOM_STEP)}
                  disabled={leftZoomLabel >= MAX_SCALE}
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar zoom da foto da esquerda"
                  style={({ pressed }) => [
                    styles.zoomButton,
                    leftZoomLabel >= MAX_SCALE && styles.zoomButtonDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.zoomButtonText}>+</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.zoomDivider} />

            <View style={styles.zoomGroup}>
              <Text style={styles.zoomGroupLabel}>Depois</Text>
              <View style={styles.zoomStepper}>
                <Pressable
                  onPress={() => handleStepZoom('right', -ZOOM_STEP)}
                  disabled={rightZoomLabel <= MIN_SCALE}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir zoom da foto da direita"
                  style={({ pressed }) => [
                    styles.zoomButton,
                    rightZoomLabel <= MIN_SCALE && styles.zoomButtonDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.zoomButtonText}>−</Text>
                </Pressable>
                <Text style={styles.zoomValue}>{rightZoomLabel.toFixed(1)}x</Text>
                <Pressable
                  onPress={() => handleStepZoom('right', ZOOM_STEP)}
                  disabled={rightZoomLabel >= MAX_SCALE}
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar zoom da foto da direita"
                  style={({ pressed }) => [
                    styles.zoomButton,
                    rightZoomLabel >= MAX_SCALE && styles.zoomButtonDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.zoomButtonText}>+</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  centeredState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  emptyText: {
    color: '#ffffff',
    fontSize: 15,
    textAlign: 'center',
    opacity: 0.85,
  },
  emptyBackButton: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  emptyBackText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  stage: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  imageFrame: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  leftClipContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  dividerHitArea: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: HANDLE_HIT_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  dividerLine: {
    width: 2.5,
    height: '100%',
    backgroundColor: '#ffffff',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 4,
    elevation: 6,
  },
  dividerKnob: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 8,
  },
  knobFallback: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '700',
  },
  cornerBadgesRow: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    flexDirection: 'row',
    justifyContent: 'space-between',
    zIndex: 15,
  },
  sideBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  sideBadgeActive: {
    borderColor: '#036259',
    backgroundColor: 'rgba(10, 126, 164, 0.45)',
  },
  sideBadgeRight: {
    alignItems: 'flex-end',
  },
  sideBadgeTitle: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  sideBadgeMeta: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 11,
    marginTop: 1,
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    zIndex: 20,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: Spacing.two,
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  headerSubtitle: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 12,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  iconFallback: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 20,
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: Spacing.two,
    paddingHorizontal: Spacing.three,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    gap: Spacing.two,
    zIndex: 20,
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  segmentButton: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentButtonActive: {
    backgroundColor: '#036259',
  },
  segmentButtonText: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 12,
    fontWeight: '600',
  },
  segmentButtonTextActive: {
    color: '#ffffff',
  },
  zoomControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  zoomGroup: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  zoomGroupLabel: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  zoomStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  zoomButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomButtonDisabled: {
    opacity: 0.3,
  },
  zoomButtonText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 20,
  },
  zoomValue: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
    minWidth: 36,
    textAlign: 'center',
  },
  zoomDivider: {
    width: StyleSheet.hairlineWidth,
    height: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    marginHorizontal: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
