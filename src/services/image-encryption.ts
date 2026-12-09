import {
    AESEncryptionKey,
    AESSealedData,
    aesDecryptAsync,
    aesEncryptAsync,
    randomUUID,
} from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

const IMAGE_KEY_NAME = 'clinical_image_encryption_key';
const LEGACY_ENCRYPTED_IMAGE_SUFFIX = '.enc';
const VERSIONED_ENCRYPTED_IMAGE_SUFFIX = '.enc1';
const VERSIONED_IMAGE_HEADER = 'COFRE-IMAGE-V1\n';
const VERSIONED_IMAGE_ADDITIONAL_DATA = new Uint8Array([
  0x43, 0x6f, 0x66, 0x72, 0x65, 0x43, 0x6c, 0x69, 0x6e, 0x69, 0x63, 0x6f,
  0x3a, 0x69, 0x6d, 0x61, 0x67, 0x65, 0x3a, 0x76, 0x31,
]);

let imageKeyPromise: Promise<AESEncryptionKey> | null = null;

export function isEncryptedImageUri(uri: string): boolean {
  return (
    uri.endsWith(LEGACY_ENCRYPTED_IMAGE_SUFFIX) ||
    uri.endsWith(VERSIONED_ENCRYPTED_IMAGE_SUFFIX)
  );
}

async function getImageEncryptionKey(createIfMissing: boolean): Promise<AESEncryptionKey> {
  if (Platform.OS === 'web') {
    throw new Error('O armazenamento seguro de imagens está disponível somente no app mobile.');
  }

  if (!imageKeyPromise) {
    imageKeyPromise = (async () => {
      const savedKey = await SecureStore.getItemAsync(IMAGE_KEY_NAME);
      if (savedKey) {
        return AESEncryptionKey.import(savedKey, 'base64');
      }

      if (!createIfMissing) {
        throw new Error('A chave de criptografia das imagens não está disponível.');
      }

      const generatedKey = await AESEncryptionKey.generate(256);
      const encodedKey = await generatedKey.encoded('base64');
      await SecureStore.setItemAsync(IMAGE_KEY_NAME, encodedKey);
      return generatedKey;
    })().catch((error: unknown) => {
      imageKeyPromise = null;
      throw error;
    });
  }

  return imageKeyPromise;
}

async function writeEncryptedImage(
  sourceUri: string,
  destinationUri: string,
  key: AESEncryptionKey
): Promise<void> {
  const imageBase64 = await FileSystem.readAsStringAsync(sourceUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const sealedImage = await aesEncryptAsync(imageBase64, key, {
    additionalData: VERSIONED_IMAGE_ADDITIONAL_DATA,
  });
  const encryptedBase64 = await sealedImage.combined('base64');

  if (typeof encryptedBase64 !== 'string') {
    throw new Error('Não foi possível codificar a imagem criptografada.');
  }

  await FileSystem.writeAsStringAsync(
    destinationUri,
    `${VERSIONED_IMAGE_HEADER}${encryptedBase64}`
  );
}

export async function encryptImageFile(sourceUri: string, destinationUri: string): Promise<void> {
  const key = await getImageEncryptionKey(true);
  await writeEncryptedImage(sourceUri, destinationUri, key);
}

export async function getDecryptedImageUri(uri: string): Promise<string> {
  if (!isEncryptedImageUri(uri)) return uri;

  const isVersioned = uri.endsWith(VERSIONED_ENCRYPTED_IMAGE_SUFFIX);
  let encryptedBase64: string;
  if (isVersioned) {
    const fileContents = await FileSystem.readAsStringAsync(uri);
    if (!fileContents.startsWith(VERSIONED_IMAGE_HEADER)) {
      throw new Error('O arquivo de imagem protegida tem uma versão inválida.');
    }
    encryptedBase64 = fileContents.slice(VERSIONED_IMAGE_HEADER.length);
  } else {
    encryptedBase64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  }

  const sealedImage = AESSealedData.fromCombined(encryptedBase64);
  const decryptedBase64 = await aesDecryptAsync(
    sealedImage,
    await getImageEncryptionKey(false),
    {
      output: 'base64',
      ...(isVersioned ? { additionalData: VERSIONED_IMAGE_ADDITIONAL_DATA } : {}),
    }
  );

  if (typeof decryptedBase64 !== 'string') {
    throw new Error('Não foi possível descriptografar a imagem.');
  }

  return `data:image/jpeg;base64,${decryptedBase64}`;
}

export async function runImageEncryptionSelfTest(): Promise<'aes-only' | 'file-and-aes'> {
  const testBytes = new Uint8Array([0x43, 0x6f, 0x66, 0x72, 0x65, 0x00, 0xff]);
  const testKey = await AESEncryptionKey.generate(256);
  const sealed = await aesEncryptAsync(testBytes, testKey, {
    additionalData: VERSIONED_IMAGE_ADDITIONAL_DATA,
  });
  const decrypted = await aesDecryptAsync(sealed, testKey, {
    additionalData: VERSIONED_IMAGE_ADDITIONAL_DATA,
  });

  if (
    !(decrypted instanceof Uint8Array) ||
    decrypted.length !== testBytes.length ||
    testBytes.some((value, index) => value !== decrypted[index])
  ) {
    throw new Error('AES-GCM não recuperou os bytes originais.');
  }

  const combined = await sealed.combined();
  if (typeof combined === 'string') {
    throw new Error('AES-GCM retornou um formato inesperado para o teste de integridade.');
  }
  const tampered = new Uint8Array(combined);
  tampered[tampered.length - 1] ^= 1;

  let tamperingRejected = false;
  try {
    await aesDecryptAsync(AESSealedData.fromCombined(tampered), testKey, {
      additionalData: VERSIONED_IMAGE_ADDITIONAL_DATA,
    });
  } catch {
    tamperingRejected = true;
  }
  if (!tamperingRejected) {
    throw new Error('AES-GCM aceitou dados adulterados.');
  }

  if (Platform.OS === 'web') return 'aes-only';

  const sourceUri = `${FileSystem.cacheDirectory}privacy-test-${randomUUID()}.jpg`;
  const encryptedUri = `${sourceUri}${VERSIONED_ENCRYPTED_IMAGE_SUFFIX}`;
  const legacyUri = `${sourceUri}.legacy${LEGACY_ENCRYPTED_IMAGE_SUFFIX}`;
  const sourceBase64 = 'AQIDBA==';

  try {
    await FileSystem.writeAsStringAsync(sourceUri, sourceBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    await encryptImageFile(sourceUri, encryptedUri);

    const encryptedContents = await FileSystem.readAsStringAsync(encryptedUri);
    if (!encryptedContents.startsWith(VERSIONED_IMAGE_HEADER)) {
      throw new Error('O arquivo de teste foi gravado sem criptografia.');
    }

    const decryptedUri = await getDecryptedImageUri(encryptedUri);
    if (decryptedUri !== `data:image/jpeg;base64,${sourceBase64}`) {
      throw new Error('A leitura do arquivo protegido não recuperou os bytes originais.');
    }

    const legacySealed = await aesEncryptAsync(sourceBase64, await getImageEncryptionKey(true));
    const legacyCombined = await legacySealed.combined('base64');
    if (typeof legacyCombined !== 'string') {
      throw new Error('Não foi possível gerar o arquivo legado do autoteste.');
    }
    await FileSystem.writeAsStringAsync(legacyUri, legacyCombined, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const legacyDecryptedUri = await getDecryptedImageUri(legacyUri);
    if (legacyDecryptedUri !== `data:image/jpeg;base64,${sourceBase64}`) {
      throw new Error('A leitura do formato legado não recuperou os bytes originais.');
    }

    return 'file-and-aes';
  } finally {
    await Promise.all([
      FileSystem.deleteAsync(sourceUri, { idempotent: true }),
      FileSystem.deleteAsync(encryptedUri, { idempotent: true }),
      FileSystem.deleteAsync(legacyUri, { idempotent: true }),
    ]);
  }
}

export async function migrateLegacyImages(db: SQLiteDatabase): Promise<void> {
  if (Platform.OS === 'web') return;

  const [photos, avatars] = await Promise.all([
    db.getAllAsync<{ id: number; uri: string }>('SELECT id, uri FROM photos'),
    db.getAllAsync<{ id: number; uri: string }>(
      'SELECT id, avatar_uri AS uri FROM patients WHERE avatar_uri IS NOT NULL'
    ),
  ]);
  const allUris = [...photos, ...avatars].map((row) => row.uri);
  if (allUris.some(isEncryptedImageUri)) {
    await getImageEncryptionKey(false);
  }
  const legacyUris = Array.from(
    new Set(allUris.filter((uri) => !isEncryptedImageUri(uri)))
  );

  if (legacyUris.length === 0) return;

  const key = await getImageEncryptionKey(true);

  for (const uri of legacyUris) {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) continue;

    const encryptedUri = `${uri}${VERSIONED_ENCRYPTED_IMAGE_SUFFIX}`;
    await writeEncryptedImage(uri, encryptedUri, key);

    try {
      await db.withTransactionAsync(async () => {
        await db.runAsync('UPDATE photos SET uri = ? WHERE uri = ?', [encryptedUri, uri]);
        await db.runAsync('UPDATE patients SET avatar_uri = ? WHERE avatar_uri = ?', [
          encryptedUri,
          uri,
        ]);
      });
    } catch (error) {
      await FileSystem.deleteAsync(encryptedUri, { idempotent: true }).catch(() => undefined);
      throw error;
    }

    try {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    } catch (error) {
      try {
        await db.withTransactionAsync(async () => {
          await db.runAsync('UPDATE photos SET uri = ? WHERE uri = ?', [uri, encryptedUri]);
          await db.runAsync('UPDATE patients SET avatar_uri = ? WHERE avatar_uri = ?', [
            uri,
            encryptedUri,
          ]);
        });
        await FileSystem.deleteAsync(encryptedUri, { idempotent: true });
      } catch (rollbackError) {
        console.error('Falha ao reverter a migração de uma imagem antiga:', rollbackError);
      }
      throw error;
    }
  }
}