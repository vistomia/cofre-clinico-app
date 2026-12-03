import { useCallback, useMemo, useState } from 'react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { Spacing } from '@/constants/theme';
import { usePatients } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';

const LARGE_MEDIA_MOCK = [
  { id: 'l1', size: '14,2 MB', bg: '#1b4d47', tag: 'HD' },
  { id: 'l2', size: '11,8 MB', bg: '#285f58', tag: 'HD' },
  { id: 'l3', size: '9,4 MB', bg: '#31726a', tag: 'HD' },
  { id: 'l4', size: '8,1 MB', bg: '#133a36', extraCount: '+43' },
];

const TRASH_MEDIA_MOCK = [
  { id: 't1', size: '12,4 MB', bg: '#3e5c5a' },
  { id: 't2', size: '8,7 MB', bg: '#2d4b48' },
  { id: 't3', size: '6,1 MB', bg: '#4b6c69' },
  { id: 't4', size: '5,3 MB', bg: '#1e3735', extraCount: '+9' },
];

const MOCK_PATIENT_SIZES = ['1,4 GB', '613,6 MB', '469,9 MB', '218,4 MB', '142,0 MB', '84,5 MB'];

const FALLBACK_PATIENTS = [
  { id: 'm1', name: 'Maria Helena Silva', size: '1,4 GB', color: '#036259' },
  { id: 'm2', name: 'Carlos Eduardo Souza', size: '613,6 MB', color: '#25776f' },
  { id: 'm3', name: 'Ana Paula Ferreira', size: '469,9 MB', color: '#673AB7' },
  { id: 'm4', name: 'João Pedro Oliveira', size: '218,4 MB', color: '#8C4B0C' },
];

const AVATAR_COLORS = ['#036259', '#673AB7', '#9C1F58', '#8C4B0C', '#006064', '#25776f'];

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

export default function StorageMockupScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const { patients, loadPatients } = usePatients();

  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useFocusEffect(
    useCallback(() => {
      loadPatients();
    }, [loadPatients])
  );

  const patientStorageRows = useMemo(() => {
    const baseList =
      patients.length > 0
        ? patients.map((patient, index) => ({
            id: String(patient.id),
            name: patient.name,
            size: MOCK_PATIENT_SIZES[index % MOCK_PATIENT_SIZES.length],
            color: AVATAR_COLORS[index % AVATAR_COLORS.length],
          }))
        : FALLBACK_PATIENTS;

    const query = searchQuery.trim().toLowerCase();
    if (!query) return baseList;
    return baseList.filter((item) => item.name.toLowerCase().includes(query));
  }, [patients, searchQuery]);

  const handleMockAction = (title: string) => {
    Alert.alert(title, 'Visualização em modo mockup. A limpeza real será conectada em breve.');
  };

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

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: Math.max(safeAreaInsets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Armazenamento do dispositivo (baseado em Untitled.jpg) */}
        <View style={[styles.storageCard, { backgroundColor: theme.secondary }]}>
          <ThemedText style={[styles.cardEyebrow, { color: theme.textSecondary }]}>
            Armazenamento do dispositivo
          </ThemedText>

          <View style={styles.numbersRow}>
            <View>
              <View style={styles.bigValueRow}>
                <ThemedText style={[styles.bigValue, { color: theme.text }]}>4,8</ThemedText>
                <ThemedText style={[styles.bigUnit, { color: theme.text }]}> GB</ThemedText>
              </View>
              <ThemedText style={[styles.numberCaption, { color: theme.textSecondary }]}>
                Usado
              </ThemedText>
            </View>

            <View style={styles.rightAligned}>
              <View style={styles.bigValueRow}>
                <ThemedText style={[styles.bigValue, { color: theme.textSecondary }]}>
                  124
                </ThemedText>
                <ThemedText style={[styles.bigUnit, { color: theme.textSecondary }]}> GB</ThemedText>
              </View>
              <ThemedText style={[styles.numberCaption, { color: theme.textSecondary }]}>
                Livre
              </ThemedText>
            </View>
          </View>

          {/* Barra segmentada */}
          <View style={[styles.barTrack, { backgroundColor: theme.background }]}>
            <View style={[styles.barSegmentApp, { backgroundColor: theme.primary }]} />
            <View style={styles.barSegmentOther} />
          </View>

          {/* Legenda */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: theme.primary }]} />
              <ThemedText style={[styles.legendText, { color: theme.text }]}>
                Cofre Clínico (4,8 GB)
              </ThemedText>
            </View>

            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotOther]} />
              <ThemedText style={[styles.legendText, { color: theme.textSecondary }]}>
                Outros apps (119 GB)
              </ThemedText>
            </View>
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

          {/* Bloco: Maiores que 5 MB */}
          <View style={styles.mediaGroup}>
            <Pressable
              onPress={() => handleMockAction('Arquivos maiores que 5 MB')}
              style={({ pressed }) => [styles.mediaGroupHeader, pressed && styles.pressed]}
            >
              <ThemedText type="smallBold" style={styles.mediaGroupTitle}>
                Maiores que 5 MB
              </ThemedText>
              <View style={styles.mediaGroupRight}>
                <ThemedText style={[styles.mediaGroupSize, { color: theme.textSecondary }]}>
                  1,9 GB
                </ThemedText>
                <AppIcon name="chevron.right" size={16} color={theme.textSecondary} />
              </View>
            </Pressable>

            <View style={styles.mediaTilesRow}>
              {LARGE_MEDIA_MOCK.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => handleMockAction('Revisar fotos maiores que 5 MB')}
                  style={({ pressed }) => [
                    styles.mediaTile,
                    { backgroundColor: item.bg },
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon name="photo.stack" size={24} color="rgba(255, 255, 255, 0.35)" />
                  <Text style={styles.mediaTileSize}>{item.size}</Text>
                  {item.extraCount && (
                    <View style={styles.mediaTileOverlay}>
                      <Text style={styles.mediaTileExtra}>{item.extraCount}</Text>
                    </View>
                  )}
                </Pressable>
              ))}
            </View>
          </View>

          {/* Bloco: Na lixeira */}
          <View style={styles.mediaGroup}>
            <Pressable
              onPress={() => router.push('/config/trash')}
              style={({ pressed }) => [styles.mediaGroupHeader, pressed && styles.pressed]}
            >
              <ThemedText type="smallBold" style={styles.mediaGroupTitle}>
                Na lixeira
              </ThemedText>
              <View style={styles.mediaGroupRight}>
                <ThemedText style={[styles.mediaGroupSize, { color: theme.textSecondary }]}>
                  186 MB
                </ThemedText>
                <AppIcon name="chevron.right" size={16} color={theme.textSecondary} />
              </View>
            </Pressable>

            <View style={styles.mediaTilesRow}>
              {TRASH_MEDIA_MOCK.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => router.push('/config/trash')}
                  style={({ pressed }) => [
                    styles.mediaTile,
                    { backgroundColor: item.bg },
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon name="trash" size={22} color="rgba(255, 255, 255, 0.35)" />
                  <Text style={styles.mediaTileSize}>{item.size}</Text>
                  {item.extraCount && (
                    <View style={styles.mediaTileOverlay}>
                      <Text style={styles.mediaTileExtra}>{item.extraCount}</Text>
                    </View>
                  )}
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        {/* Seção: Pacientes por tamanho (como "Chats" em Untitled.jpg) */}
        <View style={styles.sectionBlock}>
          <View style={styles.patientsHeaderRow}>
            <ThemedText type="smallBold" style={styles.sectionHeading}>
              Pacientes
            </ThemedText>

            <Pressable
              onPress={() => {
                setIsSearching((prev) => !prev);
                setSearchQuery('');
              }}
              hitSlop={8}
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

          <View>
            {patientStorageRows.map((row, index) => {
              const radiusStyle = getSegmentedRadius(
                index === 0,
                index === patientStorageRows.length - 1
              );

              return (
                <View
                  key={row.id}
                  style={index < patientStorageRows.length - 1 && styles.segmentedGap}
                >
                  <Pressable
                    onPress={() => handleMockAction(`Armazenamento de ${row.name}`)}
                    style={({ pressed }) => [
                      styles.patientRow,
                      radiusStyle,
                      { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
                    ]}
                  >
                    <View style={[styles.patientAvatar, { backgroundColor: row.color }]}>
                      <Text style={styles.patientInitial}>
                        {row.name.trim().charAt(0).toUpperCase() || '?'}
                      </Text>
                    </View>

                    <ThemedText
                      type="smallBold"
                      style={[styles.patientName, { color: theme.personName }]}
                      numberOfLines={1}
                    >
                      {row.name}
                    </ThemedText>

                    <ThemedText style={[styles.patientSize, { color: theme.textSecondary }]}>
                      {row.size}
                    </ThemedText>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>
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
    width: '12%',
    height: '100%',
  },
  barSegmentOther: {
    width: '38%',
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
  mediaTileSize: {
    position: 'absolute',
    top: 6,
    right: 6,
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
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
  patientInitial: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  patientName: {
    flex: 1,
    fontSize: 15,
  },
  patientSize: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.72,
  },
});
