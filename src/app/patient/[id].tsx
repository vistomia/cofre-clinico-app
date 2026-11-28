import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Platform, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// --- COMPONENTE DO ÁLBUM ---
interface AlbumItemProps {
  album: number[];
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
          pressed && { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }
        ]}
        onPress={onPress}
      >
        <SymbolView name="photo.stack" size={24} tintColor={theme.text} />
        <ThemedView style={styles.albumInfo}>
          <ThemedText type="defaultSemiBold">Álbum {index + 1}</ThemedText>
          <ThemedText type="default" style={styles.albumData}>
            {album.length} {album.length === 1 ? 'foto' : 'fotos'}
          </ThemedText>
        </ThemedView>
        <SymbolView name="chevron.right" size={20} tintColor={theme.text ? `${theme.text}40` : '#c7c7cc'} />
      </Pressable>
    </ThemedView>
  );
}
// -----------------------------------------------------------

export default function PatientDetailScreen() {
  const { id, name } = useLocalSearchParams();
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();

  const [albums, setAlbums] = useState<number[][]>([[101, 102, 103, 104, 105, 106, 107, 108]]);

  const createAlbum = () => {
    const randomPhotos = Array.from({ length: Math.floor(Math.random() * 10) + 3 }, () => 
      Math.floor(Math.random() * 9000) + 1000
    );
    setAlbums((prevAlbums) => [...prevAlbums, randomPhotos]);
  };

  return (
    <ThemedView style={styles.screenWrapper}>
      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer, 
          // Espaço extra no final para o conteúdo não ficar escondido debaixo do FAB
          { paddingTop: safeAreaInsets.top + Spacing.four, paddingBottom: safeAreaInsets.bottom + 100 }
        ]}
      >
        <ThemedView style={styles.screenHeader}>
          <ThemedView style={[styles.avatarCircle, { backgroundColor: theme.text ? `${theme.text}15` : '#e5e5ea' }]}>
            <ThemedText style={styles.avatarInitials} type="title">
              {typeof name === 'string' ? name.charAt(0).toUpperCase() : '?'}
            </ThemedText>
          </ThemedView>
          <ThemedText type="subtitle" style={styles.patientName}>{name}</ThemedText>
          <ThemedText type="default" style={styles.patientId}>Prontuário: #{id}</ThemedText>
        </ThemedView>

        <ThemedView style={styles.albumsContainer}>
          <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>Álbuns de Lesões</ThemedText>
          
          {albums.length === 0 ? (
            <ThemedText style={styles.emptyText}>Nenhum álbum criado.</ThemedText>
          ) : (
            albums.map((album, index) => (
              <AlbumItem 
                key={index} 
                album={album} 
                index={index} 
                theme={theme} 
                onPress={() => {
                  router.push({
                    pathname: '/album/[id]',
                    params: { 
                      id: (index + 1).toString(), 
                      patientName: name,
                      photos: JSON.stringify(album)
                    }
                  });
                }}
              />
            ))
          )}
        </ThemedView>
      </ScrollView>

      {/* FAB Refatorado: Estilo Pílula (Extended FAB) */}
      <Pressable 
        onPress={createAlbum}
        style={({ pressed }) => [
          styles.fab,
          { bottom: safeAreaInsets.bottom + Spacing.four, backgroundColor: '#0a7ea4' },
          pressed && styles.fabPressed
        ]}
      >
        <SymbolView name="folder.badge.plus" size={20} tintColor="#ffffff" />
        <ThemedText style={styles.fabText}>+</ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  contentContainer: { paddingHorizontal: Spacing.four },
  
  screenHeader: { alignItems: 'center', marginBottom: Spacing.six },
  avatarCircle: { width: 80, height: 80, borderRadius: 0, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.three }, // Changed to square
  avatarInitials: { fontSize: 32, opacity: 0.8 },
  patientName: { textAlign: 'center', marginBottom: Spacing.one },
  patientId: { opacity: 0.6 },
  
  albumsContainer: { gap: Spacing.three },
  sectionTitle: { marginBottom: Spacing.two },
  emptyText: { opacity: 0.5, fontStyle: 'italic' },
  
  albumCardWrapper: { backgroundColor: 'transparent' },
  albumCard: { flexDirection: 'row', alignItems: 'center', padding: Spacing.four, borderWidth: 1, borderRadius: Spacing.three, gap: Spacing.three },
  albumInfo: { flex: 1, backgroundColor: 'transparent' },
  albumData: { opacity: 0.7, fontSize: 16, marginTop: 2 },
  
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