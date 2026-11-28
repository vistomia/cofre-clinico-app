import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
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
import { usePhotoRepository } from '@/hooks/use-photos';
import { ensureCameraPermission } from '@/hooks/use-camera-permission';
import { useTheme } from '@/hooks/use-theme';
import { salvarFotoAlbum } from '@/services/storage';

const INITIAL_VISIBLE_COUNT = 5;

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
  const { id, albumNumber, patientName } = useLocalSearchParams<{
    id?: string;
    albumNumber?: string;
    patientName?: string;
  }>();
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const photoRepository = usePhotoRepository();

  const albumId = Number(id);

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCapturing, setIsCapturing] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const loadPhotos = useCallback(async () => {
    if (!Number.isFinite(albumId)) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const result = await photoRepository.listByAlbum(albumId);
      setPhotos(result);
    } catch (error) {
      console.error('Erro ao carregar fotos do álbum:', error);
      Alert.alert('Erro', 'Não foi possível carregar as fotos deste álbum.');
    } finally {
      setLoading(false);
    }
  }, [albumId, photoRepository]);

  useFocusEffect(
    useCallback(() => {
      loadPhotos();
    }, [loadPhotos])
  );

  const handleCapturePhoto = async () => {
    if (!Number.isFinite(albumId) || isCapturing) return;

    try {
      setIsCapturing(true);

      const hasPermission = await ensureCameraPermission();
      if (!hasPermission) {
        return;
      }

      const captureResult = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        exif: false,
      });

      if (captureResult.canceled || !captureResult.assets?.[0]?.uri) {
        return;
      }

      const tempUri = captureResult.assets[0].uri;

      // Move a foto temporária para o Sandbox privado do app (FileSystem.documentDirectory)
      const secureUri = await salvarFotoAlbum(tempUri, albumId);

      // Persiste a URI segura no SQLite e recarrega a grade
      await photoRepository.create(albumId, secureUri);
      await loadPhotos();
    } catch (error) {
      console.error('Erro ao capturar e salvar foto clínica:', error);
      Alert.alert('Erro', 'Não foi possível capturar ou salvar a foto no cofre.');
    } finally {
      setIsCapturing(false);
    }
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

  const displayAlbumLabel = albumNumber ?? id ?? '';

  return (
    <ThemedView style={styles.screenWrapper}>
      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingTop: safeAreaInsets.top + Spacing.four,
            paddingBottom: safeAreaInsets.bottom + 100,
          },
        ]}
      >
        <ThemedView style={styles.header}>
          <ThemedText type="default" style={styles.subtitle}>
            Paciente: {patientName ?? '—'} • Álbum {displayAlbumLabel}
          </ThemedText>
        </ThemedView>

        {loading ? (
          <ActivityIndicator style={styles.loader} color="#0a7ea4" />
        ) : groupedPhotos.length === 0 ? (
          <ThemedView style={styles.emptyState}>
            <ThemedText style={styles.emptyText}>
              Nenhuma foto registrada neste álbum. Toque no botão + para fotografar.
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

      <Fab onPress={handleCapturePhoto} accessibilityLabel="Adicionar nova foto" />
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

  header: { marginBottom: Spacing.six },
  subtitle: { opacity: 0.7, marginTop: Spacing.one },
  loader: { marginTop: Spacing.six },
  emptyState: { marginTop: Spacing.six, alignItems: 'center' },
  emptyText: { opacity: 0.6, textAlign: 'center', fontStyle: 'italic' },

  timelineContainer: { gap: Spacing.six },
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
