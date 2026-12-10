import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as LocalAuthentication from 'expo-local-authentication';

import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';

export default function LoginScreen() {
  const { login } = useAuth();

  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const isAuthenticatingRef = useRef(false);

  const handleAutenticarBiometria = useCallback(async () => {
    if (isAuthenticatingRef.current) return;

    isAuthenticatingRef.current = true;
    setIsAuthenticating(true);
    setAuthError(null);

    try {
      const comHardware = await LocalAuthentication.hasHardwareAsync();
      const temBiometriaCadastrada = await LocalAuthentication.isEnrolledAsync();

      if (!comHardware || !temBiometriaCadastrada) {
        setAuthError(
          'Nenhuma digital cadastrada neste dispositivo. Configure a biometria nas configurações do aparelho para acessar o cofre.'
        );
        return;
      }

      const resultado = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Desbloquear Cofre Clínico',
        cancelLabel: 'Cancelar',
      });

      if (resultado.success) {
        login();
      } else if (
        resultado.error !== 'user_cancel' &&
        resultado.error !== 'system_cancel' &&
        resultado.error !== 'app_cancel'
      ) {
        setAuthError('Não foi possível validar sua digital. Tente novamente.');
      }
    } catch (error) {
      console.error('Erro ao autenticar por biometria:', error);
      setAuthError('Não foi possível autenticar por digital. Tente novamente.');
    } finally {
      isAuthenticatingRef.current = false;
      setIsAuthenticating(false);
    }
  }, [login]);

  return (
    <LinearGradient
      colors={[AppPalette.background, AppPalette.background, AppPalette.secondary]}
      style={styles.container}
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.cardContainer}>
          <View style={styles.logoBadge}>
            <Image
              source={require('../../assets/images/logo.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </View>

          <View style={styles.content}>
            <Text style={styles.title}>Cofre Clínico</Text>
            <Text style={styles.description}>
              Use sua impressão digital para desbloquear e acessar as imagens clínicas com segurança.
            </Text>

            <Pressable
              onPress={() => void handleAutenticarBiometria()}
              disabled={isAuthenticating}
              accessibilityRole="button"
              accessibilityLabel="Autenticar com impressão digital"
              accessibilityState={{ disabled: isAuthenticating, busy: isAuthenticating }}
              style={({ pressed }) => [
                styles.fingerprintCircle,
                pressed && !isAuthenticating && styles.buttonPressed,
              ]}
            >
              {isAuthenticating ? (
                <ActivityIndicator size="large" color={AppPalette.primary} />
              ) : (
                <AppIcon name="touchid" size={48} color={AppPalette.primary} />
              )}
            </Pressable>

            {authError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {authError}
              </Text>
            ) : null}

            <Pressable
              onPress={() => void handleAutenticarBiometria()}
              disabled={isAuthenticating}
              accessibilityRole="button"
              accessibilityLabel="Acessar com digital"
              accessibilityState={{ disabled: isAuthenticating, busy: isAuthenticating }}
              style={({ pressed }) => [
                styles.primaryButton,
                isAuthenticating && styles.buttonDisabled,
                pressed && !isAuthenticating && styles.buttonPressed,
              ]}
            >
              <AppIcon name="touchid" size={20} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>
                {isAuthenticating ? 'Aguardando digital…' : 'Acessar com digital'}
              </Text>
            </Pressable>
          </View>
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
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  cardContainer: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    paddingHorizontal: 24,
    paddingBottom: 28,
    paddingTop: 68,
    position: 'relative',
    shadowColor: '#036259',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 15,
    elevation: 8,
  },
  logoBadge: {
    position: 'absolute',
    top: -55,
    alignSelf: 'center',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 6,
  },
  logoImage: {
    width: 80,
    height: 80,
  },
  content: {
    width: '100%',
    alignItems: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#036259',
    textAlign: 'center',
    marginBottom: 8,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    color: AppPalette.textSecondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  fingerprintCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: AppPalette.secondary,
    borderWidth: 1.5,
    borderColor: `${AppPalette.primary}30`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  errorText: {
    color: '#B42318',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 16,
    paddingHorizontal: 6,
  },
  primaryButton: {
    width: '100%',
    backgroundColor: '#036259',
    paddingVertical: 15,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonPressed: {
    opacity: 0.85,
  },
});
