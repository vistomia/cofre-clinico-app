import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ContactCardItem } from '@/components/contact-card-item';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { Fab } from '@/components/ui/fab';
import { BottomTabInset, Spacing } from '@/constants/theme';
import type { Patient, PatientSortOrder } from '@/database';
import { usePatients } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';
import { searchPatients } from '@/utils/patient-identity';

interface ContactRowEntry {
  rowKey: string;
  patient: Patient;
  matchedLesion?: string | null;
}

interface ContactSection {
  key: string;
  title: string;
  isFavorites?: boolean;
  data: ContactRowEntry[];
}

const SORT_OPTIONS: { id: PatientSortOrder; label: string; description: string }[] = [
  { id: 'name', label: 'Nome (A–Z)', description: 'Ordem alfabética' },
  { id: 'recent', label: 'Mais recentes', description: 'Última atividade primeiro' },
];

export default function ContactsScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const { patients, loading, loadPatients, updatePatient } = usePatients();

  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<PatientSortOrder>('name');
  const [isSortModalVisible, setIsSortModalVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadPatients(undefined, sortOrder);
    }, [loadPatients, sortOrder])
  );

  const handleSelectSortOrder = useCallback((nextSortOrder: PatientSortOrder) => {
    setSortOrder(nextSortOrder);
    setIsSortModalVisible(false);
  }, []);

  const handleToggleFavorite = useCallback(
    async (patient: Patient) => {
      try {
        await updatePatient(patient.id, { isFavorite: !patient.isFavorite });
      } catch (error) {
        console.error('Erro ao atualizar favorito do contato:', error);
        Alert.alert('Erro', 'Não foi possível atualizar os favoritos.');
      }
    },
    [updatePatient]
  );

  const sections = useMemo<ContactSection[]>(() => {
    const query = searchQuery.trim();

    // Com busca ativa a lista vira um ranking único: ID exato, depois nome, depois lesão.
    if (query) {
      const hits = searchPatients(patients, query);
      if (hits.length === 0) return [];

      return [
        {
          key: 'search',
          title: hits.length === 1 ? '1 resultado' : `${hits.length} resultados`,
          data: hits.map(({ patient, matchedLesion }) => ({
            rowKey: `search_${patient.id}`,
            patient,
            matchedLesion,
          })),
        },
      ];
    }

    const sorted = [...patients].sort((a, b) => {
      if (sortOrder === 'recent') {
        const activityComparison = b.lastActivityAt.localeCompare(a.lastActivityAt);
        if (activityComparison !== 0) return activityComparison;
      }
      return a.name.localeCompare(b.name);
    });
    const result: ContactSection[] = [];

    if (sortOrder === 'recent') {
      result.push({
        key: 'recent',
        title: 'Atualizados recentemente',
        data: sorted.map((patient) => ({
          rowKey: `recent_${patient.id}`,
          patient,
        })),
      });
      return result;
    }

    const favorites = sorted.filter((p) => p.isFavorite);
    if (favorites.length > 0) {
      result.push({
        key: 'favorites',
        title: 'Favoritos',
        isFavorites: true,
        data: favorites.map((patient) => ({
          rowKey: `fav_${patient.id}`,
          patient,
        })),
      });
    }

    const groups: Record<string, Patient[]> = {};
    for (const patient of sorted) {
      const firstLetter = patient.name.trim().charAt(0).toUpperCase() || '#';
      if (!groups[firstLetter]) {
        groups[firstLetter] = [];
      }
      groups[firstLetter].push(patient);
    }

    for (const letter of Object.keys(groups).sort()) {
      result.push({
        key: `letter_${letter}`,
        title: letter,
        data: groups[letter].map((patient) => ({
          rowKey: `alpha_${patient.id}`,
          patient,
        })),
      });
    }

    return result;
  }, [patients, searchQuery, sortOrder]);

  const selectedSortLabel =
    SORT_OPTIONS.find((option) => option.id === sortOrder)?.label ?? 'Nome (A–Z)';

  const bottomPadding = safeAreaInsets.bottom + BottomTabInset + 104;

  return (
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      {/* Barra de pesquisa fixa no topo */}
      <View
        style={[
          styles.stickyHeader,
          {
            paddingTop: Math.max(safeAreaInsets.top, Spacing.three) + Spacing.two,
            backgroundColor: theme.background,
          },
        ]}
      >
        <View style={[styles.searchBar, { backgroundColor: theme.secondary }]}>
          <AppIcon name="magnifyingglass" size={20} color={theme.primary} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Buscar por nome, ID ou lesão"
            placeholderTextColor={theme.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <Pressable
              onPress={() => setSearchQuery('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Limpar pesquisa"
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <AppIcon name="xmark.circle.fill" size={18} color={theme.primary} />
            </Pressable>
          )}
        </View>
        <View style={styles.sortToolbar}>
          <ThemedText type="small" style={{ color: theme.textSecondary }}>Ordenar por</ThemedText>
          <Pressable
            onPress={() => setIsSortModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={`Ordenar pacientes: ${selectedSortLabel}`}
            accessibilityHint="Abre as opções de ordenação"
            style={({ pressed }) => [
              styles.sortButton,
              { backgroundColor: theme.secondary },
              pressed && styles.pressed,
            ]}
          >
            <AppIcon name="arrow.up.arrow.down" size={16} color={theme.primary} />
            <ThemedText type="smallBold" style={{ color: theme.primary }}>{selectedSortLabel}</ThemedText>
            <AppIcon name="chevron.down" size={15} color={theme.primary} />
          </Pressable>
        </View>
      </View>

      {/* Lista de contatos em cartões segmentados (baseada em t.jpg) */}
      <SectionList
        style={[styles.sectionList, { backgroundColor: theme.background }]}
        contentContainerStyle={{ paddingBottom: bottomPadding }}
        sections={sections}
        keyExtractor={(item) => item.rowKey}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={true}
        showsVerticalScrollIndicator={false}
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: theme.background }]}>
            {section.isFavorites && (
              <AppIcon name="star.fill" size={14} color={theme.primary} />
            )}
            <ThemedText
              type="smallBold"
              style={[styles.sectionHeaderText, { color: theme.text }]}
            >
              {section.title}
            </ThemedText>
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <ContactCardItem
            patient={item.patient}
            matchedLesion={item.matchedLesion}
            isFirst={index === 0}
            isLast={index === section.data.length - 1}
            onPress={() =>
              router.push({
                pathname: '/patient/[id]',
                params: { id: String(item.patient.id), name: item.patient.name },
              })
            }
            onToggleFavorite={() => void handleToggleFavorite(item.patient)}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.emptyState} color={theme.primary} />
          ) : (
            <View style={styles.emptyState}>
              <AppIcon
                name="person.crop.circle.badge.questionmark"
                size={40}
                color={theme.textSecondary}
              />
              <ThemedText style={styles.emptyText}>
                {searchQuery.trim()
                  ? `Nenhum contato encontrado para "${searchQuery.trim()}".`
                  : 'Nenhum contato cadastrado. Toque no botão + para adicionar.'}
              </ThemedText>
            </View>
          )
        }
      />

      <Fab
        onPress={() => router.push('/patient/new')}
        bottom={14}
        accessibilityLabel="Novo contato"
      />

      <Modal
        visible={isSortModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsSortModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setIsSortModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Fechar opções de ordenação"
          />
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.background,
                borderColor: theme.secondary,
                paddingBottom: Math.max(safeAreaInsets.bottom, Spacing.four),
              },
            ]}
          >
            <View style={[styles.modalHandle, { backgroundColor: theme.backgroundSelected }]} />
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleBlock}>
                <ThemedText style={[styles.modalTitle, { color: theme.text }]}>Ordenar pacientes</ThemedText>
                <ThemedText type="small" style={{ color: theme.textSecondary }}>
                  Escolha como os contatos aparecem na lista.
                </ThemedText>
              </View>
              <Pressable
                onPress={() => setIsSortModalVisible(false)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={[styles.modalCloseButton, { backgroundColor: theme.secondary }]}
              >
                <AppIcon name="xmark" size={16} color={theme.primary} />
              </Pressable>
            </View>
            <View style={styles.sortOptions}>
              {SORT_OPTIONS.map((option, index) => {
                const isSelected = sortOrder === option.id;
                return (
                  <View key={option.id} style={index === 0 ? styles.optionGap : undefined}>
                    <Pressable
                      onPress={() => handleSelectSortOrder(option.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: isSelected }}
                      style={({ pressed }) => [
                        styles.sortOption,
                        {
                          backgroundColor: isSelected || pressed
                            ? theme.backgroundSelected
                            : theme.secondary,
                        },
                      ]}
                    >
                      <View style={styles.sortOptionText}>
                        <ThemedText type="smallBold" style={{ color: theme.text }}>{option.label}</ThemedText>
                        <ThemedText type="small" style={{ color: theme.textSecondary }}>{option.description}</ThemedText>
                      </View>
                      {isSelected && (
                        <View style={[styles.selectedMark, { backgroundColor: theme.primary }]}>
                          <AppIcon name="checkmark" size={13} color="#fff" />
                        </View>
                      )}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  stickyHeader: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    zIndex: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 28,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 11 : 6,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 4,
  },
  sortToolbar: {
    marginTop: 9,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sortButton: {
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionList: {
    flex: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 8,
  },
  sectionHeaderText: {
    fontSize: 13,
    letterSpacing: 0.2,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.six,
    paddingHorizontal: Spacing.four,
    gap: Spacing.two,
  },
  emptyText: {
    textAlign: 'center',
    opacity: 0.75,
  },
  pressed: {
    opacity: 0.7,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 26, 24, 0.48)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 14,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  modalTitleBlock: {
    flex: 1,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 2,
  },
  modalCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortOptions: {
    paddingTop: 2,
  },
  optionGap: {
    marginBottom: 6,
  },
  sortOption: {
    minHeight: 60,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sortOptionText: {
    flex: 1,
    gap: 2,
  },
  selectedMark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
