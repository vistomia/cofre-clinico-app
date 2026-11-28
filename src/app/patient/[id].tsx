import { useCallback, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet } from 'react-native';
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
  index: number;
  theme: ReturnType<typeof useTheme>;
  onPress: () => void;
}

function AlbumItem({ album, index, theme, onPress }: AlbumItemProps) {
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
        <SymbolView name="photo.stack" size={24} tintColor={theme.text} />
        <ThemedView style={styles.albumInfo}>
          <ThemedText type="smallBold" style={styles.albumTitle}>
            Álbum {index + 1}
          </ThemedText>
          <ThemedText type="default" style={styles.albumData}>
            {album.photoCount} {album.photoCount === 1 ? 'foto' : 'fotos'}
          </ThemedText>
        </ThemedView>
        <SymbolView
          name="chevron.right"
          size={20}
          tintColor={theme.text ? `${theme.text}40` : '#c7c7cc'}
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

  const handleCreateAlbum = async () => {
    if (!Number.isFinite(patientId) || isCreatingAlbum) return;

    try {
      setIsCreatingAlbum(true);
      await albumRepository.create(patientId);
      const updatedAlbums = await albumRepository.listByPatient(patientId);
      setAlbums(updatedAlbums);
    } catch (error) {
      console.error('Erro ao criar álbum:', error);
      Alert.alert('Erro', 'Não foi possível criar um novo álbum.');
    } finally {
      setIsCreatingAlbum(false);
    }
  };

  const displayName = patient?.name ?? name ?? '';
  const displayMedicalRecord = patient?.medicalRecord ?? id ?? '';

  return (
    <ThemedView style={styles.screenWrapper}>
      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingTop: safeAreaInsets.top + Spacing.four,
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
            albums.map((album, index) => (
              <AlbumItem
                key={album.id}
                album={album}
                index={index}
                theme={theme}
                onPress={() => {
                  router.push({
                    pathname: '/album/[id]',
                    params: {
                      id: String(album.id),
                      albumNumber: String(index + 1),
                      patientName: displayName,
                    },
                  });
                }}
              />
            ))
          )}
        </ThemedView>
      </ScrollView>

      <Fab onPress={handleCreateAlbum} accessibilityLabel="Novo álbum" />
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
    borderRadius: 0,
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
  albumData: { opacity: 0.7, fontSize: 16, marginTop: 2 },
});
