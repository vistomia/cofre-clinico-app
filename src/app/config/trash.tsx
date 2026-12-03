import { useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { useTheme } from '@/hooks/use-theme';

interface MockTrashItem {
  id: string;
  patientName: string;
  daysLeft: string;
  size: string;
  tone: string;
}

const INITIAL_TRASH_ITEMS: MockTrashItem[] = [
  { id: '1', patientName: 'Maria Helena', daysLeft: '29d', size: '4,2 MB', tone: '#1c544e' },
  { id: '2', patientName: 'Maria Helena', daysLeft: '29d', size: '3,8 MB', tone: '#266861' },
  { id: '3', patientName: 'Carlos Eduardo', daysLeft: '24d', size: '5,1 MB', tone: '#18443f' },
  { id: '4', patientName: 'Ana Paula', daysLeft: '19d', size: '2,9 MB', tone: '#2e746c' },
  { id: '5', patientName: 'Ana Paula', daysLeft: '19d', size: '4,6 MB', tone: '#1f5a54' },
  { id: '6', patientName: 'João Pedro', daysLeft: '12d', size: '3,4 MB', tone: '#347d75' },
  { id: '7', patientName: 'João Pedro', daysLeft: '8d', size: '6,2 MB', tone: '#173e3a' },
  { id: '8', patientName: 'Fernanda Lima', daysLeft: '5d', size: '3,1 MB', tone: '#25605a' },
  { id: '9', patientName: 'Fernanda Lima', daysLeft: '2d', size: '4,9 MB', tone: '#2d6d66' },
];

export default function TrashMockupScreen() {
  const { retention } = useLocalSearchParams<{ retention?: string }>();
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();

  const [items, setItems] = useState<MockTrashItem[]>(INITIAL_TRASH_ITEMS);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const retentionText = retention || '30 dias';

  const toggleSelect = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  };

  const handleRestoreSelected = () => {
    if (selectedIds.length === 0) return;
    const count = selectedIds.length;
    setItems((current) => current.filter((item) => !selectedIds.includes(item.id)));
    setSelectedIds([]);
    Alert.alert(
      'Fotos restauradas (Mockup)',
      count === 1
        ? '1 foto foi restaurada para o álbum original.'
        : `${count} fotos foram restauradas para os álbuns originais.`
    );
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    const count = selectedIds.length;
    Alert.alert(
      'Excluir permanentemente',
      `Deseja remover ${count === 1 ? '1 foto' : `${count} fotos`} da lixeira? (Modo mockup)`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => {
            setItems((current) => current.filter((item) => !selectedIds.includes(item.id)));
            setSelectedIds([]);
          },
        },
      ]
    );
  };

  const handleEmptyTrash = () => {
    if (items.length === 0) return;
    Alert.alert(
      'Esvaziar lixeira',
      'Todos os itens da lixeira serão excluídos permanentemente. (Modo mockup)',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Esvaziar',
          style: 'destructive',
          onPress: () => {
            setItems([]);
            setSelectedIds([]);
          },
        },
      ]
    );
  };

  return (
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Cabeçalho */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: safeAreaInsets.top + 8,
            backgroundColor: theme.background,
          },
        ]}
      >
        <View style={styles.topBarLeft}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <AppIcon name="chevron.left" size={24} color={theme.text} />
          </Pressable>
          <ThemedText style={[styles.topBarTitle, { color: theme.text }]}>Lixeira</ThemedText>
        </View>

        {items.length > 0 && (
          <Pressable
            onPress={handleEmptyTrash}
            style={({ pressed }) => [styles.emptyPillButton, pressed && styles.pressed]}
          >
            <ThemedText style={styles.emptyPillText}>Esvaziar</ThemedText>
          </Pressable>
        )}
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: Math.max(safeAreaInsets.bottom, 20) + (selectedIds.length > 0 ? 92 : 24) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Aviso de retenção */}
        <View style={[styles.infoBanner, { backgroundColor: theme.secondary }]}>
          <AppIcon name="info.circle" size={18} color={theme.primary} />
          <ThemedText type="small" style={[styles.infoBannerText, { color: theme.textSecondary }]}>
            Itens na lixeira são apagados automaticamente após{' '}
            <ThemedText type="smallBold" style={{ color: theme.primary }}>
              {retentionText}
            </ThemedText>
            . Toque nas fotos para selecionar.
          </ThemedText>
        </View>

        {items.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.secondary }]}>
            <AppIcon name="trash" size={34} color={theme.primary} />
            <ThemedText type="smallBold" style={styles.emptyTitle}>
              Lixeira vazia
            </ThemedText>
            <ThemedText type="small" style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
              Nenhuma foto aguardando exclusão no momento.
            </ThemedText>
          </View>
        ) : (
          <View style={styles.grid}>
            {items.map((item) => {
              const isSelected = selectedIds.includes(item.id);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleSelect(item.id)}
                  style={({ pressed }) => [
                    styles.gridTile,
                    { backgroundColor: item.tone },
                    isSelected && [styles.gridTileSelected, { borderColor: theme.primary }],
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon name="photo.stack" size={26} color="rgba(255, 255, 255, 0.35)" />

                  <View style={styles.daysBadge}>
                    <Text style={styles.daysBadgeText}>{item.daysLeft}</Text>
                  </View>

                  <View
                    style={[
                      styles.selectCircle,
                      isSelected && { backgroundColor: theme.primary, borderColor: theme.primary },
                    ]}
                  >
                    {isSelected && <AppIcon name="checkmark" size={11} color="#ffffff" />}
                  </View>

                  <View style={styles.tileBottomOverlay}>
                    <Text style={styles.tilePatient} numberOfLines={1}>
                      {item.patientName}
                    </Text>
                    <Text style={styles.tileSize}>{item.size}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Barra inferior de ação ao selecionar */}
      {selectedIds.length > 0 && (
        <View
          style={[
            styles.bottomActionBar,
            {
              backgroundColor: theme.background,
              borderTopColor: theme.secondary,
              paddingBottom: Math.max(safeAreaInsets.bottom, 16),
            },
          ]}
        >
          <Pressable
            onPress={handleRestoreSelected}
            style={({ pressed }) => [
              styles.actionButton,
              { backgroundColor: theme.secondary },
              pressed && styles.pressed,
            ]}
          >
            <AppIcon name="arrow.counterclockwise" size={16} color={theme.primary} />
            <ThemedText type="smallBold">Restaurar ({selectedIds.length})</ThemedText>
          </Pressable>

          <Pressable
            onPress={handleDeleteSelected}
            style={({ pressed }) => [
              styles.actionButton,
              styles.deleteButton,
              pressed && styles.pressed,
            ]}
          >
            <AppIcon name="trash" size={16} color="#ffffff" />
            <Text style={styles.deleteButtonText}>Excluir ({selectedIds.length})</Text>
          </Pressable>
        </View>
      )}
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
    paddingBottom: 10,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  emptyPillButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(201, 42, 42, 0.12)',
  },
  emptyPillText: {
    color: '#c92a2a',
    fontSize: 13,
    fontWeight: '700',
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 16,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 16,
  },
  infoBannerText: {
    flex: 1,
    lineHeight: 18,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  gridTile: {
    width: '31.5%',
    aspectRatio: 0.92,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  gridTileSelected: {
    borderWidth: 2.5,
  },
  daysBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  daysBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
  selectCircle: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.78)',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 7,
    paddingVertical: 5,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
  },
  tilePatient: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '600',
  },
  tileSize: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 9,
  },
  emptyCard: {
    borderRadius: 20,
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
  },
  emptySubtitle: {
    textAlign: 'center',
  },
  bottomActionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionButton: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deleteButton: {
    backgroundColor: '#c92a2a',
  },
  deleteButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.72,
  },
});
