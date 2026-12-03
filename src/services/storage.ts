import * as FileSystem from 'expo-file-system/legacy';

let fileSequence = 0;

function gerarNomeArquivoUnico(prefixo: string): string {
  fileSequence += 1;
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `${prefixo}_${Date.now()}_${fileSequence}_${randomSuffix}.jpg`;
}

async function garantirDiretorio(caminhoDiretorio: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(caminhoDiretorio);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(caminhoDiretorio, { intermediates: true });
  }
}

export async function salvarFotoPaciente(
  tempUri: string,
  pacienteUid: string
): Promise<string> {
  try {
    const pastaPaciente = `${FileSystem.documentDirectory}pacientes/${pacienteUid}/`;
    await garantirDiretorio(pastaPaciente);

    const nomeArquivo = gerarNomeArquivoUnico('lesao');
    const caminhoFinal = `${pastaPaciente}${nomeArquivo}`;

    await FileSystem.moveAsync({
      from: tempUri,
      to: caminhoFinal,
    });

    return caminhoFinal;
  } catch (error) {
    console.error('Erro ao salvar foto no diretório do paciente:', error);
    throw error;
  }
}

export async function salvarFotoRascunho(tempUri: string): Promise<string> {
  try {
    const pastaRascunhos = `${FileSystem.documentDirectory}rascunhos/`;
    await garantirDiretorio(pastaRascunhos);

    const caminhoRascunho = `${pastaRascunhos}${gerarNomeArquivoUnico('temp')}`;

    await FileSystem.moveAsync({
      from: tempUri,
      to: caminhoRascunho,
    });

    return caminhoRascunho;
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
    await garantirDiretorio(pastaPaciente);

    const nomeArquivo = gerarNomeArquivoUnico('lesao');
    const caminhoFinal = `${pastaPaciente}${nomeArquivo}`;

    await FileSystem.moveAsync({
      from: caminhoRascunho,
      to: caminhoFinal,
    });

    return caminhoFinal;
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
    await garantirDiretorio(pastaAlbum);

    const nomeArquivo = gerarNomeArquivoUnico('lesao');
    const caminhoFinal = `${pastaAlbum}${nomeArquivo}`;

    await FileSystem.moveAsync({
      from: tempUri,
      to: caminhoFinal,
    });

    return caminhoFinal;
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
    await garantirDiretorio(pastaAvatares);

    const prefixo = pacienteId !== undefined ? `avatar_${pacienteId}` : 'avatar';
    const nomeArquivo = gerarNomeArquivoUnico(prefixo);
    const caminhoFinal = `${pastaAvatares}${nomeArquivo}`;

    await FileSystem.moveAsync({
      from: tempUri,
      to: caminhoFinal,
    });

    return caminhoFinal;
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