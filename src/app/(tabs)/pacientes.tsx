import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { 
  ActivityIndicator,
  Platform, 
  Pressable, 
  SectionList, 
  StyleSheet, 
  TextInput 
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Fab } from '@/components/ui/fab';
import { BottomTabInset, Spacing } from '@/constants/theme';
import type { Patient } from '@/database';
import { usePatients } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';

interface ContactItemProps {
  patient: Patient;
  isLast: boolean;
  theme: ReturnType<typeof useTheme>;
  onPress: () => void;
}

function ContactItem({ patient, isLast, theme, onPress }: ContactItemProps) {
  return (
    <ThemedView style={styles.contactWrapper}>
      <Pressable 
        style={({ pressed }) => [
          styles.contactItem,
          pressed && { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }
        ]}
        onPress={onPress}
      >
        <ThemedView style={[styles.avatarCircle, { backgroundColor: theme.text ? `${theme.text}15` : '#e5e5ea' }]}>
          <ThemedText style={styles.avatarInitials} type="defaultSemiBold">
            {patient.name.charAt(0).toUpperCase()}
          </ThemedText>
        </ThemedView>
        <ThemedView style={styles.contactInfo}>
          <ThemedText style={styles.contactName} type="default">{patient.name}</ThemedText>
          <ThemedText style={styles.contactMeta} type="small">
            Prontuário: {patient.medicalRecord}
          </ThemedText>
        </ThemedView>
      </Pressable>
      {!isLast && (
        <ThemedView style={[styles.divider, { backgroundColor: theme.text ? `${theme.text}20` : '#c6c6c8' }]} />
      )}
    </ThemedView>
  );
}

// --- TELA PRINCIPAL ---
export default function TabTwoScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter(); 
  const { patients, loading, loadPatients } = usePatients();
  
  const [searchQuery, setSearchQuery] = useState('');

  useFocusEffect(
    useCallback(() => {
      loadPatients();
    }, [loadPatients])
  );

  const insets = {
    ...safeAreaInsets,
    bottom: safeAreaInsets.bottom + BottomTabInset + Spacing.three,
  };

  const groupedPatients = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? patients.filter(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.medicalRecord.toLowerCase().includes(query)
        )
      : patients;
    const sorted = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    
    const groups: { [key: string]: Patient[] } = {};
    sorted.forEach(p => {
      const firstLetter = p.name.charAt(0).toUpperCase();
      if (!groups[firstLetter]) groups[firstLetter] = [];
      groups[firstLetter].push(p);
    });

    return Object.keys(groups).sort().map(letter => ({ title: letter, data: groups[letter] }));
  }, [patients, searchQuery]);

  // Transformado em um cabeçalho fixo (removido do ListHeaderComponent)
  const renderHeader = () => (
    <ThemedView style={[styles.stickyHeader, { paddingTop: insets.top || Spacing.six, backgroundColor: theme.background }]}>
      <ThemedView style={styles.searchContainer}>
        <ThemedView style={[styles.searchBar, { backgroundColor: theme.text ? `${theme.text}10` : '#e5e5ea' }]}>
          <SymbolView name="magnifyingglass" size={20} tintColor={theme.text ? `${theme.text}60` : '#8e8e93'} />
          <TextInput 
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Buscar paciente"
            placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </ThemedView>
      </ThemedView>
    </ThemedView>
  );

  return (
    <ThemedView style={styles.screenWrapper}>
      {/* 1. O Header Fixo fica fora da SectionList */}
      {renderHeader()}

      {/* 2. A SectionList rola logo abaixo dele */}
      <SectionList
        style={[styles.sectionList, { backgroundColor: theme.background }]}
        contentContainerStyle={{ 
          paddingBottom: insets.bottom + 100, 
        }}
        sections={groupedPatients}
        keyExtractor={(item) => String(item.id)}
        // Removido o ListHeaderComponent daqui
        renderSectionHeader={({ section: { title } }) => (
          <ThemedView style={[styles.sectionHeader, { backgroundColor: theme.background }]}>
            <ThemedText type="defaultSemiBold" style={[styles.sectionHeaderText, { color: theme.text ? theme.text : '#333' }]}>
              {title}
            </ThemedText>
          </ThemedView>
        )}
        renderItem={({ item, index, section }) => (
          <ContactItem 
            patient={item} 
            isLast={index === section.data.length - 1}
            theme={theme}
            onPress={() => router.push({ pathname: '/patient/[id]', params: { id: String(item.id), name: item.name } })}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.emptyText} color="#0a7ea4" />
          ) : (
            <ThemedText style={styles.emptyText}>Nenhum paciente encontrado.</ThemedText>
          )
        }
        stickySectionHeadersEnabled={true}
        showsVerticalScrollIndicator={false}
      />

      <Fab
        onPress={() => router.push('/patient/new')}
        bottom={90}
        accessibilityLabel="Novo paciente"
      />
    </ThemedView>
  );
}

// --- ESTILOS ---
const styles = StyleSheet.create({
  screenWrapper: { flex: 1 },
  sectionList: { flex: 1 },
  
  // Novo estilo do Header Fixo
  stickyHeader: {
    marginTop: 8,
    zIndex: 10,
    // Opcional: Adicionar uma leve sombra para separar da lista quando rolar
    // ...Platform.select({
    //   ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 3 },
    //   android: { elevation: 3 },
    // }),
  },
  
  headerContainer: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.two },
  searchContainer: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.four },
  searchBar: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Platform.OS === 'ios' ? 8 : 4, gap: Spacing.two },
  searchInput: { flex: 1, fontSize: 17, padding: 8, borderRadius: 50 },
  
  sectionHeader: { paddingHorizontal: Spacing.four, paddingVertical: 4, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#c6c6c850' },
  sectionHeaderText: { fontSize: 15 },

  contactWrapper: { backgroundColor: 'transparent' },
  contactItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.three, paddingHorizontal: Spacing.four, gap: Spacing.three },
  avatarCircle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { fontSize: 18, opacity: 0.8 },
  contactInfo: { flex: 1, backgroundColor: 'transparent' },
  contactName: { fontSize: 17 },
  contactMeta: { opacity: 0.6 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 72 },
  emptyText: { textAlign: 'center', marginTop: Spacing.six, opacity: 0.6 },
});