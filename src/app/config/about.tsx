import Constants from 'expo-constants';
import { Stack, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { useTheme } from '@/hooks/use-theme';

export default function AboutScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const infoRows = [
    { label: 'Versão', value: appVersion },
    { label: 'Armazenamento', value: 'Local' },
    { label: 'Conformidade', value: 'LGPD' },
  ];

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

        <ThemedText style={[styles.topBarTitle, { color: theme.text }]}>Sobre</ThemedText>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: Math.max(safeAreaInsets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Identidade */}
        <View style={styles.heroBlock}>
          <View style={[styles.logoBadge, { backgroundColor: theme.secondary }]}>
            <AppIcon name="checkmark.shield.fill" size={38} color={theme.primary} />
          </View>
          <ThemedText style={[styles.appName, { color: theme.text }]}>Cofre Clínico</ThemedText>
          <ThemedText type="small" style={{ color: theme.textSecondary }}>
            v{appVersion}
          </ThemedText>
        </View>

        {/* Informações */}
        <View style={[styles.infoCard, { backgroundColor: theme.secondary }]}>
          {infoRows.map((row, index) => (
            <View key={row.label}>
              <View style={styles.infoRow}>
                <ThemedText style={[styles.infoLabel, { color: theme.textSecondary }]}>
                  {row.label}
                </ThemedText>
                <ThemedText type="smallBold">{row.value}</ThemedText>
              </View>
              {index < infoRows.length - 1 && (
                <View style={[styles.divider, { backgroundColor: `${theme.primary}18` }]} />
              )}
            </View>
          ))}
        </View>
      </ScrollView>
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
    paddingTop: 20,
    gap: 24,
  },
  heroBlock: {
    alignItems: 'center',
    gap: 6,
  },
  logoBadge: {
    width: 80,
    height: 80,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  appName: {
    fontSize: 22,
    fontWeight: '700',
  },
  infoCard: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  infoLabel: {
    fontSize: 14,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  pressed: {
    opacity: 0.72,
  },
});
