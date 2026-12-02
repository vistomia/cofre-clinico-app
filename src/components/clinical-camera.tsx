import { type ComponentRef, useCallback, useMemo, useRef, useState } from 'react';
import {
  AvailableLenses,
  CameraType,
  CameraView,
  FlashMode,
  LensInfo,
  useCameraPermissions,
} from 'expo-camera';
import * as Device from 'expo-device';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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

interface ZoomPreset {
  id: string;
  label: string;
  zoom: number;
  lensDeviceType?: string;
}

const DEFAULT_ZOOM_PRESETS: ZoomPreset[] = [
  { id: '1x', label: '1x', zoom: 0 },
  { id: '2x', label: '2x', zoom: 0.18 },
  { id: '3x', label: '3x', zoom: 0.36 },
  { id: '5x', label: '5x', zoom: 0.65 },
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

function buildLensPresets(lenses: LensInfo[]): ZoomPreset[] {
  if (lenses.length === 0) return [];

  // Prioriza lentes físicas individuais quando disponíveis (UltraWide, WideAngle, Telephoto)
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

  // Se houver apenas 1 lente física (ex: câmera frontal), adiciona um preset de zoom 2x
  if (mapped.length === 1) {
    return [
      mapped[0],
      {
        id: `${mapped[0].id}-2x`,
        label: '2x',
        zoom: 0.25,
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
  /** Legenda exibida acima do botão de captura (ex: nome do álbum). */
  caption?: string;
  /** Callback chamado com a URI temporária da foto capturada (sem EXIF) e metadados da câmera. */
  onPhotoCaptured: (tempUri: string, metadata?: CapturedPhotoMetadata) => Promise<void> | void;
  /** Se informado, exibe o botão de fechar (X) no canto superior esquerdo. */
  onClose?: () => void;
  /** Espaçamento extra na base (ex: para ficar acima da barra de abas). */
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
  const [availableLenses, setAvailableLenses] = useState<LensInfo[]>([]);
  const [selectedLens, setSelectedLens] = useState<string | undefined>(undefined);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const cameraRef = useRef<CameraView>(null);
  const pinchStartZoomRef = useRef(0);
  const batchScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => {
        setIsScreenFocused(false);
      };
    }, [])
  );

  const syncAvailableLenses = useCallback(async () => {
    if (Platform.OS !== 'ios' || !cameraRef.current) return;
    try {
      const lenses = await cameraRef.current.getAvailableLensesAsync();
      setAvailableLenses(lenses);
      const wideLens = lenses.find(
        (l) =>
          l.deviceType.includes('WideAngle') &&
          !l.deviceType.includes('Dual') &&
          !l.deviceType.includes('Triple')
      );
      if (wideLens) {
        setSelectedLens((current) =>
          current && lenses.some((l) => l.deviceType === current) ? current : wideLens.deviceType
        );
      }
    } catch {
      // Silencioso em dispositivos/simuladores sem suporte a múltiplas lentes
    }
  }, []);

  const handleAvailableLensesChanged = useCallback((event: AvailableLenses) => {
    const lenses = event.lenses ?? [];
    setAvailableLenses(lenses);
    const wideLens = lenses.find(
      (l) =>
        l.deviceType.includes('WideAngle') &&
        !l.deviceType.includes('Dual') &&
        !l.deviceType.includes('Triple')
    );
    setSelectedLens((current) => {
      if (current && lenses.some((l) => l.deviceType === current)) {
        return current;
      }
      return wideLens?.deviceType ?? lenses[0]?.deviceType;
    });
  }, []);

  const handleCameraReady = useCallback(() => {
    setIsCameraReady(true);
    syncAvailableLenses();
  }, [syncAvailableLenses]);

  const handleCycleFlash = useCallback(() => {
    setFlash((current) => {
      const nextIndex = (FLASH_CYCLE.indexOf(current) + 1) % FLASH_CYCLE.length;
      return FLASH_CYCLE[nextIndex];
    });
  }, []);

  const handleToggleFacing = useCallback(() => {
    setIsCameraReady(false);
    setZoom(0);
    setSelectedLens(undefined);
    setAvailableLenses([]);
    setFacing((current) => (current === 'back' ? 'front' : 'back'));
  }, []);

  const handleToggleGrid = useCallback(() => {
    setShowGrid((current) => !current);
  }, []);

  const handleStepZoom = useCallback((delta: number) => {
    setZoom((current) => clamp(Number((current + delta).toFixed(2)), 0, 1));
  }, []);

  const handleSelectPreset = useCallback((preset: ZoomPreset) => {
    if (preset.lensDeviceType) {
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

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .runOnJS(true)
        .onBegin(() => {
          pinchStartZoomRef.current = zoom;
        })
        .onUpdate((event) => {
          const delta = (event.scale - 1) * 0.35;
          const nextZoom = clamp(pinchStartZoomRef.current + delta, 0, 1);
          setZoom(nextZoom);
        }),
    [zoom]
  );

  const lensPresets = useMemo(() => {
    const iosPresets = Platform.OS === 'ios' ? buildLensPresets(availableLenses) : [];
    return iosPresets.length > 0 ? iosPresets : DEFAULT_ZOOM_PRESETS;
  }, [availableLenses]);

  const activeLensInfo = useMemo(
    () => availableLenses.find((l) => l.deviceType === selectedLens),
    [availableLenses, selectedLens]
  );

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
  }, [activeLensInfo?.localizedName, facing, flash, isCameraReady, isCapturing, onPhotoCaptured, zoomDisplayLabel]);

  if (!permission) {
    return (
      <View style={styles.blackContainer}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View
        style={[
          styles.permissionContainer,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + bottomOffset + 24 },
        ]}
      >
        <StatusBar style="light" />
        {onClose && (
          <View style={styles.permissionHeader}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.circleIconButton, pressed && styles.buttonPressed]}
              accessibilityRole="button"
              accessibilityLabel="Fechar câmera"
            >
              <SymbolView
                name="xmark"
                size={20}
                tintColor="#ffffff"
                fallback={<Text style={styles.iconFallbackText}>✕</Text>}
              />
            </Pressable>
          </View>
        )}

        <View style={styles.permissionBody}>
          <SymbolView
            name="camera.fill"
            size={48}
            tintColor="#ffffff"
            fallback={<Text style={styles.permissionEmoji}>📷</Text>}
          />
          <Text style={styles.permissionTitle}>Acesso à Câmera Necessário</Text>
          <Text style={styles.permissionDescription}>
            O Cofre Clínico precisa da câmera para registrar fotos de lesões diretamente no sandbox
            seguro do aplicativo, sem salvar na galeria do dispositivo.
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

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <GestureDetector gesture={pinchGesture}>
        <View style={styles.cameraStage}>
          <CameraView
            ref={cameraRef}
            style={styles.camera}
            facing={facing}
            mode="picture"
            active={isScreenFocused}
            // flash="on" solicita disparo forçado via API nativa (CameraX FLASH_MODE_ON / AVFoundation .on)
            flash={flash}
            enableTorch={false}
            zoom={zoom}
            selectedLens={Platform.OS === 'ios' ? selectedLens : undefined}
            animateShutter
            onCameraReady={handleCameraReady}
            onAvailableLensesChanged={handleAvailableLensesChanged}
            onMountError={(event) => {
              console.error('Erro ao inicializar câmera:', event.message);
              Alert.alert('Erro na câmera', 'Não foi possível iniciar a câmera do dispositivo.');
            }}
          />

          {/* Grade 3x3 translúcida (Regra dos Terços) para alinhamento clínico da lesão */}
          {showGrid && (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <View style={[styles.gridLineHorizontal, { top: '33.33%' }]} />
              <View style={[styles.gridLineHorizontal, { top: '66.66%' }]} />
              <View style={[styles.gridLineVertical, { left: '33.33%' }]} />
              <View style={[styles.gridLineVertical, { left: '66.66%' }]} />
            </View>
          )}
        </View>
      </GestureDetector>

      {/* Barra Superior */}
      <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
        {onClose ? (
          <Pressable
            onPress={onClose}
            disabled={isCapturing}
            style={({ pressed }) => [styles.circleIconButton, pressed && styles.buttonPressed]}
            accessibilityRole="button"
            accessibilityLabel="Fechar câmera"
          >
            <SymbolView
              name="xmark"
              size={20}
              tintColor="#ffffff"
              fallback={<Text style={styles.iconFallbackText}>✕</Text>}
            />
          </Pressable>
        ) : (
          <View style={styles.zoomBadge}>
            <Text style={styles.zoomBadgeText}>{zoomDisplayLabel}</Text>
          </View>
        )}

        <View style={styles.topRightControls}>
          {onClose && (
            <View style={styles.zoomBadge}>
              <Text style={styles.zoomBadgeText}>{zoomDisplayLabel}</Text>
            </View>
          )}

          <Pressable
            onPress={handleCycleFlash}
            disabled={isCapturing}
            style={({ pressed }) => [
              styles.pillButton,
              isFlashHighlighted && styles.pillButtonActive,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Flash: ${FLASH_LABELS[flash]}`}
          >
            <SymbolView
              name={FLASH_SYMBOLS[flash]}
              size={16}
              tintColor={isFlashHighlighted ? '#FFD60A' : '#ffffff'}
              fallback={
                <Text style={[styles.flashFallback, isFlashHighlighted && styles.activeText]}>
                  ⚡
                </Text>
              }
            />
            <Text style={[styles.pillButtonText, isFlashHighlighted && styles.activeText]}>
              {FLASH_LABELS[flash]}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleGrid}
            disabled={isCapturing}
            style={({ pressed }) => [
              styles.circleIconButton,
              showGrid && styles.circleIconButtonActive,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              showGrid ? 'Ocultar grade de alinhamento' : 'Mostrar grade de alinhamento'
            }
          >
            <SymbolView
              name="grid"
              size={18}
              tintColor={showGrid ? '#FFD60A' : '#ffffff'}
              fallback={
                <Text style={[styles.iconFallbackText, showGrid && styles.activeText]}>#</Text>
              }
            />
          </Pressable>
        </View>
      </View>

      {/* Barra Inferior: Lote + Lentes + Zoom + Disparo + Inverter */}
      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, 16) + bottomOffset + 12 },
        ]}
      >
        {/* Bandeja de captura em lote */}
        {hasBatchPhotos && capturedPhotos && (
          <View style={styles.batchTray}>
            <View style={styles.batchTrayHeader}>
              <View style={styles.batchTrayInfo}>
                <Text style={styles.batchCountText}>
                  {batchCount === 1 ? '1 foto capturada' : `${batchCount} fotos capturadas`}
                </Text>
                {onReviewPhotos && (
                  <Pressable
                    onPress={() => onReviewPhotos(batchCount - 1)}
                    disabled={isSavingBatch}
                    style={({ pressed }) => [styles.reviewPillButton, pressed && styles.buttonPressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Revisar fotos capturadas"
                  >
                    <Text style={styles.reviewPillText}>Revisar</Text>
                  </Pressable>
                )}
              </View>

              {onSaveBatch && (
                <Pressable
                  onPress={onSaveBatch}
                  disabled={isSavingBatch || isCapturing}
                  style={({ pressed }) => [
                    styles.saveBatchButton,
                    (isSavingBatch || isCapturing) && styles.shutterDisabled,
                    pressed && !isSavingBatch && styles.buttonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Salvar fotos capturadas"
                >
                  {isSavingBatch ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <SymbolView
                        name="checkmark"
                        size={14}
                        tintColor="#ffffff"
                        fallback={<Text style={styles.saveBatchFallback}>✓</Text>}
                      />
                      <Text style={styles.saveBatchText}>{resolvedSaveLabel}</Text>
                    </>
                  )}
                </Pressable>
              )}
            </View>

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
                    style={({ pressed }) => [styles.batchThumbCard, pressed && styles.buttonPressed]}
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
                      <SymbolView
                        name="xmark"
                        size={9}
                        tintColor="#ffffff"
                        fallback={<Text style={styles.batchRemoveFallback}>✕</Text>}
                      />
                    </Pressable>
                  )}
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Seletor de Lentes / Zoom + Ajuste Fino (- / +) */}
        <View style={styles.lensZoomContainer}>
          <Pressable
            onPress={() => handleStepZoom(-0.1)}
            disabled={zoom <= 0 || isCapturing}
            style={({ pressed }) => [
              styles.zoomStepButton,
              zoom <= 0 && styles.zoomStepDisabled,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Diminuir zoom"
          >
            <Text style={styles.zoomStepText}>−</Text>
          </Pressable>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.lensPillTrack}
          >
            {lensPresets.map((preset) => {
              const isSelected = preset.lensDeviceType
                ? selectedLens === preset.lensDeviceType && Math.abs(zoom - preset.zoom) < 0.08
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
                  accessibilityLabel={`Lente ou zoom ${preset.label}`}
                >
                  <Text style={[styles.lensChipText, isSelected && styles.lensChipTextActive]}>
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={() => handleStepZoom(0.1)}
            disabled={zoom >= 1 || isCapturing}
            style={({ pressed }) => [
              styles.zoomStepButton,
              zoom >= 1 && styles.zoomStepDisabled,
              pressed && styles.buttonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Aumentar zoom"
          >
            <Text style={styles.zoomStepText}>+</Text>
          </Pressable>
        </View>

        <Text style={styles.albumCaption} numberOfLines={1}>
          {caption ? `${caption} • ` : ''}
          {activeLensInfo ? `${activeLensInfo.localizedName} • ` : ''}
          Armazenamento Seguro (LGPD)
        </Text>

        <View style={styles.shutterRow}>
          <View style={styles.sideControlSlot}>
            {latestBatchPhoto && onReviewPhotos && (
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
            )}
          </View>

          <Pressable
            onPress={handleCapture}
            disabled={!isCameraReady || isCapturing || isSavingBatch}
            accessibilityRole="button"
            accessibilityLabel="Capturar foto clínica"
            style={({ pressed }) => [
              styles.shutterOuterRing,
              (!isCameraReady || isCapturing || isSavingBatch) && styles.shutterDisabled,
              pressed && styles.shutterPressed,
            ]}
          >
            <View style={styles.shutterInnerCircle}>
              {isCapturing && <ActivityIndicator size="small" color="#000000" />}
            </View>
          </Pressable>

          <View style={styles.sideControlSlot}>
            <Pressable
              onPress={handleToggleFacing}
              disabled={isCapturing}
              style={({ pressed }) => [styles.flipButton, pressed && styles.buttonPressed]}
              accessibilityRole="button"
              accessibilityLabel="Alternar câmera frontal e traseira"
            >
              <SymbolView
                name="arrow.triangle.2.circlepath.camera.fill"
                size={24}
                tintColor="#ffffff"
                fallback={<Text style={styles.iconFallbackText}>↻</Text>}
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
  blackContainer: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraStage: {
    flex: 1,
  },
  camera: {
    flex: 1,
  },

  gridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  gridLineVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth * 2,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },

  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  topRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  zoomBadge: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  zoomBadgeText: {
    color: '#FFD60A',
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  circleIconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  circleIconButtonActive: {
    borderColor: 'rgba(255, 214, 10, 0.7)',
  },
  pillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 21,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  pillButtonActive: {
    borderColor: 'rgba(255, 214, 10, 0.7)',
  },
  pillButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  activeText: {
    color: '#FFD60A',
  },
  iconFallbackText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '600',
  },
  flashFallback: {
    color: '#ffffff',
    fontSize: 14,
  },

  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 14,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    alignItems: 'center',
    gap: 12,
  },
  batchTray: {
    width: '100%',
    backgroundColor: 'rgba(18, 18, 22, 0.82)',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  batchTrayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  batchTrayInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  batchCountText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  reviewPillButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  reviewPillText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  saveBatchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#0a7ea4',
  },
  saveBatchText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  saveBatchFallback: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  batchThumbTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 6,
    paddingRight: 6,
  },
  batchThumbWrapper: {
    position: 'relative',
  },
  batchThumbCard: {
    width: 50,
    height: 50,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: '#1a1a1a',
  },
  batchThumbImage: {
    width: '100%',
    height: '100%',
  },
  batchRemoveButton: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#000000',
  },
  batchRemoveFallback: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
  },
  batchStackButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    overflow: 'visible',
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#1a1a1a',
  },
  batchStackImage: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
  },
  batchStackBadge: {
    position: 'absolute',
    top: -7,
    right: -7,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 5,
    backgroundColor: '#0a7ea4',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#000000',
  },
  batchStackBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  lensZoomContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    maxWidth: '100%',
  },
  lensPillTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderRadius: 22,
    padding: 4,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  lensChip: {
    minWidth: 38,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lensChipActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  lensChipText: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
    fontWeight: '700',
  },
  lensChipTextActive: {
    color: '#FFD60A',
  },
  zoomStepButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomStepDisabled: {
    opacity: 0.35,
  },
  zoomStepText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 20,
  },

  albumCaption: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  shutterRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  sideControlSlot: {
    width: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuterRing: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  shutterInnerCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPressed: {
    transform: [{ scale: 0.92 }],
    opacity: 0.9,
  },
  shutterDisabled: {
    opacity: 0.5,
  },
  flipButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    opacity: 0.7,
  },

  permissionContainer: {
    flex: 1,
    backgroundColor: '#000000',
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
  permissionEmoji: {
    fontSize: 44,
  },
  permissionTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  permissionDescription: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  permissionButton: {
    marginTop: 8,
    backgroundColor: '#0a7ea4',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  permissionButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
});
