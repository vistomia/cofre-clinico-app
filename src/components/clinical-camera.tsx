import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AvailableLenses,
  CameraType,
  CameraView,
  FlashMode,
  FocusMode,
  LensInfo,
  useCameraPermissions,
} from 'expo-camera';
import * as Device from 'expo-device';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Alert,
  type LayoutChangeEvent,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette } from '@/constants/theme';

type ClinicalFlashMode = Extract<FlashMode, 'off' | 'on' | 'auto'>;

const FLASH_CYCLE: ClinicalFlashMode[] = ['off', 'on', 'auto'];

const FLASH_LABELS: Record<ClinicalFlashMode, string> = {
  off: 'Off',
  on: 'On',
  auto: 'Auto',
};

const FLASH_SYMBOLS = {
  off: 'bolt.slash.fill',
  on: 'bolt.fill',
  auto: 'bolt.badge.a.fill',
} as const;

const FOCUS_RETICLE_SIZE = 68;

const ZOOM_STEPS = 40; // 1.0x até 5.0x em passos de 0.1x
const ZOOM_TICK_SPACING = 12;
const ZOOM_TRACK_WIDTH = ZOOM_STEPS * ZOOM_TICK_SPACING;
const ZOOM_DIAL_WIDTH = 248;
const ZOOM_DIAL_SIDE_PADDING = (ZOOM_DIAL_WIDTH - ZOOM_TICK_SPACING) / 2;
const ZOOM_TICKS = Array.from({ length: ZOOM_STEPS + 1 }, (_, index) => index);
const ZOOM_MAJOR_MARKS = [0, 10, 20, 30, 40];

interface FocusPointState {
  id: number;
  x: number;
  y: number;
  status: 'focusing' | 'locked';
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function snapZoomToStep(rawZoom: number): number {
  const stepIndex = clamp(Math.round(rawZoom * ZOOM_STEPS), 0, ZOOM_STEPS);
  return stepIndex / ZOOM_STEPS;
}

export interface CapturedPhotoMetadata {
  width?: number;
  height?: number;
  cameraInfo?: string;
}

export interface ClinicalCameraBatchItem {
  id: string;
  tempUri: string;
}

export interface ClinicalCameraProps {
  /** Legenda exibida no visor (ex: nome do álbum). */
  caption?: string;
  /** Callback chamado com a URI temporária da foto capturada (sem EXIF) e metadados da câmera. */
  onPhotoCaptured: (tempUri: string, metadata?: CapturedPhotoMetadata) => Promise<void> | void;
  /** Se informado, exibe o botão de fechar (X) no canto superior esquerdo. */
  onClose?: () => void;
  /** Indica que a câmera está renderizada dentro da tela de abas principais (ajusta espaçamento). */
  inTabScreen?: boolean;
  /** Espaçamento extra opcional na base. */
  bottomOffset?: number;
  /** Lista de fotos capturadas no lote atual para revisão/remoção antes de salvar. */
  capturedPhotos?: ClinicalCameraBatchItem[];
  /** Remove uma foto específica do lote antes de salvar. */
  onRemovePhoto?: (id: string) => void;
  /** Abre a revisão em tela cheia das fotos capturadas. */
  onReviewPhotos?: (initialIndex?: number) => void;
  /** Avança para salvar o lote atual de fotos. */
  onSaveBatch?: () => void;
  /** Texto customizado para o botão de salvar o lote. */
  saveButtonLabel?: string;
  /** Indica se o salvamento em lote está em andamento. */
  isSavingBatch?: boolean;
}

export function ClinicalCamera({
  caption,
  onPhotoCaptured,
  onClose,
  inTabScreen = false,
  bottomOffset = 0,
  capturedPhotos,
  onRemovePhoto,
  onReviewPhotos,
  onSaveBatch,
  saveButtonLabel,
  isSavingBatch = false,
}: ClinicalCameraProps) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();

  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<ClinicalFlashMode>('off');
  const [showGrid, setShowGrid] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [autofocus, setAutofocus] = useState<FocusMode>('off');
  const [availableLenses, setAvailableLenses] = useState<LensInfo[]>([]);
  const [selectedLens, setSelectedLens] = useState<string | undefined>(undefined);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [focusPoint, setFocusPoint] = useState<FocusPointState | null>(null);

  const cameraRef = useRef<CameraView>(null);
  const batchScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const zoomScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const isPinchingRef = useRef(false);
  const zoomRef = useRef(zoom);
  const facingRef = useRef(facing);
  const autofocusRef = useRef(autofocus);
  const isCapturingRef = useRef(isCapturing);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    facingRef.current = facing;
  }, [facing]);

  useEffect(() => {
    autofocusRef.current = autofocus;
  }, [autofocus]);

  useEffect(() => {
    isCapturingRef.current = isCapturing;
  }, [isCapturing]);

  const pinchStartZoomRef = useRef(0);
  const viewfinderSizeRef = useRef({ width: 0, height: 0 });

  const focusTriggerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reticleOpacity = useSharedValue(0);
  const reticleScale = useSharedValue(1.35);

  const reticleAnimatedStyle = useAnimatedStyle(() => ({
    opacity: reticleOpacity.value,
    transform: [{ scale: reticleScale.value }],
  }));

  const clearFocusTimers = useCallback(() => {
    if (focusTriggerTimerRef.current) {
      clearTimeout(focusTriggerTimerRef.current);
      focusTriggerTimerRef.current = null;
    }
    if (focusConfirmTimerRef.current) {
      clearTimeout(focusConfirmTimerRef.current);
      focusConfirmTimerRef.current = null;
    }
    if (focusResetTimerRef.current) {
      clearTimeout(focusResetTimerRef.current);
      focusResetTimerRef.current = null;
    }
    if (focusHideTimerRef.current) {
      clearTimeout(focusHideTimerRef.current);
      focusHideTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearFocusTimers();
      cancelAnimation(reticleOpacity);
      cancelAnimation(reticleScale);
    };
  }, [clearFocusTimers, reticleOpacity, reticleScale]);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => {
        setIsScreenFocused(false);
      };
    }, [])
  );

  const pickPreferredLens = useCallback((lenses: LensInfo[], current?: string) => {
    if (lenses.length === 0) return undefined;

    if (current && lenses.some((l) => l.deviceType === current)) {
      return current;
    }

    const wideLens = lenses.find(
      (l) =>
        l.deviceType.includes('WideAngle') &&
        !l.deviceType.includes('Dual') &&
        !l.deviceType.includes('Triple')
    );

    return wideLens?.deviceType ?? lenses[0]?.deviceType;
  }, []);

  const syncAvailableLenses = useCallback(async () => {
    if (Platform.OS !== 'ios' || !cameraRef.current) return;
    try {
      const lenses = await cameraRef.current.getAvailableLensesAsync();
      setAvailableLenses(lenses);
      setSelectedLens((current) => pickPreferredLens(lenses, current));
    } catch {
      // Dispositivos/simuladores sem suporte a múltiplas lentes
    }
  }, [pickPreferredLens]);

  const handleAvailableLensesChanged = useCallback(
    (event: AvailableLenses) => {
      const lenses = event.lenses ?? [];
      setAvailableLenses(lenses);
      setSelectedLens((current) => pickPreferredLens(lenses, current));
    },
    [pickPreferredLens]
  );

  const handleCameraReady = useCallback(() => {
    setIsCameraReady(true);
    void syncAvailableLenses();
  }, [syncAvailableLenses]);

  const handleCycleFlash = useCallback(() => {
    setFlash((current) => {
      const nextIndex = (FLASH_CYCLE.indexOf(current) + 1) % FLASH_CYCLE.length;
      return FLASH_CYCLE[nextIndex];
    });
  }, []);

  const handleToggleFacing = useCallback(() => {
    clearFocusTimers();
    setFocusPoint(null);
    setAutofocus('off');
    reticleOpacity.value = 0;

    const nextFacing: CameraType = facingRef.current === 'back' ? 'front' : 'back';
    setIsCameraReady(false);
    zoomRef.current = 0;
    setZoom(0);
    zoomScrollRef.current?.scrollTo({ x: 0, animated: false });
    setSelectedLens(undefined);
    setAvailableLenses([]);
    setFacing(nextFacing);
  }, [clearFocusTimers, reticleOpacity]);

  const handleToggleGrid = useCallback(() => {
    setShowGrid((current) => !current);
  }, []);

  const handleZoomScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isPinchingRef.current || isCapturingRef.current) return;
    const offsetX = event.nativeEvent.contentOffset.x;
    const nextZoom = snapZoomToStep(offsetX / ZOOM_TRACK_WIDTH);
    if (nextZoom !== zoomRef.current) {
      zoomRef.current = nextZoom;
      setZoom(nextZoom);
    }
  }, []);

  const handleJumpToZoom = useCallback((targetZoom: number) => {
    if (isCapturingRef.current) return;
    const snapped = snapZoomToStep(targetZoom);
    zoomRef.current = snapped;
    setZoom(snapped);
    zoomScrollRef.current?.scrollTo({
      x: snapped * ZOOM_TRACK_WIDTH,
      animated: true,
    });
  }, []);

  const handleRequestPermission = useCallback(async () => {
    if (permission && !permission.canAskAgain) {
      await Linking.openSettings();
      return;
    }
    await requestPermission();
  }, [permission, requestPermission]);

  const handleTapToFocus = useCallback(
    (tapX: number, tapY: number) => {
      if (isCapturingRef.current) return;

      const { width, height } = viewfinderSizeRef.current;
      const half = FOCUS_RETICLE_SIZE / 2 + 8;
      const clampedX = width > half * 2 ? clamp(tapX, half, width - half) : tapX;
      const clampedY = height > half * 2 ? clamp(tapY, half, height - half) : tapY;

      clearFocusTimers();

      const pointId = Date.now();
      setFocusPoint({
        id: pointId,
        x: clampedX,
        y: clampedY,
        status: 'focusing',
      });

      cancelAnimation(reticleOpacity);
      cancelAnimation(reticleScale);
      reticleOpacity.value = 0;
      reticleScale.value = 1.35;

      reticleOpacity.value = withSequence(
        withTiming(1, { duration: 140 }),
        withDelay(1000, withTiming(0, { duration: 280 }))
      );
      reticleScale.value = withSequence(
        withTiming(1, { duration: 180 }),
        withTiming(0.92, { duration: 120 }),
        withTiming(1, { duration: 120 })
      );

      // Força um novo ciclo de autofoco nativo no Android (CameraX) e iOS (AVFoundation)
      if (autofocusRef.current === 'on') {
        setAutofocus('off');
        focusTriggerTimerRef.current = setTimeout(() => {
          setAutofocus('on');
        }, 45);
      } else {
        setAutofocus('on');
      }

      focusConfirmTimerRef.current = setTimeout(() => {
        setFocusPoint((current) =>
          current && current.id === pointId ? { ...current, status: 'locked' } : current
        );
      }, 420);

      focusResetTimerRef.current = setTimeout(() => {
        setAutofocus('off');
      }, 1750);

      focusHideTimerRef.current = setTimeout(() => {
        setFocusPoint((current) => (current && current.id === pointId ? null : current));
      }, 1500);
    },
    [clearFocusTimers, reticleOpacity, reticleScale]
  );

  const viewfinderGesture = useMemo(() => {
    const pinchGesture = Gesture.Pinch()
      .runOnJS(true)
      .onBegin(() => {
        isPinchingRef.current = true;
        pinchStartZoomRef.current = zoomRef.current;
      })
      .onUpdate((event) => {
        if (event.scale <= 0) return;
        const delta = Math.log2(event.scale) * 0.45;
        const nextZoom = snapZoomToStep(pinchStartZoomRef.current + delta);
        if (nextZoom !== zoomRef.current) {
          zoomRef.current = nextZoom;
          setZoom(nextZoom);
          zoomScrollRef.current?.scrollTo({
            x: nextZoom * ZOOM_TRACK_WIDTH,
            animated: false,
          });
        }
      })
      .onFinalize(() => {
        isPinchingRef.current = false;
      });

    const tapGesture = Gesture.Tap()
      .runOnJS(true)
      .maxDuration(260)
      .maxDistance(14)
      .onEnd((event, success) => {
        if (success) {
          handleTapToFocus(event.x, event.y);
        }
      });

    return Gesture.Exclusive(pinchGesture, tapGesture);
  }, [handleTapToFocus]);

  const handleViewfinderLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    viewfinderSizeRef.current = { width, height };
  }, []);

  const activeLensInfo = useMemo(
    () => availableLenses.find((l) => l.deviceType === selectedLens),
    [availableLenses, selectedLens]
  );

  const zoomDisplayLabel = useMemo(() => {
    const effective = 1 + zoom * 4;
    return `${effective.toFixed(1)}x`;
  }, [zoom]);

  const handleCapture = useCallback(async () => {
    if (!cameraRef.current || !isCameraReady || isCapturing) return;

    try {
      setIsCapturing(true);

      // Captura sem metadados EXIF (LGPD) e sem salvar na galeria do aparelho.
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        exif: false,
        shutterSound: true,
      });

      if (!photo?.uri) {
        throw new Error('Não foi possível obter a imagem capturada.');
      }

      const cameraParts = [
        Device.modelName || Device.deviceName || null,
        facing === 'back' ? 'Traseira' : 'Frontal',
        activeLensInfo?.localizedName || null,
        `Zoom ${zoomDisplayLabel}`,
        `Flash ${FLASH_LABELS[flash]}`,
      ].filter(Boolean);

      await onPhotoCaptured(photo.uri, {
        width: photo.width,
        height: photo.height,
        cameraInfo: cameraParts.join(' • '),
      });
    } catch (error) {
      console.error('Erro ao capturar foto clínica:', error);
      Alert.alert(
        'Erro na captura',
        'Não foi possível capturar a foto clínica. Tente novamente.'
      );
    } finally {
      setIsCapturing(false);
    }
  }, [
    activeLensInfo?.localizedName,
    facing,
    flash,
    isCameraReady,
    isCapturing,
    onPhotoCaptured,
    zoomDisplayLabel,
  ]);

  // No Android com NativeTabs, a aba já aplica SafeAreaView na base acima da barra de navegação.
  // No iOS com NativeTabs, insets.bottom já contempla a altura da tab bar + home indicator.
  const resolvedBottomPadding = useMemo(() => {
    if (inTabScreen) {
      if (Platform.OS === 'android') {
        return 14 + bottomOffset;
      }
      if (Platform.OS === 'ios') {
        return Math.max(insets.bottom, 50) + 12 + bottomOffset;
      }
      return 16 + bottomOffset;
    }
    return Math.max(insets.bottom, 18) + 12 + bottomOffset;
  }, [bottomOffset, inTabScreen, insets.bottom]);

  const resolvedTopPadding = Math.max(insets.top, 12) + 8;

  if (!permission) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style="dark" />
        <View style={styles.loadingIconWrap}>
          <ActivityIndicator size="large" color={AppPalette.primary} />
        </View>
        <Text style={styles.loadingText}>Preparando câmera clínica...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View
        style={[
          styles.permissionContainer,
          {
            paddingTop: resolvedTopPadding,
            paddingBottom: resolvedBottomPadding + 16,
          },
        ]}
      >
        <StatusBar style="dark" />
        {onClose && (
          <View style={styles.permissionHeader}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.permissionCloseButton,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Fechar câmera"
            >
              <AppIcon name="xmark" size={19} color={AppPalette.primary} />
            </Pressable>
          </View>
        )}

        <View style={styles.permissionBody}>
          <View style={styles.permissionIconBadge}>
            <AppIcon name="camera.fill" size={40} color={AppPalette.primary} />
          </View>
          <Text style={styles.permissionTitle}>Acesso à Câmera Necessário</Text>
          <Text style={styles.permissionDescription}>
            O Cofre Clínico precisa da câmera para registrar fotos clínicas diretamente no
            armazenamento seguro do aplicativo, sem salvar na galeria do dispositivo.
          </Text>
          <Pressable
            onPress={handleRequestPermission}
            style={({ pressed }) => [styles.permissionButton, pressed && styles.buttonPressed]}
          >
            <Text style={styles.permissionButtonText}>
              {permission.canAskAgain ? 'Permitir Acesso à Câmera' : 'Abrir Configurações'}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const isFlashHighlighted = flash === 'on' || flash === 'auto';
  const batchCount = capturedPhotos?.length ?? 0;
  const hasBatchPhotos = batchCount > 0;
  const latestBatchPhoto = hasBatchPhotos && capturedPhotos ? capturedPhotos[batchCount - 1] : null;
  const resolvedSaveLabel = saveButtonLabel ?? 'Salvar';

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Visor em Tela Cheia */}
      <GestureDetector gesture={viewfinderGesture}>
        <View style={styles.cameraStage} onLayout={handleViewfinderLayout}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing={facing}
            mode="picture"
            active={isScreenFocused}
            flash={flash}
            enableTorch={false}
            zoom={zoom}
            autofocus={autofocus}
            selectedLens={Platform.OS === 'ios' ? selectedLens : undefined}
            animateShutter
            onCameraReady={handleCameraReady}
            onAvailableLensesChanged={handleAvailableLensesChanged}
            onMountError={(event) => {
              console.error('Erro ao inicializar câmera:', event.message);
              Alert.alert('Erro na câmera', 'Não foi possível iniciar a câmera do dispositivo.');
            }}
          />

          {/* Grade 3x3 translúcida + mira central clínica (opcional) */}
          {showGrid && (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <View style={[styles.gridLineHorizontal, { top: '33.33%' }]} />
              <View style={[styles.gridLineHorizontal, { top: '66.66%' }]} />
              <View style={[styles.gridLineVertical, { left: '33.33%' }]} />
              <View style={[styles.gridLineVertical, { left: '66.66%' }]} />
              <View style={styles.centerCrosshair}>
                <View style={styles.centerCrosshairH} />
                <View style={styles.centerCrosshairV} />
              </View>
            </View>
          )}

          {/* Retículo animado de toque para focar */}
          {focusPoint && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.focusReticle,
                {
                  left: focusPoint.x - FOCUS_RETICLE_SIZE / 2,
                  top: focusPoint.y - FOCUS_RETICLE_SIZE / 2,
                },
                reticleAnimatedStyle,
              ]}
            >
              <View style={[styles.focusCorner, styles.focusCornerTL]} />
              <View style={[styles.focusCorner, styles.focusCornerTR]} />
              <View style={[styles.focusCorner, styles.focusCornerBL]} />
              <View style={[styles.focusCorner, styles.focusCornerBR]} />
              <View
                style={[
                  styles.focusCenterDot,
                  focusPoint.status === 'locked' && styles.focusCenterDotLocked,
                ]}
              />
            </Animated.View>
          )}
        </View>
      </GestureDetector>

      {/* Gradiente superior sutil para legibilidade dos controles */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0, 0, 0, 0.52)', 'rgba(0, 0, 0, 0)']}
        style={[styles.topScrim, { height: resolvedTopPadding + 68 }]}
      />

      {/* Barra Superior Flutuante */}
      <View
        pointerEvents="box-none"
        style={[styles.topOverlay, { paddingTop: resolvedTopPadding }]}
      >
        <View style={styles.topLeftGroup}>
          {onClose && (
            <Pressable
              onPress={onClose}
              disabled={isCapturing}
              style={({ pressed }) => [styles.overlayIconButton, pressed && styles.buttonPressed]}
              accessibilityRole="button"
              accessibilityLabel="Fechar câmera"
            >
              <AppIcon name="xmark" size={18} color="#ffffff" />
            </Pressable>
          )}

          {Boolean(caption) && (
            <View style={styles.captionPill}>
              <Text style={styles.captionText} numberOfLines={1}>
                {caption}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.topRightGroup}>
          <Pressable
            onPress={handleCycleFlash}
            disabled={isCapturing}
            style={({ pressed }) => [
              styles.overlayIconButton,
              isFlashHighlighted && styles.overlayIconButtonActive,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Flash: ${FLASH_LABELS[flash]}`}
          >
            <AppIcon name={FLASH_SYMBOLS[flash]} size={18} color="#ffffff" />
          </Pressable>

          <Pressable
            onPress={handleToggleGrid}
            disabled={isCapturing}
            style={({ pressed }) => [
              styles.overlayIconButton,
              showGrid && styles.overlayIconButtonActive,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              showGrid ? 'Ocultar grade de alinhamento' : 'Mostrar grade de alinhamento'
            }
          >
            <AppIcon name="grid" size={18} color="#ffffff" />
          </Pressable>
        </View>
      </View>

      {/* Gradiente inferior sutil para os controles de disparo */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.72)']}
        style={[
          styles.bottomScrim,
          { height: resolvedBottomPadding + (hasBatchPhotos ? 225 : 165) },
        ]}
      />

      {/* Controles Inferiores Flutuantes */}
      <View
        pointerEvents="box-none"
        style={[styles.bottomOverlay, { paddingBottom: resolvedBottomPadding }]}
      >
        {/* Bandeja compacta de lote (visível apenas após capturar fotos) */}
        {hasBatchPhotos && capturedPhotos && (
          <View style={styles.batchTray}>
            <ScrollView
              ref={batchScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.batchThumbTrack}
              onContentSizeChange={() => batchScrollRef.current?.scrollToEnd({ animated: true })}
            >
              {capturedPhotos.map((item, index) => (
                <View key={item.id} style={styles.batchThumbCard}>
                  <Pressable
                    onPress={() => onReviewPhotos?.(index)}
                    disabled={isSavingBatch}
                    style={({ pressed }) => [
                      StyleSheet.absoluteFill,
                      pressed && styles.buttonPressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Visualizar foto ${index + 1}`}
                  >
                    <Image
                      source={{ uri: item.tempUri }}
                      style={styles.batchThumbImage}
                      contentFit="cover"
                    />
                  </Pressable>

                  {onRemovePhoto && (
                    <Pressable
                      onPress={() => onRemovePhoto(item.id)}
                      disabled={isSavingBatch}
                      hitSlop={6}
                      style={({ pressed }) => [
                        styles.batchRemoveButton,
                        pressed && styles.buttonPressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Remover foto ${index + 1}`}
                    >
                      <AppIcon name="xmark" size={10} color="#ffffff" />
                    </Pressable>
                  )}
                </View>
              ))}
            </ScrollView>

            {onSaveBatch && (
              <Pressable
                onPress={onSaveBatch}
                disabled={isSavingBatch || isCapturing}
                style={({ pressed }) => [
                  styles.saveBatchButton,
                  (isSavingBatch || isCapturing) && styles.disabledControl,
                  pressed && !isSavingBatch && styles.buttonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Salvar fotos capturadas"
              >
                {isSavingBatch ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <AppIcon name="checkmark" size={14} color="#ffffff" />
                    <Text style={styles.saveBatchText}>{resolvedSaveLabel}</Text>
                  </>
                )}
              </Pressable>
            )}
          </View>
        )}

        {/* Seletor de Zoom em Scroll */}
        <View style={styles.zoomDialSection}>
          <Pressable
            onPress={() => handleJumpToZoom(0)}
            disabled={zoom <= 0.005 || isCapturing}
            style={({ pressed }) => [
              styles.zoomReadoutPill,
              zoom > 0.005 && styles.zoomReadoutPillActive,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Zoom atual ${zoomDisplayLabel}. Toque para redefinir para 1x`}
          >
            <Text style={styles.zoomReadoutText}>{zoomDisplayLabel}</Text>
          </Pressable>

          <View style={styles.zoomDialFrame}>
            <ScrollView
              ref={zoomScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              bounces={false}
              overScrollMode="never"
              decelerationRate="fast"
              snapToInterval={ZOOM_TICK_SPACING}
              snapToAlignment="start"
              scrollEventThrottle={16}
              onScroll={handleZoomScroll}
              contentContainerStyle={styles.zoomDialTrack}
            >
              <View style={styles.zoomTicksRow}>
                {ZOOM_TICKS.map((step) => {
                  const isMajor = step % 10 === 0;
                  const isHalf = !isMajor && step % 5 === 0;

                  return (
                    <View key={step} style={styles.zoomTickSlot}>
                      <View
                        style={[
                          styles.zoomTickBar,
                          isMajor && styles.zoomTickBarMajor,
                          isHalf && styles.zoomTickBarHalf,
                        ]}
                      />
                    </View>
                  );
                })}
              </View>

              {ZOOM_MAJOR_MARKS.map((step) => {
                const label = `${1 + step / 10}x`;
                const centerX =
                  ZOOM_DIAL_SIDE_PADDING + step * ZOOM_TICK_SPACING + ZOOM_TICK_SPACING / 2;

                return (
                  <Pressable
                    key={step}
                    onPress={() => handleJumpToZoom(step / ZOOM_STEPS)}
                    disabled={isCapturing}
                    hitSlop={6}
                    style={[styles.zoomMajorLabelButton, { left: centerX - 16 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Ajustar zoom para ${label}`}
                  >
                    <Text style={styles.zoomTickLabel}>{label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Indicador central fixo */}
            <View pointerEvents="none" style={styles.zoomCenterNeedle} />
          </View>
        </View>

        {/* Linha Principal de Disparo */}
        <View style={styles.shutterRow}>
          <View style={styles.sideControlSlot}>
            {latestBatchPhoto && onReviewPhotos ? (
              <Pressable
                onPress={() => onReviewPhotos(batchCount - 1)}
                disabled={isSavingBatch}
                style={({ pressed }) => [
                  styles.batchStackButton,
                  pressed && styles.buttonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Revisar ${batchCount} fotos capturadas`}
              >
                <Image
                  source={{ uri: latestBatchPhoto.tempUri }}
                  style={styles.batchStackImage}
                  contentFit="cover"
                />
                <View style={styles.batchStackBadge}>
                  <Text style={styles.batchStackBadgeText}>{batchCount}</Text>
                </View>
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={handleCapture}
            disabled={!isCameraReady || isCapturing || isSavingBatch}
            accessibilityRole="button"
            accessibilityLabel="Capturar foto clínica"
            style={({ pressed }) => [
              styles.shutterOuterRing,
              (!isCameraReady || isCapturing || isSavingBatch) && styles.disabledControl,
              pressed && styles.shutterPressed,
            ]}
          >
            <View style={styles.shutterInnerCircle}>
              {isCapturing && <ActivityIndicator size="small" color={AppPalette.primary} />}
            </View>
          </Pressable>

          <View style={styles.sideControlSlot}>
            <Pressable
              onPress={handleToggleFacing}
              disabled={isCapturing}
              style={({ pressed }) => [
                styles.flipCameraButton,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Alternar câmera traseira e frontal"
            >
              <AppIcon
                name="arrow.triangle.2.circlepath.camera.fill"
                size={22}
                color="#ffffff"
              />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  cameraStage: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
  },

  /* Carregamento */
  loadingContainer: {
    flex: 1,
    backgroundColor: AppPalette.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  loadingIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: AppPalette.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },

  /* Grade e Foco */
  gridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  gridLineVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth * 2,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  centerCrosshair: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 18,
    height: 18,
    marginLeft: -9,
    marginTop: -9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCrosshairH: {
    position: 'absolute',
    width: 16,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
  },
  centerCrosshairV: {
    position: 'absolute',
    width: 1.5,
    height: 16,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
  },
  focusReticle: {
    position: 'absolute',
    width: FOCUS_RETICLE_SIZE,
    height: FOCUS_RETICLE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusCorner: {
    position: 'absolute',
    width: 15,
    height: 15,
    borderColor: '#ffffff',
  },
  focusCornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 6,
  },
  focusCornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 6,
  },
  focusCornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 6,
  },
  focusCornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 6,
  },
  focusCenterDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#ffffff',
  },
  focusCenterDotLocked: {
    backgroundColor: AppPalette.secondary,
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
  topLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  overlayIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  overlayIconButtonActive: {
    backgroundColor: AppPalette.primary,
    borderColor: AppPalette.primary,
  },
  captionPill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    maxWidth: 210,
  },
  captionText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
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
    paddingHorizontal: 20,
    gap: 14,
  },

  /* Bandeja de Captura em Lote */
  batchTray: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(10, 20, 19, 0.66)',
    borderRadius: 18,
    padding: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  batchThumbTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  batchThumbCard: {
    position: 'relative',
    width: 46,
    height: 46,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    backgroundColor: '#111111',
  },
  batchThumbImage: {
    width: '100%',
    height: '100%',
  },
  batchRemoveButton: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 20,
    height: 20,
    borderBottomLeftRadius: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.64)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBatchButton: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: AppPalette.primary,
  },
  saveBatchText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },

  /* Seletor de Zoom em Scroll */
  zoomDialSection: {
    alignItems: 'center',
    gap: 6,
  },
  zoomReadoutPill: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  zoomReadoutPillActive: {
    backgroundColor: AppPalette.primary,
    borderColor: AppPalette.primary,
  },
  zoomReadoutText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  zoomDialFrame: {
    width: ZOOM_DIAL_WIDTH,
    height: 44,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
  },
  zoomDialTrack: {
    paddingHorizontal: ZOOM_DIAL_SIDE_PADDING,
    height: 44,
    justifyContent: 'flex-start',
    paddingTop: 8,
  },
  zoomTicksRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 16,
  },
  zoomTickSlot: {
    width: ZOOM_TICK_SPACING,
    height: 16,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  zoomTickBar: {
    width: 1,
    height: 7,
    borderRadius: 0.5,
    backgroundColor: 'rgba(255, 255, 255, 0.36)',
  },
  zoomTickBarHalf: {
    width: 1.5,
    height: 11,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
  },
  zoomTickBarMajor: {
    width: 2,
    height: 15,
    borderRadius: 1,
    backgroundColor: '#ffffff',
  },
  zoomMajorLabelButton: {
    position: 'absolute',
    bottom: 4,
    width: 32,
    alignItems: 'center',
  },
  zoomTickLabel: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  zoomCenterNeedle: {
    position: 'absolute',
    left: ZOOM_DIAL_WIDTH / 2 - 1.25,
    top: 6,
    width: 2.5,
    height: 20,
    borderRadius: 1.25,
    backgroundColor: AppPalette.secondary,
  },

  /* Linha de Disparo */
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  sideControlSlot: {
    width: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flipCameraButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuterRing: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInnerCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPressed: {
    transform: [{ scale: 0.92 }],
    opacity: 0.9,
  },
  disabledControl: {
    opacity: 0.5,
  },
  batchStackButton: {
    width: 48,
    height: 48,
    borderRadius: 14,
    overflow: 'visible',
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#111111',
  },
  batchStackImage: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  batchStackBadge: {
    position: 'absolute',
    top: -7,
    right: -7,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 5,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#000000',
  },
  batchStackBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },

  /* Permissão */
  permissionContainer: {
    flex: 1,
    backgroundColor: AppPalette.background,
    paddingHorizontal: 24,
  },
  permissionHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  permissionCloseButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  permissionBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 12,
  },
  permissionIconBadge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: AppPalette.surfaceSelected,
  },
  permissionTitle: {
    color: AppPalette.text,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  permissionDescription: {
    color: AppPalette.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  permissionButton: {
    marginTop: 8,
    backgroundColor: AppPalette.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 16,
  },
  permissionButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },

  buttonPressed: {
    opacity: 0.72,
  },
});
