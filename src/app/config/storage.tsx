import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  formatBytes,
  formatBytesParts,
  loadStorageMetrics,
  type StorageMetrics,
} from '@/services/storage-metrics';

const AVATAR_COLORS = ['#036259', '#673AB7', '#9C1F58', '#8C4B0C', '#006064', '#25776f'];
const TRASH_TILE_FALLBACK_COLORS = ['#3e5c5a', '#2d4b48', '#4b6c69', '#1e3735'];

const EMPTY_METRICS: StorageMetrics = {
  deviceTotalBytes: 0,
  deviceFreeBytes: 0,
  otherAppsBytes: 0,
  appUsedBytes: 0,
  activeMediaBytes: 0,
  trashTotalBytes: 0,
  trashItemsCount: 0,
  trashPreviews: [],
  patients: [],
};

function getSegmentedRadius(isFirst: boolean, isLast: boolean): ViewStyle {
  if (isFirst && isLast) return { borderRadius: 20 };
  if (isFirst) {
    return {
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderBottomLeftRadius: 6,
      borderBottomRightRadius: 6,
    };
  }
  if (isLast) {
    return {
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
      borderBottomLeftRadius: 20,
      borderBottomRightRadius: 20,
    };
  }
  return { borderRadius: 6 };
}

function formatPatientCounts(albumCount: number, photoCount: number): string {
  const albumLabel = albumCount === 1 ? '1 álbum' : `${albumCount} álbuns`;
  const photoLabel = photoCount === 1 ? '1 foto' : `${photoCount} fotos`;
  return `${albumLabel} • ${photoLabel}`;
}

export default function StorageManagementScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const db = useSQLiteContext();

  const [metrics, setMetrics] = useState<StorageMetrics>(EMPTY_METRICS);
  const [retentionParam, setRetentionParam] = useState<string>('30');
  const [loading, setLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const refreshMetrics = useCallback(async () => {
    try {
      const [loadedMetrics, storedRetentionId, storedCustomDays] = await Promise.all([
        loadStorageMetrics(db),
        db.getFirstAsync<{ value: string }>(
          "SELECT value FROM app_settings WHERE key = 'trash_retention_id'"
        ),
        db.getFirstAsync<{ value: string }>(
          "SELECT value FROM app_settings WHERE key = 'trash_custom_days'"
        ),
      ]);

      setMetrics(loadedMetrics);

      if (storedRetentionId?.value === 'never') {
        setRetentionParam('never');
      } else if (storedRetentionId?.value === 'custom' && storedCustomDays?.value) {
        setRetentionParam(storedCustomDays.value);
      } else if (storedRetentionId?.value) {
        setRetentionParam(storedRetentionId.value);
      }
    } catch (error) {
      console.error('Erro ao carregar métricas de armazenamento:', error);
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void refreshMetrics();
    }, [refreshMetrics])
  );

  const usedParts = useMemo(() => formatBytesParts(metrics.appUsedBytes), [metrics.appUsedBytes]);
  const freeParts = useMemo(
    () =>
      metrics.deviceTotalBytes > 0
        ? formatBytesParts(metrics.deviceFreeBytes)
        : { value: '—', unit: '' },
    [metrics.deviceFreeBytes, metrics.deviceTotalBytes]
  );

  const { appBarPercent, otherBarPercent } = useMemo(() => {
    if (metrics.deviceTotalBytes <= 0) {
      return {
        appBarPercent: metrics.appUsedBytes > 0 ? 100 : 0,
        otherBarPercent: 0,
      };
    }

    const rawAppPercent = (metrics.appUsedBytes / metrics.deviceTotalBytes) * 100;
    const appPercent =
      metrics.appUsedBytes > 0 ? Math.min(100, Math.max(rawAppPercent, 2)) : 0;
    const rawOtherPercent = (metrics.otherAppsBytes / metrics.deviceTotalBytes) * 100;
    const otherPercent = Math.max(0, Math.min(100 - appPercent, rawOtherPercent));

    return {
      appBarPercent: appPercent,
      otherBarPercent: otherPercent,
    };
  }, [metrics.appUsedBytes, metrics.deviceTotalBytes, metrics.otherAppsBytes]);

  const visibleTrashTiles = useMemo(
    () => metrics.trashPreviews.slice(0, 4),
    [metrics.trashPreviews]
  );
  const extraTrashCount = Math.max(0, metrics.trashItemsCount - 4);

  const filteredPatients = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return metrics.patients;
    return metrics.patients.filter((item) => item.name.toLowerCase().includes(query));
  }, [metrics.patients, searchQuery]);

  const handleOpenTrash = useCallback(() => {
    router.push({
      pathname: '/config/trash',
      params: { retention: retentionParam },
    });
  }, [retentionParam, router]);

  return (
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Cabeçalho */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: safeAreaInsets.top + 8,
            backgroundColor: theme.background,
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <AppIcon name="chevron.left" size={24} color={theme.text} />
        </Pressable>

        <ThemedText style={[styles.topBarTitle, { color: theme.text }]} numberOfLines={1}>
          Gerenciar armazenamento
        </ThemedText>
      </View>

      {loading ? (
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={theme.primary} />
          <ThemedText style={[styles.loadingText, { color: theme.textSecondary }]}>
            Calculando uso de armazenamento...
          </ThemedText>
        </View>
      ) : (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.contentContainer,
            { paddingBottom: Math.max(safeAreaInsets.bottom, 20) + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Armazenamento do dispositivo */}
          <View style={[styles.storageCard, { backgroundColor: theme.secondary }]}>
            <ThemedText style={[styles.cardEyebrow, { color: theme.textSecondary }]}>
              Armazenamento do dispositivo
            </ThemedText>

            <View style={styles.numbersRow}>
              <View>
                <View style={styles.bigValueRow}>
                  <ThemedText style={[styles.bigValue, { color: theme.text }]}>
                    {usedParts.value}
                  </ThemedText>
                  <ThemedText style={[styles.bigUnit, { color: theme.text }]}>
                    {' '}
                    {usedParts.unit}
                  </ThemedText>
                </View>
                <ThemedText style={[styles.numberCaption, { color: theme.textSecondary }]}>
                  Usado pelo app
                </ThemedText>
              </View>

              <View style={styles.rightAligned}>
                <View style={styles.bigValueRow}>
                  <ThemedText style={[styles.bigValue, { color: theme.textSecondary }]}>
                    {freeParts.value}
                  </ThemedText>
                  {Boolean(freeParts.unit) && (
                    <ThemedText style={[styles.bigUnit, { color: theme.textSecondary }]}>
                      {' '}
                      {freeParts.unit}
                    </ThemedText>
                  )}
                </View>
                <ThemedText style={[styles.numberCaption, { color: theme.textSecondary }]}>
                  Livre
                </ThemedText>
              </View>
            </View>

            {/* Barra segmentada */}
            <View style={[styles.barTrack, { backgroundColor: theme.background }]}>
              {appBarPercent > 0 && (
                <View
                  style={[
                    styles.barSegmentApp,
                    { backgroundColor: theme.primary, width: `${appBarPercent}%` },
                  ]}
                />
              )}
              {otherBarPercent > 0 && (
                <View style={[styles.barSegmentOther, { width: `${otherBarPercent}%` }]} />
              )}
            </View>

            {/* Legenda */}
            <View style={styles.legendRow}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: theme.primary }]} />
                <ThemedText style={[styles.legendText, { color: theme.text }]}>
                  Cofre Clínico ({formatBytes(metrics.appUsedBytes)})
                </ThemedText>
              </View>

              {metrics.deviceTotalBytes > 0 && (
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, styles.legendDotOther]} />
                  <ThemedText style={[styles.legendText, { color: theme.textSecondary }]}>
                    Outros apps ({formatBytes(metrics.otherAppsBytes)})
                  </ThemedText>
                </View>
              )}
            </View>

            <ThemedText style={[styles.storageHint, { color: theme.textSecondary }]}>
              Excluir mídias libera espaço imediatamente no dispositivo. Todas as imagens clínicas
              permanecem isoladas fora da galeria pública.
            </ThemedText>
          </View>

          {/* Seção: Revisar e excluir itens */}
          <View style={styles.sectionBlock}>
            <ThemedText type="smallBold" style={styles.sectionHeading}>
              Revisar e excluir itens
            </ThemedText>

            {/* Bloco: Na lixeira */}
            <View style={styles.mediaGroup}>
              <Pressable
                onPress={handleOpenTrash}
                style={({ pressed }) => [styles.mediaGroupHeader, pressed && styles.pressed]}
              >
                <ThemedText type="smallBold" style={styles.mediaGroupTitle}>
                  Na lixeira{metrics.trashItemsCount > 0 ? ` (${metrics.trashItemsCount})` : ''}
                </ThemedText>
                <View style={styles.mediaGroupRight}>
                  <ThemedText style={[styles.mediaGroupSize, { color: theme.textSecondary }]}>
                    {formatBytes(metrics.trashTotalBytes)}
                  </ThemedText>
                  <AppIcon name="chevron.right" size={16} color={theme.textSecondary} />
                </View>
              </Pressable>

              {visibleTrashTiles.length > 0 ? (
                <View style={styles.mediaTilesRow}>
                  {visibleTrashTiles.map((item, index) => {
                    const isLastWithExtra = index === 3 && extraTrashCount > 0;
                    const fallbackBg =
                      TRASH_TILE_FALLBACK_COLORS[index % TRASH_TILE_FALLBACK_COLORS.length];

                    return (
                      <Pressable
                        key={item.key}
                        onPress={handleOpenTrash}
                        style={({ pressed }) => [
                          styles.mediaTile,
                          { backgroundColor: fallbackBg },
                          pressed && styles.pressed,
                        ]}
                      >
                        {item.uri ? (
                          <Image
                            source={{ uri: item.uri }}
                            style={styles.mediaTileImage}
                            contentFit="cover"
                          />
                        ) : (
                          <AppIcon
                            name={
                              item.type === 'patient'
                                ? 'person'
                                : item.type === 'album'
                                  ? 'folder'
                                  : 'trash'
                            }
                            size={22}
                            color="rgba(255, 255, 255, 0.45)"
                          />
                        )}
                        <Text style={styles.mediaTileSize}>{formatBytes(item.sizeBytes)}</Text>
                        {isLastWithExtra && (
                          <View style={styles.mediaTileOverlay}>
                            <Text style={styles.mediaTileExtra}>+{extraTrashCount}</Text>
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                  {visibleTrashTiles.length < 4 &&
                    Array.from({ length: 4 - visibleTrashTiles.length }).map((_, fillerIndex) => (
                      <View key={`filler-${fillerIndex}`} style={styles.mediaTileSpacer} />
                    ))}
                </View>
              ) : (
                <Pressable
                  onPress={handleOpenTrash}
                  style={({ pressed }) => [
                    styles.emptyTrashCard,
                    { backgroundColor: theme.secondary },
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon name="checkmark.circle" size={18} color={theme.primary} />
                  <ThemedText style={[styles.emptyTrashText, { color: theme.textSecondary }]}>
                    Nenhum item na lixeira no momento.
                  </ThemedText>
                </Pressable>
              )}
            </View>
          </View>

          {/* Seção: Pacientes por tamanho */}
          <View style={styles.sectionBlock}>
            <View style={styles.patientsHeaderRow}>
              <ThemedText type="smallBold" style={styles.sectionHeading}>
                Pacientes ({metrics.patients.length})
              </ThemedText>

              {metrics.patients.length > 0 && (
                <Pressable
                  onPress={() => {
                    setIsSearching((prev) => !prev);
                    setSearchQuery('');
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={isSearching ? 'Fechar busca de pacientes' : 'Buscar paciente'}
                  style={({ pressed }) => [
                    styles.searchToggleBtn,
                    { backgroundColor: theme.secondary },
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon
                    name={isSearching ? 'xmark' : 'magnifyingglass'}
                    size={16}
                    color={theme.primary}
                  />
                </Pressable>
              )}
            </View>

            {isSearching && (
              <View style={[styles.searchBox, { backgroundColor: theme.secondary }]}>
                <AppIcon name="magnifyingglass" size={16} color={theme.primary} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Filtrar paciente..."
                  placeholderTextColor={theme.textSecondary}
                  style={[styles.searchInput, { color: theme.text }]}
                  autoFocus
                />
              </View>
            )}

            {filteredPatients.length > 0 ? (
              <View>
                {filteredPatients.map((row, index) => {
                  const radiusStyle = getSegmentedRadius(
                    index === 0,
                    index === filteredPatients.length - 1
                  );
                  const avatarColor = AVATAR_COLORS[row.id % AVATAR_COLORS.length];

                  return (
                    <View
                      key={row.id}
                      style={index < filteredPatients.length - 1 && styles.segmentedGap}
                    >
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/patient/[id]',
                            params: { id: String(row.id) },
                          })
                        }
                        style={({ pressed }) => [
                          styles.patientRow,
                          radiusStyle,
                          { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
                        ]}
                      >
                        {row.avatarUri ? (
                          <Image
                            source={{ uri: row.avatarUri }}
                            style={styles.patientAvatarImage}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={[styles.patientAvatar, { backgroundColor: avatarColor }]}>
                            <Text style={styles.patientInitial}>
                              {row.name.trim().charAt(0).toUpperCase() || '?'}
                            </Text>
                          </View>
                        )}

                        <View style={styles.patientInfo}>
                          <ThemedText
                            type="smallBold"
                            style={[styles.patientName, { color: theme.personName }]}
                            numberOfLines={1}
                          >
                            {row.name}
                          </ThemedText>
                          <ThemedText
                            style={[styles.patientMeta, { color: theme.textSecondary }]}
                            numberOfLines={1}
                          >
                            {formatPatientCounts(row.albumCount, row.photoCount)}
                          </ThemedText>
                        </View>

                        <ThemedText style={[styles.patientSize, { color: theme.textSecondary }]}>
                          {formatBytes(row.totalBytes)}
                        </ThemedText>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : (
              <View style={[styles.emptyPatientsCard, { backgroundColor: theme.secondary }]}>
                <ThemedText style={[styles.emptyPatientsText, { color: theme.textSecondary }]}>
                  {searchQuery.trim()
                    ? 'Nenhum paciente encontrado com esse filtro.'
                    : 'Nenhum paciente cadastrado ainda.'}
                </ThemedText>
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 20,
    fontWeight: '700',
    flex: 1,
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 24,
  },
  loadingText: {
    fontSize: 14,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: Spacing.one,
    gap: 22,
  },
  storageCard: {
    borderRadius: 22,
    padding: 16,
    gap: 12,
  },
  cardEyebrow: {
    fontSize: 13,
    fontWeight: '600',
  },
  numbersRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  bigValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  bigValue: {
    fontSize: 30,
    fontWeight: '700',
    lineHeight: 34,
    fontVariant: ['tabular-nums'],
  },
  bigUnit: {
    fontSize: 15,
    fontWeight: '700',
  },
  numberCaption: {
    fontSize: 12,
    marginTop: 2,
  },
  rightAligned: {
    alignItems: 'flex-end',
  },
  barTrack: {
    height: 10,
    borderRadius: 5,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  barSegmentApp: {
    height: '100%',
  },
  barSegmentOther: {
    height: '100%',
    backgroundColor: '#e09f3e',
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  legendDotOther: {
    backgroundColor: '#e09f3e',
  },
  legendText: {
    fontSize: 12,
    fontWeight: '600',
  },
  storageHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeading: {
    fontSize: 13,
    paddingHorizontal: 6,
    letterSpacing: 0.2,
  },
  mediaGroup: {
    gap: 10,
  },
  mediaGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  mediaGroupTitle: {
    fontSize: 15,
  },
  mediaGroupRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  mediaGroupSize: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  mediaTilesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  mediaTile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  mediaTileImage: {
    ...StyleSheet.absoluteFill,
  },
  mediaTileSpacer: {
    flex: 1,
  },
  mediaTileSize: {
    position: 'absolute',
    top: 6,
    right: 6,
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  mediaTileOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(6, 26, 24, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaTileExtra: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  emptyTrashCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
  },
  emptyTrashText: {
    fontSize: 13,
    flex: 1,
  },
  patientsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  searchToggleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 2,
  },
  segmentedGap: {
    marginBottom: 3,
  },
  patientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  patientAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  patientAvatarImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  patientInitial: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  patientInfo: {
    flex: 1,
    gap: 2,
  },
  patientName: {
    fontSize: 15,
  },
  patientMeta: {
    fontSize: 12,
  },
  patientSize: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  emptyPatientsCard: {
    borderRadius: 18,
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  emptyPatientsText: {
    fontSize: 13,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
