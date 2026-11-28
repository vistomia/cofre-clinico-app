import { useCallback } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Linking } from 'react-native';

/**
 * Garante que o aplicativo possui permissão de uso da câmera antes de abri-la.
 * Se a permissão foi negada permanentemente, oferece um atalho para as Configurações.
 */
export async function ensureCameraPermission(): Promise<boolean> {
  const current = await ImagePicker.getCameraPermissionsAsync();
  if (current.granted) {
    return true;
  }

  if (current.canAskAgain) {
    const requested = await ImagePicker.requestCameraPermissionsAsync();
    if (requested.granted) {
      return true;
    }

    if (!requested.canAskAgain) {
      showBlockedPermissionAlert();
      return false;
    }

    Alert.alert(
      'Permissão necessária',
      'Conceda acesso à câmera para registrar fotos clínicas no cofre.'
    );
    return false;
  }

  showBlockedPermissionAlert();
  return false;
}

function showBlockedPermissionAlert() {
  Alert.alert(
    'Acesso à câmera bloqueado',
    'A permissão da câmera foi desativada. Abra as configurações do aparelho para permitir o uso da câmera pelo Cofre Clínico.',
    [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Abrir Configurações', onPress: () => Linking.openSettings() },
    ]
  );
}

export function useCameraPermissionRequest() {
  return useCallback(() => ensureCameraPermission(), []);
}
