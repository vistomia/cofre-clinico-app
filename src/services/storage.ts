import { randomUUID } from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';

import { encryptImageFile, isEncryptedImageUri } from './image-encryption';

async function garantirDiretorio(caminhoDiretorio: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(caminhoDiretorio);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(caminhoDiretorio, { intermediates: true });
  }
}

function gerarNomeArquivoUnico(prefixo: string): string {
  return `${prefixo}_${randomUUID()}.jpg.enc1`;
}

async function salvarImagemCriptografada(tempUri: string, diretorio: string, prefixo: string) {
  if (!FileSystem.documentDirectory) {
    throw new Error('Diretório privado do aplicativo indisponível.');
  }

  await garantirDiretorio(diretorio);
  const caminhoFinal = `${diretorio}${gerarNomeArquivoUnico(prefixo)}`;

  try {
    await encryptImageFile(tempUri, caminhoFinal);
    await FileSystem.deleteAsync(tempUri, { idempotent: true });
    return caminhoFinal;
  } catch (error) {
    await FileSystem.deleteAsync(caminhoFinal, { idempotent: true }).catch(() => undefined);
    throw error;
  }
}

export async function salvarFotoPaciente(
  tempUri: string,
  pacienteUid: string
): Promise<string> {
  try {
    const pastaPaciente = `${FileSystem.documentDirectory}pacientes/${pacienteUid}/`;
    return await salvarImagemCriptografada(tempUri, pastaPaciente, 'lesao');
  } catch (error) {
    console.error('Erro ao salvar foto no diretório do paciente:', error);
    throw error;
  }
}

export async function salvarFotoRascunho(tempUri: string): Promise<string> {
  try {
    const pastaRascunhos = `${FileSystem.documentDirectory}rascunhos/`;
    return await salvarImagemCriptografada(tempUri, pastaRascunhos, 'rascunho');
  } catch (error) {
    console.error('Erro ao salvar foto no diretório de rascunhos:', error);
    throw error;
  }
}

export async function vincularRascunhoAoPaciente(
  caminhoRascunho: string,
  pacienteUid: string
): Promise<string> {
  try {
    const pastaPaciente = `${FileSystem.documentDirectory}pacientes/${pacienteUid}/`;
    if (!FileSystem.documentDirectory) {
      throw new Error('Diretório privado do aplicativo indisponível.');
    }
    await garantirDiretorio(pastaPaciente);

    if (isEncryptedImageUri(caminhoRascunho)) {
      const caminhoFinal = `${pastaPaciente}${gerarNomeArquivoUnico('lesao')}`;
      await FileSystem.moveAsync({ from: caminhoRascunho, to: caminhoFinal });
      return caminhoFinal;
    }

    return await salvarImagemCriptografada(caminhoRascunho, pastaPaciente, 'lesao');
  } catch (error) {
    console.error('Erro ao vincular foto de rascunho ao paciente:', error);
    throw error;
  }
}

export async function salvarFotoAlbum(
  tempUri: string,
  albumId: number | string
): Promise<string> {
  try {
    if (!FileSystem.documentDirectory) {
      throw new Error('Diretório seguro do aplicativo indisponível.');
    }

    const pastaAlbum = `${FileSystem.documentDirectory}albuns/${albumId}/`;
    return await salvarImagemCriptografada(tempUri, pastaAlbum, 'lesao');
  } catch (error) {
    console.error('Erro ao salvar foto no diretório seguro do álbum:', error);
    throw error;
  }
}

export async function salvarAvatarPaciente(
  tempUri: string,
  pacienteId?: number | string
): Promise<string> {
  try {
    if (!FileSystem.documentDirectory) {
      throw new Error('Diretório seguro do aplicativo indisponível.');
    }

    const pastaAvatares = `${FileSystem.documentDirectory}avatares/`;
    const prefixo = pacienteId !== undefined ? `avatar_${pacienteId}` : 'avatar';
    return await salvarImagemCriptografada(tempUri, pastaAvatares, prefixo);
  } catch (error) {
    console.error('Erro ao salvar foto de perfil do paciente:', error);
    throw error;
  }
}

export async function obterTamanhoFoto(caminhoArquivo: string): Promise<number | null> {
  try {
    const info = await FileSystem.getInfoAsync(caminhoArquivo);
    if (info.exists && 'size' in info && typeof info.size === 'number') {
      return info.size;
    }
    return null;
  } catch (error) {
    console.error('Erro ao obter tamanho da foto:', error);
    return null;
  }
}

export async function eliminarFoto(caminhoArquivo: string): Promise<void> {
  try {
    const info = await FileSystem.getInfoAsync(caminhoArquivo);
    if (info.exists) {
      await FileSystem.deleteAsync(caminhoArquivo, { idempotent: true });
    }
  } catch (error) {
    console.error('Erro ao eliminar foto do armazenamento:', error);
    throw error;
  }
}