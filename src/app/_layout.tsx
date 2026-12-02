import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { SQLiteProvider } from 'expo-sqlite';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AppPalette } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { BatchCaptureProvider } from '@/context/batch-capture-context';
import { DATABASE_NAME, initializeDatabase } from '@/database';
import SplashScreenView from './splash';

const AppNavigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: AppPalette.primary,
    background: AppPalette.background,
    card: AppPalette.background,
    text: AppPalette.text,
    border: AppPalette.secondary,
    notification: AppPalette.primary,
  },
};

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const [showSplash, setShowSplash] = useState(true);
  const { isAuthenticated, login } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    SplashScreen.hideAsync();

    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 2500);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (showSplash || isAuthenticated) return;

    const solicitarBiometriaInicial = async () => {
      try {
        const pinGuardado = await SecureStore.getItemAsync('user_pin');
        const biometriaAtivada = await SecureStore.getItemAsync('use_biometrics');
        const temHardware = await LocalAuthentication.hasHardwareAsync();
        const temBiometriaCadastrada = await LocalAuthentication.isEnrolledAsync();

        if (pinGuardado && biometriaAtivada === 'true' && temHardware && temBiometriaCadastrada) {
          const resultado = await LocalAuthentication.authenticateAsync({
            promptMessage: 'Desbloquear Cofre Clínico',
            fallbackLabel: 'Usar PIN',
            cancelLabel: 'Cancelar',
          });

          if (resultado.success) {
            login();
          }
        }
      } catch (error) {
        console.error(error);
      }
    };

    solicitarBiometriaInicial();
  }, [showSplash]);

  useEffect(() => {
    if (showSplash) return;

    const inAuthGroup =
      segments[0] === 'login' ||
      segments[0] === 'cadastro' ||
      segments[0] === 'login-cadastro';

    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/login-cadastro');
    }
  }, [isAuthenticated, segments, showSplash]);

  if (showSplash) {
    return <SplashScreenView />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        headerTintColor: AppPalette.primary,
        headerStyle: { backgroundColor: AppPalette.background },
        headerTitleStyle: { color: AppPalette.text },
        contentStyle: { backgroundColor: AppPalette.background },
      }}
    >
      <Stack.Screen name="login-cadastro" />
      <Stack.Screen name="login" />
      <Stack.Screen name="cadastro" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="patient/[id]"
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="album/[id]"
        options={{
          headerShown: true,
          title: 'Álbum',
          headerBackTitle: 'Voltar',
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="photo/[id]"
        options={{
          headerShown: false,
          animation: 'fade',
          contentStyle: { backgroundColor: '#000000' },
        }}
      />
      <Stack.Screen
        name="photo/compare"
        options={{
          headerShown: false,
          animation: 'fade',
          contentStyle: { backgroundColor: '#000000' },
        }}
      />
      <Stack.Screen
        name="album/camera"
        options={{
          headerShown: false,
          presentation: 'fullScreenModal',
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: AppPalette.background },
        }}
      />
      <Stack.Screen
        name="camera/select-contact"
        options={{
          headerShown: true,
          title: 'Adicionar ao contato',
          headerBackTitle: 'Câmera',
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="camera/select-album"
        options={{
          headerShown: true,
          title: 'Adicionar imagem à galeria',
          headerBackTitle: 'Contato',
          headerShadowVisible: false,
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={initializeDatabase}>
        <AuthProvider>
          <BatchCaptureProvider>
            <ThemeProvider value={AppNavigationTheme}>
              <AnimatedSplashOverlay />
              <RootStack />
            </ThemeProvider>
          </BatchCaptureProvider>
        </AuthProvider>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}