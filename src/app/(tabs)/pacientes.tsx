import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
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
import type { Patient } from '@/database';
import { usePatients } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';

interface ContactRowEntry {
  rowKey: string;
  patient: Patient;
}

interface ContactSection {
  key: string;
  title: string;
  isFavorites?: boolean;
  data: ContactRowEntry[];
}

export default function ContactsScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const { patients, loading, loadPatients, updatePatient } = usePatients();

  const [searchQuery, setSearchQuery] = useState('');

  useFocusEffect(
    useCallback(() => {
      loadPatients();
    }, [loadPatients])
  );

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
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? patients.filter(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.medicalRecord.toLowerCase().includes(query)
        )
      : patients;

    const sorted = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    const result: ContactSection[] = [];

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
  }, [patients, searchQuery]);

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
            placeholder="Pesquisar contatos"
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
      </View>

      {/* Lista de contatos em cartões segmentados (baseada em t.jpg) */}
      <SectionList
        style={[styles.sectionList, { backgroundColor: theme.background }]}
        contentContainerStyle={{ paddingBottom: bottomPadding }}
        sections={sections}
        keyExtractor={(item) => item.rowKey}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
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
  sectionList: {
    flex: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 22,
    paddingTop: 14,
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
});
