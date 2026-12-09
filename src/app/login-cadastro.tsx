import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppPalette, BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { runImageEncryptionSelfTest } from '@/services/image-encryption';

export default function WelcomeScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const [securityTestRunning, setSecurityTestRunning] = useState(false);
  const [securityTestResult, setSecurityTestResult] = useState<string | null>(null);

  const handleSecurityTest = async () => {
    setSecurityTestRunning(true);
    setSecurityTestResult(null);
    try {
      const result = await runImageEncryptionSelfTest();
      setSecurityTestResult(
        result === 'file-and-aes'
          ? 'AES-GCM, integridade e arquivo local: aprovados.'
          : 'AES-GCM e integridade: aprovados. Teste de arquivo requer app mobile.'
      );
    } catch (error) {
      console.error('Falha no autoteste de criptografia:', error);
      setSecurityTestResult('Falha no autoteste. Consulte o log de desenvolvimento.');
    } finally {
      setSecurityTestRunning(false);
    }
  };

  return (
    <LinearGradient
      colors={[AppPalette.background, AppPalette.background, AppPalette.secondary]}
      style={styles.container}
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.contentSection}>
          <Image
            source={require('../../assets/images/logo.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />

          <Text style={styles.title}>Vamos começar!</Text>

          <Text style={styles.description}>
            Registre, acompanhe e armazene com segurança imagens para acompanhar a evolução das lesões.
          </Text>
        </View>

        <View style={styles.buttonGroup}>
          <Pressable
            onPress={() => router.push('/login')}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.primaryButtonText}>Entrar</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/cadastro')}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.secondaryButtonPressed,
            ]}
          >
            <Text style={styles.secondaryButtonText}>Cadastrar-se</Text>
          </Pressable>

          {__DEV__ && (
            <>
              <Pressable
                onPress={() => {
                  login();
                  router.replace('/(tabs)');
                }}
                accessibilityRole="button"
                accessibilityLabel="Acessar a tela inicial em modo de desenvolvimento"
                style={({ pressed }) => [styles.devButton, pressed && styles.buttonPressed]}
              >
                <Text style={styles.devButtonText}>Acessar Home para testar (dev)</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSecurityTest()}
                disabled={securityTestRunning}
                accessibilityRole="button"
                accessibilityLabel="Testar criptografia de imagens"
                style={({ pressed }) => [styles.devButton, pressed && styles.buttonPressed]}
              >
                <Text style={styles.devButtonText}>
                  {securityTestRunning ? 'Testando criptografia…' : 'Testar proteção de imagens (dev)'}
                </Text>
              </Pressable>
              {securityTestResult && (
                <Text accessibilityRole="alert" style={styles.securityTestResult}>
                  {securityTestResult}
                </Text>
              )}
            </>
          )}
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    justifyContent: 'space-between',
    paddingBottom: BottomTabInset + Spacing.three,
    paddingTop: Spacing.four,
  },
  contentSection: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
  },
  logoImage: {
    width: 260,
    height: 260,
    marginBottom: Spacing.three,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#036259',
    marginBottom: Spacing.two,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    color: '#036259',
    textAlign: 'center',
    lineHeight: 22,
    paddingHorizontal: Spacing.two,
  },
  buttonGroup: {
    width: '100%',
    gap: 12,
    marginTop: Spacing.two,
  },
  primaryButton: {
    width: '100%',
    backgroundColor: '#036259',
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 16,
  },
  secondaryButton: {
    width: '100%',
    backgroundColor: AppPalette.secondary,
    borderWidth: 1,
    borderColor: AppPalette.primary,
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: AppPalette.primary,
    fontWeight: '600',
    fontSize: 16,
  },
  devButton: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 12,
  },
  devButtonText: {
    color: AppPalette.primary,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  securityTestResult: {
    color: AppPalette.primary,
    fontSize: 12,
    textAlign: 'center',
  },
  buttonPressed: {
    opacity: 0.85,
  },
  secondaryButtonPressed: {
    backgroundColor: AppPalette.surfaceSelected,
  },
});