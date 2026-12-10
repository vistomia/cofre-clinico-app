import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, type ImageLoadEventData } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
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

import { PhotoAnnotationModal } from '@/components/photo-annotation-modal';
import {
  computeContainedImageRect,
  PhotoAnnotationsOverlay,
} from '@/components/photo-annotations-overlay';
import { ShareExportModal } from '@/components/share-export-modal';
import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette, Spacing } from '@/constants/theme';
import type { Album, Photo, PhotoAnnotation } from '@/database';
import { useAlbumRepository } from '@/hooks/use-albums';
import { usePhotoAnnotationRepository } from '@/hooks/use-photo-annotations';
import { usePhotoRepository } from '@/hooks/use-photos';
import {
  shareClinicalPhoto,
  shareClinicalPhotosAsProtectedPdf,
} from '@/services/share-photo';
import { obterTamanhoFoto } from '@/services/storage';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const QUICK_MEASUREMENT_TOKENS = ['mm', 'cm', '×'] as const;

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

function getNextSuggestedAnnotationName(existing: PhotoAnnotation[]): string {
  const usedNames = new Set(existing.map((item) => item.name.trim().toLowerCase()));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let i = 0; i < alphabet.length; i += 1) {
    const candidate = `Pinta ${alphabet[i]}`;
    if (!usedNames.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `Pinta ${existing.length + 1}`;
}

interface ZoomablePhotoSlideProps {
  photoId: number;
  uri: string;
  width: number;
  height: number;
  imageWidth: number | null;
  imageHeight: number | null;
  annotations: PhotoAnnotation[];
  showAnnotations: boolean;
  isMarkingMode: boolean;
  pendingPoint: { x: number; y: number } | null;
  isActive: boolean;
  onToggleChrome: () => void;
  onZoomChange: (zoomed: boolean) => void;
  onImageMeasured: (photoId: number, imgWidth: number, imgHeight: number) => void;
  onRequestAddAnnotation: (photoId: number, x: number, y: number) => void;
  onSelectAnnotation: (annotation: PhotoAnnotation) => void;
  onLongPressAnnotation: (annotation: PhotoAnnotation) => void;
}

function ZoomablePhotoSlide({
  photoId,
  uri,
  width,
  height,
  imageWidth,
  imageHeight,
  annotations,
  showAnnotations,
  isMarkingMode,
  pendingPoint,
  isActive,
  onToggleChrome,
  onZoomChange,
  onImageMeasured,
  onRequestAddAnnotation,
  onSelectAnnotation,
  onLongPressAnnotation,
}: ZoomablePhotoSlideProps) {
  const [isZoomed, setIsZoomed] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const imageRect = useMemo(
    () => computeContainedImageRect(width, height, imageWidth, imageHeight),
    [height, imageHeight, imageWidth, width]
  );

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

  const rectLeft = imageRect.left;
  const rectTop = imageRect.top;
  const rectWidth = imageRect.width;
  const rectHeight = imageRect.height;

  const gesture = useMemo(() => {
    const mapScreenPointToNormalized = (screenX: number, screenY: number) => {
      'worklet';
      if (rectWidth <= 0 || rectHeight <= 0) return null;
      const cx = width / 2;
      const cy = height / 2;
      const ux = cx + (screenX - cx - translateX.value) / scale.value;
      const uy = cy + (screenY - cy - translateY.value) / scale.value;
      const edgeTolerance = 18;
      if (
        ux < rectLeft - edgeTolerance ||
        ux > rectLeft + rectWidth + edgeTolerance ||
        uy < rectTop - edgeTolerance ||
        uy > rectTop + rectHeight + edgeTolerance
      ) {
        return null;
      }
      return {
        x: clampWorklet((ux - rectLeft) / rectWidth, 0.02, 0.98),
        y: clampWorklet((uy - rectTop) / rectHeight, 0.02, 0.98),
      };
    };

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

    // Pressionar e segurar diretamente em cima de uma pinta/lesão abre a janela de marcação
    const longPress = Gesture.LongPress()
      .minDuration(350)
      .maxDistance(16)
      .onStart((event) => {
        const mapped = mapScreenPointToNormalized(event.x, event.y);
        if (mapped) {
          scheduleOnRN(onRequestAddAnnotation, photoId, mapped.x, mapped.y);
        }
      });

    const doubleTap = Gesture.Tap()
      .enabled(!isMarkingMode)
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
      .onEnd((event, success) => {
        if (!success) return;
        if (isMarkingMode) {
          const mapped = mapScreenPointToNormalized(event.x, event.y);
          if (mapped) {
            scheduleOnRN(onRequestAddAnnotation, photoId, mapped.x, mapped.y);
          }
          return;
        }
        scheduleOnRN(onToggleChrome);
      });

    return Gesture.Simultaneous(
      pinch,
      pan,
      isMarkingMode
        ? Gesture.Exclusive(longPress, singleTap)
        : Gesture.Exclusive(longPress, doubleTap, singleTap)
    );
  }, [
    height,
    isMarkingMode,
    isZoomed,
    onRequestAddAnnotation,
    onToggleChrome,
    photoId,
    rectHeight,
    rectLeft,
    rectTop,
    rectWidth,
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

          <PhotoAnnotationsOverlay
            annotations={annotations}
            imageRect={imageRect}
            visible={showAnnotations}
            interactive
            zoomScale={scale}
            pendingPoint={pendingPoint}
            onSelectAnnotation={onSelectAnnotation}
            onLongPressAnnotation={onLongPressAnnotation}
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
  const albumRepository = useAlbumRepository();
  const annotationRepository = usePhotoAnnotationRepository();

  const photoId = Number(id);
  const parsedAlbumId = albumIdParam !== undefined ? Number(albumIdParam) : NaN;

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [currentAlbumId, setCurrentAlbumId] = useState<number | null>(
    Number.isFinite(parsedAlbumId) ? parsedAlbumId : null
  );
  const [patientId, setPatientId] = useState<number | null>(null);
  const [patientAlbums, setPatientAlbums] = useState<Album[]>([]);
  const [annotationsByPhoto, setAnnotationsByPhoto] = useState<Record<number, PhotoAnnotation[]>>(
    {}
  );
  const [initialIndex, setInitialIndex] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showChrome, setShowChrome] = useState(true);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [isMarkingMode, setIsMarkingMode] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isShareModalVisible, setIsShareModalVisible] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  // Modal de marcação pontual (nome + medição sobre a pinta/lesão)
  const [isAnnotationModalVisible, setIsAnnotationModalVisible] = useState(false);
  const [editingAnnotation, setEditingAnnotation] = useState<PhotoAnnotation | null>(null);
  const [pendingAnnotationTarget, setPendingAnnotationTarget] = useState<{
    photoId: number;
    x: number;
    y: number;
  } | null>(null);
  const [isSavingAnnotation, setIsSavingAnnotation] = useState(false);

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
  const lastPinPressTimeRef = useRef(0);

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

        const [albumPhotos, currentAlbum] = await Promise.all([
          photoRepository.listByAlbum(resolvedAlbumId),
          albumRepository.findById(resolvedAlbumId),
        ]);
        const [groupedAnnotations, siblings] = await Promise.all([
          annotationRepository.listByPhotoIds(albumPhotos.map((item) => item.id)),
          currentAlbum ? albumRepository.listByPatient(currentAlbum.patientId) : Promise.resolve([]),
        ]);
        const foundIndex = albumPhotos.findIndex((item) => item.id === photoId);
        const startIndex = foundIndex >= 0 ? foundIndex : 0;

        if (isMounted) {
          setPhotos(albumPhotos);
          setCurrentAlbumId(resolvedAlbumId);
          setPatientId(currentAlbum?.patientId ?? null);
          setPatientAlbums(siblings);
          setAnnotationsByPhoto(groupedAnnotations);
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
  }, [albumRepository, annotationRepository, parsedAlbumId, photoId, photoRepository]);

  const currentPhoto = photos[currentIndex] ?? null;
  const currentAnnotations = useMemo(
    () => (currentPhoto ? annotationsByPhoto[currentPhoto.id] ?? [] : []),
    [annotationsByPhoto, currentPhoto]
  );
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

  const handleAppendWoundSizeToken = useCallback((token: string) => {
    setWoundSizeDraft((current) => {
      const cleaned = current.trimEnd();
      if (!cleaned) {
        return token === '×' ? '' : token;
      }
      if (token === '×') {
        return `${cleaned} × `;
      }
      return `${cleaned} ${token}`;
    });
    woundSizeInputRef.current?.focus();
  }, []);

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
    if (Date.now() - lastPinPressTimeRef.current < 220) return;
    setShowChrome((visible) => !visible);
  }, []);

  const handleRequestAddAnnotation = useCallback(
    (targetPhotoId: number, x: number, y: number) => {
      if (Date.now() - lastPinPressTimeRef.current < 220) return;
      setShowAnnotations(true);
      setEditingAnnotation(null);
      setPendingAnnotationTarget({ photoId: targetPhotoId, x, y });
      setIsAnnotationModalVisible(true);
    },
    []
  );

  const availableLinkAlbums = useMemo(
    () => patientAlbums.filter((item) => item.id !== currentAlbumId),
    [currentAlbumId, patientAlbums]
  );

  const handleEditAnnotation = useCallback((annotation: PhotoAnnotation) => {
    lastPinPressTimeRef.current = Date.now();
    setPendingAnnotationTarget(null);
    setEditingAnnotation(annotation);
    setIsAnnotationModalVisible(true);
  }, []);

  const handleOpenLinkedAlbum = useCallback(
    async (targetAlbumId: number) => {
      try {
        const cached = patientAlbums.find((item) => item.id === targetAlbumId);
        const targetAlbum = cached ?? (await albumRepository.findById(targetAlbumId));
        if (!targetAlbum) {
          Alert.alert('Álbum não encontrado', 'O álbum vinculado a esta marcação foi removido.');
          return;
        }

        setIsAnnotationModalVisible(false);
        router.push({
          pathname: '/album/[id]',
          params: {
            id: String(targetAlbum.id),
            name: targetAlbum.name,
            ...(patientName ? { patientName } : {}),
          },
        });
      } catch (error) {
        console.error('Erro ao abrir álbum vinculado:', error);
        Alert.alert('Erro', 'Não foi possível abrir o álbum vinculado.');
      }
    },
    [albumRepository, patientAlbums, patientName, router]
  );

  const handleCreateLinkedAlbum = useCallback(
    async (newAlbumTitle: string): Promise<Album | null> => {
      if (patientId === null) {
        Alert.alert('Erro', 'Não foi possível identificar o paciente deste álbum.');
        return null;
      }

      try {
        const created = await albumRepository.create(patientId, newAlbumTitle);
        setPatientAlbums((prev) => [created, ...prev]);
        return created;
      } catch (error) {
        console.error('Erro ao criar álbum vinculado:', error);
        Alert.alert('Erro', 'Não foi possível criar o novo álbum.');
        return null;
      }
    },
    [albumRepository, patientId]
  );

  const handleSelectAnnotation = useCallback(
    (annotation: PhotoAnnotation) => {
      lastPinPressTimeRef.current = Date.now();
      if (annotation.linkedAlbumId !== null && !isMarkingMode) {
        void handleOpenLinkedAlbum(annotation.linkedAlbumId);
        return;
      }
      handleEditAnnotation(annotation);
    },
    [handleEditAnnotation, handleOpenLinkedAlbum, isMarkingMode]
  );

  const handleCloseAnnotationModal = useCallback(() => {
    if (isSavingAnnotation) return;
    setIsAnnotationModalVisible(false);
    setEditingAnnotation(null);
    setPendingAnnotationTarget(null);
  }, [isSavingAnnotation]);

  const handleSaveAnnotation = useCallback(
    async ({
      name,
      measurement,
      linkedAlbumId,
    }: {
      name: string;
      measurement: string;
      linkedAlbumId: number | null;
    }) => {
      if (isSavingAnnotation) return;

      try {
        setIsSavingAnnotation(true);

        if (editingAnnotation) {
          const updated = await annotationRepository.update(editingAnnotation.id, {
            name,
            measurement,
            linkedAlbumId,
          });
          if (updated) {
            setAnnotationsByPhoto((prev) => ({
              ...prev,
              [updated.photoId]: (prev[updated.photoId] ?? []).map((item) =>
                item.id === updated.id ? updated : item
              ),
            }));
          }
        } else if (pendingAnnotationTarget) {
          const created = await annotationRepository.create({
            photoId: pendingAnnotationTarget.photoId,
            name,
            measurement,
            x: pendingAnnotationTarget.x,
            y: pendingAnnotationTarget.y,
            linkedAlbumId,
          });
          setAnnotationsByPhoto((prev) => ({
            ...prev,
            [created.photoId]: [...(prev[created.photoId] ?? []), created],
          }));
        }

        setIsAnnotationModalVisible(false);
        setEditingAnnotation(null);
        setPendingAnnotationTarget(null);
      } catch (error) {
        console.error('Erro ao salvar marcação na foto:', error);
        Alert.alert('Erro', 'Não foi possível salvar a marcação nesta foto.');
      } finally {
        setIsSavingAnnotation(false);
      }
    },
    [annotationRepository, editingAnnotation, isSavingAnnotation, pendingAnnotationTarget]
  );

  const handleDeleteAnnotation = useCallback(
    async (annotation: PhotoAnnotation) => {
      if (isSavingAnnotation) return;

      try {
        setIsSavingAnnotation(true);
        await annotationRepository.delete(annotation.id);
        setAnnotationsByPhoto((prev) => ({
          ...prev,
          [annotation.photoId]: (prev[annotation.photoId] ?? []).filter(
            (item) => item.id !== annotation.id
          ),
        }));
        setIsAnnotationModalVisible(false);
        setEditingAnnotation(null);
        setPendingAnnotationTarget(null);
      } catch (error) {
        console.error('Erro ao remover marcação da foto:', error);
        Alert.alert('Erro', 'Não foi possível remover a marcação.');
      } finally {
        setIsSavingAnnotation(false);
      }
    },
    [annotationRepository, isSavingAnnotation]
  );

  const handleConfirmDeletePhoto = useCallback(async () => {
    if (!currentPhoto || isDeleting) return;

    try {
      setIsDeleting(true);
      await photoRepository.delete(currentPhoto.id);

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
      'Mover esta foto para a lixeira? Você poderá restaurá-la durante o prazo de retenção.',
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

  const handleOpenShareModal = useCallback(() => {
    if (!currentPhoto || isSharing || isDeleting) return;
    setIsShareModalVisible(true);
  }, [currentPhoto, isDeleting, isSharing]);

  const handleSharePhotoAsImage = useCallback(async () => {
    if (!currentPhoto || isSharing || isDeleting) return;

    try {
      setIsSharing(true);
      await shareClinicalPhoto(currentPhoto, {
        albumName,
        patientName,
      });
      setIsShareModalVisible(false);
    } catch (error) {
      console.error('Erro ao compartilhar imagem clínica:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Não foi possível compartilhar esta imagem no momento.';
      Alert.alert('Compartilhamento', message);
    } finally {
      setIsSharing(false);
    }
  }, [albumName, currentPhoto, isDeleting, isSharing, patientName]);

  const handleSharePhotoAsPdf = useCallback(
    async (password: string) => {
      if (!currentPhoto || isSharing || isDeleting) return;

      try {
        setIsSharing(true);
        await shareClinicalPhotosAsProtectedPdf([currentPhoto], password, {
          albumName,
          patientName,
          annotationsByPhoto,
        });
        setIsShareModalVisible(false);
      } catch (error) {
        console.error('Erro ao gerar PDF protegido:', error);
        const message =
          error instanceof Error
            ? error.message
            : 'Não foi possível gerar o PDF protegido no momento.';
        Alert.alert('Exportar PDF', message);
      } finally {
        setIsSharing(false);
      }
    },
    [albumName, annotationsByPhoto, currentPhoto, isDeleting, isSharing, patientName]
  );

  const renderItem = useCallback(
    ({ item, index }: { item: Photo; index: number }) => {
      const measured = measuredDimensions[item.id];
      const itemImageWidth = item.width ?? measured?.width ?? null;
      const itemImageHeight = item.height ?? measured?.height ?? null;
      const itemPendingPoint =
        pendingAnnotationTarget && pendingAnnotationTarget.photoId === item.id
          ? { x: pendingAnnotationTarget.x, y: pendingAnnotationTarget.y }
          : null;

      return (
        <ZoomablePhotoSlide
          photoId={item.id}
          uri={item.uri}
          width={width}
          height={height}
          imageWidth={itemImageWidth}
          imageHeight={itemImageHeight}
          annotations={annotationsByPhoto[item.id] ?? []}
          showAnnotations={showAnnotations}
          isMarkingMode={isMarkingMode}
          pendingPoint={itemPendingPoint}
          isActive={index === currentIndex}
          onToggleChrome={handleToggleChrome}
          onZoomChange={setIsZoomed}
          onImageMeasured={handleImageMeasured}
          onRequestAddAnnotation={handleRequestAddAnnotation}
          onSelectAnnotation={handleSelectAnnotation}
          onLongPressAnnotation={handleEditAnnotation}
        />
      );
    },
    [
      annotationsByPhoto,
      currentIndex,
      handleEditAnnotation,
      handleImageMeasured,
      handleRequestAddAnnotation,
      handleSelectAnnotation,
      handleToggleChrome,
      height,
      isMarkingMode,
      measuredDimensions,
      pendingAnnotationTarget,
      showAnnotations,
      width,
    ]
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

  const suggestedAnnotationName = useMemo(() => {
    const targetId = pendingAnnotationTarget?.photoId ?? currentPhoto?.id;
    const list = targetId !== undefined ? annotationsByPhoto[targetId] ?? [] : [];
    return getNextSuggestedAnnotationName(list);
  }, [annotationsByPhoto, currentPhoto?.id, pendingAnnotationTarget?.photoId]);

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
        <>
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(0, 0, 0, 0.64)', 'rgba(0, 0, 0, 0)']}
            style={[styles.topScrim, { height: safeAreaInsets.top + 76 }]}
          />

          <View
            pointerEvents="box-none"
            style={[styles.topOverlay, { paddingTop: Math.max(safeAreaInsets.top, 12) + 8 }]}
          >
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Voltar para o álbum"
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <AppIcon name="chevron.left" size={20} color="#ffffff" />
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
                  onPress={() => {
                    setIsMarkingMode((active) => !active);
                    setShowAnnotations(true);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isMarkingMode
                      ? 'Desativar modo de marcação'
                      : 'Marcar pintas ou lesões na foto'
                  }
                  style={({ pressed }) => [
                    styles.iconButton,
                    isMarkingMode && styles.iconButtonActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon name="mappin.and.ellipse" size={19} color="#ffffff" />
                </Pressable>

                {currentAnnotations.length > 0 && (
                  <Pressable
                    onPress={() => setShowAnnotations((visible) => !visible)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showAnnotations ? 'Ocultar marcações na foto' : 'Mostrar marcações na foto'
                    }
                    style={({ pressed }) => [
                      styles.iconButton,
                      !showAnnotations && styles.iconButtonMuted,
                      pressed && styles.pressed,
                    ]}
                  >
                    <AppIcon
                      name={showAnnotations ? 'eye' : 'eye.slash'}
                      size={18}
                      color="#ffffff"
                    />
                  </Pressable>
                )}

                <Pressable
                  onPress={handleOpenShareModal}
                  disabled={isSharing || isDeleting}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Compartilhar imagem com outro aplicativo"
                  style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                >
                  {isSharing ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <AppIcon name="square.and.arrow.up" size={18} color="#ffffff" />
                  )}
                </Pressable>

                <Pressable
                  onPress={() => handleOpenInfoModal()}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Informações e descrição da foto"
                  style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                >
                  <AppIcon name="info.circle" size={19} color="#ffffff" />
                </Pressable>

                <Pressable
                  onPress={handleRequestDeletePhoto}
                  disabled={isDeleting}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Excluir foto"
                  style={({ pressed }) => [styles.deleteIconButton, pressed && styles.pressed]}
                >
                  {isDeleting ? (
                    <ActivityIndicator size="small" color="#ff9e9e" />
                  ) : (
                    <AppIcon name="trash" size={18} color="#ff9e9e" />
                  )}
                </Pressable>
              </View>
            ) : (
              <View style={styles.iconButtonPlaceholder} />
            )}
          </View>
        </>
      )}

      {/* Banner compacto de Modo Marcação */}
      {isMarkingMode && currentPhoto && (
        <View
          pointerEvents="box-none"
          style={[
            styles.markingBannerContainer,
            { top: Math.max(safeAreaInsets.top, 12) + (showChrome ? 60 : 12) },
          ]}
        >
          <View style={styles.markingBanner}>
            <AppIcon name="mappin.and.ellipse" size={15} color="#ffffff" />
            <Text style={styles.markingBannerText} numberOfLines={1}>
              Toque na imagem para marcar
            </Text>
            <Pressable
              onPress={() => setIsMarkingMode(false)}
              hitSlop={8}
              style={({ pressed }) => [styles.markingDoneButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Concluir marcações"
            >
              <Text style={styles.markingDoneText}>Concluir</Text>
            </Pressable>
          </View>
        </View>
      )}

      {showChrome && currentPhoto && (
        <>
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.78)']}
            style={[
              styles.bottomScrim,
              {
                height:
                  Math.max(safeAreaInsets.bottom, 16) +
                  (currentAnnotations.length > 0 ||
                  Boolean(currentPhoto.woundSize?.trim()) ||
                  Boolean(currentPhoto.description?.trim())
                    ? 170
                    : 105),
              },
            ]}
          />

          <View
            pointerEvents="box-none"
            style={[styles.bottomOverlay, { paddingBottom: Math.max(safeAreaInsets.bottom, 16) }]}
          >
            {/* Marcações pontuais na foto (exibido somente quando há marcações) */}
            {currentAnnotations.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.annotationsChipTrack}
              >
                {currentAnnotations.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => handleSelectAnnotation(item)}
                    onLongPress={() => handleEditAnnotation(item)}
                    style={({ pressed }) => [
                      styles.annotationSummaryChip,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      item.linkedAlbumId !== null
                        ? `Abrir álbum vinculado à ${item.name}`
                        : `Editar ${item.name}`
                    }
                  >
                    {item.linkedAlbumId !== null ? (
                      <AppIcon name="folder" size={12} color={AppPalette.secondary} />
                    ) : (
                      <View style={styles.annotationSummaryDot} />
                    )}
                    <Text style={styles.annotationSummaryName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {Boolean(item.measurement.trim()) && (
                      <Text style={styles.annotationSummaryMeasure} numberOfLines={1}>
                        • {item.measurement}
                      </Text>
                    )}
                    {item.linkedAlbumId !== null && (
                      <AppIcon name="chevron.right" size={11} color={AppPalette.secondary} />
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            )}

            {/* Resumo clínico compacto (exibido apenas se houver medição ou descrição) */}
            {(Boolean(currentPhoto.woundSize?.trim()) ||
              Boolean(currentPhoto.description?.trim())) && (
              <Pressable
                onPress={() => handleOpenInfoModal('description')}
                accessibilityRole="button"
                accessibilityLabel="Editar notas clínicas da foto"
                style={({ pressed }) => [styles.clinicalSummaryCard, pressed && styles.pressed]}
              >
                {Boolean(currentPhoto.woundSize?.trim()) && (
                  <View style={styles.clinicalMeasureBadge}>
                    <AppIcon name="ruler" size={12} color={AppPalette.secondary} />
                    <Text style={styles.clinicalMeasureText} numberOfLines={1}>
                      {currentPhoto.woundSize?.trim()}
                    </Text>
                  </View>
                )}
                {Boolean(currentPhoto.description?.trim()) && (
                  <Text style={styles.fullDescriptionText} numberOfLines={2}>
                    {currentPhoto.description?.trim()}
                  </Text>
                )}
              </Pressable>
            )}

            <View style={styles.bottomRow}>
              {photos.length > 1 ? (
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
                  <AppIcon name="chevron.left" size={18} color="#ffffff" />
                </Pressable>
              ) : (
                <View style={styles.navSpacer} />
              )}

              <Pressable
                onPress={() => handleOpenInfoModal()}
                style={({ pressed }) => [styles.metaPill, pressed && styles.pressed]}
              >
                <Text style={styles.timestampText} numberOfLines={1}>
                  {formatPhotoTimestamp(currentPhoto.createdAt)}
                </Text>
                {Boolean(patientName) && (
                  <Text style={styles.patientText} numberOfLines={1}>
                    {patientName}
                  </Text>
                )}
              </Pressable>

              {photos.length > 1 ? (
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
                  <AppIcon name="chevron.right" size={18} color="#ffffff" />
                </Pressable>
              ) : (
                <View style={styles.navSpacer} />
              )}
            </View>
          </View>
        </>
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
                <AppIcon name="xmark" size={16} color={AppPalette.primary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.infoScrollContent}
            >
              {/* Marcações Pontuais na Foto */}
              {currentAnnotations.length > 0 && (
                <View style={styles.infoSection}>
                  <Text style={styles.infoSectionTitle}>
                    Marcações na Foto ({currentAnnotations.length})
                  </Text>
                  <View style={styles.infoCard}>
                    {currentAnnotations.map((item, idx) => (
                      <View key={item.id}>
                        {idx > 0 && <View style={styles.infoRowDivider} />}
                        <Pressable
                          onPress={() => {
                            setIsInfoVisible(false);
                            handleEditAnnotation(item);
                          }}
                          style={({ pressed }) => [styles.infoRow, pressed && styles.pressed]}
                          accessibilityRole="button"
                          accessibilityLabel={`Editar marcação ${item.name}`}
                        >
                          <AppIcon name="mappin.and.ellipse" size={16} color="#25776f" />
                          <View style={styles.infoRowContent}>
                            <Text style={styles.infoRowLabel}>{item.name}</Text>
                            <Text style={styles.infoRowValue}>
                              {[
                                item.measurement.trim() || null,
                                item.linkedAlbumId !== null
                                  ? `Álbum: ${
                                      patientAlbums.find((a) => a.id === item.linkedAlbumId)
                                        ?.name ?? 'Vinculado'
                                    }`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' • ') || 'Sem medição registrada'}
                            </Text>
                          </View>
                          <AppIcon
                            name="pencil"
                            size={15}
                            color={AppPalette.textSecondary}
                          />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Descrição e Medição */}
              <View style={styles.infoSection}>
                <Text style={styles.infoSectionTitle}>Registro</Text>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Medição</Text>
                  <TextInput
                    ref={woundSizeInputRef}
                    style={styles.singleLineInput}
                    placeholder="Ex: 3,5 × 2,0 cm"
                    placeholderTextColor="rgba(44, 110, 103, 0.55)"
                    value={woundSizeDraft}
                    onChangeText={setWoundSizeDraft}
                    maxLength={80}
                    editable={!isSavingDetails}
                  />
                  <View style={styles.quickTokensRow}>
                    <Text style={styles.quickTokensHint}>Atalhos:</Text>
                    {QUICK_MEASUREMENT_TOKENS.map((token) => (
                      <Pressable
                        key={token}
                        onPress={() => handleAppendWoundSizeToken(token)}
                        disabled={isSavingDetails}
                        style={({ pressed }) => [
                          styles.quickTokenChip,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Inserir ${token}`}
                      >
                        <Text style={styles.quickTokenText}>{token}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Descrição</Text>
                  <TextInput
                    ref={descriptionInputRef}
                    style={styles.descriptionInput}
                    placeholder="Adicione observações..."
                    placeholderTextColor="rgba(44, 110, 103, 0.55)"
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
                    <AppIcon name="camera" size={16} color="#25776f" />
                    <View style={styles.infoRowContent}>
                      <Text style={styles.infoRowLabel}>Configuração da Câmera</Text>
                      <Text style={styles.infoRowValue}>
                        {currentPhoto?.cameraInfo || 'Não registrada'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.infoRowDivider} />

                  <View style={styles.infoRow}>
                    <AppIcon name="calendar" size={16} color="#25776f" />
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
                    <AppIcon name="aspectratio" size={16} color="#25776f" />
                    <View style={styles.infoRowContent}>
                      <Text style={styles.infoRowLabel}>Proporção</Text>
                      <Text style={styles.infoRowValue}>
                        {formatAspectRatio(displayWidth, displayHeight)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.infoRowDivider} />

                  <View style={styles.infoRow}>
                    <AppIcon
                      name="arrow.up.left.and.arrow.down.right"
                      size={16}
                      color="#25776f"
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
                    <AppIcon name="internaldrive" size={16} color="#25776f" />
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
      {/* Modal de Marcação Pontual (Nome + Medição + Álbum vinculado sobre a pinta/lesão) */}
      <PhotoAnnotationModal
        visible={isAnnotationModalVisible}
        annotation={editingAnnotation}
        suggestedName={suggestedAnnotationName}
        availableAlbums={availableLinkAlbums}
        isSaving={isSavingAnnotation}
        onClose={handleCloseAnnotationModal}
        onSave={handleSaveAnnotation}
        onCreateAlbum={patientId !== null ? handleCreateLinkedAlbum : undefined}
        onOpenLinkedAlbum={(targetAlbumId) => void handleOpenLinkedAlbum(targetAlbumId)}
        onDelete={handleDeleteAnnotation}
      />

      <ShareExportModal
        visible={isShareModalVisible}
        photoCount={1}
        isWorking={isSharing}
        onClose={() => setIsShareModalVisible(false)}
        onShareImages={() => void handleSharePhotoAsImage()}
        onShareProtectedPdf={(password) => void handleSharePhotoAsPdf(password)}
      />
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
    gap: 8,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  deleteIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(201, 42, 42, 0.28)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 138, 138, 0.36)',
  },
  iconButtonActive: {
    backgroundColor: AppPalette.primary,
    borderColor: AppPalette.primary,
  },
  iconButtonMuted: {
    opacity: 0.55,
  },
  markingBannerContainer: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  markingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(4, 73, 66, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(230, 248, 247, 0.45)',
  },
  markingBannerText: {
    flex: 1,
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  markingDoneButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: AppPalette.secondary,
  },
  markingDoneText: {
    color: AppPalette.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  annotationsChipTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
  },
  annotationSummaryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(10, 20, 19, 0.68)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  annotationSummaryDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: AppPalette.secondary,
  },
  annotationSummaryName: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    maxWidth: 120,
  },
  annotationSummaryMeasure: {
    color: AppPalette.secondary,
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 96,
  },
  iconButtonPlaceholder: {
    width: 40,
    height: 40,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  headerCounter: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  bottomScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    gap: 10,
  },
  clinicalSummaryCard: {
    backgroundColor: 'rgba(10, 20, 19, 0.66)',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    gap: 4,
  },
  clinicalMeasureBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  clinicalMeasureText: {
    color: AppPalette.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  fullDescriptionText: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontSize: 13,
    lineHeight: 18,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    color: AppPalette.text,
    fontSize: 13,
    fontWeight: '700',
  },
  singleLineInput: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: AppPalette.surfaceSelected,
    backgroundColor: AppPalette.secondary,
    color: AppPalette.text,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
  },
  quickTokensRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  quickTokensHint: {
    color: AppPalette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  quickTokenChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  quickTokenText: {
    color: AppPalette.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  navButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  navSpacer: {
    width: 40,
    height: 40,
  },
  navButtonDisabled: {
    opacity: 0.25,
  },
  metaPill: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  timestampText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  patientText: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 11,
    marginTop: 1,
  },
  infoModalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(6, 26, 24, 0.52)',
  },
  infoSheet: {
    maxHeight: '82%',
    backgroundColor: AppPalette.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 10,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: AppPalette.surfaceSelected,
  },
  infoHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: AppPalette.surfaceSelected,
    marginBottom: 14,
  },
  infoSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  infoSheetTitle: {
    color: AppPalette.text,
    fontSize: 18,
    fontWeight: '700',
  },
  infoCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AppPalette.secondary,
  },
  infoScrollContent: {
    gap: 18,
    paddingBottom: 12,
  },
  infoSection: {
    gap: 8,
  },
  infoSectionTitle: {
    color: AppPalette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    paddingHorizontal: 4,
  },
  descriptionInput: {
    minHeight: 88,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: AppPalette.surfaceSelected,
    backgroundColor: AppPalette.secondary,
    color: AppPalette.text,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
    lineHeight: 20,
  },
  saveDescriptionButton: {
    alignSelf: 'flex-end',
    minWidth: 140,
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveDescriptionText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  infoCard: {
    borderRadius: 18,
    backgroundColor: AppPalette.secondary,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  infoRowContent: {
    flex: 1,
    gap: 2,
  },
  infoRowLabel: {
    color: AppPalette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  infoRowValue: {
    color: AppPalette.text,
    fontSize: 14,
    fontWeight: '600',
  },
  infoRowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: `${AppPalette.primary}18`,
  },
  pressed: {
    opacity: 0.7,
  },
});
