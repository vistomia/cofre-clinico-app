import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { 
  Platform, 
  Pressable, 
  SectionList, 
  StyleSheet, 
  TextInput 
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// --- TIPAGENS E DADOS ---
interface Patient { id: string; name: string; }

const MOCK_PATIENTS: Patient[] = [
  { id: '1', name: 'Alice Monteiro' },
  { id: '2', name: 'Beatriz Carvalho' },
  { id: '3', name: 'Caio Almeida' },
  { id: '4', name: 'Daniela Costa' },
  { id: '5', name: 'Eduardo Santos' },
  { id: '6', name: 'Fernanda Oliveira' },
  { id: '7', name: 'Gustavo Pereira' },
  { id: '8', name: 'Helena Martins' },
  { id: '9', name: 'Igor Mendes' },
  { id: '10', name: 'Juliana Rocha' },
  { id: '11', name: 'Lucas Nogueira' },
  { id: '12', name: 'Mariana Silva' },
  { id: '13', name: 'Nicolas Ribeiro' },
  { id: '14', name: 'Olivia Fernandes' },
  { id: '15', name: 'Paulo Henrique' },
  { id: '16', name: 'Renata Lima' },
  { id: '17', name: 'Samuel Costa' },
  { id: '18', name: 'Tatiana Almeida' },
  { id: '19', name: 'Victor Souza' },
  { id: '20', name: 'Yasmin Duarte' },
  { id: '21', name: 'Zeca Fonseca' },
  { id: '22', name: 'Amanda Ribeiro' },
  { id: '23', name: 'Bruno Carvalho' },
  { id: '24', name: 'Carla Monteiro' },
  { id: '25', name: 'Diego Nunes' },
];

function ContactItem({ patient, isLast, theme, onPress }: any) {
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
        <ThemedText style={styles.contactName} type="default">{patient.name}</ThemedText>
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
  
  const [searchQuery, setSearchQuery] = useState('');

  const insets = {
    ...safeAreaInsets,
    bottom: safeAreaInsets.bottom + BottomTabInset + Spacing.three,
  };

  const groupedPatients = useMemo(() => {
    const filtered = MOCK_PATIENTS.filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()));
    const sorted = filtered.sort((a, b) => a.name.localeCompare(b.name));
    
    const groups: { [key: string]: Patient[] } = {};
    sorted.forEach(p => {
      const firstLetter = p.name.charAt(0).toUpperCase();
      if (!groups[firstLetter]) groups[firstLetter] = [];
      groups[firstLetter].push(p);
    });

    return Object.keys(groups).sort().map(letter => ({ title: letter, data: groups[letter] }));
  }, [searchQuery]);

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
        keyExtractor={(item) => item.id}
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
            onPress={() => router.push({ pathname: '/patient/[id]', params: { id: item.id, name: item.name } })}
          />
        )}
        ListEmptyComponent={<ThemedText style={styles.emptyText}>Nenhum paciente encontrado.</ThemedText>}
        stickySectionHeadersEnabled={true}
        showsVerticalScrollIndicator={false}
      />

      {/* FAB Estilo Quadrado */}
      <Pressable 
        onPress={() => router.push('/patient/new')} 
        style={({ pressed }) => [
          styles.fab,
          { bottom: 90, backgroundColor: '#0a7ea4' }, // Ajustei o bottom para 90 para não conflitar com a tab bar
          pressed && styles.fabPressed
        ]}
      >
        <ThemedText style={styles.fabText}>+</ThemedText>
      </Pressable>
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
  contactName: { fontSize: 17, flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 72 },
  emptyText: { textAlign: 'center', marginTop: Spacing.six, opacity: 0.6 },
  
  // FAB Estilo Quadrado (64x64 com borda 16)
  fab: {
    position: 'absolute', 
    right: Spacing.four,
    width: 64,  
    height: 64, 
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16, 
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.2, shadowRadius: 4 },
      android: { elevation: 6 },
      web: { boxShadow: '0px 4px 8px rgba(0, 0, 0, 0.2)' },
    }),
  },
  fabPressed: { 
    transform: [{ scale: 0.96 }], 
    opacity: 0.9 
  },
  fabText: {
    color: '#ffffff',
    fontSize: 32,
    fontWeight: '600',
    marginTop: Platform.OS === 'ios' ? -2 : 0, 
  }
});