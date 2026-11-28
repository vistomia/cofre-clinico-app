import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Fab } from '@/components/ui/fab';
import { Spacing } from '@/constants/theme';
import type { Photo } from '@/database';
import { useAlbumRepository } from '@/hooks/use-albums';
import { usePhotoRepository } from '@/hooks/use-photos';
import { useTheme } from '@/hooks/use-theme';

const INITIAL_VISIBLE_COUNT = 12;

function parseSqliteDate(value: string): Date {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatClinicalDateLabel(createdAt: string): string {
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

  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(photoDate);
}

export default function AlbumDetailScreen() {
  const { id, name, patientName } = useLocalSearchParams<{
    id?: string;
    name?: string;
    patientName?: string;
  }>();
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const albumRepository = useAlbumRepository();
  const photoRepository = usePhotoRepository();

  const albumId = Number(id);

  const [albumName, setAlbumName] = useState(name ?? '');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);

  const loadAlbumData = useCallback(async () => {
    if (!Number.isFinite(albumId)) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const [albumPhotos, foundAlbum] = await Promise.all([
        photoRepository.listByAlbum(albumId),
        name ? Promise.resolve(null) : albumRepository.findById(albumId),
      ]);
      setPhotos(albumPhotos);
      if (foundAlbum?.name) {
        setAlbumName(foundAlbum.name);
      }
    } catch (error) {
      console.error('Erro ao carregar fotos do álbum:', error);
      Alert.alert('Erro', 'Não foi possível carregar as fotos deste álbum.');
    } finally {
      setLoading(false);
    }
  }, [albumId, albumRepository, name, photoRepository]);

  useFocusEffect(
    useCallback(() => {
      loadAlbumData();
    }, [loadAlbumData])
  );

  const displayAlbumName = albumName || name || `Álbum #${id ?? ''}`;

  const handleOpenCamera = () => {
    if (!Number.isFinite(albumId)) {
      Alert.alert('Erro', 'Álbum inválido para captura de foto.');
      return;
    }

    router.push({
      pathname: '/album/camera',
      params: {
        album_id: String(albumId),
        albumName: displayAlbumName,
      },
    });
  };

  const visiblePhotos = showAll ? photos : photos.slice(0, INITIAL_VISIBLE_COUNT);
  const hasMorePhotos = photos.length > INITIAL_VISIBLE_COUNT;

  const groupedPhotos = useMemo(() => {
    const groups = new Map<string, Photo[]>();
    for (const photo of visiblePhotos) {
      const label = formatClinicalDateLabel(photo.createdAt);
      const list = groups.get(label) ?? [];
      list.push(photo);
      groups.set(label, list);
    }

    return Array.from(groups.entries()).map(([date, items]) => ({
      date,
      items,
    }));
  }, [visiblePhotos]);

  return (
    <ThemedView style={styles.screenWrapper}>
      <Stack.Screen options={{ title: displayAlbumName }} />

      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingTop: Spacing.three,
            paddingBottom: safeAreaInsets.bottom + 100,
          },
        ]}
      >
        <ThemedView style={styles.header}>
          <ThemedText type="subtitle" style={styles.albumTitle}>
            {displayAlbumName}
          </ThemedText>
          <ThemedText type="small" style={[styles.subtitle, { color: theme.textSecondary }]}>
            {patientName ? `Paciente: ${patientName} • ` : ''}
            {photos.length} {photos.length === 1 ? 'foto protegida' : 'fotos protegidas'}
          </ThemedText>
        </ThemedView>

        {loading ? (
          <ActivityIndicator style={styles.loader} color="#0a7ea4" />
        ) : groupedPhotos.length === 0 ? (
          <ThemedView style={styles.emptyState}>
            <ThemedText style={styles.emptyText}>
              Nenhuma foto registrada neste álbum. Toque no botão + para fotografar com a câmera segura.
            </ThemedText>
          </ThemedView>
        ) : (
          <ThemedView style={styles.timelineContainer}>
            {groupedPhotos.map((group) => (
              <View key={group.date} style={styles.dateGroup}>
                <View
                  style={[
                    styles.datePill,
                    { backgroundColor: theme.text ? `${theme.text}10` : '#e5e5ea' },
                  ]}
                >
                  <ThemedText style={styles.datePillText}>{group.date}</ThemedText>
                </View>

                <View style={styles.photoGrid}>
                  {group.items.map((photo) => (
                    <Pressable
                      key={photo.id}
                      style={({ pressed }) => [
                        styles.photoGridItem,
                        { backgroundColor: theme.text ? `${theme.text}15` : '#f2f2f7' },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      <Image
                        source={{ uri: photo.uri }}
                        style={styles.photoImage}
                        contentFit="cover"
                        transition={150}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </ThemedView>
        )}

        {hasMorePhotos && !showAll && (
          <Pressable
            style={({ pressed }) => [
              styles.seeMoreButton,
              pressed && { opacity: 0.6 },
              {
                backgroundColor: theme.text ? `${theme.text}05` : '#f9f9f9',
                borderColor: theme.text ? `${theme.text}20` : '#ccc',
              },
            ]}
            onPress={() => setShowAll(true)}
          >
            <ThemedText type="smallBold" style={{ color: '#0a7ea4' }}>
              Carregar histórico completo ({photos.length - INITIAL_VISIBLE_COUNT} fotos anteriores)
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>

      <Fab onPress={handleOpenCamera} accessibilityLabel="Abrir câmera clínica" />
    </ThemedView>
  );
}

const { width } = Dimensions.get('window');
const gridSpacing = 2;
const screenPadding = Spacing.four * 2;
const photoSize = (width - screenPadding - gridSpacing * 2) / 3;

const styles = StyleSheet.create({
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  contentContainer: { paddingHorizontal: Spacing.four },

  header: { marginBottom: Spacing.four },
  albumTitle: { marginBottom: Spacing.half },
  subtitle: { opacity: 0.8 },
  loader: { marginTop: Spacing.six },
  emptyState: { marginTop: Spacing.six, alignItems: 'center', paddingHorizontal: Spacing.three },
  emptyText: { opacity: 0.6, textAlign: 'center', fontStyle: 'italic' },

  timelineContainer: { gap: Spacing.five },
  dateGroup: { gap: Spacing.three },

  datePill: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  datePillText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    opacity: 0.7,
  },

  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gridSpacing,
  },
  photoGridItem: {
    width: photoSize,
    height: photoSize,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },

  seeMoreButton: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
    marginTop: Spacing.six,
    borderWidth: 1,
    borderRadius: Spacing.three,
  },
});
