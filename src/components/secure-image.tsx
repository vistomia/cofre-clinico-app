import { Image, type ImageProps } from 'expo-image';
import { useEffect, useState } from 'react';

import { getDecryptedImageUri, isEncryptedImageUri } from '@/services/image-encryption';

interface SecureImageProps extends Omit<ImageProps, 'source'> {
  uri: string | null | undefined;
}

export function SecureImage({ uri, ...imageProps }: SecureImageProps) {
  const [loadedImage, setLoadedImage] = useState<{ uri: string; sourceUri: string } | null>(null);

  useEffect(() => {
    let isActive = true;

    if (!uri) return () => { isActive = false; };

    void getDecryptedImageUri(uri)
      .then((decryptedUri) => {
        if (isActive) setLoadedImage({ uri, sourceUri: decryptedUri });
      })
      .catch((error: unknown) => {
        console.error('Não foi possível abrir uma imagem protegida:', error);
      });

    return () => {
      isActive = false;
    };
  }, [uri]);

  const sourceUri = loadedImage && loadedImage.uri === uri ? loadedImage.sourceUri : null;
  if (!sourceUri) return null;

  return (
    <Image
      {...imageProps}
      source={{ uri: sourceUri }}
      cachePolicy={uri && isEncryptedImageUri(uri) ? 'memory' : imageProps.cachePolicy}
    />
  );
}