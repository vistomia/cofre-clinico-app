import { useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, Pressable, View, Dimensions, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// Define a estrutura clínica da foto
interface ClinicalPhoto {
  id: number;
  dateStr: string;
}

export default function AlbumDetailScreen() {
  const { id, patientName, photos } = useLocalSearchParams();
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();

  const parsedPhotos: number[] = photos ? JSON.parse(photos as string) : [];

  // ==========================================
  // MOCK DE DATAS CLÍNICAS (Substitua pelo seu BD depois)
  // ==========================================
  const allPhotosWithDates: ClinicalPhoto[] = useMemo(() => {
    return parsedPhotos.map((photoId, index) => {
      // Simula datas decrescentes para criar os grupos
      let date = "Hoje";
      if (index > 1) date = "Ontem";
      if (index > 4) date = "25 de Nov de 2026";
      if (index > 7) date = "20 de Nov de 2026";
      
      return { id: photoId, dateStr: date };
    });
  }, [parsedPhotos]);

  // ==========================================
  // LÓGICA DE EXIBIÇÃO E AGRUPAMENTO
  // ==========================================
  const [showAll, setShowAll] = useState(false);
  
  // Corta para 5 ou exibe tudo
  const visiblePhotos = showAll ? allPhotosWithDates : allPhotosWithDates.slice(0, 5);
  const hasMorePhotos = allPhotosWithDates.length > 5;

  // Agrupa as fotos visíveis por data
  const groupedPhotos = useMemo(() => {
    const groups: { [key: string]: ClinicalPhoto[] } = {};
    visiblePhotos.forEach(photo => {
      if (!groups[photo.dateStr]) groups[photo.dateStr] = [];
      groups[photo.dateStr].push(photo);
    });
    // Retorna um array no formato [{ date: 'Hoje', items: [...] }, ...]
    return Object.keys(groups).map(date => ({
      date,
      items: groups[date]
    }));
  }, [visiblePhotos]);

  return (
    <ThemedView style={styles.screenWrapper}>
      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer,
          // Ajustado o paddingBottom para 100 para o conteúdo não ficar sob o FAB
          { paddingTop: safeAreaInsets.top + Spacing.four, paddingBottom: safeAreaInsets.bottom + 100 }
        ]}
      >
        <ThemedView style={styles.header}>
          <ThemedText type="default" style={styles.subtitle}>
            Paciente: {patientName} • Álbum {id}
          </ThemedText>
        </ThemedView>

        {/* RENDERIZAÇÃO DOS GRUPOS POR DATA */}
        <ThemedView style={styles.timelineContainer}>
          {groupedPhotos.map((group, groupIndex) => (
            <View key={`group-${groupIndex}`} style={styles.dateGroup}>
              
              {/* Etiqueta de Data (Estilo WhatsApp) */}
              <View style={[styles.datePill, { backgroundColor: theme.text ? `${theme.text}10` : '#e5e5ea' }]}>
                <ThemedText style={styles.datePillText}>{group.date}</ThemedText>
              </View>

              {/* Grade de Imagens (Grid) */}
              <View style={styles.photoGrid}>
                {group.items.map((photo) => (
                  <Pressable 
                    key={photo.id} 
                    style={({ pressed }) => [
                      styles.photoGridItem,
                      { backgroundColor: theme.text ? `${theme.text}15` : '#f2f2f7' },
                      pressed && { opacity: 0.7 }
                    ]}
                  >
                    <SymbolView name="photo" size={28} tintColor={theme.text ? `${theme.text}40` : '#c7c7cc'} />
                    {/* Aqui entrará a tag <Image /> real do Expo depois */}
                    <View style={styles.photoOverlay}>
                      <ThemedText style={styles.photoOverlayText}>#{photo.id}</ThemedText>
                    </View>
                  </Pressable>
                ))}
              </View>
              
            </View>
          ))}
        </ThemedView>

        {/* BOTÃO "VER TODAS" */}
        {hasMorePhotos && !showAll && (
          <Pressable 
            style={({ pressed }) => [
              styles.seeMoreButton,
              pressed && { opacity: 0.6 },
              { backgroundColor: theme.text ? `${theme.text}05` : '#f9f9f9', borderColor: theme.text ? `${theme.text}20` : '#ccc' }
            ]}
            onPress={() => setShowAll(true)}
          >
            <ThemedText type="defaultSemiBold" style={{ color: '#0a7ea4' }}>
              Carregar histórico completo ({allPhotosWithDates.length - 5} fotos anteriores)
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>

      {/* FAB: Adicionar Nova Foto */}
      <Pressable 
        onPress={() => console.log('Adicionar nova foto no álbum')}
        style={({ pressed }) => [
          styles.fab,
          { bottom: safeAreaInsets.bottom + Spacing.four, backgroundColor: '#0a7ea4' },
          pressed && styles.fabPressed
        ]}
      >
        <ThemedText style={styles.fabText}>+</ThemedText>
      </Pressable>

    </ThemedView>
  );
}

// ==========================================
// ESTILOS
// ==========================================
const { width } = Dimensions.get('window');
// Calcula o tamanho exato de cada foto para caber 3 por linha com margens
const gridSpacing = 2; // Espaço entre as fotos (gap)
const screenPadding = Spacing.four * 2; // Padding lateral da tela
const photoSize = (width - screenPadding - (gridSpacing * 2)) / 3;

const styles = StyleSheet.create({
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  contentContainer: { paddingHorizontal: Spacing.four },
  
  // Cabeçalho
  header: { marginBottom: Spacing.six },
  subtitle: { opacity: 0.7, marginTop: Spacing.one },
  
  // Linha do Tempo e Grupos
  timelineContainer: { gap: Spacing.six },
  dateGroup: { gap: Spacing.three },
  
  // Etiqueta de Data (WhatsApp Style)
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

  // Grid de Imagens
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gridSpacing,
  },
  photoGridItem: {
    width: photoSize,
    height: photoSize,
    borderRadius: 4, // Borda sutil para visual clínico
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  
  // Overlay com o ID da foto (opcional)
  photoOverlay: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  photoOverlayText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '600',
  },

  // Botão Ver Mais
  seeMoreButton: {
    alignItems: 'center',
    paddingVertical: Spacing.four,
    marginTop: Spacing.six,
    borderWidth: 1,
    borderRadius: Spacing.three,
  },

  // FAB Estilo Quadrado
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