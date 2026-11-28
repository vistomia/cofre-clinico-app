import { useCallback } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from 'react-native';

import { ClinicalCamera } from '@/components/clinical-camera';
import { usePhotoRepository } from '@/hooks/use-photos';
import { eliminarFoto, salvarFotoAlbum } from '@/services/storage';

export default function AlbumCameraScreen() {
  const { album_id, albumName } = useLocalSearchParams<{
    album_id?: string;
    albumName?: string;
  }>();
  const router = useRouter();
  const photoRepository = usePhotoRepository();

  const albumId = Number(album_id);

  const handleClose = useCallback(() => {
    router.back();
  }, [router]);

  const handlePhotoCaptured = useCallback(
    async (tempUri: string) => {
      if (!Number.isFinite(albumId)) {
        Alert.alert('Erro', 'Álbum inválido. Volte e tente novamente.');
        return;
      }

      let secureUri: string | null = null;

      try {
        // REGRA DE SEGURANÇA (LGPD): move a imagem temporária para o Sandbox privado (FileSystem.documentDirectory).
        secureUri = await salvarFotoAlbum(tempUri, albumId);

        // Persiste a URI segura na tabela photos vinculada ao album_id.
        await photoRepository.create(albumId, secureUri);

        router.back();
      } catch (error) {
        console.error('Erro ao salvar foto clínica no álbum:', error);

        if (secureUri) {
          try {
            await eliminarFoto(secureUri);
          } catch (cleanupError) {
            console.error('Erro ao limpar arquivo órfão:', cleanupError);
          }
        }

        Alert.alert(
          'Erro ao salvar',
          'Não foi possível salvar a foto com segurança no Cofre Clínico.'
        );
      }
    },
    [albumId, photoRepository, router]
  );

  return (
    <ClinicalCamera
      caption={albumName}
      onClose={handleClose}
      onPhotoCaptured={handlePhotoCaptured}
    />
  );
}
