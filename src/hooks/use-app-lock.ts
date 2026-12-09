import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

import { useAuth } from '@/context/auth-context';

const INACTIVITY_TIMEOUT_MS = 2 * 60 * 1000;

function getCurrentAppState(): AppStateStatus {
  return (AppState.currentState ?? 'active') as AppStateStatus;
}

interface UseAppLockOptions {
  enabled: boolean;
}

export function useAppLock({ enabled }: UseAppLockOptions) {
  const { isLocked, lock, unlock } = useAuth();
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authenticationError, setAuthenticationError] = useState<string | null>(null);
  const appStateRef = useRef<AppStateStatus>(getCurrentAppState());
  const isLockedRef = useRef(isLocked);
  const isAuthenticatingRef = useRef(false);
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isLockedRef.current = isLocked;
  }, [isLocked]);

  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  }, []);

  const authenticateToUnlock = useCallback(async (): Promise<boolean> => {
    if (
      !isLockedRef.current ||
      appStateRef.current !== 'active' ||
      isAuthenticatingRef.current
    ) {
      return false;
    }

    isAuthenticatingRef.current = true;
    setIsAuthenticating(true);
    setAuthenticationError(null);

    try {
      const biometricsEnabled = await SecureStore.getItemAsync('use_biometrics');
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();

      if (biometricsEnabled !== 'true' || !hasHardware || !isEnrolled) {
        setAuthenticationError(
          'A biometria está indisponível neste dispositivo. Entre com seu PIN para continuar.'
        );
        return false;
      }

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Desbloquear Cofre Clínico',
        disableDeviceFallback: true,
        cancelLabel: 'Cancelar',
      });

      if (!result.success) {
        setAuthenticationError('Não foi possível validar a biometria. Tente novamente ou use seu PIN.');
        return false;
      }

      isLockedRef.current = false;
      unlock();
      return true;
    } catch (error) {
      console.error('Falha ao autenticar para desbloquear o aplicativo:', error);
      setAuthenticationError('Ocorreu um erro ao autenticar. Tente novamente ou use seu PIN.');
      return false;
    } finally {
      isAuthenticatingRef.current = false;
      setIsAuthenticating(false);
    }
  }, [unlock]);

  const resetInactivityTimer = useCallback(() => {
    clearInactivityTimer();
    if (!enabled || isLockedRef.current || appStateRef.current !== 'active') return;

    inactivityTimerRef.current = setTimeout(() => {
      isLockedRef.current = true;
      setAuthenticationError(null);
      lock();
    }, INACTIVITY_TIMEOUT_MS);
  }, [clearInactivityTimer, enabled, lock]);

  const registerUserActivity = useCallback(() => {
    resetInactivityTimer();
  }, [resetInactivityTimer]);

  useEffect(() => {
    clearInactivityTimer();

    if (!enabled) {
      appStateRef.current = getCurrentAppState();
      return clearInactivityTimer;
    }

    const handleAppStateChange = (nextState: AppStateStatus) => {
      const wasActive = appStateRef.current === 'active';
      appStateRef.current = nextState;

      if (nextState !== 'active') {
        clearInactivityTimer();
        if (wasActive) {
          isLockedRef.current = true;
          setAuthenticationError(null);
          lock();
        }
        return;
      }

      if (isLockedRef.current) {
        void authenticateToUnlock();
      } else {
        resetInactivityTimer();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    if (isLocked) {
      if (appStateRef.current === 'active') {
        void authenticateToUnlock();
      }
    } else {
      resetInactivityTimer();
    }

    return () => {
      subscription.remove();
      clearInactivityTimer();
    };
  }, [
    authenticateToUnlock,
    clearInactivityTimer,
    enabled,
    isLocked,
    lock,
    resetInactivityTimer,
  ]);

  return {
    isAuthenticating,
    authenticationError,
    authenticateToUnlock,
    registerUserActivity,
  };
}
