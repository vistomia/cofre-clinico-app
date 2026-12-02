import { useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BatchPhotosStrip } from '@/components/batch-photos-strip';
import { ContactCardItem } from '@/components/contact-card-item';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import { Spacing } from '@/constants/theme';
import { useBatchCapture } from '@/context/batch-capture-context';
import type { Patient } from '@/database';
import { usePatientRepository, usePatients } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';

interface PickerContactEntry {
  rowKey: string;
  patient: Patient;
}

interface PickerContactSection {
  key: string;
  title: string;
  isFavorites?: boolean;
  data: PickerContactEntry[];
}

function formatBirthDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export default function SelectContactScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const { photos, removePhoto } = useBatchCapture();
  const { patients, loading, loadPatients } = usePatients();
  const patientRepository = usePatientRepository();

  const [searchQuery, setSearchQuery] = useState('');

  // Modal de criação de novo contato
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMedicalRecord, setNewMedicalRecord] = useState('');
  const [newDob, setNewDob] = useState('');
  const [newSector, setNewSector] = useState('');
  const [newDiagnosis, setNewDiagnosis] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newConsent, setNewConsent] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadPatients();
    }, [loadPatients])
  );

  // Se todas as fotos do lote forem removidas, retorna para a câmera
  useEffect(() => {
    if (photos.length === 0) {
      if (router.canGoBack()) {
        router.back();
      }
    }
  }, [photos.length, router]);

  const groupedPatients = useMemo<PickerContactSection[]>(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? patients.filter(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.medicalRecord.toLowerCase().includes(query)
        )
      : patients;

    const sorted = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    const result: PickerContactSection[] = [];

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

  const handleSelectContact = useCallback(
    (patient: Patient) => {
      router.push({
        pathname: '/camera/select-album',
        params: {
          patientId: String(patient.id),
          patientName: patient.name,
          patientRecord: patient.medicalRecord,
        },
      });
    },
    [router]
  );

  const handleOpenCreateModal = useCallback(() => {
    const trimmedSearch = searchQuery.trim();
    const isNumericSearch = trimmedSearch.length > 0 && /^\d+$/.test(trimmedSearch);

    setNewName(isNumericSearch ? '' : trimmedSearch);
    setNewMedicalRecord(isNumericSearch ? trimmedSearch : '');
    setNewDob('');
    setNewSector('');
    setNewDiagnosis('');
    setNewNotes('');
    setNewConsent(false);
    setIsCreateModalVisible(true);
  }, [searchQuery]);

  const handleCloseCreateModal = useCallback(() => {
    if (isCreating) return;
    setIsCreateModalVisible(false);
  }, [isCreating]);

  const isCreateFormValid =
    newName.trim().length > 0 && newMedicalRecord.trim().length > 0 && newConsent;

  const handleCreateContact = useCallback(async () => {
    if (!isCreateFormValid || isCreating) return;

    try {
      setIsCreating(true);
      const created = await patientRepository.create({
        name: newName,
        medicalRecord: newMedicalRecord,
        dob: newDob,
        sector: newSector,
        diagnosis: newDiagnosis,
        notes: newNotes,
        consent: newConsent,
      });

      setIsCreateModalVisible(false);
      await loadPatients();
      handleSelectContact(created);
    } catch (error) {
      console.error('Erro ao criar novo contato:', error);
      Alert.alert('Erro', 'Não foi possível criar o contato. Tente novamente.');
    } finally {
      setIsCreating(false);
    }
  }, [
    handleSelectContact,
    isCreateFormValid,
    isCreating,
    loadPatients,
    newConsent,
    newDiagnosis,
    newDob,
    newMedicalRecord,
    newName,
    newNotes,
    newSector,
    patientRepository,
  ]);

  const trimmedQuery = searchQuery.trim();

  return (
    <ThemedView style={styles.screenWrapper}>
      <Stack.Screen
        options={{
          title: 'Adicionar ao contato',
          headerShown: true,
          headerBackTitle: 'Câmera',
          headerShadowVisible: false,
        }}
      />

      {/* Topo fixo: resumo do lote + barra de pesquisa */}
      <View style={[styles.topSection, { backgroundColor: theme.background }]}>
        <BatchPhotosStrip photos={photos} onRemovePhoto={removePhoto} />

        <View
          style={[
            styles.searchBar,
            { backgroundColor: theme.secondary },
          ]}
        >
          <AppIcon name="magnifyingglass" size={18} color={theme.primary} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Pesquisar contato ou prontuário"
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
              <AppIcon name="xmark.circle.fill" size={18} color={theme.textSecondary} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Lista de contatos */}
      <SectionList
        style={[styles.list, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(safeAreaInsets.bottom, Spacing.three) + 96 },
        ]}
        sections={groupedPatients}
        keyExtractor={(item) => item.rowKey}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: theme.background }]}>
            {section.isFavorites && (
              <AppIcon name="star.fill" size={14} color={theme.primary} />
            )}
            <ThemedText type="smallBold" style={styles.sectionHeaderText}>
              {section.title}
            </ThemedText>
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <ContactCardItem
            patient={item.patient}
            isFirst={index === 0}
            isLast={index === section.data.length - 1}
            onPress={() => handleSelectContact(item.patient)}
            showChevron
          />
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.loader} color="#036259" />
          ) : (
            <View
              style={[
                styles.emptyCard,
                {
                  backgroundColor: theme.backgroundElement,
                  borderColor: `${theme.text}15`,
                },
              ]}
            >
              <AppIcon
                name="person.crop.circle.badge.questionmark"
                size={40}
                color={theme.textSecondary}
              />
              <ThemedText type="smallBold" style={styles.emptyTitle}>
                {trimmedQuery
                  ? `Nenhum contato encontrado para "${trimmedQuery}"`
                  : 'Nenhum contato cadastrado'}
              </ThemedText>
              <ThemedText
                type="small"
                style={[styles.emptySubtitle, { color: theme.textSecondary }]}
              >
                {trimmedQuery
                  ? 'Você pode criar um novo contato agora e continuar salvando as fotos.'
                  : 'Crie seu primeiro contato para vincular as fotos capturadas.'}
              </ThemedText>

              <Pressable
                onPress={handleOpenCreateModal}
                style={({ pressed }) => [styles.emptyCreateButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Criar novo contato"
              >
                <AppIcon name="person.badge.plus" size={18} color="#ffffff" />
                <ThemedText style={styles.emptyCreateButtonText}>
                  {trimmedQuery ? `Criar contato "${trimmedQuery}"` : 'Criar novo contato'}
                </ThemedText>
              </Pressable>
            </View>
          )
        }
      />

      {/* Rodapé fixo com ação para criar novo contato */}
      <View
        style={[
          styles.bottomFooter,
          {
            paddingBottom: Math.max(safeAreaInsets.bottom, Spacing.three),
            backgroundColor: theme.background,
            borderTopColor: `${theme.text}15`,
          },
        ]}
      >
        <Pressable
          onPress={handleOpenCreateModal}
          style={({ pressed }) => [
            styles.footerCreateButton,
            {
              backgroundColor: theme.secondary,
              borderColor: '#036259',
            },
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Criar novo contato"
        >
          <AppIcon name="person.badge.plus" size={18} color="#036259" />
          <ThemedText type="smallBold" style={styles.footerCreateText}>
            Criar novo contato
          </ThemedText>
        </Pressable>
      </View>

      {/* Modal: Criar Novo Contato */}
      <Modal
        visible={isCreateModalVisible}
        transparent
        animationType="slide"
        onRequestClose={handleCloseCreateModal}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseCreateModal} />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.background,
                borderColor: `${theme.text}18`,
              },
            ]}
          >
            <ThemedText type="subtitle" style={styles.modalTitle}>
              Novo Contato
            </ThemedText>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalFormContent}
              keyboardShouldPersistTaps="handled"
            >
              <OutlinedTextField
                label="Nome completo"
                required
                value={newName}
                onChangeText={setNewName}
                autoCapitalize="words"
                editable={!isCreating}
                autoFocus={!newName}
                surfaceBackgroundColor={theme.background}
              />

              <OutlinedTextField
                label="Prontuário"
                required
                value={newMedicalRecord}
                onChangeText={setNewMedicalRecord}
                keyboardType="numeric"
                editable={!isCreating}
                surfaceBackgroundColor={theme.background}
              />

              <OutlinedTextField
                label="Data de nascimento"
                leadingIcon="calendar"
                value={newDob}
                onChangeText={(text) => setNewDob(formatBirthDate(text))}
                keyboardType="numeric"
                maxLength={10}
                editable={!isCreating}
                surfaceBackgroundColor={theme.background}
              />

              <OutlinedTextField
                label="Setor / Leito"
                value={newSector}
                onChangeText={setNewSector}
                editable={!isCreating}
                surfaceBackgroundColor={theme.background}
              />

              <OutlinedTextField
                label="Diagnóstico principal"
                value={newDiagnosis}
                onChangeText={setNewDiagnosis}
                editable={!isCreating}
                surfaceBackgroundColor={theme.background}
              />

              <OutlinedTextField
                label="Observações iniciais"
                value={newNotes}
                onChangeText={setNewNotes}
                multiline
                numberOfLines={3}
                editable={!isCreating}
                surfaceBackgroundColor={theme.background}
              />

              <Pressable
                onPress={() => setNewConsent((current) => !current)}
                disabled={isCreating}
                style={[
                  styles.consentBox,
                  {
                    backgroundColor: newConsent ? theme.secondary : theme.background,
                    borderColor: newConsent ? '#036259' : `${theme.personName}75`,
                  },
                ]}
              >
                <AppIcon
                  name={newConsent ? 'checkmark.square.fill' : 'square'}
                  size={22}
                  color={newConsent ? '#036259' : theme.personName}
                />
                <ThemedText type="small" style={styles.consentText}>
                  Confirmo o consentimento LGPD do paciente (ou responsável) para registro
                  fotográfico clínico. <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
                </ThemedText>
              </Pressable>
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                onPress={handleCloseCreateModal}
                disabled={isCreating}
                style={({ pressed }) => [
                  styles.modalButton,
                  { backgroundColor: theme.backgroundElement },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText type="smallBold">Cancelar</ThemedText>
              </Pressable>

              <Pressable
                onPress={handleCreateContact}
                disabled={!isCreateFormValid || isCreating}
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.modalPrimaryButton,
                  (!isCreateFormValid || isCreating) && styles.disabledButton,
                  pressed && isCreateFormValid && !isCreating && styles.pressed,
                ]}
              >
                {isCreating ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <ThemedText type="smallBold" style={styles.modalPrimaryText}>
                    Criar e continuar
                  </ThemedText>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  topSection: {
    paddingHorizontal: 14,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
    gap: Spacing.three,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 28,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 11 : 6,
    gap: 10,
  },
  searchIconFallback: {
    fontSize: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 4,
  },
  clearFallback: {
    fontSize: 14,
    opacity: 0.6,
  },
  list: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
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
  contactWrapper: {
    backgroundColor: 'transparent',
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontSize: 17,
    opacity: 0.85,
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 16,
    fontWeight: '500',
  },
  contactMeta: {
    marginTop: 2,
  },
  chevronFallback: {
    fontSize: 22,
    opacity: 0.4,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 76,
  },
  loader: {
    marginTop: Spacing.six,
  },
  emptyCard: {
    marginHorizontal: Spacing.four,
    marginTop: Spacing.four,
    padding: Spacing.four,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: Spacing.two,
  },
  emptyIconFallback: {
    fontSize: 34,
  },
  emptyTitle: {
    textAlign: 'center',
    fontSize: 16,
    marginTop: 4,
  },
  emptySubtitle: {
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyCreateButton: {
    marginTop: Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#036259',
    paddingHorizontal: Spacing.four,
    paddingVertical: 12,
    borderRadius: 12,
    width: '100%',
  },
  buttonIconFallback: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  emptyCreateButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  bottomFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerCreateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  footerCreateIconFallback: {
    color: '#036259',
    fontSize: 18,
    fontWeight: '700',
  },
  footerCreateText: {
    color: '#036259',
    fontSize: 15,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  modalCard: {
    maxHeight: '85%',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  modalTitle: {
    fontSize: 20,
  },
  modalFormContent: {
    gap: Spacing.three,
    paddingBottom: Spacing.two,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
  },
  requiredAsterisk: {
    color: '#ef4444',
  },
  modalInput: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
  },
  modalTextArea: {
    minHeight: 74,
  },
  consentBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
  },
  checkboxFallback: {
    fontSize: 18,
  },
  consentText: {
    flex: 1,
    lineHeight: 18,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryButton: {
    backgroundColor: '#036259',
  },
  modalPrimaryText: {
    color: '#ffffff',
  },
  disabledButton: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.72,
  },
});
