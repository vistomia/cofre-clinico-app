import { useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Platform, View, Pressable } from 'react-native';
import { DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AppLockScreen } from '@/components/app-lock-screen';
import { AppIcon } from '@/components/ui/app-icon';
import { AppPalette } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { BatchCaptureProvider } from '@/context/batch-capture-context';
import { DATABASE_NAME, initializeDatabase } from '@/database';
import { useAppLock } from '@/hooks/use-app-lock';
import { clearExportCache } from '@/services/share-photo';
import { hasCompletedTutorial, subscribeTutorialCompletion } from '@/services/tutorial';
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
  const [tutorialCompleted, setTutorialCompleted] = useState<boolean | null>(null);
  const hasPromptedInitialBiometryRef = useRef(false);
  const { isAuthenticated, isLocked, login } = useAuth();
  const db = useSQLiteContext();
  const segments = useSegments();
  const router = useRouter();
  const {
    isAuthenticating,
    authenticationError,
    authenticateToUnlock,
    registerUserActivity,
  } = useAppLock({ enabled: !showSplash && isAuthenticated });

  useEffect(() => {
    let isActive = true;
    void hasCompletedTutorial(db).then((completed) => {
      if (isActive) {
        setTutorialCompleted(completed);
      }
    });

    const unsubscribe = subscribeTutorialCompletion((completed) => {
      setTutorialCompleted(completed);
    });

    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [db]);

  useEffect(() => {
    SplashScreen.hideAsync();

    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 2500);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (showSplash || isAuthenticated || hasPromptedInitialBiometryRef.current) return;
    hasPromptedInitialBiometryRef.current = true;

    const solicitarBiometriaInicial = async () => {
      try {
        const temHardware = await LocalAuthentication.hasHardwareAsync();
        const temBiometriaCadastrada = await LocalAuthentication.isEnrolledAsync();

        if (temHardware && temBiometriaCadastrada) {
          const resultado = await LocalAuthentication.authenticateAsync({
            promptMessage: 'Desbloquear Cofre Clínico',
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

    void solicitarBiometriaInicial();
  }, [isAuthenticated, login, showSplash]);

  useEffect(() => {
    if (showSplash) return;

    const inAuthScreen = segments[0] === 'login';

    if (!isAuthenticated && !inAuthScreen) {
      router.replace('/login');
      return;
    }

    if (isAuthenticated && inAuthScreen) {
      if (tutorialCompleted === null) return;
      router.replace(tutorialCompleted ? '/(tabs)' : '/tutorial');
      return;
    }

    if (isAuthenticated && tutorialCompleted === false && segments[0] !== 'tutorial') {
      router.replace('/tutorial');
    }
  }, [isAuthenticated, router, segments, showSplash, tutorialCompleted]);

  if (showSplash) {
    return <SplashScreenView />;
  }

  return (
    <View style={{ flex: 1 }} onTouchStartCapture={registerUserActivity}>
      <Stack
        screenOptions={{
          headerShown: false,
          headerBackVisible: false,
          headerTintColor: AppPalette.primary,
          headerStyle: { backgroundColor: AppPalette.background },
          headerTitleStyle: { color: AppPalette.text },
          contentStyle: { backgroundColor: AppPalette.background },
          headerLeft: ({ canGoBack }) =>
            canGoBack ? (
              <Pressable
                onPress={() => router.back()}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Voltar"
                style={({ pressed }) => [
                  {
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginLeft: -8,
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <AppIcon name="chevron.left" size={24} color={AppPalette.text} />
              </Pressable>
            ) : null,
        }}
      >
      <Stack.Screen name="login" />
      <Stack.Screen
        name="tutorial"
        options={{
          headerShown: false,
          animation: 'fade',
        }}
      />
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
      <AppLockScreen
        visible={isLocked && isAuthenticated}
        isAuthenticating={isAuthenticating}
        authenticationError={authenticationError}
        onAuthenticate={() => void authenticateToUnlock()}
      />
    </View>
  );
}

export default function RootLayout() {
  ScreenCapture.usePreventScreenCapture('cofre-clinico-global');

  useEffect(() => {
    void clearExportCache();

    if (Platform.OS === 'ios') {
      void ScreenCapture.enableAppSwitcherProtectionAsync(1).catch((error) => {
        console.warn('Não foi possível ativar proteção do App Switcher no iOS:', error);
      });
    }

    return () => {
      if (Platform.OS === 'ios') {
        void ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => undefined);
      }
    };
  }, []);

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
