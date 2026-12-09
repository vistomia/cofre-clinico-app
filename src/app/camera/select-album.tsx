import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

import { BatchPhotosStrip } from '@/components/batch-photos-strip';
import {
    EMPTY_LESION_DETAILS,
    LesionFields,
    type LesionDetailsFormValue,
} from '@/components/lesion-fields';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { Spacing } from '@/constants/theme';
import { saveBatchPhotosToAlbum, useBatchCapture } from '@/context/batch-capture-context';
import type { Album, Patient } from '@/database';
import { getLesionLateralityLabel, getLesionStatusLabel } from '@/database/types/album';
import { useAlbumRepository } from '@/hooks/use-albums';
import { usePatientRepository } from '@/hooks/use-patients';
import { usePhotoRepository } from '@/hooks/use-photos';
import { useTheme } from '@/hooks/use-theme';

export default function SelectAlbumScreen() {
  const { patientId: patientIdParam, patientName: patientNameParam, patientRecord } =
    useLocalSearchParams<{
      patientId?: string;
      patientName?: string;
      patientRecord?: string;
    }>();

  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const { photos, removePhoto, clearBatch } = useBatchCapture();
  const patientRepository = usePatientRepository();
  const albumRepository = useAlbumRepository();
  const photoRepository = usePhotoRepository();

  const patientId = Number(patientIdParam);

  const [patient, setPatient] = useState<Patient | null>(null);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null);
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  // Modal de criação de novo álbum
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumDescription, setNewAlbumDescription] = useState('');
  const [newLesionDetails, setNewLesionDetails] = useState<LesionDetailsFormValue>(EMPTY_LESION_DETAILS);
  const [isCreatingAlbum, setIsCreatingAlbum] = useState(false);

  // Evita navegação automática ao limpar o lote logo após salvar com sucesso
  const didCompleteSaveRef = useRef(false);

  const loadData = useCallback(async () => {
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
      console.error('Erro ao carregar álbuns do contato:', error);
      Alert.alert('Erro', 'Não foi possível carregar os álbuns deste contato.');
    } finally {
      setLoading(false);
    }
  }, [albumRepository, patientId, patientRepository]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  // Se o usuário remover todas as fotos do lote antes de salvar, volta para a câmera
  useEffect(() => {
    if (photos.length === 0 && !didCompleteSaveRef.current) {
      router.dismissAll();
    }
  }, [photos.length, router]);

  const displayPatientName = patient?.name ?? patientNameParam ?? 'Contato';
  const displayMedicalRecord = patient?.medicalRecord ?? patientRecord ?? '';

  const filteredAlbums = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return albums;
    return albums.filter(
      (album) =>
        album.name.toLowerCase().includes(query) ||
        (album.description?.toLowerCase().includes(query) ?? false)
    );
  }, [albums, searchQuery]);

  const selectedAlbum = useMemo(
    () => albums.find((album) => album.id === selectedAlbumId) ?? null,
    [albums, selectedAlbumId]
  );

  const navigateAfterSave = useCallback(
    (targetAlbum: Album, savedCount: number) => {
      const photoWord =
        savedCount === 1 ? '1 foto foi salva' : `${savedCount} fotos foram salvas`;

      Alert.alert(
        'Salvo no Cofre Clínico',
        `${photoWord} com segurança no álbum "${targetAlbum.name}" de ${displayPatientName}.`,
        [
          {
            text: 'Nova captura',
            style: 'cancel',
            onPress: () => {
              router.dismissAll();
            },
          },
          {
            text: 'Abrir álbum',
            onPress: () => {
              router.dismissAll();
              setTimeout(() => {
                router.push({
                  pathname: '/album/[id]',
                  params: {
                    id: String(targetAlbum.id),
                    name: targetAlbum.name,
                    patientName: displayPatientName,
                  },
                });
              }, 60);
            },
          },
        ]
      );
    },
    [displayPatientName, router]
  );

  const executeSaveToAlbum = useCallback(
    async (targetAlbum: Album) => {
      if (isSavingBatch || photos.length === 0) return;

      try {
        setIsSavingBatch(true);
        const savedCount = await saveBatchPhotosToAlbum(photos, targetAlbum.id, photoRepository);
        didCompleteSaveRef.current = true;
        await clearBatch(false);
        navigateAfterSave(targetAlbum, savedCount);
      } catch (error) {
        console.error('Erro ao salvar lote de fotos no álbum:', error);
        Alert.alert(
          'Erro ao salvar',
          'Não foi possível salvar as fotos no álbum selecionado. Tente novamente.'
        );
      } finally {
        setIsSavingBatch(false);
      }
    },
    [clearBatch, isSavingBatch, navigateAfterSave, photoRepository, photos]
  );

  const handleSaveToSelectedAlbum = useCallback(() => {
    if (!selectedAlbum) return;
    void executeSaveToAlbum(selectedAlbum);
  }, [executeSaveToAlbum, selectedAlbum]);

  const handleOpenCreateModal = useCallback((prefillFromSearch = false) => {
    setNewAlbumName(prefillFromSearch ? searchQuery.trim() : '');
    setNewAlbumDescription('');
    setNewLesionDetails(EMPTY_LESION_DETAILS);
    setIsCreateModalVisible(true);
  }, [searchQuery]);

  const handleCloseCreateModal = useCallback(() => {
    if (isCreatingAlbum || isSavingBatch) return;
    setIsCreateModalVisible(false);
  }, [isCreatingAlbum, isSavingBatch]);

  const isNewAlbumValid = newAlbumName.trim().length > 0;

  const handleCreateAlbumAndSave = useCallback(async () => {
    if (!Number.isFinite(patientId) || !isNewAlbumValid || isCreatingAlbum || isSavingBatch) {
      return;
    }

    try {
      setIsCreatingAlbum(true);
      const createdAlbum = await albumRepository.create(
        patientId,
        newAlbumName.trim(),
        newAlbumDescription,
        newLesionDetails
      );
      setAlbums((current) => [createdAlbum, ...current]);
      setSelectedAlbumId(createdAlbum.id);
      setIsCreateModalVisible(false);
      setNewAlbumName('');
      setNewAlbumDescription('');
      setNewLesionDetails(EMPTY_LESION_DETAILS);

      await executeSaveToAlbum(createdAlbum);
    } catch (error) {
      console.error('Erro ao criar álbum:', error);
      Alert.alert('Erro', 'Não foi possível criar o novo álbum. Tente novamente.');
    } finally {
      setIsCreatingAlbum(false);
    }
  }, [
    albumRepository,
    executeSaveToAlbum,
    isCreatingAlbum,
    isNewAlbumValid,
    isSavingBatch,
    newAlbumDescription,
    newLesionDetails,
    newAlbumName,
    patientId,
  ]);

  const trimmedQuery = searchQuery.trim();
  const screenTitle =
    photos.length > 1 ? 'Adicionar imagens à galeria' : 'Adicionar imagem à galeria';

  return (
    <ThemedView style={styles.screenWrapper}>
      <Stack.Screen
        options={{
          title: screenTitle,
          headerShown: true,
          headerBackTitle: 'Contato',
          headerShadowVisible: false,
        }}
      />

      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: Math.max(safeAreaInsets.bottom, Spacing.three) + 100 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Contato selecionado */}
        <View
          style={[
            styles.contactBanner,
            {
              backgroundColor: theme.backgroundElement,
              borderColor: `${theme.text}15`,
            },
          ]}
        >
          <View
            style={[
              styles.contactAvatar,
              { backgroundColor: '#03625920' },
            ]}
          >
            <ThemedText type="smallBold" style={styles.contactAvatarText}>
              {displayPatientName.charAt(0).toUpperCase()}
            </ThemedText>
          </View>

          <View style={styles.contactBannerInfo}>
            <ThemedText type="small" style={[styles.contactBannerLabel, { color: theme.textSecondary }]}>
              Contato selecionado
            </ThemedText>
            <ThemedText
              type="smallBold"
              style={[styles.contactBannerName, { color: theme.personName }]}
              numberOfLines={1}
            >
              {displayPatientName}
            </ThemedText>
            {Boolean(displayMedicalRecord) && (
              <ThemedText
                type="small"
                style={[styles.contactBannerMeta, { color: theme.textSecondary }]}
              >
                Prontuário: {displayMedicalRecord}
              </ThemedText>
            )}
          </View>

          <Pressable
            onPress={() => router.back()}
            disabled={isSavingBatch}
            hitSlop={8}
            style={({ pressed }) => [pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Trocar contato"
          >
            <ThemedText type="smallBold" style={styles.changeLink}>
              Trocar
            </ThemedText>
          </Pressable>
        </View>

        {/* Miniaturas do lote com possibilidade de remover antes de salvar */}
        <BatchPhotosStrip
          photos={photos}
          onRemovePhoto={removePhoto}
          disabled={isSavingBatch}
        />

        {/* Barra de pesquisa de álbuns */}
        <View
          style={[
            styles.searchBar,
            { backgroundColor: theme.secondary },
          ]}
        >
          <AppIcon name="magnifyingglass" size={18} color={theme.primary} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Pesquisar álbum na galeria"
            placeholderTextColor={theme.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
            returnKeyType="search"
            editable={!isSavingBatch}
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

        {/* Lista de álbuns do contato */}
        <View style={styles.albumsSection}>
          <ThemedText type="smallBold" style={styles.sectionTitle}>
            Álbuns do contato
          </ThemedText>

          {loading ? (
            <ActivityIndicator style={styles.loader} color="#036259" />
          ) : filteredAlbums.length === 0 ? (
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
                name="folder.badge.questionmark"
                size={36}
                color={theme.textSecondary}
              />
              <ThemedText type="smallBold" style={styles.emptyTitle}>
                {trimmedQuery
                  ? `Nenhum álbum encontrado para "${trimmedQuery}"`
                  : 'Nenhum álbum cadastrado para este contato'}
              </ThemedText>
              <ThemedText
                type="small"
                style={[styles.emptySubtitle, { color: theme.textSecondary }]}
              >
                Crie um novo álbum agora para organizar e salvar{' '}
                {photos.length === 1 ? 'a foto capturada.' : 'as fotos capturadas.'}
              </ThemedText>

              <Pressable
                onPress={() => handleOpenCreateModal(Boolean(trimmedQuery))}
                disabled={isSavingBatch}
                style={({ pressed }) => [styles.emptyCreateButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Criar novo álbum"
              >
                <AppIcon name="folder.badge.plus" size={18} color="#ffffff" />
                <ThemedText style={styles.emptyCreateButtonText}>
                  {trimmedQuery ? `Criar álbum "${trimmedQuery}"` : 'Criar novo álbum'}
                </ThemedText>
              </Pressable>
            </View>
          ) : (
            <View style={styles.albumsList}>
              {filteredAlbums.map((album) => {
                const isSelected = album.id === selectedAlbumId;
                const lesionSummary = [
                  album.anatomicalSite,
                  album.laterality !== 'unspecified'
                    ? getLesionLateralityLabel(album.laterality)
                    : null,
                  getLesionStatusLabel(album.status),
                ].filter(Boolean).join(' • ');
                return (
                  <Pressable
                    key={album.id}
                    onPress={() => setSelectedAlbumId(album.id)}
                    disabled={isSavingBatch}
                    style={({ pressed }) => [
                      styles.albumCard,
                      {
                        borderColor: isSelected ? theme.primary : theme.secondary,
                        backgroundColor: isSelected ? theme.secondary : theme.background,
                      },
                      pressed && !isSavingBatch && { opacity: 0.78 },
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`Selecionar álbum ${album.name}`}
                  >
                    <AppIcon
                      name="photo.stack"
                      size={22}
                      color={isSelected ? '#036259' : theme.text}
                    />

                    <View style={styles.albumInfo}>
                      <ThemedText type="smallBold" style={styles.albumName} numberOfLines={1}>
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
                      <ThemedText
                        type="small"
                        style={[styles.albumDescription, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        {lesionSummary}
                      </ThemedText>
                      <ThemedText
                        type="small"
                        style={[styles.albumCount, { color: theme.textSecondary }]}
                      >
                        {album.photoCount} {album.photoCount === 1 ? 'foto' : 'fotos'}
                      </ThemedText>
                    </View>

                    <View
                      style={[
                        styles.radioOuter,
                        {
                          borderColor: isSelected ? '#036259' : `${theme.text}35`,
                          backgroundColor: isSelected ? '#036259' : 'transparent',
                        },
                      ]}
                    >
                      {isSelected && (
                        <AppIcon name="checkmark" size={13} color="#ffffff" />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* Opção sempre visível abaixo para criar um novo álbum */}
        <Pressable
          onPress={() => handleOpenCreateModal(false)}
          disabled={isSavingBatch}
          style={({ pressed }) => [
            styles.createNewAlbumCard,
            {
              borderColor: '#036259',
              backgroundColor: theme.secondary,
            },
            pressed && !isSavingBatch && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Criar um novo álbum"
        >
          <View style={styles.createNewAlbumIcon}>
            <AppIcon name="folder.badge.plus" size={22} color="#036259" />
          </View>
          <View style={styles.createNewAlbumTextGroup}>
            <ThemedText type="smallBold" style={styles.createNewAlbumTitle}>
              Criar um novo álbum
            </ThemedText>
            <ThemedText
              type="small"
              style={[styles.createNewAlbumSubtitle, { color: theme.textSecondary }]}
            >
              Adicione um novo álbum para {displayPatientName} e salve{' '}
              {photos.length === 1 ? 'a foto' : `as ${photos.length} fotos`}
            </ThemedText>
          </View>
        </Pressable>
      </ScrollView>

      {/* Rodapé fixo: Salvar no álbum selecionado */}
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
          onPress={handleSaveToSelectedAlbum}
          disabled={!selectedAlbum || isSavingBatch || photos.length === 0}
          style={({ pressed }) => [
            styles.saveButton,
            (!selectedAlbum || isSavingBatch || photos.length === 0) && styles.saveButtonDisabled,
            pressed && selectedAlbum && !isSavingBatch && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Salvar fotos no álbum selecionado"
        >
          {isSavingBatch ? (
            <>
              <ActivityIndicator size="small" color="#ffffff" />
              <ThemedText style={styles.saveButtonText}>
                {photos.length === 1 ? 'Salvando foto...' : `Salvando ${photos.length} fotos...`}
              </ThemedText>
            </>
          ) : (
            <>
              <AppIcon name="checkmark" size={18} color="#ffffff" />
              <ThemedText style={styles.saveButtonText}>
                {!selectedAlbum
                  ? 'Selecione um álbum acima'
                  : photos.length === 1
                    ? `Salvar foto em "${selectedAlbum.name}"`
                    : `Salvar ${photos.length} fotos em "${selectedAlbum.name}"`}
              </ThemedText>
            </>
          )}
        </Pressable>
      </View>

      {/* Modal: Criar um novo álbum */}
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
          <ScrollView
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.background,
                borderColor: `${theme.text}18`,
              },
            ]}
            contentContainerStyle={styles.modalCardContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.modalHeader}>
              <ThemedText type="subtitle" style={styles.modalTitle}>
                Criar um novo álbum
              </ThemedText>
              <ThemedText type="small" style={{ color: theme.textSecondary }}>
                Contato: {displayPatientName}
              </ThemedText>
            </View>

            <View style={styles.fieldGroup}>
              <ThemedText type="smallBold" style={styles.fieldLabel}>
                Nome do Álbum <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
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
                placeholder="Ex: Pé Esquerdo, Úlcera Sacral..."
                placeholderTextColor={theme.textSecondary}
                value={newAlbumName}
                onChangeText={setNewAlbumName}
                editable={!isCreatingAlbum && !isSavingBatch}
                autoFocus
                returnKeyType="next"
              />
            </View>

            <View style={styles.fieldGroup}>
              <ThemedText type="smallBold" style={styles.fieldLabel}>
                Descrição (Opcional)
              </ThemedText>
              <TextInput
                style={[
                  styles.modalInput,
                  styles.modalTextArea,
                  {
                    color: theme.text,
                    backgroundColor: theme.backgroundElement,
                    borderColor: `${theme.text}20`,
                  },
                ]}
                placeholder="Detalhes da lesão, região ou observações clínicas..."
                placeholderTextColor={theme.textSecondary}
                value={newAlbumDescription}
                onChangeText={setNewAlbumDescription}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                editable={!isCreatingAlbum && !isSavingBatch}
              />
            </View>

            <LesionFields
              value={newLesionDetails}
              onChange={setNewLesionDetails}
              disabled={isCreatingAlbum || isSavingBatch}
              surfaceBackgroundColor={theme.background}
            />

            <View style={styles.modalActions}>
              <Pressable
                onPress={handleCloseCreateModal}
                disabled={isCreatingAlbum || isSavingBatch}
                style={({ pressed }) => [
                  styles.modalButton,
                  { backgroundColor: theme.backgroundElement },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText type="smallBold">Cancelar</ThemedText>
              </Pressable>

              <Pressable
                onPress={handleCreateAlbumAndSave}
                disabled={!isNewAlbumValid || isCreatingAlbum || isSavingBatch}
                style={({ pressed }) => [
                  styles.modalButton,
                  styles.modalPrimaryButton,
                  (!isNewAlbumValid || isCreatingAlbum || isSavingBatch) && styles.disabledButton,
                  pressed && isNewAlbumValid && !isCreatingAlbum && !isSavingBatch && styles.pressed,
                ]}
              >
                {isCreatingAlbum || isSavingBatch ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <ThemedText type="smallBold" style={styles.modalPrimaryText}>
                    Criar e salvar
                  </ThemedText>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    gap: Spacing.three,
  },
  contactBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  contactAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactAvatarText: {
    color: '#036259',
    fontSize: 16,
  },
  contactBannerInfo: {
    flex: 1,
  },
  contactBannerLabel: {
    fontSize: 11,
  },
  contactBannerName: {
    fontSize: 16,
  },
  contactBannerMeta: {
    fontSize: 12,
    marginTop: 1,
  },
  changeLink: {
    color: '#036259',
    fontSize: 14,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Platform.OS === 'ios' ? 10 : 6,
    gap: Spacing.two,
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
  albumsSection: {
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: 14,
    opacity: 0.75,
  },
  loader: {
    marginVertical: Spacing.five,
  },
  albumsList: {
    gap: Spacing.two,
  },
  albumCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  albumIconFallback: {
    fontSize: 22,
  },
  albumInfo: {
    flex: 1,
    gap: 2,
  },
  albumName: {
    fontSize: 15,
  },
  albumDescription: {
    fontSize: 12,
  },
  albumCount: {
    fontSize: 12,
  },
  radioOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkFallback: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    padding: Spacing.four,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: Spacing.two,
  },
  emptyIconFallback: {
    fontSize: 32,
  },
  emptyTitle: {
    textAlign: 'center',
    fontSize: 15,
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
  emptyCreateButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  buttonIconFallback: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  createNewAlbumCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    marginTop: Spacing.one,
  },
  createNewAlbumIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#0362591c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  createAlbumIconFallback: {
    color: '#036259',
    fontSize: 22,
    fontWeight: '700',
  },
  createNewAlbumTextGroup: {
    flex: 1,
    gap: 2,
  },
  createNewAlbumTitle: {
    color: '#036259',
    fontSize: 15,
  },
  createNewAlbumSubtitle: {
    fontSize: 12,
    lineHeight: 16,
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
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    paddingHorizontal: Spacing.three,
    borderRadius: 14,
    backgroundColor: '#036259',
  },
  saveButtonDisabled: {
    opacity: 0.45,
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  modalCard: {
    maxHeight: '90%',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  modalCardContent: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  modalHeader: {
    gap: 4,
  },
  modalTitle: {
    fontSize: 20,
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
    minHeight: 84,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: 4,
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
