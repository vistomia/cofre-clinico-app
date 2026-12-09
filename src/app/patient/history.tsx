import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { Spacing } from '@/constants/theme';
import type { PatientHistoryPhoto } from '@/database';
import { usePhotoRepository } from '@/hooks/use-photos';
import { useTheme } from '@/hooks/use-theme';
import {
  formatDaysFromFirst,
  groupPhotosByDay,
  type HistoryOrder,
  type PhotoDaySection,
} from '@/utils/photo-history';

const COLUMNS = 3;
const GRID_GAP = 6;

interface LesionFilter {
  albumId: number;
  name: string;
  count: number;
}

export default function PatientHistoryScreen() {
  const { patientId: patientIdParam, patientName } = useLocalSearchParams<{
    patientId?: string;
    patientName?: string;
  }>();
  const patientId = Number(patientIdParam);

  const router = useRouter();
  const theme = useTheme();
  const safeAreaInsets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const photoRepository = usePhotoRepository();

  const [photos, setPhotos] = useState<PatientHistoryPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<HistoryOrder>('oldest_first');
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null);

  const loadHistory = useCallback(async () => {
    if (!Number.isFinite(patientId)) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setPhotos(await photoRepository.listByPatient(patientId));
    } catch (error) {
      console.error('Erro ao carregar histórico de fotos:', error);
      Alert.alert('Erro', 'Não foi possível carregar o histórico de fotos.');
    } finally {
      setLoading(false);
    }
  }, [patientId, photoRepository]);

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [loadHistory])
  );

  const lesionFilters = useMemo<LesionFilter[]>(() => {
    const byAlbum = new Map<number, LesionFilter>();
    for (const photo of photos) {
      const entry = byAlbum.get(photo.albumId);
      if (entry) entry.count += 1;
      else byAlbum.set(photo.albumId, { albumId: photo.albumId, name: photo.albumName, count: 1 });
    }
    return [...byAlbum.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [photos]);

  // Se a lesão filtrada deixou de ter fotos (ex.: apagadas), volta para "Todas".
  const activeAlbumId =
    selectedAlbumId !== null && lesionFilters.some((f) => f.albumId === selectedAlbumId)
      ? selectedAlbumId
      : null;

  const visiblePhotos = useMemo(
    () => (activeAlbumId === null ? photos : photos.filter((p) => p.albumId === activeAlbumId)),
    [activeAlbumId, photos]
  );

  const sections = useMemo(() => groupPhotosByDay(visiblePhotos, order), [order, visiblePhotos]);

  const thumbSize = Math.floor(
    (width - Spacing.three * 2 - GRID_GAP * (COLUMNS - 1)) / COLUMNS
  );

  const handleOpenPhoto = useCallback(
    (photo: PatientHistoryPhoto) => {
      router.push({
        pathname: '/photo/[id]',
        params: {
          id: String(photo.id),
          albumId: String(photo.albumId),
          albumName: photo.albumName,
          ...(patientName ? { patientName } : {}),
        },
      });
    },
    [patientName, router]
  );

  const toggleOrder = useCallback(() => {
    setOrder((current) => (current === 'oldest_first' ? 'newest_first' : 'oldest_first'));
  }, []);

  const renderSection = useCallback(
    ({ item: section }: { item: PhotoDaySection<PatientHistoryPhoto> }) => (
      <View style={styles.daySection}>
        <View style={styles.dayHeader}>
          <ThemedText type="smallBold" style={styles.dayLabel}>
            {section.label}
          </ThemedText>
          <ThemedText type="small" style={{ color: theme.textSecondary }}>
            {formatDaysFromFirst(section.daysFromFirst)}
          </ThemedText>
        </View>

        <View style={styles.grid}>
          {section.photos.map((photo) => (
            <Pressable
              key={photo.id}
              onPress={() => handleOpenPhoto(photo)}
              accessibilityRole="button"
              accessibilityLabel={`Abrir foto da lesão ${photo.albumName}, ${section.label}`}
              style={({ pressed }) => [
                styles.thumb,
                { width: thumbSize, height: thumbSize, backgroundColor: `${theme.text}15` },
                pressed && styles.pressed,
              ]}
            >
              <Image
                source={{ uri: photo.uri }}
                style={styles.thumbImage}
                contentFit="cover"
                transition={150}
              />
              <View style={styles.thumbCaption}>
                <ThemedText style={styles.thumbCaptionText} numberOfLines={1}>
                  {photo.albumName}
                </ThemedText>
                {Boolean(photo.woundSize?.trim()) && (
                  <ThemedText style={styles.thumbCaptionMeta} numberOfLines={1}>
                    {photo.woundSize?.trim()}
                  </ThemedText>
                )}
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    ),
    [handleOpenPhoto, theme.text, theme.textSecondary, thumbSize]
  );

  const photoCountLabel = `${photos.length} ${photos.length === 1 ? 'foto' : 'fotos'}`;
  const lesionCountLabel = `${lesionFilters.length} ${lesionFilters.length === 1 ? 'lesão' : 'lesões'}`;

  const listHeader = (
    <View style={styles.header}>
      <ThemedText type="subtitle" numberOfLines={1}>
        {patientName ?? 'Paciente'}
      </ThemedText>
      <ThemedText type="small" style={{ color: theme.personName }}>
        {photos.length > 0 ? `${photoCountLabel} · ${lesionCountLabel}` : 'Sem fotos registradas'}
      </ThemedText>

      {lesionFilters.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
        >
          <FilterChip
            label={`Todas (${photos.length})`}
            selected={activeAlbumId === null}
            onPress={() => setSelectedAlbumId(null)}
            primary={theme.primary}
            background={theme.secondary}
            textColor={theme.text}
          />
          {lesionFilters.map((filter) => (
            <FilterChip
              key={filter.albumId}
              label={`${filter.name} (${filter.count})`}
              selected={activeAlbumId === filter.albumId}
              onPress={() => setSelectedAlbumId(filter.albumId)}
              primary={theme.primary}
              background={theme.secondary}
              textColor={theme.text}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen
        options={{
          title: 'Histórico',
          headerRight: () =>
            photos.length > 1 ? (
              <Pressable
                onPress={toggleOrder}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={
                  order === 'oldest_first'
                    ? 'Ordenar das mais recentes para as mais antigas'
                    : 'Ordenar das mais antigas para as mais recentes'
                }
                style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
              >
                <AppIcon name="arrow.up.arrow.down" size={20} color={theme.primary} />
              </Pressable>
            ) : null,
        }}
      />

      {loading && photos.length === 0 ? (
        <ActivityIndicator style={styles.loader} color={theme.primary} />
      ) : (
        <FlatList
          data={sections}
          keyExtractor={(section) => section.key}
          renderItem={renderSection}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            <View style={[styles.empty, { backgroundColor: theme.secondary }]}>
              <AppIcon name="photo.stack" size={28} color={theme.primary} />
              <ThemedText type="small" style={styles.emptyText}>
                Nenhuma foto de lesão registrada para este paciente ainda.
              </ThemedText>
            </View>
          }
          contentContainerStyle={[
            styles.content,
            { paddingBottom: safeAreaInsets.bottom + Spacing.six },
          ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={4}
          windowSize={7}
        />
      )}
    </ThemedView>
  );
}

interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  primary: string;
  background: string;
  textColor: string;
}

function FilterChip({ label, selected, onPress, primary, background, textColor }: FilterChipProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? primary : background },
        pressed && styles.pressed,
      ]}
    >
      <ThemedText
        type="small"
        numberOfLines={1}
        style={{ color: selected ? '#ffffff' : textColor }}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.four,
  },
  loader: {
    marginTop: Spacing.six,
  },
  header: {
    gap: 4,
    marginBottom: Spacing.two,
  },
  filters: {
    gap: 8,
    paddingVertical: Spacing.two,
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 18,
    maxWidth: 220,
  },
  daySection: {
    gap: 8,
  },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  dayLabel: {
    fontSize: 15,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  thumb: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  thumbImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  thumbCaption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  thumbCaptionText: {
    color: '#ffffff',
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  thumbCaptionMeta: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 10,
    lineHeight: 13,
  },
  empty: {
    alignItems: 'center',
    gap: 10,
    padding: Spacing.four,
    borderRadius: 20,
  },
  emptyText: {
    textAlign: 'center',
  },
  headerButton: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  pressed: {
    opacity: 0.6,
  },
});
