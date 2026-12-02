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
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Alert,
  type LayoutChangeEvent,
  Linking,
  Modal,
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
const VIEWFINDER_BG = '#061a18';
const VIEWFINDER_OVERLAY = 'rgba(6, 26, 24, 0.72)';
const VIEWFINDER_OVERLAY_SOFT = 'rgba(6, 26, 24, 0.56)';

interface ZoomPreset {
  id: string;
  label: string;
  zoom: number;
  lensDeviceType?: string;
}

interface FocusPointState {
  id: number;
  x: number;
  y: number;
  status: 'focusing' | 'locked';
}

const DEFAULT_ZOOM_PRESETS: ZoomPreset[] = [
  { id: '1x', label: '1x', zoom: 0 },
  { id: '2x', label: '2x', zoom: 0.25 },
  { id: '3x', label: '3x', zoom: 0.5 },
  { id: '5x', label: '5x', zoom: 1 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getLensShortLabel(lens: LensInfo, index: number): { label: string; order: number } {
  const type = lens.deviceType;
  if (type.includes('UltraWide')) {
    return { label: '0.5x', order: 1 };
  }
  if (type.includes('WideAngle') && !type.includes('Dual') && !type.includes('Triple')) {
    return { label: '1x', order: 2 };
  }
  if (type.includes('Telephoto')) {
    return { label: '2x', order: 3 };
  }
  if (type.includes('Triple')) {
    return { label: 'Auto', order: 0 };
  }
  if (type.includes('DualWide')) {
    return { label: 'Dual', order: 4 };
  }
  if (type.includes('Dual')) {
    return { label: 'Dual', order: 5 };
  }
  if (type.includes('TrueDepth')) {
    return { label: '1x', order: 2 };
  }
  return { label: `L${index + 1}`, order: 10 + index };
}

function getLensFriendlyInfo(lens: LensInfo): {
  title: string;
  subtitle: string;
  shortName: string;
} {
  const type = lens.deviceType;
  if (type.includes('UltraWide')) {
    return {
      title: 'Ultra-angular (0.5x)',
      subtitle: 'Campo amplo e fotos aproximadas',
      shortName: 'Ultra 0.5x',
    };
  }
  if (type.includes('WideAngle') && !type.includes('Dual') && !type.includes('Triple')) {
    return {
      title: 'Grande-angular (1x)',
      subtitle: 'Lente principal de alta definição',
      shortName: 'Principal',
    };
  }
  if (type.includes('Telephoto')) {
    return {
      title: 'Teleobjetiva (2x+)',
      subtitle: 'Zoom óptico para detalhes de lesões',
      shortName: 'Teleobjetiva',
    };
  }
  if (type.includes('Triple')) {
    return {
      title: 'Automática (Tripla)',
      subtitle: 'Alterna entre macro, principal e tele',
      shortName: 'Auto',
    };
  }
  if (type.includes('DualWide')) {
    return {
      title: 'Automática (Dupla)',
      subtitle: 'Alterna entre ultra-angular e principal',
      shortName: 'Auto',
    };
  }
  if (type.includes('Dual')) {
    return {
      title: 'Dupla (Principal + Tele)',
      subtitle: 'Combinação de lentes traseiras',
      shortName: 'Dupla',
    };
  }
  if (type.includes('TrueDepth')) {
    return {
      title: 'Frontal TrueDepth',
      subtitle: 'Câmera frontal de alta precisão',
      shortName: 'TrueDepth',
    };
  }
  if (type.includes('LiDAR')) {
    return {
      title: 'Lente com LiDAR',
      subtitle: 'Auxílio de profundidade e foco',
      shortName: 'LiDAR',
    };
  }
  return {
    title: lens.localizedName || 'Lente do dispositivo',
    subtitle: 'Lente disponível no aparelho',
    shortName: lens.localizedName || 'Padrão',
  };
}

function buildLensPresets(lenses: LensInfo[]): ZoomPreset[] {
  if (lenses.length === 0) return [];

  const physicalLenses = lenses.filter(
    (lens) =>
      lens.deviceType.includes('UltraWide') ||
      (lens.deviceType.includes('WideAngle') &&
        !lens.deviceType.includes('Dual') &&
        !lens.deviceType.includes('Triple')) ||
      lens.deviceType.includes('Telephoto')
  );

  const sourceLenses = physicalLenses.length > 0 ? physicalLenses : lenses;

  const seenLabels = new Set<string>();
  const mapped = sourceLenses
    .map((lens, index) => {
      const { label, order } = getLensShortLabel(lens, index);
      return {
        id: lens.deviceType,
        label,
        order,
        zoom: 0,
        lensDeviceType: lens.deviceType,
      };
    })
    .sort((a, b) => a.order - b.order)
    .filter((item) => {
      if (seenLabels.has(item.label)) return false;
      seenLabels.add(item.label);
      return true;
    });

  if (mapped.length === 1) {
    return [
      mapped[0],
      {
        id: `${mapped[0].id}-2x`,
        label: '2x',
        zoom: 0.25,
        lensDeviceType: mapped[0].lensDeviceType,
      },
      {
        id: `${mapped[0].id}-3x`,
        label: '3x',
        zoom: 0.5,
        lensDeviceType: mapped[0].lensDeviceType,
      },
    ];
  }

  return mapped;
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
  /** Indica que a câmera está renderizada dentro da tela de abas principais (ajusta proporções e espaçamento). */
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
  const [showGrid, setShowGrid] = useState(true);
  const [zoom, setZoom] = useState(0);
  const [autofocus, setAutofocus] = useState<FocusMode>('off');
  const [availableLenses, setAvailableLenses] = useState<LensInfo[]>([]);
  const [lensesByFacing, setLensesByFacing] = useState<Record<CameraType, LensInfo[]>>({
    back: [],
    front: [],
  });
  const [selectedLens, setSelectedLens] = useState<string | undefined>(undefined);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isCameraPickerVisible, setIsCameraPickerVisible] = useState(false);
  const [focusPoint, setFocusPoint] = useState<FocusPointState | null>(null);
  const [showFocusHint, setShowFocusHint] = useState(true);

  const cameraRef = useRef<CameraView>(null);
  const batchScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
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
  const zoomSliderWidthRef = useRef(0);
  const pendingLensRef = useRef<string | undefined>(undefined);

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
    const hintTimer = setTimeout(() => {
      setShowFocusHint(false);
    }, 4500);
    return () => {
      clearTimeout(hintTimer);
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
        setIsCameraPickerVisible(false);
      };
    }, [])
  );

  const pickPreferredLens = useCallback((lenses: LensInfo[], current?: string) => {
    if (lenses.length === 0) return undefined;

    if (pendingLensRef.current && lenses.some((l) => l.deviceType === pendingLensRef.current)) {
      const target = pendingLensRef.current;
      pendingLensRef.current = undefined;
      return target;
    }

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
      const activeFacing = facingRef.current;
      setAvailableLenses(lenses);
      setLensesByFacing((prev) => ({ ...prev, [activeFacing]: lenses }));
      setSelectedLens((current) => pickPreferredLens(lenses, current));
    } catch {
      // Dispositivos/simuladores sem suporte a múltiplas lentes
    }
  }, [pickPreferredLens]);

  const handleAvailableLensesChanged = useCallback(
    (event: AvailableLenses) => {
      const lenses = event.lenses ?? [];
      const activeFacing = facingRef.current;
      setAvailableLenses(lenses);
      setLensesByFacing((prev) => ({ ...prev, [activeFacing]: lenses }));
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

  const switchCameraDevice = useCallback(
    (nextFacing: CameraType, nextLensDeviceType?: string) => {
      clearFocusTimers();
      setFocusPoint(null);
      setAutofocus('off');
      reticleOpacity.value = 0;

      if (nextFacing === facingRef.current) {
        if (Platform.OS === 'ios' && nextLensDeviceType !== undefined) {
          setSelectedLens(nextLensDeviceType);
          setZoom(0);
        }
        return;
      }

      setIsCameraReady(false);
      setZoom(0);
      pendingLensRef.current = nextLensDeviceType;
      setSelectedLens(nextLensDeviceType);
      setAvailableLenses(lensesByFacing[nextFacing] ?? []);
      setFacing(nextFacing);
    },
    [clearFocusTimers, lensesByFacing, reticleOpacity]
  );

  const handleToggleFacing = useCallback(() => {
    const nextFacing: CameraType = facingRef.current === 'back' ? 'front' : 'back';
    switchCameraDevice(nextFacing);
  }, [switchCameraDevice]);

  const handleToggleGrid = useCallback(() => {
    setShowGrid((current) => !current);
  }, []);

  const handleStepZoom = useCallback((delta: number) => {
    setZoom((current) => clamp(Number((current + delta).toFixed(2)), 0, 1));
  }, []);

  const handleSelectPreset = useCallback((preset: ZoomPreset) => {
    if (Platform.OS === 'ios' && preset.lensDeviceType) {
      setSelectedLens(preset.lensDeviceType);
    }
    setZoom(preset.zoom);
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
      setShowFocusHint(false);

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
        withDelay(1100, withTiming(0, { duration: 300 }))
      );
      reticleScale.value = withSequence(
        withTiming(1, { duration: 180 }),
        withTiming(0.92, { duration: 130 }),
        withTiming(1, { duration: 130 })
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

      // Retorna para foco contínuo após estabilizar para manter nitidez em movimentos clínicos
      focusResetTimerRef.current = setTimeout(() => {
        setAutofocus('off');
      }, 1750);

      focusHideTimerRef.current = setTimeout(() => {
        setFocusPoint((current) => (current && current.id === pointId ? null : current));
      }, 1600);
    },
    [clearFocusTimers, reticleOpacity, reticleScale]
  );

  const viewfinderGesture = useMemo(() => {
    const pinchGesture = Gesture.Pinch()
      .runOnJS(true)
      .onBegin(() => {
        pinchStartZoomRef.current = zoomRef.current;
      })
      .onUpdate((event) => {
        const delta = (event.scale - 1) * 0.38;
        const nextZoom = clamp(pinchStartZoomRef.current + delta, 0, 1);
        setZoom(nextZoom);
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

  const updateZoomFromSliderX = useCallback((x: number) => {
    const width = zoomSliderWidthRef.current;
    if (width <= 0 || isCapturingRef.current) return;
    const ratio = clamp(x / width, 0, 1);
    setZoom(Number(ratio.toFixed(3)));
  }, []);

  const zoomSliderGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .minDistance(0)
      .onBegin((event) => {
        updateZoomFromSliderX(event.x);
      })
      .onUpdate((event) => {
        updateZoomFromSliderX(event.x);
      });

    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((event, success) => {
        if (success) {
          updateZoomFromSliderX(event.x);
        }
      });

    return Gesture.Simultaneous(pan, tap);
  }, [updateZoomFromSliderX]);

  const handleViewfinderLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    viewfinderSizeRef.current = { width, height };
  }, []);

  const handleSliderLayout = useCallback((event: LayoutChangeEvent) => {
    zoomSliderWidthRef.current = event.nativeEvent.layout.width;
  }, []);

  const lensPresets = useMemo(() => {
    const iosPresets = Platform.OS === 'ios' ? buildLensPresets(availableLenses) : [];
    return iosPresets.length > 0 ? iosPresets : DEFAULT_ZOOM_PRESETS;
  }, [availableLenses]);

  const activeLensInfo = useMemo(
    () => availableLenses.find((l) => l.deviceType === selectedLens),
    [availableLenses, selectedLens]
  );

  const activeCameraLabel = useMemo(() => {
    const side = facing === 'back' ? 'Traseira' : 'Frontal';
    if (Platform.OS === 'ios' && activeLensInfo) {
      const friendly = getLensFriendlyInfo(activeLensInfo);
      return `${side} • ${friendly.shortName}`;
    }
    return `Câmera ${side}`;
  }, [activeLensInfo, facing]);

  const zoomDisplayLabel = useMemo(() => {
    const baseMultiplier = selectedLens?.includes('UltraWide')
      ? 0.5
      : selectedLens?.includes('Telephoto')
        ? 2.0
        : 1.0;
    const effective = baseMultiplier * (1 + zoom * 4);
    return `${effective.toFixed(1)}x`;
  }, [selectedLens, zoom]);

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
        return 8 + bottomOffset;
      }
      if (Platform.OS === 'ios') {
        return Math.max(insets.bottom, 50) + 6 + bottomOffset;
      }
      return 12 + bottomOffset;
    }
    return Math.max(insets.bottom, 14) + 6 + bottomOffset;
  }, [bottomOffset, inTabScreen, insets.bottom]);

  const resolvedTopPadding = Math.max(insets.top, 8) + (inTabScreen ? 4 : 8);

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
              style={({ pressed }) => [styles.topIconButton, pressed && styles.buttonPressed]}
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
  const resolvedSaveLabel =
    saveButtonLabel ?? (batchCount === 1 ? 'Salvar (1)' : `Salvar (${batchCount})`);
  const zoomPercent = `${Math.round(zoom * 100)}%` as const;
  const pickerLenses = lensesByFacing[facing]?.length > 0 ? lensesByFacing[facing] : availableLenses;

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      {/* Barra Superior Integrada à Nova Paleta */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: resolvedTopPadding,
            paddingBottom: inTabScreen ? 8 : 10,
          },
        ]}
      >
        <View style={styles.topLeftGroup}>
          {onClose && (
            <Pressable
              onPress={onClose}
              disabled={isCapturing}
              style={({ pressed }) => [styles.topIconButton, pressed && styles.buttonPressed]}
              accessibilityRole="button"
              accessibilityLabel="Fechar câmera"
            >
              <AppIcon name="xmark" size={18} color={AppPalette.primary} />
            </Pressable>
          )}

          <Pressable
            onPress={() => setIsCameraPickerVisible(true)}
            disabled={isCapturing}
            style={({ pressed }) => [
              styles.cameraSelectorPill,
              pressed && styles.surfacePressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Escolher câmera do dispositivo. Atual: ${activeCameraLabel}`}
          >
            <AppIcon name="camera.aperture" size={16} color={AppPalette.primary} />
            <Text style={styles.cameraSelectorText} numberOfLines={1}>
              {activeCameraLabel}
            </Text>
            <AppIcon name="chevron.down" size={15} color={AppPalette.primary} />
          </Pressable>
        </View>

        <View style={styles.topRightControls}>
          <Pressable
            onPress={handleCycleFlash}
            disabled={isCapturing}
            style={({ pressed }) => [
              styles.topPillButton,
              isFlashHighlighted && styles.topControlActive,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Flash: ${FLASH_LABELS[flash]}`}
          >
            <AppIcon
              name={FLASH_SYMBOLS[flash]}
              size={15}
              color={isFlashHighlighted ? '#ffffff' : AppPalette.primary}
            />
            <Text
              style={[
                styles.topPillButtonText,
                isFlashHighlighted && styles.topControlActiveText,
              ]}
            >
              {FLASH_LABELS[flash]}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleGrid}
            disabled={isCapturing}
            style={({ pressed }) => [
              styles.topIconButton,
              showGrid && styles.topControlActive,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              showGrid ? 'Ocultar grade de alinhamento' : 'Mostrar grade de alinhamento'
            }
          >
            <AppIcon
              name="grid"
              size={17}
              color={showGrid ? '#ffffff' : AppPalette.primary}
            />
          </Pressable>
        </View>
      </View>

      {/* Visor Principal da Câmera com Proporção Adaptada */}
      <View
        style={[
          styles.viewfinderOuter,
          inTabScreen && styles.viewfinderOuterTab,
        ]}
      >
        <GestureDetector gesture={viewfinderGesture}>
          <View style={styles.cameraStage} onLayout={handleViewfinderLayout}>
            <CameraView
              ref={cameraRef}
              style={styles.camera}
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

            {/* Grade 3x3 translúcida + mira central clínica */}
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

            {/* Indicador animado de toque para focar */}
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

        {/* HUD Superior do Visor: contexto + status de foco */}
        <View pointerEvents="none" style={styles.viewfinderTopHud}>
          <View style={styles.captionHudPill}>
            <AppIcon name="checkmark.shield.fill" size={12} color={AppPalette.secondary} />
            <Text style={styles.captionHudText} numberOfLines={1}>
              {caption || 'Câmera Clínica'}
            </Text>
          </View>

          {focusPoint ? (
            <View style={styles.focusStatusPill}>
              <AppIcon name="viewfinder" size={13} color="#ffffff" />
              <Text style={styles.focusStatusText}>
                {focusPoint.status === 'locked' ? 'Focado' : 'Focando...'}
              </Text>
            </View>
          ) : (
            <View style={styles.zoomHudPill}>
              <Text style={styles.zoomHudText}>{zoomDisplayLabel}</Text>
            </View>
          )}
        </View>

        {/* Atalhos de Lentes / Zoom fora do GestureDetector para não disparar foco ao tocar */}
        <View style={styles.viewfinderBottomHud} pointerEvents="box-none">
          {showFocusHint && !focusPoint && (
            <View pointerEvents="none" style={styles.focusHintPill}>
              <AppIcon name="viewfinder" size={12} color={AppPalette.secondary} />
              <Text style={styles.focusHintText}>Toque na imagem para focar</Text>
            </View>
          )}

          <View style={styles.lensPillTrack}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.lensPillContent}
            >
              {lensPresets.map((preset) => {
                const isSelected = preset.lensDeviceType
                  ? selectedLens === preset.lensDeviceType &&
                    Math.abs(zoom - preset.zoom) < 0.08
                  : Math.abs(zoom - preset.zoom) < 0.08;

                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => handleSelectPreset(preset)}
                    disabled={isCapturing}
                    style={({ pressed }) => [
                      styles.lensChip,
                      isSelected && styles.lensChipActive,
                      pressed && styles.buttonPressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Selecionar lente ou zoom ${preset.label}`}
                  >
                    <Text
                      style={[
                        styles.lensChipText,
                        isSelected && styles.lensChipTextActive,
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </View>

      {/* Painel Inferior de Controles */}
      <View
        style={[
          styles.bottomDeck,
          inTabScreen && styles.bottomDeckTab,
          { paddingBottom: resolvedBottomPadding },
        ]}
      >
        {/* Bandeja compacta de fotos em lote */}
        {hasBatchPhotos && capturedPhotos && (
          <View style={styles.batchTray}>
            <View style={styles.batchTrayRow}>
              <ScrollView
                ref={batchScrollRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.batchThumbTrack}
                onContentSizeChange={() => batchScrollRef.current?.scrollToEnd({ animated: true })}
              >
                {capturedPhotos.map((item, index) => (
                  <View key={item.id} style={styles.batchThumbWrapper}>
                    <Pressable
                      onPress={() => onReviewPhotos?.(index)}
                      disabled={isSavingBatch}
                      style={({ pressed }) => [
                        styles.batchThumbCard,
                        inTabScreen && styles.batchThumbCardCompact,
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
          </View>
        )}

        {/* Controle de Zoom Deslizante + Ajuste Fino */}
        <View style={styles.zoomBarRow}>
          <Pressable
            onPress={() => handleStepZoom(-0.1)}
            disabled={zoom <= 0 || isCapturing}
            style={({ pressed }) => [
              styles.zoomStepButton,
              zoom <= 0 && styles.zoomStepDisabled,
              pressed && styles.surfacePressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Diminuir zoom"
          >
            <AppIcon name="minus" size={14} color={AppPalette.primary} />
          </Pressable>

          <GestureDetector gesture={zoomSliderGesture}>
            <View
              style={styles.zoomSliderHitArea}
              onLayout={handleSliderLayout}
              accessibilityRole="adjustable"
              accessibilityLabel={`Zoom da câmera: ${zoomDisplayLabel}`}
            >
              <View style={styles.zoomSliderTrack}>
                <View style={[styles.zoomSliderFill, { width: zoomPercent }]} />
              </View>
              <View style={[styles.zoomSliderThumb, { left: zoomPercent }]} />
            </View>
          </GestureDetector>

          <Pressable
            onPress={() => handleStepZoom(0.1)}
            disabled={zoom >= 1 || isCapturing}
            style={({ pressed }) => [
              styles.zoomStepButton,
              zoom >= 1 && styles.zoomStepDisabled,
              pressed && styles.surfacePressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Aumentar zoom"
          >
            <AppIcon name="plus" size={14} color={AppPalette.primary} />
          </Pressable>

          <View style={styles.zoomValueChip}>
            <Text style={styles.zoomValueText}>{zoomDisplayLabel}</Text>
          </View>
        </View>

        {/* Linha Principal de Disparo */}
        <View style={styles.shutterRow}>
          <View style={styles.sideControlSlot}>
            {latestBatchPhoto && onReviewPhotos ? (
              <Pressable
                onPress={() => onReviewPhotos(batchCount - 1)}
                disabled={isSavingBatch}
                style={({ pressed }) => [styles.batchStackButton, pressed && styles.buttonPressed]}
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
            ) : (
              <Pressable
                onPress={() => setIsCameraPickerVisible(true)}
                disabled={isCapturing}
                style={({ pressed }) => [
                  styles.secondaryCircleButton,
                  pressed && styles.surfacePressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Escolher câmera ou lente"
              >
                <AppIcon name="camera.aperture" size={21} color={AppPalette.primary} />
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={handleCapture}
            disabled={!isCameraReady || isCapturing || isSavingBatch}
            accessibilityRole="button"
            accessibilityLabel="Capturar foto clínica"
            style={({ pressed }) => [
              styles.shutterOuterRing,
              inTabScreen && styles.shutterOuterRingCompact,
              (!isCameraReady || isCapturing || isSavingBatch) && styles.disabledControl,
              pressed && styles.shutterPressed,
            ]}
          >
            <View
              style={[
                styles.shutterInnerCircle,
                inTabScreen && styles.shutterInnerCircleCompact,
              ]}
            >
              {isCapturing ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <AppIcon name="camera.fill" size={inTabScreen ? 22 : 24} color="#ffffff" />
              )}
            </View>
          </Pressable>

          <View style={styles.sideControlSlot}>
            <Pressable
              onPress={handleToggleFacing}
              disabled={isCapturing}
              style={({ pressed }) => [
                styles.secondaryCircleButton,
                pressed && styles.surfacePressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Alternar câmera traseira e frontal"
            >
              <AppIcon
                name="arrow.triangle.2.circlepath.camera.fill"
                size={22}
                color={AppPalette.primary}
              />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Modal de Escolha de Câmera e Lentes do Dispositivo */}
      <Modal
        visible={isCameraPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsCameraPickerVisible(false)}
      >
        <Pressable
          style={styles.pickerBackdrop}
          onPress={() => setIsCameraPickerVisible(false)}
        >
          <Pressable
            style={[
              styles.pickerSheet,
              { paddingBottom: Math.max(insets.bottom, 18) + 8 },
            ]}
            onPress={() => undefined}
          >
            <View style={styles.pickerHandle} />

            <View style={styles.pickerHeader}>
              <View>
                <Text style={styles.pickerTitle}>Escolher câmera</Text>
                <Text style={styles.pickerSubtitle}>
                  Selecione a câmera e lente do dispositivo
                </Text>
              </View>
              <Pressable
                onPress={() => setIsCameraPickerVisible(false)}
                style={({ pressed }) => [styles.topIconButton, pressed && styles.buttonPressed]}
                accessibilityRole="button"
                accessibilityLabel="Fechar seletor de câmera"
              >
                <AppIcon name="xmark" size={17} color={AppPalette.primary} />
              </Pressable>
            </View>

            {/* Seleção Traseira / Frontal */}
            <View style={styles.facingCardsRow}>
              <Pressable
                onPress={() => {
                  switchCameraDevice('back');
                  if (Platform.OS !== 'ios') {
                    setIsCameraPickerVisible(false);
                  }
                }}
                style={({ pressed }) => [
                  styles.facingCard,
                  facing === 'back' && styles.facingCardActive,
                  pressed && styles.buttonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Selecionar câmera traseira"
              >
                <View
                  style={[
                    styles.facingCardIcon,
                    facing === 'back' && styles.facingCardIconActive,
                  ]}
                >
                  <AppIcon
                    name="camera.fill"
                    size={20}
                    color={facing === 'back' ? '#ffffff' : AppPalette.primary}
                  />
                </View>
                <Text
                  style={[
                    styles.facingCardTitle,
                    facing === 'back' && styles.facingCardTitleActive,
                  ]}
                >
                  Traseira
                </Text>
                <Text style={styles.facingCardDesc}>Principal • Lesões</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  switchCameraDevice('front');
                  if (Platform.OS !== 'ios') {
                    setIsCameraPickerVisible(false);
                  }
                }}
                style={({ pressed }) => [
                  styles.facingCard,
                  facing === 'front' && styles.facingCardActive,
                  pressed && styles.buttonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Selecionar câmera frontal"
              >
                <View
                  style={[
                    styles.facingCardIcon,
                    facing === 'front' && styles.facingCardIconActive,
                  ]}
                >
                  <AppIcon
                    name="person"
                    size={20}
                    color={facing === 'front' ? '#ffffff' : AppPalette.primary}
                  />
                </View>
                <Text
                  style={[
                    styles.facingCardTitle,
                    facing === 'front' && styles.facingCardTitleActive,
                  ]}
                >
                  Frontal
                </Text>
                <Text style={styles.facingCardDesc}>Câmera de selfie</Text>
              </Pressable>
            </View>

            {/* Lentes Físicas / Virtuais disponíveis (iOS) */}
            {Platform.OS === 'ios' && pickerLenses.length > 0 ? (
              <View style={styles.lensListSection}>
                <Text style={styles.lensListLabel}>
                  Lentes disponíveis ({facing === 'back' ? 'Traseira' : 'Frontal'})
                </Text>
                <ScrollView
                  style={styles.lensListScroll}
                  contentContainerStyle={styles.lensListContent}
                  showsVerticalScrollIndicator={false}
                >
                  {pickerLenses.map((lens) => {
                    const info = getLensFriendlyInfo(lens);
                    const isSelected = selectedLens === lens.deviceType;
                    return (
                      <Pressable
                        key={lens.deviceType}
                        onPress={() => {
                          switchCameraDevice(facing, lens.deviceType);
                          setIsCameraPickerVisible(false);
                        }}
                        style={({ pressed }) => [
                          styles.lensOptionRow,
                          isSelected && styles.lensOptionRowActive,
                          pressed && styles.buttonPressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Selecionar lente ${info.title}`}
                      >
                        <View style={styles.lensOptionTextWrap}>
                          <Text
                            style={[
                              styles.lensOptionTitle,
                              isSelected && styles.lensOptionTitleActive,
                            ]}
                          >
                            {info.title}
                          </Text>
                          <Text style={styles.lensOptionSubtitle} numberOfLines={1}>
                            {info.subtitle}
                          </Text>
                        </View>

                        {isSelected && (
                          <View style={styles.lensSelectedBadge}>
                            <AppIcon name="checkmark" size={14} color="#ffffff" />
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : (
              <View style={styles.deviceHintBox}>
                <AppIcon name="info.circle" size={16} color={AppPalette.primary} />
                <Text style={styles.deviceHintText}>
                  Use o controle deslizante ou o gesto de pinça no visor para ajustar o zoom entre
                  1x e 5x.
                </Text>
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppPalette.background,
  },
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

  /* Barra Superior */
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
    backgroundColor: AppPalette.background,
  },
  topLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  topRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cameraSelectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
    maxWidth: 195,
  },
  cameraSelectorText: {
    color: AppPalette.text,
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  topIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  topPillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  topPillButtonText: {
    color: AppPalette.text,
    fontSize: 12,
    fontWeight: '700',
  },
  topControlActive: {
    backgroundColor: AppPalette.primary,
    borderColor: AppPalette.primary,
  },
  topControlActiveText: {
    color: '#ffffff',
  },

  /* Visor da Câmera */
  viewfinderOuter: {
    flex: 1,
    marginHorizontal: 12,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: VIEWFINDER_BG,
    borderWidth: 1.5,
    borderColor: AppPalette.surfaceSelected,
  },
  viewfinderOuterTab: {
    marginHorizontal: 10,
    borderRadius: 22,
  },
  cameraStage: {
    flex: 1,
    backgroundColor: VIEWFINDER_BG,
  },
  camera: {
    flex: 1,
  },

  gridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: 'rgba(211, 231, 231, 0.34)',
  },
  gridLineVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth * 2,
    backgroundColor: 'rgba(211, 231, 231, 0.34)',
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
    backgroundColor: 'rgba(211, 231, 231, 0.65)',
  },
  centerCrosshairV: {
    position: 'absolute',
    width: 1.5,
    height: 16,
    borderRadius: 1,
    backgroundColor: 'rgba(211, 231, 231, 0.65)',
  },

  /* Retículo de Toque para Focar */
  focusReticle: {
    position: 'absolute',
    width: FOCUS_RETICLE_SIZE,
    height: FOCUS_RETICLE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusCorner: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderColor: '#ffffff',
  },
  focusCornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderTopLeftRadius: 6,
  },
  focusCornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopRightRadius: 6,
  },
  focusCornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderBottomLeftRadius: 6,
  },
  focusCornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderBottomRightRadius: 6,
  },
  focusCenterDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  focusCenterDotLocked: {
    backgroundColor: AppPalette.primary,
    borderColor: '#ffffff',
  },

  /* HUD Flutuante no Visor */
  viewfinderTopHud: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  captionHudPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: VIEWFINDER_OVERLAY_SOFT,
    maxWidth: '68%',
  },
  captionHudText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  zoomHudPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: VIEWFINDER_OVERLAY_SOFT,
  },
  zoomHudText: {
    color: AppPalette.secondary,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  focusStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(3, 98, 89, 0.9)',
  },
  focusStatusText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },

  viewfinderBottomHud: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    alignItems: 'center',
    gap: 8,
  },
  focusHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: VIEWFINDER_OVERLAY_SOFT,
  },
  focusHintText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  lensPillTrack: {
    backgroundColor: VIEWFINDER_OVERLAY,
    borderRadius: 20,
    padding: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(211, 231, 231, 0.25)',
    maxWidth: '100%',
  },
  lensPillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  lensChip: {
    minWidth: 38,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lensChipActive: {
    backgroundColor: AppPalette.primary,
  },
  lensChipText: {
    color: 'rgba(242, 247, 246, 0.88)',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  lensChipTextActive: {
    color: '#ffffff',
  },

  /* Painel Inferior */
  bottomDeck: {
    paddingTop: 12,
    paddingHorizontal: 16,
    backgroundColor: AppPalette.background,
    gap: 12,
  },
  bottomDeckTab: {
    paddingTop: 10,
    gap: 9,
  },

  /* Bandeja de Captura em Lote */
  batchTray: {
    backgroundColor: AppPalette.secondary,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  batchTrayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  batchThumbTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
    paddingRight: 6,
  },
  batchThumbWrapper: {
    position: 'relative',
  },
  batchThumbCard: {
    width: 44,
    height: 44,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: AppPalette.primary,
    backgroundColor: VIEWFINDER_BG,
  },
  batchThumbCardCompact: {
    width: 38,
    height: 38,
    borderRadius: 9,
  },
  batchThumbImage: {
    width: '100%',
    height: '100%',
  },
  batchRemoveButton: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#d93838',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: AppPalette.secondary,
  },
  saveBatchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: AppPalette.primary,
  },
  saveBatchText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },

  /* Barra Deslizante de Zoom */
  zoomBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  zoomStepButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomStepDisabled: {
    opacity: 0.4,
  },
  zoomSliderHitArea: {
    flex: 1,
    height: 32,
    marginHorizontal: 6,
    justifyContent: 'center',
  },
  zoomSliderTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: AppPalette.secondary,
    overflow: 'hidden',
  },
  zoomSliderFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: AppPalette.primary,
  },
  zoomSliderThumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    marginLeft: -10,
    borderRadius: 10,
    backgroundColor: AppPalette.primary,
    borderWidth: 2.5,
    borderColor: '#ffffff',
    shadowColor: '#036259',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  zoomValueChip: {
    minWidth: 46,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomValueText: {
    color: AppPalette.text,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },

  /* Linha de Disparo */
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  sideControlSlot: {
    width: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryCircleButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuterRing: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 3.5,
    borderColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AppPalette.background,
  },
  shutterOuterRingCompact: {
    width: 68,
    height: 68,
    borderRadius: 34,
  },
  shutterInnerCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInnerCircleCompact: {
    width: 54,
    height: 54,
    borderRadius: 27,
  },
  shutterPressed: {
    transform: [{ scale: 0.93 }],
    opacity: 0.92,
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
    borderColor: AppPalette.primary,
    backgroundColor: VIEWFINDER_BG,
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
    borderColor: AppPalette.background,
  },
  batchStackBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },

  /* Modal Seletor de Câmera */
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 26, 24, 0.48)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: AppPalette.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 16,
    borderTopWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  pickerHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: AppPalette.surfaceSelected,
    alignSelf: 'center',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  pickerTitle: {
    color: AppPalette.text,
    fontSize: 18,
    fontWeight: '700',
  },
  pickerSubtitle: {
    color: AppPalette.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  facingCardsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  facingCard: {
    flex: 1,
    backgroundColor: AppPalette.secondary,
    borderRadius: 18,
    padding: 14,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: AppPalette.surfaceSelected,
  },
  facingCardActive: {
    borderColor: AppPalette.primary,
    backgroundColor: AppPalette.surfaceSelected,
  },
  facingCardIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: AppPalette.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facingCardIconActive: {
    backgroundColor: AppPalette.primary,
  },
  facingCardTitle: {
    color: AppPalette.text,
    fontSize: 15,
    fontWeight: '700',
  },
  facingCardTitleActive: {
    color: AppPalette.primary,
  },
  facingCardDesc: {
    color: AppPalette.textSecondary,
    fontSize: 12,
  },
  lensListSection: {
    gap: 8,
  },
  lensListLabel: {
    color: AppPalette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  lensListScroll: {
    maxHeight: 220,
  },
  lensListContent: {
    gap: 8,
  },
  lensOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  lensOptionRowActive: {
    borderColor: AppPalette.primary,
    backgroundColor: AppPalette.surfaceSelected,
  },
  lensOptionTextWrap: {
    flex: 1,
    gap: 2,
  },
  lensOptionTitle: {
    color: AppPalette.text,
    fontSize: 14,
    fontWeight: '700',
  },
  lensOptionTitleActive: {
    color: AppPalette.primary,
  },
  lensOptionSubtitle: {
    color: AppPalette.textSecondary,
    fontSize: 12,
  },
  lensSelectedBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: AppPalette.secondary,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  deviceHintText: {
    flex: 1,
    color: AppPalette.textSecondary,
    fontSize: 12,
    lineHeight: 17,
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
    opacity: 0.75,
  },
  surfacePressed: {
    backgroundColor: AppPalette.surfaceSelected,
  },
});
