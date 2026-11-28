import { useCallback, useState } from 'react';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Fab } from '@/components/ui/fab';
import { Spacing } from '@/constants/theme';
import type { Album, Patient } from '@/database';
import { useAlbumRepository } from '@/hooks/use-albums';
import { usePatientRepository } from '@/hooks/use-patients';
import { usePhotoRepository } from '@/hooks/use-photos';
import { useTheme } from '@/hooks/use-theme';
import { eliminarFoto } from '@/services/storage';

function formatBirthDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);

  if (digits.length <= 2) {
    return digits;
  }

  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }

  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

interface AlbumItemProps {
  album: Album;
  theme: ReturnType<typeof useTheme>;
  onPress: () => void;
}

function AlbumItem({ album, theme, onPress }: AlbumItemProps) {
  return (
    <ThemedView style={styles.albumCardWrapper}>
      <Pressable
        style={({ pressed }) => [
          styles.albumCard,
          { borderColor: theme.text ? `${theme.text}20` : '#ccc' },
          pressed && { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' },
        ]}
        onPress={onPress}
      >
        <SymbolView
          name="photo.stack"
          size={24}
          tintColor={theme.text}
          fallback={<ThemedText style={styles.iconFallback}>📁</ThemedText>}
        />
        <ThemedView style={styles.albumInfo}>
          <ThemedText type="smallBold" style={styles.albumTitle} numberOfLines={1}>
            {album.name}
          </ThemedText>
          {Boolean(album.description?.trim()) && (
            <ThemedText
              type="small"
              style={[styles.albumDescription, { color: theme.textSecondary }]}
              numberOfLines={2}
            >
              {album.description?.trim()}
            </ThemedText>
          )}
          <ThemedText type="default" style={styles.albumData}>
            {album.photoCount} {album.photoCount === 1 ? 'foto' : 'fotos'}
          </ThemedText>
        </ThemedView>
        <SymbolView
          name="chevron.right"
          size={20}
          tintColor={theme.text ? `${theme.text}40` : '#c7c7cc'}
          fallback={<ThemedText style={styles.chevronFallback}>›</ThemedText>}
        />
      </Pressable>
    </ThemedView>
  );
}

export default function PatientDetailScreen() {
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const patientRepository = usePatientRepository();
  const albumRepository = useAlbumRepository();
  const photoRepository = usePhotoRepository();

  const patientId = Number(id);

  const [patient, setPatient] = useState<Patient | null>(null);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumDescription, setNewAlbumDescription] = useState('');
  const [isCreatingAlbum, setIsCreatingAlbum] = useState(false);
  const [isOptionsVisible, setIsOptionsVisible] = useState(false);
  const [isDeletingPatient, setIsDeletingPatient] = useState(false);

  // Estados do modal de edição do paciente
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editName, setEditName] = useState('');
  const [editMedicalRecord, setEditMedicalRecord] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editSector, setEditSector] = useState('');
  const [editDiagnosis, setEditDiagnosis] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editConsent, setEditConsent] = useState(false);

  const loadPatientData = useCallback(async () => {
    if (!Number.isFinite(patientId)) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const [foundPatient, patientAlbums] = await Promise.all([
        patientRepository.findById(patientId),
        albumRepository.listByPatient(patientId),
      ]);
      setPatient(foundPatient);
      setAlbums(patientAlbums);
    } catch (error) {
      console.error('Erro ao carregar dados do paciente:', error);
      Alert.alert('Erro', 'Não foi possível carregar os álbuns do paciente.');
    } finally {
      setLoading(false);
    }
  }, [albumRepository, patientId, patientRepository]);

  useFocusEffect(
    useCallback(() => {
      loadPatientData();
    }, [loadPatientData])
  );

  const handleOpenCreateModal = () => {
    setNewAlbumName('');
    setNewAlbumDescription('');
    setIsModalVisible(true);
  };

  const handleCloseCreateModal = () => {
    if (isCreatingAlbum) return;
    setIsModalVisible(false);
    setNewAlbumName('');
    setNewAlbumDescription('');
  };

  const handleCreateAlbum = async () => {
    const trimmedName = newAlbumName.trim();
    if (!Number.isFinite(patientId) || isCreatingAlbum) return;

    if (!trimmedName) {
      Alert.alert('Nome obrigatório', 'Informe um nome para identificar o álbum (ex: Pé Esquerdo).');
      return;
    }

    try {
      setIsCreatingAlbum(true);
      await albumRepository.create(patientId, trimmedName, newAlbumDescription);
      const updatedAlbums = await albumRepository.listByPatient(patientId);
      setAlbums(updatedAlbums);
      setIsModalVisible(false);
      setNewAlbumName('');
      setNewAlbumDescription('');
    } catch (error) {
      console.error('Erro ao criar álbum:', error);
      Alert.alert('Erro', 'Não foi possível criar um novo álbum.');
    } finally {
      setIsCreatingAlbum(false);
    }
  };

  const displayName = patient?.name ?? name ?? '';
  const displayMedicalRecord = patient?.medicalRecord ?? id ?? '';
  const isAlbumNameValid = newAlbumName.trim().length > 0;

  const handleConfirmDeletePatient = useCallback(async () => {
    if (!Number.isFinite(patientId) || isDeletingPatient) return;

    try {
      setIsDeletingPatient(true);

      // Coleta as URIs físicas das fotos do paciente antes de remover os registros (LGPD)
      const patientAlbums = await albumRepository.listByPatient(patientId);
      const albumPhotoLists = await Promise.all(
        patientAlbums.map((album) => photoRepository.listByAlbum(album.id))
      );
      const urisToDelete = albumPhotoLists.flat().map((photo) => photo.uri);
      if (patient?.avatarUri) {
        urisToDelete.push(patient.avatarUri);
      }

      await patientRepository.delete(patientId);

      if (urisToDelete.length > 0) {
        await Promise.allSettled(urisToDelete.map((uri) => eliminarFoto(uri)));
      }

      router.back();
    } catch (error) {
      console.error('Erro ao excluir paciente:', error);
      Alert.alert('Erro', 'Não foi possível excluir o paciente. Tente novamente.');
    } finally {
      setIsDeletingPatient(false);
    }
  }, [
    albumRepository,
    isDeletingPatient,
    patient?.avatarUri,
    patientId,
    patientRepository,
    photoRepository,
    router,
  ]);

  const handleOpenEditModal = useCallback(() => {
    setIsOptionsVisible(false);
    setEditName(patient?.name ?? name ?? '');
    setEditMedicalRecord(patient?.medicalRecord ?? id ?? '');
    setEditDob(patient?.dob ?? '');
    setEditSector(patient?.sector ?? '');
    setEditDiagnosis(patient?.diagnosis ?? '');
    setEditNotes(patient?.notes ?? '');
    setEditConsent(patient?.consent ?? false);
    setIsEditModalVisible(true);
  }, [id, name, patient]);

  const handleCloseEditModal = useCallback(() => {
    if (isSavingEdit) return;
    setIsEditModalVisible(false);
  }, [isSavingEdit]);

  const isEditFormValid =
    editName.trim().length > 0 && editMedicalRecord.trim().length > 0;

  const handleSaveEdit = useCallback(async () => {
    if (!Number.isFinite(patientId) || isSavingEdit) return;

    if (!isEditFormValid) {
      Alert.alert('Campos obrigatórios', 'Informe o nome completo e o número do prontuário.');
      return;
    }

    try {
      setIsSavingEdit(true);
      const updated = await patientRepository.update(patientId, {
        name: editName,
        medicalRecord: editMedicalRecord,
        dob: editDob,
        sector: editSector,
        diagnosis: editDiagnosis,
        notes: editNotes,
        consent: editConsent,
      });

      if (updated) {
        setPatient(updated);
      }
      setIsEditModalVisible(false);
    } catch (error) {
      console.error('Erro ao atualizar paciente:', error);
      Alert.alert('Erro', 'Não foi possível salvar as alterações do paciente.');
    } finally {
      setIsSavingEdit(false);
    }
  }, [
    editConsent,
    editDiagnosis,
    editDob,
    editMedicalRecord,
    editName,
    editNotes,
    editSector,
    isEditFormValid,
    isSavingEdit,
    patientId,
    patientRepository,
  ]);

  const handleRequestDeletePatient = useCallback(() => {
    setIsOptionsVisible(false);

    Alert.alert(
      'Excluir Paciente',
      `Tem certeza que deseja excluir o prontuário de "${displayName || 'este paciente'}"? Todos os álbuns e fotos clínicas serão apagados permanentemente.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: handleConfirmDeletePatient,
        },
      ]
    );
  }, [displayName, handleConfirmDeletePatient]);

  return (
    <ThemedView style={styles.screenWrapper}>
      <Stack.Screen
        options={{
          title: 'Prontuário',
          headerRight: () => (
            <Pressable
              onPress={() => setIsOptionsVisible(true)}
              disabled={isDeletingPatient}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Opções do prontuário"
              style={({ pressed }) => [
                styles.headerMenuButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <SymbolView
                name="ellipsis"
                size={22}
                tintColor={theme.text}
                fallback={
                  <ThemedText style={[styles.headerMenuFallback, { color: theme.text }]}>
                    ⋮
                  </ThemedText>
                }
              />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingTop: Spacing.four,
            paddingBottom: safeAreaInsets.bottom + 100,
          },
        ]}
      >
        <ThemedView style={styles.screenHeader}>
          <ThemedView
            style={[
              styles.avatarCircle,
              { backgroundColor: theme.text ? `${theme.text}15` : '#e5e5ea' },
            ]}
          >
            {patient?.avatarUri ? (
              <Image
                source={{ uri: patient.avatarUri }}
                style={styles.avatarImage}
                contentFit="cover"
              />
            ) : (
              <ThemedText style={styles.avatarInitials} type="title">
                {displayName ? displayName.charAt(0).toUpperCase() : '?'}
              </ThemedText>
            )}
          </ThemedView>
          <ThemedText type="subtitle" style={styles.patientName}>
            {displayName}
          </ThemedText>
          <ThemedText type="default" style={styles.patientId}>
            Prontuário: #{displayMedicalRecord}
          </ThemedText>
        </ThemedView>

        {patient && (
          <View
            style={[
              styles.clinicalCard,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: `${theme.text}15`,
              },
            ]}
          >
            <ThemedText type="smallBold" style={styles.cardHeaderTitle}>
              Dados do Paciente
            </ThemedText>

            <View style={styles.infoRow}>
              <SymbolView
                name="calendar"
                size={18}
                tintColor={theme.textSecondary}
                fallback={<ThemedText style={styles.infoIconFallback}>📅</ThemedText>}
              />
              <View style={styles.infoContent}>
                <ThemedText type="small" style={[styles.infoLabel, { color: theme.textSecondary }]}>
                  Data de Nascimento
                </ThemedText>
                <ThemedText type="default" style={styles.infoValue}>
                  {patient.dob?.trim() || 'Não informada'}
                </ThemedText>
              </View>
            </View>

            <View style={styles.infoRow}>
              <SymbolView
                name="bed.double"
                size={18}
                tintColor={theme.textSecondary}
                fallback={<ThemedText style={styles.infoIconFallback}>🏥</ThemedText>}
              />
              <View style={styles.infoContent}>
                <ThemedText type="small" style={[styles.infoLabel, { color: theme.textSecondary }]}>
                  Setor / Leito
                </ThemedText>
                <ThemedText type="default" style={styles.infoValue}>
                  {patient.sector?.trim() || 'Não informado'}
                </ThemedText>
              </View>
            </View>

            <View style={styles.infoRow}>
              <SymbolView
                name="cross.case"
                size={18}
                tintColor={theme.textSecondary}
                fallback={<ThemedText style={styles.infoIconFallback}>🩺</ThemedText>}
              />
              <View style={styles.infoContent}>
                <ThemedText type="small" style={[styles.infoLabel, { color: theme.textSecondary }]}>
                  Diagnóstico Principal
                </ThemedText>
                <ThemedText type="default" style={styles.infoValue}>
                  {patient.diagnosis?.trim() || 'Não informado'}
                </ThemedText>
              </View>
            </View>

            <View style={styles.infoRow}>
              <SymbolView
                name="doc.text"
                size={18}
                tintColor={theme.textSecondary}
                fallback={<ThemedText style={styles.infoIconFallback}>📝</ThemedText>}
              />
              <View style={styles.infoContent}>
                <ThemedText type="small" style={[styles.infoLabel, { color: theme.textSecondary }]}>
                  Observações Iniciais
                </ThemedText>
                <ThemedText type="default" style={styles.infoValue}>
                  {patient.notes?.trim() || 'Nenhuma observação registrada'}
                </ThemedText>
              </View>
            </View>

            <View
              style={[
                styles.consentBadge,
                {
                  backgroundColor: patient.consent ? '#0a7ea418' : `${theme.text}10`,
                  borderColor: patient.consent ? '#0a7ea450' : `${theme.text}20`,
                },
              ]}
            >
              <SymbolView
                name={patient.consent ? 'checkmark.shield.fill' : 'exclamationmark.shield'}
                size={16}
                tintColor={patient.consent ? '#0a7ea4' : theme.textSecondary}
                fallback={
                  <ThemedText style={styles.infoIconFallback}>
                    {patient.consent ? '✓' : '!'}
                  </ThemedText>
                }
              />
              <ThemedText
                type="small"
                style={[
                  styles.consentBadgeText,
                  { color: patient.consent ? '#0a7ea4' : theme.textSecondary },
                ]}
              >
                {patient.consent
                  ? 'Termo de consentimento LGPD registrado'
                  : 'Consentimento LGPD pendente'}
              </ThemedText>
            </View>
          </View>
        )}

        <ThemedView style={styles.albumsContainer}>
          <ThemedText type="smallBold" style={styles.sectionTitle}>
            Álbuns de Lesões
          </ThemedText>

          {loading ? (
            <ActivityIndicator style={styles.loader} color="#0a7ea4" />
          ) : albums.length === 0 ? (
            <ThemedText style={styles.emptyText}>
              Nenhum álbum criado. Toque no botão + para iniciar.
            </ThemedText>
          ) : (
            albums.map((album) => (
              <AlbumItem
                key={album.id}
                album={album}
                theme={theme}
                onPress={() => {
                  router.push({
                    pathname: '/album/[id]',
                    params: {
                      id: String(album.id),
                      name: album.name,
                      patientName: displayName,
                    },
                  });
                }}
              />
            ))
          )}
        </ThemedView>
      </ScrollView>

      <Fab onPress={handleOpenCreateModal} accessibilityLabel="Novo álbum" />

      {/* Menu de Opções do Prontuário */}
      <Modal
        visible={isOptionsVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsOptionsVisible(false)}
      >
        <Pressable style={styles.optionsBackdrop} onPress={() => setIsOptionsVisible(false)}>
          <View
            style={[
              styles.optionsMenu,
              {
                top: safeAreaInsets.top + 52,
                backgroundColor: theme.background,
                borderColor: `${theme.text}18`,
              },
            ]}
          >
            <Pressable
              onPress={handleOpenEditModal}
              disabled={isDeletingPatient}
              style={({ pressed }) => [
                styles.optionsMenuItem,
                pressed && { backgroundColor: `${theme.text}10` },
              ]}
            >
              <SymbolView
                name="pencil"
                size={18}
                tintColor={theme.text}
                fallback={<ThemedText style={styles.deleteIconFallback}>✎</ThemedText>}
              />
              <ThemedText type="smallBold" style={styles.editOptionText}>
                Editar Paciente
              </ThemedText>
            </Pressable>

            <View
              style={[styles.optionsDivider, { backgroundColor: `${theme.text}15` }]}
            />

            <Pressable
              onPress={handleRequestDeletePatient}
              disabled={isDeletingPatient}
              style={({ pressed }) => [
                styles.optionsMenuItem,
                pressed && { backgroundColor: `${theme.text}10` },
              ]}
            >
              <SymbolView
                name="trash"
                size={18}
                tintColor="#ef4444"
                fallback={<ThemedText style={styles.deleteIconFallback}>🗑</ThemedText>}
              />
              <ThemedText type="smallBold" style={styles.deleteOptionText}>
                Excluir Paciente
              </ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* Modal de Edição do Paciente */}
      <Modal
        visible={isEditModalVisible}
        transparent
        animationType="slide"
        onRequestClose={handleCloseEditModal}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseEditModal} />
          <View
            style={[
              styles.editModalCard,
              {
                backgroundColor: theme.background,
                borderColor: `${theme.text}18`,
              },
            ]}
          >
            <ThemedText type="subtitle" style={styles.modalTitle}>
              Editar Prontuário
            </ThemedText>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.editFormContent}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.editFieldGroup}>
                <ThemedText type="smallBold" style={styles.editLabel}>
                  Nome Completo <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
                </ThemedText>
                <TextInput
                  style={[
                    styles.modalInput,
                    {
                      color: theme.text,
                      backgroundColor: theme.backgroundElement,
                      borderColor: `${theme.text}20`,
                    },
                  ]}
                  placeholder="Ex: João da Silva"
                  placeholderTextColor={theme.textSecondary}
                  value={editName}
                  onChangeText={setEditName}
                  editable={!isSavingEdit}
                />
              </View>

              <View style={styles.editRow}>
                <View style={[styles.editFieldGroup, { flex: 1 }]}>
                  <ThemedText type="smallBold" style={styles.editLabel}>
                    Prontuário <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
                  </ThemedText>
                  <TextInput
                    style={[
                      styles.modalInput,
                      {
                        color: theme.text,
                        backgroundColor: theme.backgroundElement,
                        borderColor: `${theme.text}20`,
                      },
                    ]}
                    placeholder="Ex: 123456"
                    placeholderTextColor={theme.textSecondary}
                    value={editMedicalRecord}
                    onChangeText={setEditMedicalRecord}
                    keyboardType="numeric"
                    editable={!isSavingEdit}
                  />
                </View>

                <View style={[styles.editFieldGroup, { flex: 1 }]}>
                  <ThemedText type="smallBold" style={styles.editLabel}>
                    Data de Nasc.
                  </ThemedText>
                  <TextInput
                    style={[
                      styles.modalInput,
                      {
                        color: theme.text,
                        backgroundColor: theme.backgroundElement,
                        borderColor: `${theme.text}20`,
                      },
                    ]}
                    placeholder="DD/MM/AAAA"
                    placeholderTextColor={theme.textSecondary}
                    value={editDob}
                    onChangeText={(text) => setEditDob(formatBirthDate(text))}
                    keyboardType="numeric"
                    maxLength={10}
                    editable={!isSavingEdit}
                  />
                </View>
              </View>

              <View style={styles.editFieldGroup}>
                <ThemedText type="smallBold" style={styles.editLabel}>
                  Setor / Leito
                </ThemedText>
                <TextInput
                  style={[
                    styles.modalInput,
                    {
                      color: theme.text,
                      backgroundColor: theme.backgroundElement,
                      borderColor: `${theme.text}20`,
                    },
                  ]}
                  placeholder="Ex: UTI 2 - Leito 04"
                  placeholderTextColor={theme.textSecondary}
                  value={editSector}
                  onChangeText={setEditSector}
                  editable={!isSavingEdit}
                />
              </View>

              <View style={styles.editFieldGroup}>
                <ThemedText type="smallBold" style={styles.editLabel}>
                  Diagnóstico Principal
                </ThemedText>
                <TextInput
                  style={[
                    styles.modalInput,
                    {
                      color: theme.text,
                      backgroundColor: theme.backgroundElement,
                      borderColor: `${theme.text}20`,
                    },
                  ]}
                  placeholder="Ex: Pé Diabético"
                  placeholderTextColor={theme.textSecondary}
                  value={editDiagnosis}
                  onChangeText={setEditDiagnosis}
                  editable={!isSavingEdit}
                />
              </View>

              <View style={styles.editFieldGroup}>
                <ThemedText type="smallBold" style={styles.editLabel}>
                  Observações Iniciais
                </ThemedText>
                <TextInput
                  style={[
                    styles.modalInput,
                    styles.editTextArea,
                    {
                      color: theme.text,
                      backgroundColor: theme.backgroundElement,
                      borderColor: `${theme.text}20`,
                    },
                  ]}
                  placeholder="Comorbidades, alergias, restrições..."
                  placeholderTextColor={theme.textSecondary}
                  value={editNotes}
                  onChangeText={setEditNotes}
                  multiline
                  numberOfLines={4}
                  textAlignVertical="top"
                  editable={!isSavingEdit}
                />
              </View>

              <Pressable
                onPress={() => setEditConsent((current) => !current)}
                disabled={isSavingEdit}
                style={[
                  styles.editConsentBox,
                  {
                    backgroundColor: editConsent ? '#0a7ea415' : theme.backgroundElement,
                    borderColor: editConsent ? '#0a7ea4' : `${theme.text}20`,
                  },
                ]}
              >
                <SymbolView
                  name={editConsent ? 'checkmark.square.fill' : 'square'}
                  size={22}
                  tintColor={editConsent ? '#0a7ea4' : theme.textSecondary}
                  fallback={
                    <ThemedText style={styles.infoIconFallback}>
                      {editConsent ? '☑' : '☐'}
                    </ThemedText>
                  }
                />
                <ThemedText type="small" style={styles.editConsentText}>
                  Consentimento LGPD registrado para fotos clínicas
                </ThemedText>
              </Pressable>
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                onPress={handleCloseEditModal}
                disabled={isSavingEdit}
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.cancelButton,
                  { backgroundColor: theme.backgroundElement },
                  pressed && styles.buttonPressed,
                ]}
              >
                <ThemedText type="smallBold">Cancelar</ThemedText>
              </Pressable>

              <Pressable
                onPress={handleSaveEdit}
                disabled={!isEditFormValid || isSavingEdit}
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.createButton,
                  {
                    backgroundColor: isEditFormValid ? '#0a7ea4' : `${theme.text}25`,
                  },
                  pressed && isEditFormValid && styles.buttonPressed,
                ]}
              >
                {isSavingEdit ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <ThemedText type="smallBold" style={styles.createButtonText}>
                    Salvar
                  </ThemedText>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={isModalVisible}
        transparent
        animationType="fade"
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
              Novo Álbum
            </ThemedText>
            <ThemedText type="small" style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
              Identifique a região do corpo ou lesão (ex: Pé Esquerdo).
            </ThemedText>

            <TextInput
              style={[
                styles.modalInput,
                {
                  color: theme.text,
                  backgroundColor: theme.backgroundElement,
                  borderColor: `${theme.text}20`,
                },
              ]}
              placeholder="Ex: Pé Esquerdo"
              placeholderTextColor={theme.textSecondary}
              value={newAlbumName}
              onChangeText={setNewAlbumName}
              autoFocus
              maxLength={80}
              returnKeyType="next"
              editable={!isCreatingAlbum}
            />

            <TextInput
              style={[
                styles.modalInput,
                styles.albumDescriptionInput,
                {
                  color: theme.text,
                  backgroundColor: theme.backgroundElement,
                  borderColor: `${theme.text}20`,
                },
              ]}
              placeholder="Descrição (opcional): local exato, características da lesão..."
              placeholderTextColor={theme.textSecondary}
              value={newAlbumDescription}
              onChangeText={setNewAlbumDescription}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={300}
              editable={!isCreatingAlbum}
            />

            <View style={styles.modalActions}>
              <Pressable
                onPress={handleCloseCreateModal}
                disabled={isCreatingAlbum}
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.cancelButton,
                  { backgroundColor: theme.backgroundElement },
                  pressed && styles.buttonPressed,
                ]}
              >
                <ThemedText type="smallBold">Cancelar</ThemedText>
              </Pressable>

              <Pressable
                onPress={handleCreateAlbum}
                disabled={!isAlbumNameValid || isCreatingAlbum}
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.createButton,
                  {
                    backgroundColor: isAlbumNameValid ? '#0a7ea4' : `${theme.text}25`,
                  },
                  pressed && isAlbumNameValid && styles.buttonPressed,
                ]}
              >
                {isCreatingAlbum ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <ThemedText type="smallBold" style={styles.createButtonText}>
                    Criar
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
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  contentContainer: { paddingHorizontal: Spacing.four },

  screenHeader: { alignItems: 'center', marginBottom: Spacing.four },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.three,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: { fontSize: 32, opacity: 0.8 },
  patientName: { textAlign: 'center', marginBottom: Spacing.one },
  patientId: { opacity: 0.6 },

  clinicalCard: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.three,
    marginBottom: Spacing.five,
  },
  cardHeaderTitle: {
    fontSize: 15,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  infoIconFallback: {
    fontSize: 15,
    marginTop: 2,
  },
  infoContent: {
    flex: 1,
    gap: 2,
  },
  infoLabel: {
    fontSize: 12,
  },
  infoValue: {
    fontSize: 15,
    lineHeight: 20,
  },
  consentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
    borderWidth: 1,
    marginTop: Spacing.one,
  },
  consentBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },

  albumsContainer: { gap: Spacing.three },
  sectionTitle: { fontSize: 16, marginBottom: Spacing.two },
  loader: { marginTop: Spacing.four },
  emptyText: { opacity: 0.5, fontStyle: 'italic' },

  albumCardWrapper: { backgroundColor: 'transparent' },
  albumCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.four,
    borderWidth: 1,
    borderRadius: Spacing.three,
    gap: Spacing.three,
  },
  albumInfo: { flex: 1, backgroundColor: 'transparent' },
  albumTitle: { fontSize: 16 },
  albumDescription: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  albumData: { opacity: 0.7, fontSize: 14, marginTop: 2 },
  iconFallback: { fontSize: 20 },
  chevronFallback: { fontSize: 22, opacity: 0.4 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: Spacing.three,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 16,
      },
      android: { elevation: 10 },
    }),
  },
  modalTitle: {
    fontSize: 20,
  },
  modalSubtitle: {
    marginTop: -Spacing.two,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 16,
  },
  albumDescriptionInput: {
    minHeight: 80,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  modalButton: {
    minWidth: 96,
    paddingVertical: 11,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {},
  createButton: {},
  createButtonText: {
    color: '#ffffff',
  },
  buttonPressed: {
    opacity: 0.8,
  },

  headerMenuButton: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMenuFallback: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 24,
  },
  optionsBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  optionsMenu: {
    position: 'absolute',
    right: Spacing.three,
    minWidth: 200,
    borderRadius: Spacing.three,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.2,
        shadowRadius: 12,
      },
      android: { elevation: 8 },
    }),
  },
  optionsMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
  },
  optionsDivider: {
    height: StyleSheet.hairlineWidth,
  },
  editOptionText: {
    fontSize: 15,
  },
  deleteIconFallback: {
    fontSize: 16,
  },
  deleteOptionText: {
    color: '#ef4444',
    fontSize: 15,
  },

  editModalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '85%',
    borderRadius: Spacing.three,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 16,
      },
      android: { elevation: 10 },
    }),
  },
  editFormContent: {
    gap: Spacing.three,
    paddingBottom: Spacing.one,
  },
  editRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  editFieldGroup: {
    gap: Spacing.one,
  },
  editLabel: {
    fontSize: 13,
    opacity: 0.85,
  },
  requiredAsterisk: {
    color: '#ef4444',
  },
  editTextArea: {
    minHeight: 88,
  },
  editConsentBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.two,
    borderWidth: 1,
  },
  editConsentText: {
    flex: 1,
    fontSize: 13,
  },
});
