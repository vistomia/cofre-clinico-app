import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ShareExportModal, type ShareExportInitialStep } from '@/components/share-export-modal';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { Fab } from '@/components/ui/fab';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import { Spacing } from '@/constants/theme';
import type { Album, Photo } from '@/database';
import { useAlbumRepository } from '@/hooks/use-albums';
import { usePhotoAnnotationRepository } from '@/hooks/use-photo-annotations';
import { usePhotoRepository } from '@/hooks/use-photos';
import { useTheme } from '@/hooks/use-theme';
import {
  shareClinicalPhotos,
  shareClinicalPhotosAsProtectedPdf,
} from '@/services/share-photo';

const INITIAL_VISIBLE_COUNT = 12;

function parseSqliteDate(value: string): Date {
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatClinicalDateLabel(createdAt: string): string {
  const photoDate = parseSqliteDate(createdAt);
  const now = new Date();

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfPhotoDay = new Date(
    photoDate.getFullYear(),
    photoDate.getMonth(),
    photoDate.getDate()
  );

  const diffDays = Math.round(
    (startOfToday.getTime() - startOfPhotoDay.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(photoDate);
}

export default function AlbumDetailScreen() {
  const { id, name, patientName } = useLocalSearchParams<{
    id?: string;
    name?: string;
    patientName?: string;
  }>();
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const albumRepository = useAlbumRepository();
  const photoRepository = usePhotoRepository();
  const annotationRepository = usePhotoAnnotationRepository();

  const albumId = Number(id);

  const [album, setAlbum] = useState<Album | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);

  // Seleção múltipla para compartilhar, comparar ou excluir fotos
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<number>>(new Set());
  const [isDeletingPhotos, setIsDeletingPhotos] = useState(false);
  const [isSharingPhotos, setIsSharingPhotos] = useState(false);

  // Modal de compartilhamento (JPG ou PDF protegido por senha)
  const [isShareModalVisible, setIsShareModalVisible] = useState(false);
  const [shareModalInitialStep, setShareModalInitialStep] =
    useState<ShareExportInitialStep>('choose');
  const [shareTargetPhotos, setShareTargetPhotos] = useState<Photo[]>([]);

  // Menu de opções (3 pontinhos)
  const [isOptionsVisible, setIsOptionsVisible] = useState(false);
  const [isDeletingAlbum, setIsDeletingAlbum] = useState(false);

  // Modal de edição do álbum
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [editFocusField, setEditFocusField] = useState<'name' | 'description'>('name');
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const loadAlbumData = useCallback(async () => {
    if (!Number.isFinite(albumId)) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const [foundAlbum, albumPhotos] = await Promise.all([
        albumRepository.findById(albumId),
        photoRepository.listByAlbum(albumId),
      ]);
      setAlbum(foundAlbum);
      setPhotos(albumPhotos);
    } catch (error) {
      console.error('Erro ao carregar fotos do álbum:', error);
      Alert.alert('Erro', 'Não foi possível carregar as fotos deste álbum.');
    } finally {
      setLoading(false);
    }
  }, [albumId, albumRepository, photoRepository]);

  useFocusEffect(
    useCallback(() => {
      loadAlbumData();
    }, [loadAlbumData])
  );

  const displayAlbumName = album?.name ?? name ?? `Álbum #${id ?? ''}`;
  const trimmedDescription = album?.description?.trim() ?? '';
  const isEditValid = editName.trim().length > 0;

  const handleOpenPhoto = useCallback(
    (photo: Photo) => {
      router.push({
        pathname: '/photo/[id]',
        params: {
          id: String(photo.id),
          albumId: String(albumId),
          albumName: displayAlbumName,
          ...(patientName ? { patientName } : {}),
        },
      });
    },
    [albumId, displayAlbumName, patientName, router]
  );

  const handleEnterSelectionMode = useCallback((initialPhotoId?: number) => {
    setIsOptionsVisible(false);
    setIsSelectionMode(true);
    setSelectedPhotoIds(initialPhotoId !== undefined ? new Set([initialPhotoId]) : new Set());
  }, []);

  const handleExitSelectionMode = useCallback(() => {
    if (isDeletingPhotos || isSharingPhotos) return;
    setIsSelectionMode(false);
    setSelectedPhotoIds(new Set());
  }, [isDeletingPhotos, isSharingPhotos]);

  const handleTogglePhotoSelection = useCallback((photoId: number) => {
    setSelectedPhotoIds((current) => {
      const next = new Set(current);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  }, []);

  const handlePhotoPress = useCallback(
    (photo: Photo) => {
      if (isSelectionMode) {
        handleTogglePhotoSelection(photo.id);
        return;
      }
      handleOpenPhoto(photo);
    },
    [handleOpenPhoto, handleTogglePhotoSelection, isSelectionMode]
  );

  const handlePhotoLongPress = useCallback(
    (photo: Photo) => {
      if (!isSelectionMode) {
        handleEnterSelectionMode(photo.id);
      } else {
        handleTogglePhotoSelection(photo.id);
      }
    },
    [handleEnterSelectionMode, handleTogglePhotoSelection, isSelectionMode]
  );

  const handleConfirmDeleteSelectedPhotos = useCallback(async () => {
    if (selectedPhotoIds.size === 0 || isDeletingPhotos) return;

    const selectedPhotos = photos.filter((photo) => selectedPhotoIds.has(photo.id));
    if (selectedPhotos.length === 0) return;

    try {
      setIsDeletingPhotos(true);
      await photoRepository.deleteMany(selectedPhotos.map((photo) => photo.id));

      const deletedIds = new Set(selectedPhotos.map((photo) => photo.id));
      setPhotos((current) => current.filter((photo) => !deletedIds.has(photo.id)));
      setSelectedPhotoIds(new Set());
      setIsSelectionMode(false);
    } catch (error) {
      console.error('Erro ao excluir fotos selecionadas:', error);
      Alert.alert('Erro', 'Não foi possível excluir as fotos selecionadas. Tente novamente.');
    } finally {
      setIsDeletingPhotos(false);
    }
  }, [isDeletingPhotos, photoRepository, photos, selectedPhotoIds]);

  const handleRequestDeleteSelectedPhotos = useCallback(() => {
    const count = selectedPhotoIds.size;
    if (count === 0 || isDeletingPhotos) return;

    const isSingular = count === 1;
    Alert.alert(
      isSingular ? 'Excluir Foto' : 'Excluir Fotos',
      isSingular
        ? 'Mover esta foto para a lixeira? Você poderá restaurá-la durante o prazo de retenção.'
        : `Mover as ${count} fotos selecionadas para a lixeira? Você poderá restaurá-las durante o prazo de retenção.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: handleConfirmDeleteSelectedPhotos,
        },
      ]
    );
  }, [handleConfirmDeleteSelectedPhotos, isDeletingPhotos, selectedPhotoIds.size]);

  const handleExecuteShareSelectedPhotos = useCallback(
    async (selectedPhotos: Photo[]) => {
      if (selectedPhotos.length === 0 || isSharingPhotos || isDeletingPhotos) return;

      try {
        setIsSharingPhotos(true);
        await shareClinicalPhotos(selectedPhotos, {
          albumName: displayAlbumName,
          patientName,
        });
        setIsShareModalVisible(false);
        setIsSelectionMode(false);
        setSelectedPhotoIds(new Set());
      } catch (error) {
        console.error('Erro ao compartilhar fotos selecionadas:', error);
        const message =
          error instanceof Error
            ? error.message
            : 'Não foi possível compartilhar as fotos selecionadas.';
        Alert.alert('Compartilhamento', message);
      } finally {
        setIsSharingPhotos(false);
      }
    },
    [displayAlbumName, isDeletingPhotos, isSharingPhotos, patientName]
  );

  const handleShareTargetPhotosAsImages = useCallback(() => {
    if (shareTargetPhotos.length === 0 || isSharingPhotos || isDeletingPhotos) return;

    if (shareTargetPhotos.length === 1) {
      void handleExecuteShareSelectedPhotos(shareTargetPhotos);
      return;
    }

    Alert.alert(
      `Compartilhar ${shareTargetPhotos.length} fotos`,
      `As ${shareTargetPhotos.length} imagens selecionadas serão compartilhadas uma a uma com o aplicativo escolhido.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Compartilhar',
          onPress: () => void handleExecuteShareSelectedPhotos(shareTargetPhotos),
        },
      ]
    );
  }, [
    handleExecuteShareSelectedPhotos,
    isDeletingPhotos,
    isSharingPhotos,
    shareTargetPhotos,
  ]);

  const handleShareTargetPhotosAsPdf = useCallback(
    async (password: string) => {
      if (shareTargetPhotos.length === 0 || isSharingPhotos || isDeletingPhotos) return;

      try {
        setIsSharingPhotos(true);
        const annotationsByPhoto = await annotationRepository.listByPhotoIds(
          shareTargetPhotos.map((photo) => photo.id)
        );
        await shareClinicalPhotosAsProtectedPdf(shareTargetPhotos, password, {
          albumName: displayAlbumName,
          patientName,
          annotationsByPhoto,
        });
        setIsShareModalVisible(false);
        setIsSelectionMode(false);
        setSelectedPhotoIds(new Set());
      } catch (error) {
        console.error('Erro ao gerar PDF protegido do álbum:', error);
        const message =
          error instanceof Error
            ? error.message
            : 'Não foi possível gerar o PDF protegido no momento.';
        Alert.alert('Exportar PDF', message);
      } finally {
        setIsSharingPhotos(false);
      }
    },
    [
      annotationRepository,
      displayAlbumName,
      isDeletingPhotos,
      isSharingPhotos,
      patientName,
      shareTargetPhotos,
    ]
  );

  const handleRequestShareSelectedPhotos = useCallback(() => {
    if (selectedPhotoIds.size === 0 || isSharingPhotos || isDeletingPhotos) return;

    const selectedPhotos = photos
      .filter((photo) => selectedPhotoIds.has(photo.id))
      .sort((a, b) => {
        const diff = parseSqliteDate(a.createdAt).getTime() - parseSqliteDate(b.createdAt).getTime();
        return diff !== 0 ? diff : a.id - b.id;
      });
    if (selectedPhotos.length === 0) return;

    setShareTargetPhotos(selectedPhotos);
    setShareModalInitialStep('choose');
    setIsShareModalVisible(true);
  }, [isDeletingPhotos, isSharingPhotos, photos, selectedPhotoIds]);

  const handleRequestExportAlbumPdf = useCallback(() => {
    setIsOptionsVisible(false);
    if (photos.length === 0 || isSharingPhotos || isDeletingPhotos) return;

    const orderedPhotos = [...photos].sort((a, b) => {
      const diff = parseSqliteDate(a.createdAt).getTime() - parseSqliteDate(b.createdAt).getTime();
      return diff !== 0 ? diff : a.id - b.id;
    });

    setShareTargetPhotos(orderedPhotos);
    setShareModalInitialStep('pdf');
    setIsShareModalVisible(true);
  }, [isDeletingPhotos, isSharingPhotos, photos]);

  const handleCompareSelectedPhotos = useCallback(() => {
    if (selectedPhotoIds.size !== 2) return;

    const selected = photos
      .filter((photo) => selectedPhotoIds.has(photo.id))
      .sort((a, b) => {
        const diff = parseSqliteDate(a.createdAt).getTime() - parseSqliteDate(b.createdAt).getTime();
        return diff !== 0 ? diff : a.id - b.id;
      });

    if (selected.length !== 2) return;

    setIsSelectionMode(false);
    setSelectedPhotoIds(new Set());

    router.push({
      pathname: '/photo/compare',
      params: {
        leftId: String(selected[0].id),
        rightId: String(selected[1].id),
        albumName: displayAlbumName,
      },
    });
  }, [displayAlbumName, photos, router, selectedPhotoIds]);

  const handleOpenCamera = () => {
    if (!Number.isFinite(albumId)) {
      Alert.alert('Erro', 'Álbum inválido para captura de foto.');
      return;
    }

    router.push({
      pathname: '/album/camera',
      params: {
        album_id: String(albumId),
        albumName: displayAlbumName,
      },
    });
  };

  const handleOpenEditModal = useCallback(
    (focusField: 'name' | 'description' = 'name') => {
      setIsOptionsVisible(false);
      setEditFocusField(focusField);
      setEditName(album?.name ?? name ?? '');
      setEditDescription(album?.description ?? '');
      setIsEditModalVisible(true);
    },
    [album?.description, album?.name, name]
  );

  const handleCloseEditModal = useCallback(() => {
    if (isSavingEdit) return;
    setIsEditModalVisible(false);
  }, [isSavingEdit]);

  const handleSaveEdit = useCallback(async () => {
    if (!Number.isFinite(albumId) || isSavingEdit) return;

    if (!isEditValid) {
      Alert.alert('Nome obrigatório', 'Informe um nome para identificar o álbum.');
      return;
    }

    try {
      setIsSavingEdit(true);
      const updated = await albumRepository.update(albumId, {
        name: editName,
        description: editDescription,
      });
      if (updated) {
        setAlbum(updated);
      }
      setIsEditModalVisible(false);
    } catch (error) {
      console.error('Erro ao atualizar álbum:', error);
      Alert.alert('Erro', 'Não foi possível salvar as alterações do álbum.');
    } finally {
      setIsSavingEdit(false);
    }
  }, [albumId, albumRepository, editDescription, editName, isEditValid, isSavingEdit]);

  const handleConfirmDeleteAlbum = useCallback(async () => {
    if (!Number.isFinite(albumId) || isDeletingAlbum) return;

    try {
      setIsDeletingAlbum(true);
      await albumRepository.delete(albumId);

      router.back();
    } catch (error) {
      console.error('Erro ao excluir álbum:', error);
      Alert.alert('Erro', 'Não foi possível excluir o álbum. Tente novamente.');
    } finally {
      setIsDeletingAlbum(false);
    }
  }, [albumId, albumRepository, isDeletingAlbum, router]);

  const handleRequestDeleteAlbum = useCallback(() => {
    setIsOptionsVisible(false);

    Alert.alert(
      'Excluir Álbum',
      `Mover o álbum "${displayAlbumName}" e suas fotos para a lixeira? Você poderá restaurá-los durante o prazo de retenção.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: handleConfirmDeleteAlbum,
        },
      ]
    );
  }, [displayAlbumName, handleConfirmDeleteAlbum]);

  const visiblePhotos = showAll ? photos : photos.slice(0, INITIAL_VISIBLE_COUNT);
  const hasMorePhotos = photos.length > INITIAL_VISIBLE_COUNT;

  const selectedCount = selectedPhotoIds.size;
  const allVisibleSelected =
    visiblePhotos.length > 0 && visiblePhotos.every((photo) => selectedPhotoIds.has(photo.id));

  const handleToggleSelectAll = useCallback(() => {
    if (allVisibleSelected) {
      setSelectedPhotoIds(new Set());
    } else {
      setSelectedPhotoIds(new Set(visiblePhotos.map((photo) => photo.id)));
    }
  }, [allVisibleSelected, visiblePhotos]);

  const selectionHeaderTitle =
    selectedCount === 0
      ? 'Selecionar fotos'
      : selectedCount === 1
        ? '1 selecionada'
        : `${selectedCount} selecionadas`;

  const groupedPhotos = useMemo(() => {
    const groups = new Map<string, Photo[]>();
    for (const photo of visiblePhotos) {
      const label = formatClinicalDateLabel(photo.createdAt);
      const list = groups.get(label) ?? [];
      list.push(photo);
      groups.set(label, list);
    }

    return Array.from(groups.entries()).map(([date, items]) => ({
      date,
      items,
    }));
  }, [visiblePhotos]);

  return (
    <ThemedView style={styles.screenWrapper}>
      <Stack.Screen
        options={{
          title: isSelectionMode ? selectionHeaderTitle : displayAlbumName,
          headerBackVisible: false,
          headerLeft: () =>
            isSelectionMode ? (
              <Pressable
                onPress={handleExitSelectionMode}
                disabled={isDeletingPhotos || isSharingPhotos}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Cancelar seleção"
                style={({ pressed }) => [
                  styles.headerTextButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <ThemedText type="smallBold" style={{ color: '#036259' }}>
                  Cancelar
                </ThemedText>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => router.back()}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Voltar"
                style={({ pressed }) => [
                  styles.headerBackButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <AppIcon name="chevron.left" size={24} color={theme.text} />
              </Pressable>
            ),
          headerRight: () =>
            isSelectionMode ? (
              <Pressable
                onPress={handleToggleSelectAll}
                disabled={isDeletingPhotos || isSharingPhotos || visiblePhotos.length === 0}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={
                  allVisibleSelected ? 'Desmarcar todas as fotos' : 'Selecionar todas as fotos'
                }
                style={({ pressed }) => [
                  styles.headerTextButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <ThemedText type="smallBold" style={{ color: '#036259' }}>
                  {allVisibleSelected ? 'Desmarcar' : 'Todas'}
                </ThemedText>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => setIsOptionsVisible(true)}
                disabled={isDeletingAlbum}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Opções do álbum"
                style={({ pressed }) => [
                  styles.headerMenuButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <AppIcon name="ellipsis" size={22} color={theme.text} />
              </Pressable>
            ),
        }}
      />

      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingTop: Spacing.three,
            paddingBottom: safeAreaInsets.bottom + 100,
          },
        ]}
      >
        <ThemedView style={styles.header}>
          <ThemedText type="subtitle" style={styles.albumTitle}>
            {displayAlbumName}
          </ThemedText>
          <ThemedText type="small" style={[styles.subtitle, { color: theme.personName }]}>
            {patientName ? `${patientName} • ` : ''}
            {photos.length} {photos.length === 1 ? 'foto' : 'fotos'}
          </ThemedText>

          <Pressable
            onPress={() => handleOpenEditModal('description')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={
              trimmedDescription ? 'Editar descrição do álbum' : 'Adicionar descrição ao álbum'
            }
            style={({ pressed }) => [
              styles.descriptionPressable,
              { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
            ]}
          >
            <ThemedText
              type="small"
              style={[
                styles.descriptionText,
                !trimmedDescription && [styles.descriptionPlaceholder, { color: theme.personName }],
              ]}
            >
              {trimmedDescription || 'Adicionar descrição...'}
            </ThemedText>
          </Pressable>
        </ThemedView>

        {loading ? (
          <ActivityIndicator style={styles.loader} color="#036259" />
        ) : groupedPhotos.length === 0 ? (
          <ThemedView style={styles.emptyState}>
            <ThemedText style={styles.emptyText}>
              Nenhuma foto registrada neste álbum. Toque no botão + para fotografar com a câmera
              segura.
            </ThemedText>
          </ThemedView>
        ) : (
          <ThemedView style={styles.timelineContainer}>
            {groupedPhotos.map((group) => (
              <View key={group.date} style={styles.dateGroup}>
                <View
                  style={[
                    styles.datePill,
                    { backgroundColor: theme.secondary },
                  ]}
                >
                  <ThemedText style={styles.datePillText}>{group.date}</ThemedText>
                </View>

                <View style={styles.photoGrid}>
                  {group.items.map((photo) => {
                    const isSelected = selectedPhotoIds.has(photo.id);
                    return (
                      <Pressable
                        key={photo.id}
                        onPress={() => handlePhotoPress(photo)}
                        onLongPress={() => handlePhotoLongPress(photo)}
                        delayLongPress={250}
                        accessibilityRole="button"
                        accessibilityLabel={
                          isSelectionMode
                            ? isSelected
                              ? 'Desmarcar foto'
                              : 'Selecionar foto'
                            : 'Abrir foto'
                        }
                        style={({ pressed }) => [
                          styles.photoGridItem,
                          { backgroundColor: theme.text ? `${theme.text}15` : '#f2f2f7' },
                          isSelected && styles.photoGridItemSelected,
                          pressed && { opacity: 0.7 },
                        ]}
                      >
                        <Image
                          source={{ uri: photo.uri }}
                          style={styles.photoImage}
                          contentFit="cover"
                          transition={150}
                        />
                        {isSelectionMode && (
                          <View
                            style={[
                              styles.selectionOverlay,
                              isSelected && styles.selectionOverlaySelected,
                            ]}
                          >
                            <View
                              style={[
                                styles.selectionBadge,
                                isSelected
                                  ? styles.selectionBadgeSelected
                                  : styles.selectionBadgeUnselected,
                              ]}
                            >
                              {isSelected && (
                                <AppIcon name="checkmark" size={12} color="#ffffff" />
                              )}
                            </View>
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ThemedView>
        )}

        {hasMorePhotos && !showAll && (
          <Pressable
            style={({ pressed }) => [
              styles.seeMoreButton,
              pressed && { opacity: 0.6 },
              {
                backgroundColor: theme.text ? `${theme.text}05` : '#f9f9f9',
                borderColor: theme.text ? `${theme.text}20` : '#ccc',
              },
            ]}
            onPress={() => setShowAll(true)}
          >
            <ThemedText type="smallBold" style={{ color: '#036259' }}>
              Carregar histórico completo ({photos.length - INITIAL_VISIBLE_COUNT} fotos anteriores)
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>

      {isSelectionMode ? (
        <View
          style={[
            styles.selectionBar,
            {
              paddingBottom: Math.max(safeAreaInsets.bottom, Spacing.three),
              backgroundColor: theme.background,
              borderTopColor: `${theme.text}18`,
            },
          ]}
        >
          <View style={styles.selectionBarActions}>
            <Pressable
              onPress={handleRequestShareSelectedPhotos}
              disabled={selectedCount === 0 || isDeletingPhotos || isSharingPhotos}
              accessibilityRole="button"
              accessibilityLabel="Compartilhar fotos selecionadas"
              style={({ pressed }) => [
                styles.selectionShareButton,
                { backgroundColor: theme.secondary },
                (selectedCount === 0 || isDeletingPhotos || isSharingPhotos) &&
                  styles.selectionDeleteButtonDisabled,
                pressed &&
                  selectedCount > 0 &&
                  !isDeletingPhotos &&
                  !isSharingPhotos &&
                  styles.buttonPressed,
              ]}
            >
              {isSharingPhotos ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <>
                  <AppIcon name="square.and.arrow.up" size={16} color={theme.primary} />
                  <ThemedText
                    type="smallBold"
                    style={[styles.selectionShareText, { color: theme.primary }]}
                  >
                    Compartilhar
                  </ThemedText>
                </>
              )}
            </Pressable>

            {selectedCount === 2 && (
              <Pressable
                onPress={handleCompareSelectedPhotos}
                disabled={isDeletingPhotos || isSharingPhotos}
                accessibilityRole="button"
                accessibilityLabel="Comparar as 2 fotos selecionadas"
                style={({ pressed }) => [
                  styles.selectionCompareButton,
                  (isDeletingPhotos || isSharingPhotos) && styles.selectionDeleteButtonDisabled,
                  pressed && !isDeletingPhotos && !isSharingPhotos && styles.buttonPressed,
                ]}
              >
                <AppIcon name="rectangle.split.2x1" size={16} color="#ffffff" />
                <ThemedText type="smallBold" style={styles.selectionDeleteText}>
                  Comparar
                </ThemedText>
              </Pressable>
            )}

            <Pressable
              onPress={handleRequestDeleteSelectedPhotos}
              disabled={selectedCount === 0 || isDeletingPhotos || isSharingPhotos}
              accessibilityRole="button"
              accessibilityLabel="Excluir fotos selecionadas"
              style={({ pressed }) => [
                styles.selectionDeleteButton,
                (selectedCount === 0 || isDeletingPhotos || isSharingPhotos) &&
                  styles.selectionDeleteButtonDisabled,
                pressed &&
                  selectedCount > 0 &&
                  !isDeletingPhotos &&
                  !isSharingPhotos &&
                  styles.buttonPressed,
              ]}
            >
              {isDeletingPhotos ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <AppIcon name="trash" size={16} color="#ffffff" />
                  <ThemedText type="smallBold" style={styles.selectionDeleteText}>
                    {selectedCount > 0 ? `Excluir (${selectedCount})` : 'Excluir'}
                  </ThemedText>
                </>
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        <Fab onPress={handleOpenCamera} accessibilityLabel="Abrir câmera clínica" />
      )}

      {/* Menu de Opções do Álbum (3 pontinhos) */}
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
            {photos.length >= 2 && (
              <>
                <Pressable
                  onPress={() => handleEnterSelectionMode()}
                  disabled={isDeletingAlbum}
                  style={({ pressed }) => [
                    styles.optionsMenuItem,
                    pressed && { backgroundColor: `${theme.text}10` },
                  ]}
                >
                  <AppIcon name="rectangle.split.2x1" size={18} color={theme.text} />
                  <ThemedText type="smallBold" style={styles.editOptionText}>
                    Comparar Fotos
                  </ThemedText>
                </Pressable>

                <View style={[styles.optionsDivider, { backgroundColor: `${theme.text}15` }]} />
              </>
            )}

            {photos.length > 0 && (
              <>
                <Pressable
                  onPress={handleRequestExportAlbumPdf}
                  disabled={isDeletingAlbum || isSharingPhotos}
                  style={({ pressed }) => [
                    styles.optionsMenuItem,
                    pressed && { backgroundColor: `${theme.text}10` },
                  ]}
                >
                  <AppIcon name="lock.fill" size={18} color={theme.text} />
                  <ThemedText type="smallBold" style={styles.editOptionText}>
                    Exportar PDF com senha
                  </ThemedText>
                </Pressable>

                <View style={[styles.optionsDivider, { backgroundColor: `${theme.text}15` }]} />

                <Pressable
                  onPress={() => handleEnterSelectionMode()}
                  disabled={isDeletingAlbum}
                  style={({ pressed }) => [
                    styles.optionsMenuItem,
                    pressed && { backgroundColor: `${theme.text}10` },
                  ]}
                >
                  <AppIcon name="checkmark.circle" size={18} color={theme.text} />
                  <ThemedText type="smallBold" style={styles.editOptionText}>
                    Selecionar Fotos
                  </ThemedText>
                </Pressable>

                <View style={[styles.optionsDivider, { backgroundColor: `${theme.text}15` }]} />
              </>
            )}

            <Pressable
              onPress={() => handleOpenEditModal('name')}
              disabled={isDeletingAlbum}
              style={({ pressed }) => [
                styles.optionsMenuItem,
                pressed && { backgroundColor: `${theme.text}10` },
              ]}
            >
              <AppIcon name="pencil" size={18} color={theme.text} />
              <ThemedText type="smallBold" style={styles.editOptionText}>
                Editar Álbum
              </ThemedText>
            </Pressable>

            <View style={[styles.optionsDivider, { backgroundColor: `${theme.text}15` }]} />

            <Pressable
              onPress={handleRequestDeleteAlbum}
              disabled={isDeletingAlbum}
              style={({ pressed }) => [
                styles.optionsMenuItem,
                pressed && { backgroundColor: `${theme.text}10` },
              ]}
            >
              <AppIcon name="trash" size={18} color="#ef4444" />
              <ThemedText type="smallBold" style={styles.deleteOptionText}>
                Excluir Álbum
              </ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* Modal de Edição do Álbum */}
      <Modal
        visible={isEditModalVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseEditModal}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseEditModal} />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.background,
                borderColor: `${theme.text}18`,
              },
            ]}
          >
            <ThemedText style={styles.modalTitle}>
              {editFocusField === 'description' ? 'Descrição do álbum' : 'Editar álbum'}
            </ThemedText>

            <OutlinedTextField
              label="Nome do álbum"
              required
              value={editName}
              onChangeText={setEditName}
              maxLength={80}
              autoFocus={editFocusField === 'name'}
              editable={!isSavingEdit}
              surfaceBackgroundColor={theme.background}
            />

            <OutlinedTextField
              label="Descrição"
              value={editDescription}
              onChangeText={setEditDescription}
              multiline
              numberOfLines={4}
              maxLength={300}
              autoFocus={editFocusField === 'description'}
              editable={!isSavingEdit}
              surfaceBackgroundColor={theme.background}
            />

            <View style={styles.modalActions}>
              <Pressable
                onPress={handleCloseEditModal}
                disabled={isSavingEdit}
                style={({ pressed }) => [
                  styles.modalButton,
                  { backgroundColor: theme.backgroundElement },
                  pressed && styles.buttonPressed,
                ]}
              >
                <ThemedText type="smallBold">Cancelar</ThemedText>
              </Pressable>

              <Pressable
                onPress={handleSaveEdit}
                disabled={!isEditValid || isSavingEdit}
                style={({ pressed }) => [
                  styles.modalButton,
                  { backgroundColor: isEditValid ? '#036259' : `${theme.text}25` },
                  pressed && isEditValid && styles.buttonPressed,
                ]}
              >
                {isSavingEdit ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <ThemedText type="smallBold" style={styles.saveButtonText}>
                    Salvar
                  </ThemedText>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ShareExportModal
        visible={isShareModalVisible}
        photoCount={shareTargetPhotos.length}
        initialStep={shareModalInitialStep}
        isWorking={isSharingPhotos}
        onClose={() => setIsShareModalVisible(false)}
        onShareImages={handleShareTargetPhotosAsImages}
        onShareProtectedPdf={(password) => void handleShareTargetPhotosAsPdf(password)}
      />
    </ThemedView>
  );
}

const { width } = Dimensions.get('window');
const gridSpacing = 2;
const screenPadding = Spacing.four * 2;
const photoSize = (width - screenPadding - gridSpacing * 2) / 3;

const styles = StyleSheet.create({
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  contentContainer: { paddingHorizontal: Spacing.four },

  header: { marginBottom: Spacing.four },
  albumTitle: { marginBottom: Spacing.half },
  subtitle: { opacity: 0.8 },

  descriptionPressable: {
    marginTop: Spacing.two,
    width: '100%',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    justifyContent: 'center',
  },
  descriptionText: {
    fontSize: 14,
    lineHeight: 20,
    opacity: 0.9,
  },
  descriptionPlaceholder: {
    opacity: 0.7,
  },

  loader: { marginTop: Spacing.six },
  emptyState: { marginTop: Spacing.six, alignItems: 'center', paddingHorizontal: Spacing.three },
  emptyText: { opacity: 0.6, textAlign: 'center', fontStyle: 'italic' },

  timelineContainer: { gap: Spacing.five },
  dateGroup: { gap: Spacing.three },

  datePill: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  datePillText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    opacity: 0.7,
  },

  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gridSpacing,
  },
  photoGridItem: {
    width: photoSize,
    height: photoSize,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoGridItemSelected: {
    borderWidth: 2.5,
    borderColor: '#036259',
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  selectionOverlay: {
    ...StyleSheet.absoluteFill,
    padding: 6,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
  },
  selectionOverlaySelected: {
    backgroundColor: 'rgba(3, 98, 89, 0.22)',
  },
  selectionBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionBadgeUnselected: {
    borderWidth: 1.5,
    borderColor: '#ffffff',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  selectionBadgeSelected: {
    backgroundColor: '#036259',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  selectionCheckFallback: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 14,
  },
  headerTextButton: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderTopWidth: StyleSheet.hairlineWidth,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
      },
      android: { elevation: 12 },
    }),
  },
  selectionBarCount: {
    flex: 1,
    fontSize: 13,
  },
  selectionBarActions: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.two,
  },
  selectionShareButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: 11,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
  },
  selectionShareText: {
    fontSize: 14,
  },
  selectionCompareButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: 11,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
    backgroundColor: '#036259',
  },
  selectionDeleteButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: 11,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
    backgroundColor: '#ef4444',
  },
  selectionDeleteButtonDisabled: {
    opacity: 0.4,
  },
  selectionDeleteIconFallback: {
    color: '#ffffff',
    fontSize: 14,
  },
  selectionDeleteText: {
    color: '#ffffff',
    fontSize: 14,
  },

  seeMoreButton: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
    marginTop: Spacing.six,
    borderWidth: 1,
    borderRadius: Spacing.three,
  },

  headerBackButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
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
  optionIconFallback: {
    fontSize: 16,
  },
  editOptionText: {
    fontSize: 15,
  },
  deleteOptionText: {
    color: '#ef4444',
    fontSize: 15,
  },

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
    fontWeight: '600',
  },
  fieldGroup: {
    gap: Spacing.one,
  },
  fieldLabel: {
    fontSize: 13,
    opacity: 0.85,
  },
  requiredAsterisk: {
    color: '#ef4444',
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 16,
  },
  modalTextArea: {
    minHeight: 88,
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
  saveButtonText: {
    color: '#ffffff',
  },
  buttonPressed: {
    opacity: 0.8,
  },
});
