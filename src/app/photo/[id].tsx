import { useCallback, useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import type { Photo } from '@/database';
import { usePhotoRepository } from '@/hooks/use-photos';
import { eliminarFoto } from '@/services/storage';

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

  const updateIndexFromOffset = useCallback(
    (offsetX: number) => {
      if (width <= 0 || photos.length === 0) return;
      const computed = Math.round(offsetX / width);
      const clamped = Math.max(0, Math.min(photos.length - 1, computed));
      if (clamped !== currentIndexRef.current) {
        currentIndexRef.current = clamped;
        setCurrentIndex(clamped);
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
    ({ item }: { item: Photo }) => (
      <Pressable
        onPress={handleToggleChrome}
        style={[styles.slide, { width, height }]}
        accessibilityRole="imagebutton"
        accessibilityLabel="Foto clínica em tela cheia"
      >
        <Image
          source={{ uri: item.uri }}
          style={styles.fullImage}
          contentFit="contain"
          transition={120}
        />
      </Pressable>
    ),
    [handleToggleChrome, height, width]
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
            <Pressable
              onPress={handleRequestDeletePhoto}
              disabled={isDeleting}
              hitSlop={12}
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

            <View style={styles.metaContainer}>
              <Text style={styles.timestampText}>
                {formatPhotoTimestamp(currentPhoto.createdAt)}
              </Text>
              {Boolean(patientName) && (
                <Text style={styles.patientText} numberOfLines={1}>
                  Paciente: {patientName}
                </Text>
              )}
            </View>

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
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 24,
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
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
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
  pressed: {
    opacity: 0.7,
  },
});
