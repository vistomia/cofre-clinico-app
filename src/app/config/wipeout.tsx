import { useCallback, useState } from 'react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import {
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
import { usePatients } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';

export default function WipeoutMockupScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const { patients, loadPatients } = usePatients();

  const [confirmationText, setConfirmationText] = useState('');

  useFocusEffect(
    useCallback(() => {
      loadPatients();
    }, [loadPatients])
  );

  const isConfirmed = confirmationText.trim().toUpperCase() === 'APAGAR';

  const summaryItems: { icon: AppIconName; label: string; value: string }[] = [
    { icon: 'person', label: 'Pacientes cadastrados', value: String(patients.length) },
    { icon: 'folder', label: 'Álbuns clínicos', value: '42' },
    { icon: 'photo.stack', label: 'Fotos e anotações', value: '148' },
    { icon: 'trash', label: 'Itens na lixeira', value: '12' },
  ];

  const handleWipeoutPress = () => {
    if (!isConfirmed) return;
    Alert.alert(
      'Wipeout (Mockup)',
      'Esta tela ainda está em modo mockup. Nenhum dado real foi apagado.',
      [
        {
          text: 'Entendi',
          onPress: () => setConfirmationText(''),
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
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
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
              Esta ação apaga permanentemente todos os pacientes, álbuns, fotos clínicas, anotações e
              itens da lixeira armazenados neste dispositivo. Não é possível desfazer.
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
              autoCapitalize="characters"
              autoCorrect={false}
            />
          </View>

          {/* Botão destrutivo */}
          <Pressable
            onPress={handleWipeoutPress}
            disabled={!isConfirmed}
            accessibilityRole="button"
            accessibilityLabel="Apagar todos os dados permanentemente"
            style={({ pressed }) => [
              styles.wipeoutButton,
              !isConfirmed && styles.disabledButton,
              pressed && isConfirmed && styles.pressed,
            ]}
          >
            <AppIcon name="trash" size={18} color="#ffffff" />
            <Text style={styles.wipeoutButtonText}>Executar Wipeout</Text>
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
