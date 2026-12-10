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
  const shouldAutoPromptOnActiveRef = useRef(false);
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
    const currentAppState = getCurrentAppState();
    appStateRef.current = currentAppState;

    if (
      !isLockedRef.current ||
      currentAppState !== 'active' ||
      isAuthenticatingRef.current
    ) {
      return false;
    }

    isAuthenticatingRef.current = true;
    setIsAuthenticating(true);
    setAuthenticationError(null);

    try {
      const biometricsEnabled = await SecureStore.getItemAsync('use_biometrics');
      if (biometricsEnabled === 'false') {
        setAuthenticationError(
          'A biometria está desativada neste dispositivo. Entre com seu PIN para continuar.'
        );
        return false;
      }

      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();

      if (!hasHardware || !isEnrolled) {
        setAuthenticationError(
          'A biometria está indisponível neste dispositivo. Entre com seu PIN para continuar.'
        );
        return false;
      }

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Desbloquear Cofre Clínico',
        fallbackLabel: 'Usar PIN',
        cancelLabel: 'Cancelar',
      });

      if (!result.success) {
        setAuthenticationError(
          result.error === 'user_cancel' ||
            result.error === 'system_cancel' ||
            result.error === 'app_cancel'
            ? 'Autenticação cancelada. Tente novamente ou use seu PIN.'
            : 'Não foi possível validar a biometria. Tente novamente ou use seu PIN.'
        );
        return false;
      }

      isLockedRef.current = false;
      shouldAutoPromptOnActiveRef.current = false;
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
      shouldAutoPromptOnActiveRef.current = false;
      return clearInactivityTimer;
    }

    const handleAppStateChange = (nextState: AppStateStatus) => {
      const wasActive = appStateRef.current === 'active';
      appStateRef.current = nextState;

      if (nextState !== 'active') {
        clearInactivityTimer();
        if (nextState === 'background' || (wasActive && !isAuthenticatingRef.current)) {
          isLockedRef.current = true;
          shouldAutoPromptOnActiveRef.current = true;
          setAuthenticationError(null);
          lock();
        }
        return;
      }

      if (isLockedRef.current) {
        if (shouldAutoPromptOnActiveRef.current) {
          shouldAutoPromptOnActiveRef.current = false;
          void authenticateToUnlock();
        }
      } else {
        resetInactivityTimer();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    if (isLocked) {
      if (appStateRef.current === 'active') {
        shouldAutoPromptOnActiveRef.current = false;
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
