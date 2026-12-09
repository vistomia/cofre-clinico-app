import { useCallback, useMemo, useState } from 'react';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import {
  createTrashRepository,
  isDuplicateMedicalRecordError,
  type TrashItem,
} from '@/database';
import { useTheme } from '@/hooks/use-theme';
import { eliminarFoto } from '@/services/storage';

function parseRetentionDays(value?: string): number | null {
  if (value === 'never') return null;
  const parsed = Number(value ?? 30);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 3650) : 30;
}

function daysRemaining(deletedAt: string, retentionDays: number | null): number | null {
  if (retentionDays === null) return null;
  const timestamp = new Date(`${deletedAt.replace(' ', 'T')}Z`).getTime();
  if (Number.isNaN(timestamp)) return retentionDays;
  return Math.max(0, retentionDays - Math.floor((Date.now() - timestamp) / 86_400_000));
}

function formatFileSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function getItemKind(item: TrashItem): string {
  if (item.type === 'patient') return 'Paciente';
  if (item.type === 'album') return 'Álbum';
  return 'Foto';
}

export default function TrashScreen() {
  const { retention } = useLocalSearchParams<{ retention?: string }>();
  const retentionDays = useMemo(() => parseRetentionDays(retention), [retention]);
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const db = useSQLiteContext();
  const repository = useMemo(() => createTrashRepository(db), [db]);
  const [items, setItems] = useState<TrashItem[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      let loaded = await repository.list();
      const expired = retentionDays === null
        ? []
        : loaded.filter((item) => daysRemaining(item.deletedAt, retentionDays) === 0);
      if (expired.length > 0) {
        const fileUris = await Promise.all(expired.map((item) => repository.fileUris(item)));
        const uniqueUris = Array.from(new Set(fileUris.flat()));
        await Promise.all(uniqueUris.map((uri) => eliminarFoto(uri)));
        await repository.permanentlyDeleteMany(expired);
      }
      if (expired.length > 0) {
        const expiredKeys = new Set(expired.map((item) => item.key));
        loaded = loaded.filter((item) => !expiredKeys.has(item.key));
      }
      setItems(loaded);
      setSelectedKeys((current) => current.filter((key) => loaded.some((item) => item.key === key)));
    } catch (error) {
      console.error('Erro ao carregar a lixeira:', error);
      Alert.alert('Erro', 'Não foi possível carregar a lixeira. Tente novamente.');
      const fallbackItems = await repository.list().catch(() => []);
      setItems(fallbackItems);
    } finally {
      setLoading(false);
    }
  }, [repository, retentionDays]);

  useFocusEffect(useCallback(() => { void loadItems(); }, [loadItems]));

  const selectedItems = useMemo(
    () => items.filter((item) => selectedKeys.includes(item.key)),
    [items, selectedKeys]
  );

  const toggleSelect = (key: string) => {
    setSelectedKeys((current) => current.includes(key)
      ? current.filter((itemKey) => itemKey !== key)
      : [...current, key]);
  };

  const runPermanentDelete = useCallback(async (targets: TrashItem[]) => {
    if (isWorking || targets.length === 0) return;
    setIsWorking(true);
    try {
      const fileUris = await Promise.all(targets.map((item) => repository.fileUris(item)));
      const uniqueUris = Array.from(new Set(fileUris.flat()));
      await Promise.all(uniqueUris.map((uri) => eliminarFoto(uri)));
      await repository.permanentlyDeleteMany(targets);
      setSelectedKeys([]);
      await loadItems();
      Alert.alert('Exclusão concluída', targets.length === 1
        ? 'O item foi excluído permanentemente.'
        : `${targets.length} itens foram excluídos permanentemente.`);
    } catch (error) {
      console.error('Erro ao excluir itens da lixeira:', error);
      Alert.alert('Erro', 'Não foi possível excluir todos os itens. Os restantes continuam na lixeira.');
      await loadItems();
    } finally {
      setIsWorking(false);
    }
  }, [isWorking, loadItems, repository]);

  const handleRestore = useCallback(async () => {
    if (isWorking || selectedItems.length === 0) return;
    setIsWorking(true);
    try {
      await repository.restoreMany(selectedItems);
      const restoredKeys = new Set(selectedItems.map((item) => item.key));
      setItems((current) => current.filter((item) => !restoredKeys.has(item.key)));
      setSelectedKeys([]);
      Alert.alert('Restauração concluída', selectedItems.length === 1
        ? 'O item voltou ao local de origem.'
        : `${selectedItems.length} itens voltaram aos locais de origem.`);
    } catch (error) {
      if (isDuplicateMedicalRecordError(error)) {
        // Sem console.error: a mensagem contém o nome de um paciente.
        Alert.alert(
          'ID já em uso',
          `Não foi possível restaurar: o ID ${error.medicalRecord} agora pertence a outro paciente${
            error.existingPatientName ? ` (${error.existingPatientName})` : ''
          }. Altere o ID do paciente ativo e tente restaurar novamente.`
        );
      } else {
        console.error('Erro ao restaurar itens:', error);
        Alert.alert('Erro', 'Não foi possível restaurar os itens selecionados.');
      }
      await loadItems();
    } finally {
      setIsWorking(false);
    }
  }, [isWorking, loadItems, repository, selectedItems]);

  const handleDeleteSelected = () => {
    if (selectedItems.length === 0 || isWorking) return;
    Alert.alert(
      'Excluir definitivamente',
      `Esta ação apaga os itens selecionados e seus arquivos. Não será possível recuperá-los.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Excluir', style: 'destructive', onPress: () => void runPermanentDelete(selectedItems) },
      ]
    );
  };

  const handleEmptyTrash = () => {
    if (items.length === 0 || isWorking) return;
    Alert.alert(
      'Esvaziar lixeira',
      `Todos os ${items.length} itens serão apagados permanentemente, incluindo seus arquivos. Esta ação não pode ser desfeita.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Esvaziar lixeira',
          style: 'destructive',
          onPress: () => void runPermanentDelete(items),
        },
      ]
    );
  };

  const retentionLabel = retentionDays === null
    ? 'sem exclusão automática'
    : `${retentionDays} ${retentionDays === 1 ? 'dia' : 'dias'}`;
  const retentionMessage = retentionDays === null
    ? 'Itens na lixeira ficam disponíveis até você excluí-los definitivamente.'
    : `Itens são removidos automaticamente após ${retentionLabel}. Selecione um item para restaurar ou excluir definitivamente.`;

  return (
    <ThemedView style={[styles.screen, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.header, { paddingTop: safeAreaInsets.top + 8 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Voltar" style={styles.iconButton}>
          <AppIcon name="chevron.left" size={24} color={theme.text} />
        </Pressable>
        <ThemedText style={[styles.headerTitle, { color: theme.text }]}>Lixeira</ThemedText>
        {items.length > 0 ? (
          <Pressable onPress={handleEmptyTrash} disabled={isWorking} style={styles.emptyButton}>
            <ThemedText style={styles.emptyButtonText}>Esvaziar</ThemedText>
          </Pressable>
        ) : <View style={styles.headerSpacer} />}
      </View>

      <FlatList
        data={items}
        numColumns={3}
        keyExtractor={(item) => item.key}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(safeAreaInsets.bottom, 20) + (selectedItems.length ? 100 : 28) }]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={(
          <View style={[styles.infoBanner, { backgroundColor: theme.secondary }]}>
            <AppIcon name="info.circle" size={18} color={theme.primary} />
            <ThemedText type="small" style={[styles.infoText, { color: theme.textSecondary }]}>{retentionMessage}</ThemedText>
          </View>
        )}
        ListEmptyComponent={(
          <View style={[styles.emptyCard, { backgroundColor: theme.secondary }]}>
            <AppIcon name={loading ? 'clock' : 'trash'} size={34} color={theme.primary} />
            <ThemedText type="smallBold" style={styles.emptyTitle}>{loading ? 'Carregando lixeira…' : 'Lixeira vazia'}</ThemedText>
            {!loading && (
              <ThemedText type="small" style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                Itens excluídos aparecerão aqui.
              </ThemedText>
            )}
          </View>
        )}
        renderItem={({ item }) => {
          const selected = selectedKeys.includes(item.key);
          const remaining = daysRemaining(item.deletedAt, retentionDays);
          const size = formatFileSize(item.fileSize);
          return (
            <Pressable
              onPress={() => toggleSelect(item.key)}
              disabled={isWorking}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected, disabled: isWorking }}
              accessibilityLabel={`${getItemKind(item)} ${item.title}, ${item.patientName}`}
              style={({ pressed }) => [styles.tile, { backgroundColor: theme.secondary, borderColor: selected ? theme.primary : 'transparent' }, pressed && styles.pressed]}
            >
              {item.type === 'photo' && item.uri ? (
                <Image source={{ uri: item.uri }} style={styles.tileImage} resizeMode="cover" />
              ) : (
                <View style={[styles.iconTile, { backgroundColor: `${theme.primary}16` }]}>
                  <AppIcon name={item.type === 'patient' ? 'person' : 'folder'} size={28} color={theme.primary} />
                </View>
              )}
              {remaining !== null && (
                <View style={styles.daysBadge}>
                  <ThemedText style={styles.daysText}>{remaining === 0 ? 'Hoje' : `${remaining}d`}</ThemedText>
                </View>
              )}
              <View style={[styles.selectBadge, selected && { backgroundColor: theme.primary, borderColor: theme.primary }]}>
                {selected && <AppIcon name="checkmark" size={11} color="#fff" />}
              </View>
              <View style={styles.tileFooter}>
                <ThemedText style={styles.kindText}>{getItemKind(item)}</ThemedText>
                <ThemedText style={styles.itemTitle} numberOfLines={1}>{item.title}</ThemedText>
                <ThemedText style={styles.patientName} numberOfLines={1}>{item.patientName}</ThemedText>
                {size && <ThemedText style={styles.sizeText}>{size}</ThemedText>}
              </View>
            </Pressable>
          );
        }}
      />

      {selectedItems.length > 0 && (
        <View style={[styles.actionBar, { backgroundColor: theme.background, borderTopColor: theme.secondary, paddingBottom: Math.max(safeAreaInsets.bottom, 16) }]}>
          <Pressable onPress={() => void handleRestore()} disabled={isWorking} style={[styles.actionButton, { backgroundColor: theme.secondary }]}>
            <AppIcon name="arrow.counterclockwise" size={16} color={theme.primary} />
            <ThemedText type="smallBold">Restaurar ({selectedItems.length})</ThemedText>
          </Pressable>
          <Pressable onPress={handleDeleteSelected} disabled={isWorking} style={[styles.actionButton, styles.deleteButton]}>
            <AppIcon name="trash" size={16} color="#fff" />
            <ThemedText type="smallBold" style={styles.deleteText}>Excluir ({selectedItems.length})</ThemedText>
          </Pressable>
        </View>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { minHeight: 58, paddingHorizontal: 14, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: '700' },
  headerSpacer: { width: 72 },
  emptyButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: 'rgba(201, 42, 42, 0.12)' },
  emptyButtonText: { color: '#c92a2a', fontSize: 13, fontWeight: '700' },
  content: { paddingHorizontal: 16, paddingTop: 6, gap: 16 },
  infoBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 16 },
  infoText: { flex: 1, lineHeight: 19 },
  gridRow: { gap: 9 },
  tile: { flex: 1, maxWidth: '33%', aspectRatio: 0.82, borderRadius: 14, overflow: 'hidden', borderWidth: 2, position: 'relative' },
  tileImage: { width: '100%', height: '100%' },
  iconTile: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  daysBadge: { position: 'absolute', top: 6, left: 6, backgroundColor: 'rgba(0,0,0,0.58)', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 7 },
  daysText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  selectBadge: { position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.9)', backgroundColor: 'rgba(0,0,0,0.22)', alignItems: 'center', justifyContent: 'center' },
  tileFooter: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 7, paddingVertical: 6, backgroundColor: 'rgba(0,0,0,0.62)', gap: 1 },
  kindText: { color: 'rgba(255,255,255,0.78)', fontSize: 9, fontWeight: '700', textTransform: 'uppercase' },
  itemTitle: { color: '#fff', fontSize: 11, fontWeight: '700' },
  patientName: { color: 'rgba(255,255,255,0.88)', fontSize: 10 },
  sizeText: { color: 'rgba(255,255,255,0.7)', fontSize: 9 },
  emptyCard: { minHeight: 190, borderRadius: 20, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 9 },
  emptyTitle: { fontSize: 16 },
  emptySubtitle: { textAlign: 'center', lineHeight: 19 },
  actionBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  actionButton: { flex: 1, minHeight: 46, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  deleteButton: { backgroundColor: '#c92a2a' },
  deleteText: { color: '#fff' },
  pressed: { opacity: 0.72 },
});
