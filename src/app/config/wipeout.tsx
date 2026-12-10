import { useCallback, useState } from 'react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import { useAuth } from '@/context/auth-context';
import { useBatchCapture } from '@/context/batch-capture-context';
import { useTheme } from '@/hooks/use-theme';
import { formatBytes } from '@/services/storage-metrics';
import { executeAppWipeout, loadWipeoutSummary, type WipeoutSummary } from '@/services/wipeout';

export default function WipeoutScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const db = useSQLiteContext();
  const { logout } = useAuth();
  const { clearBatch } = useBatchCapture();

  const [confirmationText, setConfirmationText] = useState('');
  const [summary, setSummary] = useState<WipeoutSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);
  const [isWiping, setIsWiping] = useState(false);

  const loadSummary = useCallback(async () => {
    setIsLoadingSummary(true);
    try {
      const data = await loadWipeoutSummary(db);
      setSummary(data);
    } catch (error) {
      console.error('Erro ao carregar resumo para wipeout:', error);
    } finally {
      setIsLoadingSummary(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void loadSummary();
    }, [loadSummary])
  );

  const isConfirmed = confirmationText.trim().toUpperCase() === 'APAGAR';
  const canExecute = isConfirmed && !isWiping;

  const formatCount = (value: number | undefined): string => {
    if (isLoadingSummary && summary === null) return '…';
    return String(value ?? 0);
  };

  const summaryItems: { icon: AppIconName; label: string; value: string }[] = [
    { icon: 'person', label: 'Pacientes cadastrados', value: formatCount(summary?.patientsCount) },
    { icon: 'folder', label: 'Álbuns clínicos', value: formatCount(summary?.albumsCount) },
    { icon: 'photo.stack', label: 'Fotos clínicas', value: formatCount(summary?.photosCount) },
    {
      icon: 'mappin.and.ellipse',
      label: 'Anotações clínicas',
      value: formatCount(summary?.annotationsCount),
    },
    { icon: 'trash', label: 'Itens na lixeira', value: formatCount(summary?.trashItemsCount) },
    {
      icon: 'internaldrive',
      label: 'Espaço ocupado',
      value:
        isLoadingSummary && summary === null
          ? '…'
          : formatBytes(summary?.totalUsedBytes ?? 0),
    },
  ];

  const performWipeout = useCallback(async () => {
    setIsWiping(true);
    try {
      await clearBatch(true);
      await executeAppWipeout(db);
      setConfirmationText('');
      logout();
      router.replace('/login-cadastro');
      Alert.alert(
        'Wipeout concluído',
        'Todos os dados, arquivos clínicos, configurações e credenciais foram apagados permanentemente deste dispositivo.'
      );
    } catch (error) {
      console.error('Erro ao executar wipeout total:', error);
      Alert.alert(
        'Erro ao apagar dados',
        'Não foi possível concluir o wipeout completo. Tente novamente.'
      );
      void loadSummary();
    } finally {
      setIsWiping(false);
    }
  }, [clearBatch, db, loadSummary, logout, router]);

  const handleWipeoutPress = () => {
    if (!canExecute) return;

    Alert.alert(
      'Confirmar wipeout total',
      'Todos os pacientes, álbuns, fotos, anotações, lixeira, configurações e credenciais serão apagados permanentemente. Esta ação não pode ser desfeita.',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
        },
        {
          text: 'Apagar tudo',
          style: 'destructive',
          onPress: () => {
            void performWipeout();
          },
        },
      ]
    );
  };

  return (
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: !isWiping }} />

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
        <Pressable
          onPress={() => router.back()}
          disabled={isWiping}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          style={({ pressed }) => [
            styles.iconButton,
            isWiping && styles.disabledButton,
            pressed && !isWiping && styles.pressed,
          ]}
        >
          <AppIcon name="chevron.left" size={24} color={theme.text} />
        </Pressable>

        <ThemedText style={[styles.topBarTitle, { color: theme.text }]} numberOfLines={1}>
          Apagar todos os dados
        </ThemedText>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.contentContainer,
            { paddingBottom: Math.max(safeAreaInsets.bottom, 20) + 28 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Card de alerta principal */}
          <View style={styles.dangerHeroCard}>
            <View style={styles.dangerIconBadge}>
              <AppIcon name="exclamationmark.shield" size={32} color="#c92a2a" />
            </View>
            <ThemedText style={styles.dangerTitle}>Wipeout completo do cofre</ThemedText>
            <ThemedText style={styles.dangerDescription}>
              Esta ação apaga permanentemente todos os pacientes, álbuns, fotos clínicas, anotações,
              itens da lixeira, configurações, cache e credenciais armazenados neste dispositivo. Não
              é possível desfazer.
            </ThemedText>
          </View>

          {/* Resumo do que será apagado */}
          <View style={styles.sectionBlock}>
            <ThemedText type="smallBold" style={styles.sectionLabel}>
              Dados que serão removidos
            </ThemedText>

            <View style={[styles.summaryCard, { backgroundColor: theme.secondary }]}>
              {summaryItems.map((item, index) => (
                <View key={item.label}>
                  <View style={styles.summaryRow}>
                    <View style={styles.summaryLeft}>
                      <AppIcon name={item.icon} size={17} color="#c92a2a" />
                      <ThemedText style={styles.summaryRowLabel}>{item.label}</ThemedText>
                    </View>
                    <ThemedText style={styles.summaryRowValue}>{item.value}</ThemedText>
                  </View>
                  {index < summaryItems.length - 1 && (
                    <View
                      style={[styles.summaryDivider, { backgroundColor: `${theme.primary}18` }]}
                    />
                  )}
                </View>
              ))}
            </View>
          </View>

          {/* Confirmação por texto */}
          <View style={styles.sectionBlock}>
            <ThemedText type="smallBold" style={styles.sectionLabel}>
              Confirmação de segurança
            </ThemedText>

            <OutlinedTextField
              label="Digite APAGAR para confirmar"
              value={confirmationText}
              onChangeText={setConfirmationText}
              editable={!isWiping}
              autoCapitalize="characters"
              autoCorrect={false}
            />
          </View>

          {/* Botão destrutivo */}
          <Pressable
            onPress={handleWipeoutPress}
            disabled={!canExecute}
            accessibilityRole="button"
            accessibilityLabel="Apagar todos os dados permanentemente"
            accessibilityState={{ disabled: !canExecute, busy: isWiping }}
            style={({ pressed }) => [
              styles.wipeoutButton,
              !canExecute && styles.disabledButton,
              pressed && canExecute && styles.pressed,
            ]}
          >
            {isWiping ? (
              <>
                <ActivityIndicator size="small" color="#ffffff" />
                <Text style={styles.wipeoutButtonText}>Apagando dados…</Text>
              </>
            ) : (
              <>
                <AppIcon name="trash" size={18} color="#ffffff" />
                <Text style={styles.wipeoutButtonText}>Executar Wipeout</Text>
              </>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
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
    paddingHorizontal: 14,
    paddingBottom: 10,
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
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 20,
  },
  dangerHeroCard: {
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(201, 42, 42, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(201, 42, 42, 0.22)',
  },
  dangerIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(201, 42, 42, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerTitle: {
    color: '#b82424',
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  dangerDescription: {
    color: '#8f2c2c',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 13,
    paddingHorizontal: 6,
    letterSpacing: 0.2,
  },
  summaryCard: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
  },
  summaryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  summaryRowLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  summaryRowValue: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
  },
  wipeoutButton: {
    height: 52,
    borderRadius: 16,
    backgroundColor: '#c92a2a',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  wipeoutButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.42,
  },
  pressed: {
    opacity: 0.72,
  },
});
