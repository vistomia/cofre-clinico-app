import { useCallback, useState } from 'react';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClinicalCamera } from '@/components/clinical-camera';
import { BottomTabInset } from '@/constants/theme';
import { eliminarFoto, salvarFotoRascunho } from '@/services/storage';

export default function CameraScreen() {
  const insets = useSafeAreaInsets();
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handlePhotoCaptured = useCallback((tempUri: string) => {
    setCapturedUri(tempUri);
  }, []);

  const handleDiscard = useCallback(async () => {
    if (isSaving) return;
    const uriToClean = capturedUri;
    setCapturedUri(null);
    if (uriToClean) {
      try {
        await eliminarFoto(uriToClean);
      } catch {
        // Ignora erro caso o arquivo temporário já tenha sido limpo pelo sistema
      }
    }
  }, [capturedUri, isSaving]);

  const handleSaveToVault = useCallback(async () => {
    if (!capturedUri || isSaving) return;

    try {
      setIsSaving(true);
      await salvarFotoRascunho(capturedUri);
      setCapturedUri(null);
      Alert.alert(
        'Salvo no Cofre Clínico',
        'A foto foi movida com segurança para o armazenamento privado do aplicativo (fora da galeria).'
      );
    } catch (error) {
      console.error('Erro ao salvar foto no cofre:', error);
      Alert.alert('Erro', 'Não foi possível salvar a foto no Cofre Clínico.');
    } finally {
      setIsSaving(false);
    }
  }, [capturedUri, isSaving]);

  if (capturedUri) {
    return (
      <View
        style={[
          styles.previewContainer,
          {
            paddingTop: insets.top + 12,
            paddingBottom: Math.max(insets.bottom, 16) + BottomTabInset + 12,
          },
        ]}
      >
        <StatusBar style="light" />

        <View style={styles.previewFrame}>
          <Image source={{ uri: capturedUri }} style={styles.previewImage} contentFit="contain" />
        </View>

        <View style={styles.previewControls}>
          <Pressable
            onPress={handleDiscard}
            disabled={isSaving}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
          >
            <Text style={styles.secondaryButtonText}>Tirar Outra</Text>
          </Pressable>

          <Pressable
            onPress={handleSaveToVault}
            disabled={isSaving}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.primaryButtonText}>Salvar no Cofre</Text>
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <ClinicalCamera
      caption="Câmera Clínica"
      onPhotoCaptured={handlePhotoCaptured}
      bottomOffset={BottomTabInset}
    />
  );
}

const styles = StyleSheet.create({
  previewContainer: {
    flex: 1,
    backgroundColor: '#000000',
    paddingHorizontal: 20,
    justifyContent: 'space-between',
    gap: 16,
  },
  previewFrame: {
    flex: 1,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0d0d0d',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewControls: {
    flexDirection: 'row',
    gap: 12,
  },
  secondaryButton: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  primaryButton: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 14,
    backgroundColor: '#0a7ea4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  buttonPressed: {
    opacity: 0.75,
  },
});
