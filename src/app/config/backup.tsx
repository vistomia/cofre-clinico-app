import { useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { OutlinedTextField } from '@/components/ui/outlined-text-field';
import { useTheme } from '@/hooks/use-theme';

type BackupDestination = 'gdrive' | 'server' | 'file';
type BackupFrequency = 'Diário' | 'Semanal' | 'Mensal' | 'Manual';

const FREQUENCIES: BackupFrequency[] = ['Diário', 'Semanal', 'Mensal', 'Manual'];
const ESTIMATED_BACKUP_SIZE = '4,8 GB';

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

export default function BackupMockupScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();

  const [destination, setDestination] = useState<BackupDestination>('gdrive');
  const [frequency, setFrequency] = useState<BackupFrequency>('Semanal');
  const [driveAccount, setDriveAccount] = useState<string | null>('clinica@gmail.com');
  const [serverUrl, setServerUrl] = useState('');
  const [serverToken, setServerToken] = useState('');
  const [isServerModalVisible, setIsServerModalVisible] = useState(false);
  const [draftServerUrl, setDraftServerUrl] = useState('');
  const [draftServerToken, setDraftServerToken] = useState('');
  const [lastBackupLabel, setLastBackupLabel] = useState('Hoje, 09:42');

  const handleRunBackup = () => {
    const destLabel =
      destination === 'gdrive'
        ? `Google Drive (${driveAccount ?? 'não conectado'})`
        : destination === 'server'
          ? `Servidor (${serverUrl || 'não configurado'})`
          : 'Arquivo criptografado (.cofre)';

    Alert.alert(
      'Backup (Mockup)',
      `Destino: ${destLabel}\nTamanho do arquivo: ${ESTIMATED_BACKUP_SIZE}`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Iniciar',
          onPress: () => setLastBackupLabel('Agora mesmo'),
        },
      ]
    );
  };

  const handleCycleFrequency = () => {
    setFrequency((current) => {
      const nextIndex = (FREQUENCIES.indexOf(current) + 1) % FREQUENCIES.length;
      return FREQUENCIES[nextIndex];
    });
  };

  const handleOpenServerModal = () => {
    setDraftServerUrl(serverUrl);
    setDraftServerToken(serverToken);
    setIsServerModalVisible(true);
  };

  const handleSaveServer = () => {
    const trimmed = draftServerUrl.trim();
    if (!trimmed) return;
    setServerUrl(trimmed);
    setServerToken(draftServerToken.trim());
    setDestination('server');
    setIsServerModalVisible(false);
  };

  const handleToggleDrive = () => {
    setDestination('gdrive');
    if (!driveAccount) {
      setDriveAccount('clinica@gmail.com');
    }
  };

  const handleExportEncryptedFile = () => {
    setDestination('file');
    Alert.alert(
      'Exportar arquivo criptografado',
      `Tamanho estimado: ${ESTIMATED_BACKUP_SIZE}\nFormato: .cofre (Mockup)`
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
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <AppIcon name="chevron.left" size={24} color={theme.text} />
        </Pressable>

        <ThemedText style={[styles.topBarTitle, { color: theme.text }]}>Backup</ThemedText>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: Math.max(safeAreaInsets.bottom, 20) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Card resumo + botão Fazer backup */}
        <View style={[styles.summaryCard, { backgroundColor: theme.secondary }]}>
          <View style={styles.summaryRow}>
            <ThemedText style={[styles.summaryKey, { color: theme.textSecondary }]}>
              Último backup
            </ThemedText>
            <ThemedText type="smallBold">{lastBackupLabel}</ThemedText>
          </View>

          <View style={[styles.divider, { backgroundColor: `${theme.primary}18` }]} />

          <View style={styles.summaryRow}>
            <ThemedText style={[styles.summaryKey, { color: theme.textSecondary }]}>
              Tamanho do arquivo
            </ThemedText>
            <ThemedText type="smallBold" style={styles.tabular}>
              {ESTIMATED_BACKUP_SIZE}
            </ThemedText>
          </View>

          <Pressable
            onPress={handleRunBackup}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: theme.primary },
              pressed && styles.pressed,
            ]}
          >
            <AppIcon name="icloud" size={18} color="#ffffff" />
            <Text style={styles.primaryButtonText}>Fazer backup agora</Text>
          </Pressable>
        </View>

        {/* Destino */}
        <View style={styles.sectionBlock}>
          <ThemedText type="smallBold" style={styles.sectionLabel}>
            Destino
          </ThemedText>

          <View>
            {/* Google Drive */}
            <View style={styles.segmentedGap}>
              <Pressable
                onPress={handleToggleDrive}
                style={({ pressed }) => [
                  styles.optionCard,
                  getSegmentedRadius(true, false),
                  {
                    backgroundColor:
                      destination === 'gdrive' || pressed
                        ? theme.backgroundSelected
                        : theme.secondary,
                  },
                ]}
              >
                <View style={[styles.iconCircle, { backgroundColor: `${theme.primary}18` }]}>
                  <AppIcon name="icloud" size={20} color={theme.primary} />
                </View>

                <View style={styles.optionContent}>
                  <ThemedText type="smallBold" style={styles.optionTitle}>
                    Google Drive
                  </ThemedText>
                  {driveAccount && (
                    <ThemedText type="small" style={{ color: theme.textSecondary }}>
                      {driveAccount}
                    </ThemedText>
                  )}
                </View>

                {destination === 'gdrive' && (
                  <View style={[styles.checkCircle, { backgroundColor: theme.primary }]}>
                    <AppIcon name="checkmark" size={12} color="#ffffff" />
                  </View>
                )}
              </Pressable>
            </View>

            {/* Servidor próprio */}
            <View style={styles.segmentedGap}>
              <Pressable
                onPress={handleOpenServerModal}
                style={({ pressed }) => [
                  styles.optionCard,
                  getSegmentedRadius(false, false),
                  {
                    backgroundColor:
                      destination === 'server' || pressed
                        ? theme.backgroundSelected
                        : theme.secondary,
                  },
                ]}
              >
                <View style={[styles.iconCircle, { backgroundColor: `${theme.primary}18` }]}>
                  <AppIcon name="server.rack" size={20} color={theme.primary} />
                </View>

                <View style={styles.optionContent}>
                  <ThemedText type="smallBold" style={styles.optionTitle}>
                    Servidor próprio
                  </ThemedText>
                  {Boolean(serverUrl) && (
                    <ThemedText
                      type="small"
                      style={{ color: theme.textSecondary }}
                      numberOfLines={1}
                    >
                      {serverUrl}
                    </ThemedText>
                  )}
                </View>

                {destination === 'server' ? (
                  <View style={[styles.checkCircle, { backgroundColor: theme.primary }]}>
                    <AppIcon name="checkmark" size={12} color="#ffffff" />
                  </View>
                ) : (
                  <AppIcon name="chevron.right" size={18} color={theme.primary} />
                )}
              </Pressable>
            </View>

            {/* Arquivo criptografado */}
            <View>
              <Pressable
                onPress={handleExportEncryptedFile}
                style={({ pressed }) => [
                  styles.optionCard,
                  getSegmentedRadius(false, true),
                  {
                    backgroundColor:
                      destination === 'file' || pressed
                        ? theme.backgroundSelected
                        : theme.secondary,
                  },
                ]}
              >
                <View style={[styles.iconCircle, { backgroundColor: `${theme.primary}18` }]}>
                  <AppIcon name="lock.fill" size={19} color={theme.primary} />
                </View>

                <View style={styles.optionContent}>
                  <ThemedText type="smallBold" style={styles.optionTitle}>
                    Arquivo criptografado
                  </ThemedText>
                </View>

                <View style={[styles.sizePill, { backgroundColor: `${theme.primary}16` }]}>
                  <ThemedText style={[styles.sizePillText, { color: theme.primary }]}>
                    {ESTIMATED_BACKUP_SIZE}
                  </ThemedText>
                </View>

                <AppIcon name="arrow.down.doc" size={18} color={theme.primary} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Frequência */}
        <View style={styles.sectionBlock}>
          <ThemedText type="smallBold" style={styles.sectionLabel}>
            Automático
          </ThemedText>

          <Pressable
            onPress={handleCycleFrequency}
            style={({ pressed }) => [
              styles.optionCard,
              getSegmentedRadius(true, true),
              { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
            ]}
          >
            <View style={[styles.iconCircle, { backgroundColor: `${theme.primary}18` }]}>
              <AppIcon name="calendar" size={19} color={theme.primary} />
            </View>

            <View style={styles.optionContent}>
              <ThemedText type="smallBold" style={styles.optionTitle}>
                Frequência
              </ThemedText>
            </View>

            <View style={[styles.sizePill, { backgroundColor: `${theme.primary}16` }]}>
              <ThemedText style={[styles.sizePillText, { color: theme.primary }]}>
                {frequency}
              </ThemedText>
            </View>
          </Pressable>
        </View>
      </ScrollView>

      {/* Modal: Cadastrar servidor */}
      <Modal
        visible={isServerModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsServerModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setIsServerModalVisible(false)}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.background,
                borderColor: theme.secondary,
              },
            ]}
          >
            <ThemedText style={styles.modalTitle}>Servidor de backup</ThemedText>

            <OutlinedTextField
              label="URL do servidor"
              required
              value={draftServerUrl}
              onChangeText={setDraftServerUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              autoFocus
              surfaceBackgroundColor={theme.background}
            />

            <OutlinedTextField
              label="Token / Chave"
              value={draftServerToken}
              onChangeText={setDraftServerToken}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              surfaceBackgroundColor={theme.background}
            />

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setIsServerModalVisible(false)}
                style={({ pressed }) => [
                  styles.modalButton,
                  { backgroundColor: theme.secondary },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText type="smallBold">Cancelar</ThemedText>
              </Pressable>

              <Pressable
                onPress={handleSaveServer}
                disabled={!draftServerUrl.trim()}
                style={({ pressed }) => [
                  styles.modalButton,
                  { backgroundColor: theme.primary },
                  !draftServerUrl.trim() && styles.disabledControl,
                  pressed && draftServerUrl.trim() && styles.pressed,
                ]}
              >
                <Text style={styles.modalPrimaryText}>Salvar</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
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
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 20,
  },
  summaryCard: {
    borderRadius: 22,
    padding: 16,
    gap: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryKey: {
    fontSize: 14,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  primaryButton: {
    marginTop: 4,
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 13,
    paddingHorizontal: 8,
    letterSpacing: 0.2,
  },
  segmentedGap: {
    marginBottom: 3,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionContent: {
    flex: 1,
    gap: 2,
  },
  optionTitle: {
    fontSize: 15,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  sizePillText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    backgroundColor: 'rgba(6, 26, 24, 0.48)',
  },
  modalCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalButton: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  disabledControl: {
    opacity: 0.42,
  },
  pressed: {
    opacity: 0.72,
  },
});
