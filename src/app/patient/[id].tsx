import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClinicalCamera } from '@/components/clinical-camera';
import { PatientIdentityFields } from '@/components/patient-identity-fields';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Fab } from '@/components/ui/fab';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import { Spacing } from '@/constants/theme';
import { isDuplicateMedicalRecordError, type Album, type Patient } from '@/database';
import { useAlbumRepository } from '@/hooks/use-albums';
import { usePatientIdentityForm } from '@/hooks/use-patient-identity-form';
import { usePatientRepository } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';
import { eliminarFoto, salvarAvatarPaciente } from '@/services/storage';
import { formatAge, getPatientAge } from '@/utils/patient-identity';

function formatPhoneNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 13);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  return `+${digits.slice(0, 2)} (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
}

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

interface AlbumRowProps {
  album: Album;
  isFirst: boolean;
  isLast: boolean;
  theme: ReturnType<typeof useTheme>;
  onPress: () => void;
}

function AlbumRow({ album, isFirst, isLast, theme, onPress }: AlbumRowProps) {
  const radiusStyle = getSegmentedRadius(isFirst, isLast);

  return (
    <View style={!isLast && styles.segmentedGap}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Abrir álbum ${album.name}`}
        style={({ pressed }) => [
          styles.albumCard,
          radiusStyle,
          { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
        ]}
      >
        <View style={[styles.albumIconCircle, { backgroundColor: `${theme.primary}18` }]}>
          <AppIcon name="photo.stack" size={20} color={theme.primary} />
        </View>

        <View style={styles.albumInfo}>
          <ThemedText type="smallBold" style={styles.albumTitle} numberOfLines={1}>
            {album.name}
          </ThemedText>
          {Boolean(album.description?.trim()) && (
            <ThemedText
              type="small"
              style={[styles.albumMeta, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {album.description?.trim()}
            </ThemedText>
          )}
          <ThemedText type="small" style={styles.albumCount}>
            {album.photoCount} {album.photoCount === 1 ? 'foto' : 'fotos'}
          </ThemedText>
        </View>

        <AppIcon name="chevron.right" size={18} color={theme.primary} />
      </Pressable>
    </View>
  );
}

export default function PatientDetailScreen() {
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const patientRepository = usePatientRepository();
  const albumRepository = useAlbumRepository();

  const patientId = Number(id);

  const [patient, setPatient] = useState<Patient | null>(null);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeletingPatient, setIsDeletingPatient] = useState(false);

  // Modal de novo álbum
  const [isCreateAlbumVisible, setIsCreateAlbumVisible] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumDescription, setNewAlbumDescription] = useState('');
  const [isCreatingAlbum, setIsCreatingAlbum] = useState(false);

  // Modal de edição do contato
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editPhone, setEditPhone] = useState('');
  const [editSector, setEditSector] = useState('');
  const [editDiagnosis, setEditDiagnosis] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editConsent, setEditConsent] = useState(false);

  // ID único, nome, idade e nascimento (mesmas regras do cadastro). Para pacientes
  // antigos sem idade nem nascimento, a idade continua opcional até serem preenchidas.
  const identity = usePatientIdentityForm({
    excludePatientId: Number.isFinite(patientId) ? patientId : undefined,
    requireAge: patient ? getPatientAge(patient) !== null : true,
  });
  const resetIdentity = identity.reset;

  // Foto de perfil do contato (visualização ampliada e câmera)
  const [isAvatarPreviewVisible, setIsAvatarPreviewVisible] = useState(false);
  const [isAvatarCameraVisible, setIsAvatarCameraVisible] = useState(false);
  const [isUpdatingAvatar, setIsUpdatingAvatar] = useState(false);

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
      console.error('Erro ao carregar dados do contato:', error);
      Alert.alert('Erro', 'Não foi possível carregar os dados deste contato.');
    } finally {
      setLoading(false);
    }
  }, [albumRepository, patientId, patientRepository]);

  useFocusEffect(
    useCallback(() => {
      loadPatientData();
    }, [loadPatientData])
  );

  const displayName = patient?.name ?? name ?? '';
  const displayMedicalRecord = patient?.medicalRecord ?? id ?? '';
  const totalPhotoCount = albums.reduce((total, album) => total + album.photoCount, 0);
  const displayAge = patient ? formatAge(getPatientAge(patient)) : '';

  const filledInfoItems = useMemo(() => {
    if (!patient) return [];
    const items: { key: string; icon: AppIconName; label: string; value: string }[] = [];

    if (patient.phone?.trim()) {
      items.push({
        key: 'phone',
        icon: 'phone',
        label: 'Telefone',
        value: patient.phone.trim(),
      });
    }
    if (patient.dob?.trim()) {
      items.push({ key: 'dob', icon: 'calendar', label: 'Nascimento', value: patient.dob.trim() });
    }
    if (patient.sector?.trim()) {
      items.push({
        key: 'sector',
        icon: 'bed.double',
        label: 'Setor / Leito',
        value: patient.sector.trim(),
      });
    }
    if (patient.diagnosis?.trim()) {
      items.push({
        key: 'diagnosis',
        icon: 'cross.case',
        label: 'Diagnóstico',
        value: patient.diagnosis.trim(),
      });
    }
    if (patient.notes?.trim()) {
      items.push({
        key: 'notes',
        icon: 'doc.text',
        label: 'Observações',
        value: patient.notes.trim(),
      });
    }

    return items;
  }, [patient]);

  const handleToggleFavorite = useCallback(async () => {
    if (!patient || !Number.isFinite(patientId)) return;

    const nextValue = !patient.isFavorite;
    setPatient((current) => (current ? { ...current, isFavorite: nextValue } : current));

    try {
      const updated = await patientRepository.update(patientId, { isFavorite: nextValue });
      if (updated) setPatient(updated);
    } catch (error) {
      console.error('Erro ao atualizar favorito:', error);
      setPatient((current) => (current ? { ...current, isFavorite: !nextValue } : current));
    }
  }, [patient, patientId, patientRepository]);

  const handleOpenCreateAlbum = () => {
    setNewAlbumName('');
    setNewAlbumDescription('');
    setIsCreateAlbumVisible(true);
  };

  const handleCloseCreateAlbum = () => {
    if (isCreatingAlbum) return;
    setIsCreateAlbumVisible(false);
    setNewAlbumName('');
    setNewAlbumDescription('');
  };

  const isAlbumNameValid = newAlbumName.trim().length > 0;

  const handleCreateAlbum = async () => {
    const trimmedName = newAlbumName.trim();
    if (!Number.isFinite(patientId) || !trimmedName || isCreatingAlbum) return;

    try {
      setIsCreatingAlbum(true);
      await albumRepository.create(patientId, trimmedName, newAlbumDescription);
      const updatedAlbums = await albumRepository.listByPatient(patientId);
      setAlbums(updatedAlbums);
      setIsCreateAlbumVisible(false);
      setNewAlbumName('');
      setNewAlbumDescription('');
    } catch (error) {
      console.error('Erro ao criar álbum:', error);
      Alert.alert('Erro', 'Não foi possível criar um novo álbum.');
    } finally {
      setIsCreatingAlbum(false);
    }
  };

  const handleOpenWhatsApp = useCallback(async (rawPhone: string) => {
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 8) {
      Alert.alert('Número inválido', 'Verifique o telefone cadastrado para este contato.');
      return;
    }

    const fullNumber = digits.length <= 11 ? `55${digits}` : digits;
    const appUrl = `whatsapp://send?phone=${fullNumber}`;
    const webUrl = `https://wa.me/${fullNumber}`;

    try {
      await Linking.openURL(appUrl);
    } catch {
      try {
        await Linking.openURL(webUrl);
      } catch {
        Alert.alert(
          'WhatsApp indisponível',
          'Não foi possível abrir o WhatsApp para este número.'
        );
      }
    }
  }, []);

  const handleOpenEditModal = useCallback(() => {
    resetIdentity({
      name: patient?.name ?? name ?? '',
      medicalRecord: patient?.medicalRecord ?? id ?? '',
      ageText: patient?.age != null ? String(patient.age) : '',
      dob: patient?.dob ?? '',
    });
    setEditPhone(patient?.phone ?? '');
    setEditSector(patient?.sector ?? '');
    setEditDiagnosis(patient?.diagnosis ?? '');
    setEditNotes(patient?.notes ?? '');
    setEditConsent(patient?.consent ?? false);
    setIsEditModalVisible(true);
  }, [id, name, patient, resetIdentity]);

  const handleCloseEditModal = useCallback(() => {
    if (isSavingEdit) return;
    setIsEditModalVisible(false);
  }, [isSavingEdit]);

  const isEditFormValid = identity.isValid;

  const handleSaveEdit = useCallback(async () => {
    if (!Number.isFinite(patientId) || !isEditFormValid || isSavingEdit) return;

    try {
      setIsSavingEdit(true);
      const updated = await patientRepository.update(patientId, {
        name: identity.values.name,
        medicalRecord: identity.values.medicalRecord,
        age: identity.age,
        phone: editPhone,
        dob: identity.values.dob,
        sector: editSector,
        diagnosis: editDiagnosis,
        notes: editNotes,
        consent: editConsent,
      });

      if (updated) setPatient(updated);
      setIsEditModalVisible(false);
    } catch (error) {
      if (isDuplicateMedicalRecordError(error)) {
        // Sem console.error: a mensagem contém o nome de outro paciente.
        identity.reportDuplicateRecord(error.medicalRecord, error.existingPatientName);
        Alert.alert(
          'ID já cadastrado',
          error.existingPatientName
            ? `O ID ${error.medicalRecord} já pertence a ${error.existingPatientName}. Use outro ID.`
            : `O ID ${error.medicalRecord} já pertence a outro paciente. Use outro ID.`
        );
      } else {
        console.error('Erro ao atualizar contato:', error);
        Alert.alert('Erro', 'Não foi possível salvar as alterações.');
      }
    } finally {
      setIsSavingEdit(false);
    }
  }, [
    editConsent,
    editDiagnosis,
    editNotes,
    editPhone,
    editSector,
    identity,
    isEditFormValid,
    isSavingEdit,
    patientId,
    patientRepository,
  ]);

  const handleConfirmDeletePatient = useCallback(async () => {
    if (!Number.isFinite(patientId) || isDeletingPatient) return;

    try {
      setIsDeletingPatient(true);
      await patientRepository.delete(patientId);

      router.back();
    } catch (error) {
      console.error('Erro ao excluir contato:', error);
      Alert.alert('Erro', 'Não foi possível excluir o contato. Tente novamente.');
    } finally {
      setIsDeletingPatient(false);
    }
  }, [
    isDeletingPatient,
    patientId,
    patientRepository,
    router,
  ]);

  const handleAvatarPress = useCallback(() => {
    if (isDeletingPatient || isUpdatingAvatar) return;
    if (patient?.avatarUri) {
      setIsAvatarPreviewVisible(true);
    } else {
      setIsAvatarCameraVisible(true);
    }
  }, [isDeletingPatient, isUpdatingAvatar, patient?.avatarUri]);

  const handleOpenChangeAvatarCamera = useCallback(() => {
    setIsAvatarPreviewVisible(false);
    setIsAvatarCameraVisible(true);
  }, []);

  const handleAvatarCaptured = useCallback(
    async (tempUri: string) => {
      if (!Number.isFinite(patientId)) return;

      const previousAvatarUri = patient?.avatarUri ?? null;

      try {
        setIsUpdatingAvatar(true);
        const savedAvatarUri = await salvarAvatarPaciente(tempUri, patientId);
        const updated = await patientRepository.update(patientId, {
          avatarUri: savedAvatarUri,
        });

        if (updated) {
          setPatient(updated);
        } else {
          setPatient((current) => (current ? { ...current, avatarUri: savedAvatarUri } : current));
        }

        setIsAvatarCameraVisible(false);

        if (previousAvatarUri && previousAvatarUri !== savedAvatarUri) {
          void eliminarFoto(previousAvatarUri).catch(() => undefined);
        }
      } catch (error) {
        console.error('Erro ao atualizar foto do contato:', error);
        Alert.alert('Erro', 'Não foi possível salvar a foto do contato. Tente novamente.');
      } finally {
        setIsUpdatingAvatar(false);
      }
    },
    [patient?.avatarUri, patientId, patientRepository]
  );

  const handleRequestDeletePatient = useCallback(() => {
    Alert.alert(
      'Excluir contato',
      `Deseja mover "${displayName || 'este contato'}" e seus álbuns e fotos para a lixeira? Você poderá restaurá-los durante o prazo de retenção.`,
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
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Barra superior limpa (mesma linguagem de /patient/new) */}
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

        <View style={styles.topBarActions}>
          <Pressable
            onPress={handleOpenEditModal}
            disabled={isDeletingPatient}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Editar contato"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <AppIcon name="pencil" size={20} color={theme.text} />
          </Pressable>

          <Pressable
            onPress={handleToggleFavorite}
            disabled={!patient || isDeletingPatient}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              patient?.isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'
            }
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <AppIcon
              name={patient?.isFavorite ? 'star.fill' : 'star'}
              size={22}
              color={patient?.isFavorite ? theme.primary : `${theme.primary}80`}
            />
          </Pressable>

          <Pressable
            onPress={handleRequestDeletePatient}
            disabled={isDeletingPatient}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Excluir contato"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <AppIcon name="trash" size={20} color="#d94343" />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: safeAreaInsets.bottom + 110 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Cabeçalho minimalista do contato */}
        <View style={styles.heroSection}>
          <Pressable
            onPress={handleAvatarPress}
            disabled={isDeletingPatient || isUpdatingAvatar}
            accessibilityRole="button"
            accessibilityLabel={
              patient?.avatarUri ? 'Visualizar foto do contato' : 'Adicionar foto do contato'
            }
            style={({ pressed }) => [
              styles.avatarCircle,
              { backgroundColor: theme.secondary },
              pressed && styles.pressed,
            ]}
          >
            {patient?.avatarUri ? (
              <Image
                source={{ uri: patient.avatarUri }}
                style={styles.avatarImage}
                contentFit="cover"
              />
            ) : (
              <ThemedText style={[styles.avatarInitials, { color: theme.primary }]}>
                {displayName ? displayName.charAt(0).toUpperCase() : '?'}
              </ThemedText>
            )}
          </Pressable>

          <ThemedText style={[styles.personName, { color: theme.personName }]}>
            {displayName}
          </ThemedText>

          <ThemedText type="small" style={styles.recordText}>
            Prontuário #{displayMedicalRecord}
            {displayAge ? ` · ${displayAge}` : ''}
          </ThemedText>

          {patient && (
            <View style={[styles.consentPill, { backgroundColor: theme.secondary }]}>
              <AppIcon
                name={patient.consent ? 'checkmark.shield.fill' : 'exclamationmark.shield'}
                size={14}
                color={theme.primary}
              />
              <ThemedText style={[styles.consentPillText, { color: theme.primary }]}>
                {patient.consent ? 'LGPD registrado' : 'LGPD pendente'}
              </ThemedText>
            </View>
          )}
        </View>

        {/* Informações clínicas (exibe apenas campos preenchidos) */}
        {filledInfoItems.length > 0 && (
          <View style={styles.sectionBlock}>
            <ThemedText type="smallBold" style={styles.sectionLabel}>
              Informações
            </ThemedText>
            <View style={[styles.infoCard, { backgroundColor: theme.secondary }]}>
              {filledInfoItems.map((item, idx) => (
                <View key={item.key}>
                  {item.key === 'phone' ? (
                    <Pressable
                      onPress={() => handleOpenWhatsApp(item.value)}
                      accessibilityRole="button"
                      accessibilityLabel={`Conversar no WhatsApp com ${item.value}`}
                      style={({ pressed }) => [styles.infoRow, pressed && styles.pressed]}
                    >
                      <View style={styles.infoContent}>
                        <View style={styles.infoTitleRow}>
                          <AppIcon name={item.icon} size={16} color={theme.primary} />
                          <ThemedText style={[styles.infoLabel, { color: theme.personName }]}>
                            {item.label}
                          </ThemedText>
                        </View>
                        <ThemedText style={styles.infoValue}>{item.value}</ThemedText>
                      </View>
                      <View style={styles.infoWhatsappBadge}>
                        <AppIcon name="whatsapp" size={18} color="#25D366" />
                      </View>
                    </Pressable>
                  ) : (
                    <View style={styles.infoRow}>
                      <View style={styles.infoContent}>
                        <View style={styles.infoTitleRow}>
                          <AppIcon name={item.icon} size={16} color={theme.primary} />
                          <ThemedText style={[styles.infoLabel, { color: theme.personName }]}>
                            {item.label}
                          </ThemedText>
                        </View>
                        <ThemedText style={styles.infoValue}>{item.value}</ThemedText>
                      </View>
                    </View>
                  )}
                  {idx < filledInfoItems.length - 1 && (
                    <View
                      style={[styles.infoDivider, { backgroundColor: `${theme.primary}18` }]}
                    />
                  )}
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Histórico: todas as fotos de todas as lesões, em ordem cronológica */}
        {!loading && totalPhotoCount > 0 && (
          <View style={styles.sectionBlock}>
            <ThemedText type="smallBold" style={styles.sectionLabel}>
              Histórico
            </ThemedText>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/patient/history',
                  params: { patientId: String(patientId), patientName: displayName },
                })
              }
              accessibilityRole="button"
              accessibilityLabel="Abrir histórico de fotos do paciente"
              style={({ pressed }) => [
                styles.albumCard,
                {
                  borderRadius: 20,
                  backgroundColor: pressed ? theme.backgroundSelected : theme.secondary,
                },
              ]}
            >
              <View style={[styles.albumIconCircle, { backgroundColor: `${theme.primary}18` }]}>
                <AppIcon name="clock" size={20} color={theme.primary} />
              </View>
              <View style={styles.albumInfo}>
                <ThemedText type="smallBold" style={styles.albumTitle} numberOfLines={1}>
                  Histórico de fotos
                </ThemedText>
                <ThemedText type="small" style={styles.albumCount}>
                  {totalPhotoCount} {totalPhotoCount === 1 ? 'foto' : 'fotos'} em ordem cronológica
                </ThemedText>
              </View>
              <AppIcon name="chevron.right" size={18} color={theme.primary} />
            </Pressable>
          </View>
        )}

        {/* Álbuns em cartões segmentados */}
        <View style={styles.sectionBlock}>
          <ThemedText type="smallBold" style={styles.sectionLabel}>
            Álbuns
          </ThemedText>

          {loading ? (
            <ActivityIndicator style={styles.loader} color={theme.primary} />
          ) : albums.length === 0 ? (
            <Pressable
              onPress={handleOpenCreateAlbum}
              accessibilityRole="button"
              accessibilityLabel="Criar novo álbum"
              style={({ pressed }) => [
                styles.emptyCard,
                { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
              ]}
            >
              <AppIcon name="folder.badge.plus" size={26} color={theme.primary} />
              <ThemedText type="small" style={styles.emptyText}>
                Nenhum álbum criado. Toque aqui para criar um novo álbum.
              </ThemedText>
            </Pressable>
          ) : (
            <View>
              {albums.map((album, index) => (
                <AlbumRow
                  key={album.id}
                  album={album}
                  isFirst={index === 0}
                  isLast={index === albums.length - 1}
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
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <Fab onPress={handleOpenCreateAlbum} accessibilityLabel="Novo álbum" />

      {/* Modal: Editar Contato (limpo, igual /patient/new) */}
      <Modal
        visible={isEditModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={handleCloseEditModal}
      >
        <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
          <View
            style={[
              styles.modalTopBar,
              {
                paddingTop: Platform.OS === 'ios' ? 16 : safeAreaInsets.top + 8,
                borderBottomColor: theme.secondary,
              },
            ]}
          >
            <View style={styles.modalTopLeft}>
              <Pressable
                onPress={handleCloseEditModal}
                disabled={isSavingEdit}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Fechar edição"
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              >
                <AppIcon name="xmark" size={22} color={theme.text} />
              </Pressable>
              <ThemedText style={styles.modalTopTitle}>Editar contato</ThemedText>
            </View>

            <Pressable
              onPress={handleSaveEdit}
              disabled={!isEditFormValid || isSavingEdit}
              style={({ pressed }) => [
                styles.savePillButton,
                { backgroundColor: theme.primary },
                (!isEditFormValid || isSavingEdit) && styles.disabledButton,
                pressed && isEditFormValid && !isSavingEdit && styles.pressed,
              ]}
            >
              {isSavingEdit ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <ThemedText style={styles.savePillText}>Salvar</ThemedText>
              )}
            </Pressable>
          </View>

          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <ScrollView
              style={styles.flex}
              contentContainerStyle={[
                styles.editFormContainer,
                { paddingBottom: safeAreaInsets.bottom + Spacing.six },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <PatientIdentityFields form={identity} disabled={isSavingEdit} />

              <OutlinedTextField
                label="Telefone"
                leadingIcon="phone"
                value={editPhone}
                onChangeText={(text) => setEditPhone(formatPhoneNumber(text))}
                keyboardType="phone-pad"
                maxLength={19}
                editable={!isSavingEdit}
              />

              <OutlinedTextField
                label="Setor / Leito"
                value={editSector}
                onChangeText={setEditSector}
                editable={!isSavingEdit}
              />

              <OutlinedTextField
                label="Diagnóstico principal"
                value={editDiagnosis}
                onChangeText={setEditDiagnosis}
                editable={!isSavingEdit}
              />

              <OutlinedTextField
                label="Observações iniciais"
                value={editNotes}
                onChangeText={setEditNotes}
                multiline
                numberOfLines={4}
                editable={!isSavingEdit}
              />

              <Pressable
                onPress={() => setEditConsent((current) => !current)}
                disabled={isSavingEdit}
                style={({ pressed }) => [
                  styles.consentBox,
                  {
                    backgroundColor: editConsent ? theme.secondary : theme.background,
                    borderColor: editConsent ? theme.primary : `${theme.personName}75`,
                    borderWidth: editConsent ? 1.5 : 1,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon
                  name={editConsent ? 'checkmark.square.fill' : 'square'}
                  size={22}
                  color={editConsent ? theme.primary : theme.personName}
                />
                <ThemedText type="small" style={styles.consentBoxText}>
                  Consentimento LGPD registrado para fotos clínicas
                </ThemedText>
              </Pressable>

              <Pressable
                onPress={handleSaveEdit}
                disabled={!isEditFormValid || isSavingEdit}
                style={({ pressed }) => [
                  styles.bottomSaveButton,
                  { backgroundColor: theme.primary },
                  (!isEditFormValid || isSavingEdit) && styles.disabledButton,
                  pressed && isEditFormValid && !isSavingEdit && styles.pressed,
                ]}
              >
                {isSavingEdit ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <AppIcon name="checkmark" size={20} color="#ffffff" />
                    <ThemedText style={styles.bottomSaveButtonText}>Salvar alterações</ThemedText>
                  </>
                )}
              </Pressable>
            </ScrollView>
          </KeyboardAvoidingView>
        </ThemedView>
      </Modal>

      {/* Modal: Novo Álbum (com OutlinedTextField limpo) */}
      <Modal
        visible={isCreateAlbumVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseCreateAlbum}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseCreateAlbum} />
          <View
            style={[
              styles.albumModalCard,
              {
                backgroundColor: theme.background,
                borderColor: theme.secondary,
              },
            ]}
          >
            <ThemedText style={styles.albumModalTitle}>Novo álbum</ThemedText>

            <OutlinedTextField
              label="Nome do álbum"
              required
              value={newAlbumName}
              onChangeText={setNewAlbumName}
              autoFocus
              maxLength={80}
              editable={!isCreatingAlbum}
              surfaceBackgroundColor={theme.background}
            />

            <OutlinedTextField
              label="Descrição"
              value={newAlbumDescription}
              onChangeText={setNewAlbumDescription}
              multiline
              numberOfLines={3}
              maxLength={300}
              editable={!isCreatingAlbum}
              surfaceBackgroundColor={theme.background}
            />

            <View style={styles.albumModalActions}>
              <Pressable
                onPress={handleCloseCreateAlbum}
                disabled={isCreatingAlbum}
                style={({ pressed }) => [
                  styles.albumModalButton,
                  { backgroundColor: theme.secondary },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText type="smallBold">Cancelar</ThemedText>
              </Pressable>

              <Pressable
                onPress={handleCreateAlbum}
                disabled={!isAlbumNameValid || isCreatingAlbum}
                style={({ pressed }) => [
                  styles.albumModalButton,
                  { backgroundColor: theme.primary },
                  (!isAlbumNameValid || isCreatingAlbum) && styles.disabledButton,
                  pressed && isAlbumNameValid && !isCreatingAlbum && styles.pressed,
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

      {/* Modal: Visualização ampliada da foto de perfil */}
      <Modal
        visible={isAvatarPreviewVisible}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={() => setIsAvatarPreviewVisible(false)}
      >
        <View style={styles.avatarPreviewContainer}>
          <StatusBar style="light" />

          {patient?.avatarUri && (
            <Image
              source={{ uri: patient.avatarUri }}
              style={styles.avatarPreviewImage}
              contentFit="contain"
              transition={120}
            />
          )}

          <LinearGradient
            pointerEvents="none"
            colors={['rgba(0, 0, 0, 0.65)', 'rgba(0, 0, 0, 0)']}
            style={[styles.avatarPreviewScrim, { height: safeAreaInsets.top + 76 }]}
          />

          <View
            pointerEvents="box-none"
            style={[styles.avatarPreviewTopBar, { paddingTop: Math.max(safeAreaInsets.top, 12) + 8 }]}
          >
            <Pressable
              onPress={() => setIsAvatarPreviewVisible(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Fechar visualização da foto"
              style={({ pressed }) => [styles.avatarPreviewIconButton, pressed && styles.pressed]}
            >
              <AppIcon name="xmark" size={19} color="#ffffff" />
            </Pressable>

            <Pressable
              onPress={handleOpenChangeAvatarCamera}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Alterar foto do contato"
              style={({ pressed }) => [styles.avatarPreviewIconButton, pressed && styles.pressed]}
            >
              <AppIcon name="pencil" size={19} color="#ffffff" />
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal: Câmera para adicionar/alterar foto do contato */}
      <Modal
        visible={isAvatarCameraVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => {
          if (!isUpdatingAvatar) setIsAvatarCameraVisible(false);
        }}
      >
        <GestureHandlerRootView style={styles.flex}>
          <ClinicalCamera
            caption={displayName || 'Foto do contato'}
            onClose={() => {
              if (!isUpdatingAvatar) setIsAvatarCameraVisible(false);
            }}
            onPhotoCaptured={handleAvatarCaptured}
          />
        </GestureHandlerRootView>
      </Modal>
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
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: Spacing.two,
    gap: Spacing.four,
  },
  heroSection: {
    alignItems: 'center',
    gap: 6,
  },
  avatarCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 6,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontSize: 36,
    fontWeight: '600',
    lineHeight: 42,
  },
  personName: {
    fontSize: 24,
    fontWeight: '600',
    lineHeight: 30,
    textAlign: 'center',
  },
  recordText: {
    opacity: 0.72,
  },
  consentPill: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  consentPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  infoWhatsappBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(37, 211, 102, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 13,
    paddingHorizontal: 8,
    letterSpacing: 0.2,
  },
  infoCard: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  infoContent: {
    flex: 1,
    gap: 4,
  },
  infoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    opacity: 0.9,
  },
  infoValue: {
    fontSize: 15,
    lineHeight: 21,
    paddingLeft: 23,
  },
  infoDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 23,
  },
  segmentedGap: {
    marginBottom: 3,
  },
  albumCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
    gap: 12,
  },
  albumIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  albumInfo: {
    flex: 1,
    gap: 1,
  },
  albumTitle: {
    fontSize: 15,
  },
  albumMeta: {
    fontSize: 12,
  },
  albumCount: {
    fontSize: 12,
    opacity: 0.7,
  },
  loader: {
    marginVertical: Spacing.five,
  },
  emptyCard: {
    borderRadius: 20,
    paddingVertical: Spacing.four,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    gap: Spacing.two,
  },
  emptyText: {
    textAlign: 'center',
    opacity: 0.78,
  },
  modalTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalTopTitle: {
    fontSize: 20,
    fontWeight: '600',
  },
  savePillButton: {
    minWidth: 84,
    height: 38,
    paddingHorizontal: 20,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePillText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  editFormContainer: {
    paddingHorizontal: 20,
    paddingTop: Spacing.three,
    gap: 14,
  },
  consentBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 8,
    gap: 12,
    marginTop: 4,
  },
  consentBoxText: {
    flex: 1,
    lineHeight: 19,
  },
  bottomSaveButton: {
    marginTop: Spacing.two,
    height: 52,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  bottomSaveButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  albumModalCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  albumModalTitle: {
    fontSize: 20,
    fontWeight: '600',
  },
  albumModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  albumModalButton: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createButtonText: {
    color: '#ffffff',
  },
  avatarPreviewContainer: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPreviewImage: {
    width: '100%',
    height: '100%',
  },
  avatarPreviewScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  avatarPreviewTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  avatarPreviewIconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.42,
  },
  pressed: {
    opacity: 0.72,
  },
});
