import { useCallback, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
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
import { useTheme } from '@/hooks/use-theme';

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

  const patientId = Number(id);

  const [patient, setPatient] = useState<Patient | null>(null);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [isCreatingAlbum, setIsCreatingAlbum] = useState(false);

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
    setIsModalVisible(true);
  };

  const handleCloseCreateModal = () => {
    if (isCreatingAlbum) return;
    setIsModalVisible(false);
    setNewAlbumName('');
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
      await albumRepository.create(patientId, trimmedName);
      const updatedAlbums = await albumRepository.listByPatient(patientId);
      setAlbums(updatedAlbums);
      setIsModalVisible(false);
      setNewAlbumName('');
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

  return (
    <ThemedView style={styles.screenWrapper}>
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
            <ThemedText style={styles.avatarInitials} type="title">
              {displayName ? displayName.charAt(0).toUpperCase() : '?'}
            </ThemedText>
          </ThemedView>
          <ThemedText type="subtitle" style={styles.patientName}>
            {displayName}
          </ThemedText>
          <ThemedText type="default" style={styles.patientId}>
            Prontuário: #{displayMedicalRecord}
          </ThemedText>
          {(patient?.sector || patient?.diagnosis) && (
            <ThemedText type="small" style={styles.patientMeta}>
              {[patient.sector, patient.diagnosis].filter(Boolean).join(' • ')}
            </ThemedText>
          )}
        </ThemedView>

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
              returnKeyType="done"
              editable={!isCreatingAlbum}
              onSubmitEditing={handleCreateAlbum}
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

  screenHeader: { alignItems: 'center', marginBottom: Spacing.six },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.three,
  },
  avatarInitials: { fontSize: 32, opacity: 0.8 },
  patientName: { textAlign: 'center', marginBottom: Spacing.one },
  patientId: { opacity: 0.6 },
  patientMeta: { opacity: 0.65, marginTop: Spacing.one, textAlign: 'center' },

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
});
