import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppPalette } from '@/constants/theme';
import { AppIcon } from '@/components/ui/app-icon';

interface AppLockScreenProps {
  visible: boolean;
  isAuthenticating: boolean;
  authenticationError: string | null;
  onAuthenticate: () => void;
  onUsePin: () => void;
}

export function AppLockScreen({
  visible,
  isAuthenticating,
  authenticationError,
  onAuthenticate,
  onUsePin,
}: AppLockScreenProps) {
  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={() => {}}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.content}>
          <View style={styles.iconBadge}>
            <AppIcon name="lock.fill" size={32} color={AppPalette.primary} />
          </View>
          <Text style={styles.title}>Cofre bloqueado</Text>
          <Text style={styles.description}>
            Para proteger os dados clínicos, confirme sua identidade para continuar de onde parou.
          </Text>

          {authenticationError ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {authenticationError}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Desbloquear com biometria"
            accessibilityState={{ disabled: isAuthenticating }}
            disabled={isAuthenticating}
            onPress={onAuthenticate}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.primaryButtonText}>
              {isAuthenticating ? 'Aguardando autenticação…' : 'Desbloquear com biometria'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={onUsePin}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryButtonText}>Sair e entrar com PIN</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppPalette.background,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  content: {
    alignItems: 'center',
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  iconBadge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  title: {
    color: AppPalette.text,
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  description: {
    color: AppPalette.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 28,
  },
  error: {
    color: '#B42318',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
  },
  primaryButton: {
    width: '100%',
    minHeight: 50,
    borderRadius: 25,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    paddingHorizontal: 16,
  },
  secondaryButtonText: {
    color: AppPalette.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.75,
  },
});
