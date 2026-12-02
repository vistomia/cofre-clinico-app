import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, type ImageLoadEventData } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Spacing } from '@/constants/theme';
import type { Photo } from '@/database';
import { usePhotoRepository } from '@/hooks/use-photos';
import { eliminarFoto, obterTamanhoFoto } from '@/services/storage';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

function clampWorklet(value: number, min: number, max: number) {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

function parseSqliteDate(value: string): Date {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatPhotoTimestamp(createdAt: string): string {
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

  const timeLabel = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(photoDate);

  if (diffDays === 0) return `Hoje às ${timeLabel}`;
  if (diffDays === 1) return `Ontem às ${timeLabel}`;

  const dateLabel = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(photoDate);

  return `${dateLabel} às ${timeLabel}`;
}

function formatFullDateTime(createdAt: string): string {
  const photoDate = parseSqliteDate(createdAt);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(photoDate);
}

function formatFileSize(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return 'Indisponível';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const temp = y;
    y = x % y;
    x = temp;
  }
  return x || 1;
}

function formatAspectRatio(width: number | null, height: number | null): string {
  if (!width || !height || width <= 0 || height <= 0) return 'Indisponível';

  const orientation =
    width === height ? 'Quadrada' : width > height ? 'Horizontal' : 'Vertical';

  const ratio = width / height;
  const knownRatios: { label: string; value: number }[] = [
    { label: '1:1', value: 1 },
    { label: '3:4', value: 3 / 4 },
    { label: '4:3', value: 4 / 3 },
    { label: '2:3', value: 2 / 3 },
    { label: '3:2', value: 3 / 2 },
    { label: '9:16', value: 9 / 16 },
    { label: '16:9', value: 16 / 9 },
    { label: '4:5', value: 4 / 5 },
    { label: '5:4', value: 5 / 4 },
    { label: '9:19.5', value: 9 / 19.5 },
    { label: '19.5:9', value: 19.5 / 9 },
  ];

  const matched = knownRatios.find((item) => Math.abs(item.value - ratio) / item.value < 0.025);
  if (matched) {
    return `${matched.label} (${orientation})`;
  }

  const divisor = gcd(width, height);
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)} (${orientation})`;
}

function formatDimensions(width: number | null, height: number | null): string {
  if (!width || !height || width <= 0 || height <= 0) return 'Indisponível';
  const mp = (width * height) / 1_000_000;
  const mpLabel = mp >= 0.1 ? ` • ${mp.toFixed(1).replace('.', ',')} MP` : '';
  return `${Math.round(width)} × ${Math.round(height)} px${mpLabel}`;
}

interface ZoomablePhotoSlideProps {
  photoId: number;
  uri: string;
  width: number;
  height: number;
  isActive: boolean;
  onToggleChrome: () => void;
  onZoomChange: (zoomed: boolean) => void;
  onImageMeasured: (photoId: number, imgWidth: number, imgHeight: number) => void;
}

function ZoomablePhotoSlide({
  photoId,
  uri,
  width,
  height,
  isActive,
  onToggleChrome,
  onZoomChange,
  onImageMeasured,
}: ZoomablePhotoSlideProps) {
  const [isZoomed, setIsZoomed] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const updateZoomState = useCallback(
    (zoomed: boolean) => {
      setIsZoomed(zoomed);
      onZoomChange(zoomed);
    },
    [onZoomChange]
  );

  useEffect(() => {
    if (!isActive) {
      scale.value = 1;
      savedScale.value = 1;
      translateX.value = 0;
      translateY.value = 0;
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
      setIsZoomed(false);
    }
  }, [isActive, savedScale, savedTranslateX, savedTranslateY, scale, translateX, translateY]);

  const handleLoad = useCallback(
    (event: ImageLoadEventData) => {
      const sourceWidth = event.source?.width;
      const sourceHeight = event.source?.height;
      if (sourceWidth > 0 && sourceHeight > 0) {
        onImageMeasured(photoId, sourceWidth, sourceHeight);
      }
    },
    [onImageMeasured, photoId]
  );

  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onBegin(() => {
        savedScale.value = scale.value;
      })
      .onUpdate((event) => {
        scale.value = clampWorklet(savedScale.value * event.scale, MIN_SCALE, MAX_SCALE);
      })
      .onEnd(() => {
        const finalScale = scale.value < 1.05 ? MIN_SCALE : scale.value;
        scale.value = withTiming(finalScale, { duration: 150 });
        savedScale.value = finalScale;

        if (finalScale === MIN_SCALE) {
          translateX.value = withTiming(0, { duration: 150 });
          translateY.value = withTiming(0, { duration: 150 });
          savedTranslateX.value = 0;
          savedTranslateY.value = 0;
          scheduleOnRN(updateZoomState, false);
        } else {
          const maxX = (width * (finalScale - 1)) / 2;
          const maxY = (height * (finalScale - 1)) / 2;
          const clampedX = clampWorklet(translateX.value, -maxX, maxX);
          const clampedY = clampWorklet(translateY.value, -maxY, maxY);
          translateX.value = withTiming(clampedX, { duration: 150 });
          translateY.value = withTiming(clampedY, { duration: 150 });
          savedTranslateX.value = clampedX;
          savedTranslateY.value = clampedY;
          scheduleOnRN(updateZoomState, true);
        }
      });

    const pan = Gesture.Pan()
      .enabled(isZoomed)
      .onBegin(() => {
        savedTranslateX.value = translateX.value;
        savedTranslateY.value = translateY.value;
      })
      .onUpdate((event) => {
        const maxX = (width * (scale.value - 1)) / 2;
        const maxY = (height * (scale.value - 1)) / 2;
        translateX.value = clampWorklet(
          savedTranslateX.value + event.translationX,
          -maxX,
          maxX
        );
        translateY.value = clampWorklet(
          savedTranslateY.value + event.translationY,
          -maxY,
          maxY
        );
      })
      .onEnd(() => {
        savedTranslateX.value = translateX.value;
        savedTranslateY.value = translateY.value;
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd(() => {
        const nextScale = scale.value > 1.05 ? MIN_SCALE : DOUBLE_TAP_SCALE;
        scale.value = withTiming(nextScale, { duration: 180 });
        savedScale.value = nextScale;

        if (nextScale === MIN_SCALE) {
          translateX.value = withTiming(0, { duration: 180 });
          translateY.value = withTiming(0, { duration: 180 });
          savedTranslateX.value = 0;
          savedTranslateY.value = 0;
          scheduleOnRN(updateZoomState, false);
        } else {
          scheduleOnRN(updateZoomState, true);
        }
      });

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .onEnd(() => {
        scheduleOnRN(onToggleChrome);
      });

    return Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));
  }, [
    height,
    isZoomed,
    onToggleChrome,
    savedScale,
    savedTranslateX,
    savedTranslateY,
    scale,
    translateX,
    translateY,
    updateZoomState,
    width,
  ]);

  const animatedImageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.slide, { width, height }]}>
        <Animated.View style={[styles.fullImage, animatedImageStyle]}>
          <Image
            source={{ uri }}
            style={styles.fullImage}
            contentFit="contain"
            transition={120}
            onLoad={handleLoad}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

export default function PhotoViewerScreen() {
  const { id, albumId: albumIdParam, albumName, patientName } = useLocalSearchParams<{
    id?: string;
    albumId?: string;
    albumName?: string;
    patientName?: string;
  }>();

  const router = useRouter();
  const safeAreaInsets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const photoRepository = usePhotoRepository();

  const photoId = Number(id);
  const parsedAlbumId = albumIdParam !== undefined ? Number(albumIdParam) : NaN;

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [initialIndex, setInitialIndex] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showChrome, setShowChrome] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  // Modal de informações, descrição e tamanho da ferida
  const [isInfoVisible, setIsInfoVisible] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [woundSizeDraft, setWoundSizeDraft] = useState('');
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [resolvedFileSizes, setResolvedFileSizes] = useState<Record<number, number | null>>({});
  const [measuredDimensions, setMeasuredDimensions] = useState<
    Record<number, { width: number; height: number }>
  >({});

  const descriptionInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const woundSizeInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const flatListRef = useRef<FlatList<Photo>>(null);
  const currentIndexRef = useRef(0);

  useEffect(() => {
    let isMounted = true;

    const loadPhotos = async () => {
      if (!Number.isFinite(photoId)) {
        if (isMounted) setLoading(false);
        return;
      }

      try {
        setLoading(true);
        let resolvedAlbumId = Number.isFinite(parsedAlbumId) ? parsedAlbumId : NaN;

        if (!Number.isFinite(resolvedAlbumId)) {
          const foundPhoto = await photoRepository.findById(photoId);
          if (foundPhoto) {
            resolvedAlbumId = foundPhoto.albumId;
          }
        }

        if (!Number.isFinite(resolvedAlbumId)) {
          if (isMounted) {
            setPhotos([]);
            setLoading(false);
          }
          return;
        }

        const albumPhotos = await photoRepository.listByAlbum(resolvedAlbumId);
        const foundIndex = albumPhotos.findIndex((item) => item.id === photoId);
        const startIndex = foundIndex >= 0 ? foundIndex : 0;

        if (isMounted) {
          setPhotos(albumPhotos);
          setInitialIndex(startIndex);
          setCurrentIndex(startIndex);
          currentIndexRef.current = startIndex;
        }
      } catch (error) {
        console.error('Erro ao carregar foto:', error);
        if (isMounted) {
          Alert.alert('Erro', 'Não foi possível carregar a foto selecionada.');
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
  }, [parsedAlbumId, photoId, photoRepository]);

  const currentPhoto = photos[currentIndex] ?? null;
  const hasPrevious = currentIndex > 0;
  const hasNext = currentIndex < photos.length - 1;

  const handleImageMeasured = useCallback((measuredPhotoId: number, imgW: number, imgH: number) => {
    setMeasuredDimensions((prev) => {
      const existing = prev[measuredPhotoId];
      if (existing && existing.width === imgW && existing.height === imgH) {
        return prev;
      }
      return { ...prev, [measuredPhotoId]: { width: imgW, height: imgH } };
    });
  }, []);

  const handleOpenInfoModal = useCallback(
    async (focusField?: 'description' | 'woundSize') => {
      if (!currentPhoto) return;
      setDescriptionDraft(currentPhoto.description ?? '');
      setWoundSizeDraft(currentPhoto.woundSize ?? '');
      setIsInfoVisible(true);

      if (focusField === 'description') {
        setTimeout(() => descriptionInputRef.current?.focus(), 250);
      } else if (focusField === 'woundSize') {
        setTimeout(() => woundSizeInputRef.current?.focus(), 250);
      }

      if (currentPhoto.fileSize === null && resolvedFileSizes[currentPhoto.id] === undefined) {
        const size = await obterTamanhoFoto(currentPhoto.uri);
        setResolvedFileSizes((prev) => ({ ...prev, [currentPhoto.id]: size }));
      }
    },
    [currentPhoto, resolvedFileSizes]
  );

  const handleCloseInfoModal = useCallback(() => {
    if (isSavingDetails) return;
    setIsInfoVisible(false);
  }, [isSavingDetails]);

  const handleSaveDetails = useCallback(async () => {
    if (!currentPhoto || isSavingDetails) return;

    try {
      setIsSavingDetails(true);
      const updated = await photoRepository.updateDetails(currentPhoto.id, {
        description: descriptionDraft,
        woundSize: woundSizeDraft,
      });
      if (updated) {
        setPhotos((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      }
      setIsInfoVisible(false);
    } catch (error) {
      console.error('Erro ao salvar dados da foto:', error);
      Alert.alert('Erro', 'Não foi possível salvar os dados da foto.');
    } finally {
      setIsSavingDetails(false);
    }
  }, [currentPhoto, descriptionDraft, isSavingDetails, photoRepository, woundSizeDraft]);

  const updateIndexFromOffset = useCallback(
    (offsetX: number) => {
      if (width <= 0 || photos.length === 0) return;
      const computed = Math.round(offsetX / width);
      const clamped = Math.max(0, Math.min(photos.length - 1, computed));
      if (clamped !== currentIndexRef.current) {
        currentIndexRef.current = clamped;
        setCurrentIndex(clamped);
        setIsZoomed(false);
      }
    },
    [photos.length, width]
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      updateIndexFromOffset(event.nativeEvent.contentOffset.x);
    },
    [updateIndexFromOffset]
  );

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      updateIndexFromOffset(event.nativeEvent.contentOffset.x);
    },
    [updateIndexFromOffset]
  );

  const handleGoToIndex = useCallback(
    (targetIndex: number) => {
      if (targetIndex < 0 || targetIndex >= photos.length) return;
      setIsZoomed(false);
      currentIndexRef.current = targetIndex;
      setCurrentIndex(targetIndex);
      flatListRef.current?.scrollToIndex({ index: targetIndex, animated: true });
    },
    [photos.length]
  );

  const handleToggleChrome = useCallback(() => {
    setShowChrome((visible) => !visible);
  }, []);

  const handleConfirmDeletePhoto = useCallback(async () => {
    if (!currentPhoto || isDeleting) return;

    try {
      setIsDeleting(true);
      await photoRepository.delete(currentPhoto.id);

      try {
        await eliminarFoto(currentPhoto.uri);
      } catch (storageError) {
        console.error('Erro ao remover arquivo físico da foto:', storageError);
      }

      const remaining = photos.filter((item) => item.id !== currentPhoto.id);
      if (remaining.length === 0) {
        router.back();
        return;
      }

      const nextIndex = Math.min(currentIndexRef.current, remaining.length - 1);
      setIsZoomed(false);
      setPhotos(remaining);
      currentIndexRef.current = nextIndex;
      setCurrentIndex(nextIndex);

      requestAnimationFrame(() => {
        flatListRef.current?.scrollToOffset({
          offset: nextIndex * width,
          animated: false,
        });
      });
    } catch (error) {
      console.error('Erro ao excluir foto:', error);
      Alert.alert('Erro', 'Não foi possível excluir a foto. Tente novamente.');
    } finally {
      setIsDeleting(false);
    }
  }, [currentPhoto, isDeleting, photoRepository, photos, router, width]);

  const handleRequestDeletePhoto = useCallback(() => {
    if (!currentPhoto || isDeleting) return;

    Alert.alert(
      'Excluir Foto',
      'Tem certeza que deseja excluir esta foto clínica permanentemente?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: handleConfirmDeletePhoto,
        },
      ]
    );
  }, [currentPhoto, handleConfirmDeletePhoto, isDeleting]);

  const renderItem = useCallback(
    ({ item, index }: { item: Photo; index: number }) => (
      <ZoomablePhotoSlide
        photoId={item.id}
        uri={item.uri}
        width={width}
        height={height}
        isActive={index === currentIndex}
        onToggleChrome={handleToggleChrome}
        onZoomChange={setIsZoomed}
        onImageMeasured={handleImageMeasured}
      />
    ),
    [currentIndex, handleImageMeasured, handleToggleChrome, height, width]
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<Photo> | null | undefined, index: number) => ({
      length: width,
      offset: width * index,
      index,
    }),
    [width]
  );

  const handleScrollToIndexFailed = useCallback(
    (info: { index: number }) => {
      requestAnimationFrame(() => {
        flatListRef.current?.scrollToOffset({
          offset: info.index * width,
          animated: false,
        });
      });
    },
    [width]
  );

  const displayWidth =
    currentPhoto?.width ?? (currentPhoto ? measuredDimensions[currentPhoto.id]?.width ?? null : null);
  const displayHeight =
    currentPhoto?.height ?? (currentPhoto ? measuredDimensions[currentPhoto.id]?.height ?? null : null);
  const displayFileSize =
    currentPhoto?.fileSize ?? (currentPhoto ? resolvedFileSizes[currentPhoto.id] ?? null : null);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {loading ? (
        <View style={styles.centeredState}>
          <ActivityIndicator size="large" color="#ffffff" />
        </View>
      ) : photos.length === 0 ? (
        <View style={styles.centeredState}>
          <Text style={styles.emptyText}>Foto não encontrada.</Text>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.emptyBackButton, pressed && styles.pressed]}
          >
            <Text style={styles.emptyBackText}>Voltar</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={photos}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          horizontal
          pagingEnabled
          scrollEnabled={!isZoomed}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex}
          getItemLayout={getItemLayout}
          onScrollToIndexFailed={handleScrollToIndexFailed}
          onScroll={handleScroll}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          scrollEventThrottle={16}
          windowSize={3}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          removeClippedSubviews
        />
      )}

      {showChrome && (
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
            <SymbolView
              name="chevron.left"
              size={22}
              tintColor="#ffffff"
              fallback={<Text style={styles.iconFallback}>‹</Text>}
            />
          </Pressable>

          <View style={styles.headerCenter}>
            {Boolean(albumName) && (
              <Text style={styles.headerTitle} numberOfLines={1}>
                {albumName}
              </Text>
            )}
            {photos.length > 0 && (
              <Text style={styles.headerCounter}>
                {currentIndex + 1} de {photos.length}
              </Text>
            )}
          </View>

          {currentPhoto ? (
            <View style={styles.headerRightActions}>
              <Pressable
                onPress={() => handleOpenInfoModal()}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Informações e descrição da foto"
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              >
                <SymbolView
                  name="info.circle"
                  size={20}
                  tintColor="#ffffff"
                  fallback={<Text style={styles.iconFallback}>i</Text>}
                />
              </Pressable>

              <Pressable
                onPress={handleRequestDeletePhoto}
                disabled={isDeleting}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Excluir foto"
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              >
                {isDeleting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <SymbolView
                    name="trash"
                    size={20}
                    tintColor="#ffffff"
                    fallback={<Text style={styles.iconFallback}>🗑</Text>}
                  />
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.iconButtonPlaceholder} />
          )}
        </View>
      )}

      {showChrome && currentPhoto && (
        <View
          pointerEvents="box-none"
          style={[styles.bottomOverlay, { paddingBottom: safeAreaInsets.bottom + Spacing.three }]}
        >
          {/* Medição em cima e descrição completa embaixo */}
          <View style={styles.clinicalOverlayContainer}>
            <Pressable
              onPress={() => handleOpenInfoModal('woundSize')}
              accessibilityRole="button"
              accessibilityLabel="Adicionar ou editar tamanho da ferida"
              style={({ pressed }) => [
                styles.woundSizePill,
                Boolean(currentPhoto.woundSize?.trim()) && styles.quickActionPillFilled,
                pressed && styles.pressed,
              ]}
            >
              <SymbolView
                name="ruler"
                size={14}
                tintColor={
                  currentPhoto.woundSize?.trim() ? '#ffffff' : 'rgba(255, 255, 255, 0.85)'
                }
                fallback={<Text style={styles.quickActionIconFallback}>📏</Text>}
              />
              <Text style={styles.quickActionText}>
                {currentPhoto.woundSize?.trim()
                  ? `Medição: ${currentPhoto.woundSize.trim()}`
                  : 'Adicionar tamanho da ferida'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => handleOpenInfoModal('description')}
              accessibilityRole="button"
              accessibilityLabel="Adicionar ou editar descrição"
              style={({ pressed }) => [
                styles.descriptionBox,
                Boolean(currentPhoto.description?.trim()) && styles.quickActionPillFilled,
                pressed && styles.pressed,
              ]}
            >
              <SymbolView
                name="text.alignleft"
                size={14}
                tintColor={
                  currentPhoto.description?.trim() ? '#ffffff' : 'rgba(255, 255, 255, 0.85)'
                }
                fallback={<Text style={styles.quickActionIconFallback}>📝</Text>}
              />
              <Text
                style={[
                  styles.fullDescriptionText,
                  !currentPhoto.description?.trim() && styles.descriptionPlaceholderText,
                ]}
              >
                {currentPhoto.description?.trim() || 'Adicionar descrição'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.bottomRow}>
            <Pressable
              onPress={() => handleGoToIndex(currentIndex - 1)}
              disabled={!hasPrevious}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Foto anterior"
              style={({ pressed }) => [
                styles.navButton,
                !hasPrevious && styles.navButtonDisabled,
                pressed && hasPrevious && styles.pressed,
              ]}
            >
              <SymbolView
                name="chevron.left"
                size={20}
                tintColor="#ffffff"
                fallback={<Text style={styles.navFallback}>‹</Text>}
              />
            </Pressable>

            <Pressable onPress={() => handleOpenInfoModal()} style={styles.metaContainer}>
              <Text style={styles.timestampText}>
                {formatPhotoTimestamp(currentPhoto.createdAt)}
              </Text>
              {Boolean(patientName) && (
                <Text style={styles.patientText} numberOfLines={1}>
                  Paciente: {patientName}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => handleGoToIndex(currentIndex + 1)}
              disabled={!hasNext}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Próxima foto"
              style={({ pressed }) => [
                styles.navButton,
                !hasNext && styles.navButtonDisabled,
                pressed && hasNext && styles.pressed,
              ]}
            >
              <SymbolView
                name="chevron.right"
                size={20}
                tintColor="#ffffff"
                fallback={<Text style={styles.navFallback}>›</Text>}
              />
            </Pressable>
          </View>
        </View>
      )}

      {/* Modal de Informações Técnicas e Descrição da Foto */}
      <Modal
        visible={isInfoVisible}
        transparent
        animationType="slide"
        onRequestClose={handleCloseInfoModal}
      >
        <KeyboardAvoidingView
          style={styles.infoModalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseInfoModal} />

          <View
            style={[
              styles.infoSheet,
              { paddingBottom: Math.max(safeAreaInsets.bottom, Spacing.three) },
            ]}
          >
            <View style={styles.infoHandle} />

            <View style={styles.infoSheetHeader}>
              <Text style={styles.infoSheetTitle}>Informações da Foto</Text>
              <Pressable
                onPress={handleCloseInfoModal}
                disabled={isSavingDetails}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Fechar informações"
                style={({ pressed }) => [styles.infoCloseButton, pressed && styles.pressed]}
              >
                <SymbolView
                  name="xmark"
                  size={16}
                  tintColor="#ffffff"
                  fallback={<Text style={styles.infoCloseFallback}>✕</Text>}
                />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.infoScrollContent}
            >
              {/* Descrição e Tamanho da Ferida */}
              <View style={styles.infoSection}>
                <Text style={styles.infoSectionTitle}>Registro Clínico</Text>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Tamanho da Ferida</Text>
                  <TextInput
                    ref={woundSizeInputRef}
                    style={styles.singleLineInput}
                    placeholder="Ex: 3,5 × 2,0 cm (comp. × larg.)"
                    placeholderTextColor="rgba(255, 255, 255, 0.45)"
                    value={woundSizeDraft}
                    onChangeText={setWoundSizeDraft}
                    maxLength={80}
                    editable={!isSavingDetails}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Descrição</Text>
                  <TextInput
                    ref={descriptionInputRef}
                    style={styles.descriptionInput}
                    placeholder="Adicione observações sobre a lesão, evolução ou contexto..."
                    placeholderTextColor="rgba(255, 255, 255, 0.45)"
                    value={descriptionDraft}
                    onChangeText={setDescriptionDraft}
                    multiline
                    numberOfLines={4}
                    textAlignVertical="top"
                    maxLength={500}
                    editable={!isSavingDetails}
                  />
                </View>

                <Pressable
                  onPress={handleSaveDetails}
                  disabled={isSavingDetails}
                  style={({ pressed }) => [
                    styles.saveDescriptionButton,
                    pressed && !isSavingDetails && styles.pressed,
                  ]}
                >
                  {isSavingDetails ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.saveDescriptionText}>Salvar</Text>
                  )}
                </Pressable>
              </View>

              {/* Informações da Câmera */}
              <View style={styles.infoSection}>
                <Text style={styles.infoSectionTitle}>Câmera</Text>
                <View style={styles.infoCard}>
                  <View style={styles.infoRow}>
                    <SymbolView
                      name="camera"
                      size={16}
                      tintColor="#0a7ea4"
                      fallback={<Text style={styles.infoIconFallback}>📷</Text>}
                    />
                    <View style={styles.infoRowContent}>
                      <Text style={styles.infoRowLabel}>Configuração da Câmera</Text>
                      <Text style={styles.infoRowValue}>
                        {currentPhoto?.cameraInfo || 'Não registrada'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.infoRowDivider} />

                  <View style={styles.infoRow}>
                    <SymbolView
                      name="calendar"
                      size={16}
                      tintColor="#0a7ea4"
                      fallback={<Text style={styles.infoIconFallback}>📅</Text>}
                    />
                    <View style={styles.infoRowContent}>
                      <Text style={styles.infoRowLabel}>Data e Hora</Text>
                      <Text style={styles.infoRowValue}>
                        {currentPhoto ? formatFullDateTime(currentPhoto.createdAt) : 'Indisponível'}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              {/* Proporções e Tamanho */}
              <View style={styles.infoSection}>
                <Text style={styles.infoSectionTitle}>Proporções e Arquivo</Text>
                <View style={styles.infoCard}>
                  <View style={styles.infoRow}>
                    <SymbolView
                      name="aspectratio"
                      size={16}
                      tintColor="#0a7ea4"
                      fallback={<Text style={styles.infoIconFallback}>📐</Text>}
                    />
                    <View style={styles.infoRowContent}>
                      <Text style={styles.infoRowLabel}>Proporção</Text>
                      <Text style={styles.infoRowValue}>
                        {formatAspectRatio(displayWidth, displayHeight)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.infoRowDivider} />

                  <View style={styles.infoRow}>
                    <SymbolView
                      name="arrow.up.left.and.arrow.down.right"
                      size={16}
                      tintColor="#0a7ea4"
                      fallback={<Text style={styles.infoIconFallback}>↔</Text>}
                    />
                    <View style={styles.infoRowContent}>
                      <Text style={styles.infoRowLabel}>Dimensões</Text>
                      <Text style={styles.infoRowValue}>
                        {formatDimensions(displayWidth, displayHeight)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.infoRowDivider} />

                  <View style={styles.infoRow}>
                    <SymbolView
                      name="internaldrive"
                      size={16}
                      tintColor="#0a7ea4"
                      fallback={<Text style={styles.infoIconFallback}>💾</Text>}
                    />
                    <View style={styles.infoRowContent}>
                      <Text style={styles.infoRowLabel}>Tamanho do Arquivo</Text>
                      <Text style={styles.infoRowValue}>{formatFileSize(displayFileSize)}</Text>
                    </View>
                  </View>
                </View>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    fontSize: 16,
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
  slide: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  fullImage: {
    width: '100%',
    height: '100%',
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
    paddingBottom: Spacing.three,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  iconButtonPlaceholder: {
    width: 40,
    height: 40,
  },
  iconFallback: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '600',
    lineHeight: 22,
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
  headerCounter: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 13,
    marginTop: 2,
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    gap: Spacing.two,
  },
  clinicalOverlayContainer: {
    gap: Spacing.two,
  },
  woundSizePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.three,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  descriptionBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  quickActionPillFilled: {
    backgroundColor: 'rgba(10, 126, 164, 0.35)',
    borderColor: '#0a7ea4',
  },
  quickActionIconFallback: {
    fontSize: 13,
  },
  quickActionText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  fullDescriptionText: {
    flex: 1,
    color: '#ffffff',
    fontSize: 13,
    lineHeight: 19,
  },
  descriptionPlaceholderText: {
    color: 'rgba(255, 255, 255, 0.8)',
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 13,
    fontWeight: '600',
  },
  singleLineInput: {
    borderRadius: Spacing.two,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    color: '#ffffff',
    paddingHorizontal: Spacing.three,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  navButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  navButtonDisabled: {
    opacity: 0.25,
  },
  navFallback: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 24,
  },
  metaContainer: {
    flex: 1,
    alignItems: 'center',
  },
  timestampText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  patientText: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 12,
    marginTop: 2,
  },
  infoModalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  infoSheet: {
    maxHeight: '82%',
    backgroundColor: '#16171a',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  infoHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    marginBottom: Spacing.three,
  },
  infoSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.three,
  },
  infoSheetTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  infoCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  infoCloseFallback: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  infoScrollContent: {
    gap: Spacing.four,
    paddingBottom: Spacing.two,
  },
  infoSection: {
    gap: Spacing.two,
  },
  infoSectionTitle: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  descriptionInput: {
    minHeight: 88,
    borderRadius: Spacing.two,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    color: '#ffffff',
    paddingHorizontal: Spacing.three,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
    lineHeight: 20,
  },
  saveDescriptionButton: {
    alignSelf: 'flex-end',
    minWidth: 140,
    paddingVertical: 10,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    backgroundColor: '#0a7ea4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveDescriptionText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  infoCard: {
    borderRadius: Spacing.three,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  infoRowContent: {
    flex: 1,
    gap: 2,
  },
  infoRowLabel: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 12,
  },
  infoRowValue: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '500',
  },
  infoRowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  infoIconFallback: {
    fontSize: 15,
  },
  pressed: {
    opacity: 0.7,
  },
});
