# Documento de Arquitetura — Cofre Clínico

## 1. Visão Geral do Projeto

O **Cofre Clínico** (`com.vistomia.cofreclinicoapp`) é um aplicativo móvel **offline-first** desenvolvido em **React Native + Expo (SDK 58)** com **TypeScript** e **Expo Router**, voltado para profissionais da saúde (como dermatologistas e especialistas em acompanhamento de feridas/lesões) que precisam capturar, organizar, anotar e compartilhar fotografias clínicas sensíveis em conformidade com boas práticas de privacidade (LGPD).

### Problema Resolvido
Na rotina clínica, é comum que fotografias de evolução de lesões fiquem misturadas na galeria pública do smartphone, sujeitas a sincronização automática em nuvem pessoal, visualização acidental por terceiros e perda de contexto clínico. O Cofre Clínico elimina esse risco isolando mídias, prontuários e marcações dentro do ambiente privado do aplicativo.

### Stack Tecnológica e Organização Arquitetural (MVVM)
O projeto adota uma arquitetura baseada em **MVVM (Model–View–ViewModel)** combinada com **Repository Pattern** para acesso a dados:

| Camada | Diretório | Responsabilidade |
| :--- | :--- | :--- |
| **View (Telas e UI)** | `src/app/`, `src/components/` | Roteamento baseado em arquivos (`expo-router`), telas, câmera clínica, visualizador com zoom/marcações e modais de exportação. |
| **ViewModel (Estado e Hooks)** | `src/hooks/`, `src/context/` | Gerenciamento de estado de autenticação (`AuthContext`), captura em lote (`BatchCaptureContext`), bloqueio automático (`useAppLock`) e hooks de domínio (`usePatients`, `useAlbums`, `usePhotos`, `usePhotoAnnotations`). |
| **Services (Infraestrutura)** | `src/services/` | Manipulação de arquivos no sandbox (`storage.ts`), métricas de disco (`storage-metrics.ts`), compartilhamento externo (`share-photo.ts`) e motor criptográfico de PDF (`pdf-generator.ts`). |
| **Model (Persistência)** | `src/database/` | Banco relacional **SQLite** (`expo-sqlite`) em modo `WAL` com integridade referencial (`PRAGMA foreign_keys = ON`), migrações versionadas (`migrations.ts`) e repositórios tipados. |

```mermaid
flowchart TB
    subgraph ANDROID["Guarda-Chuva: Android Application Sandbox (UID isolado + SELinux + FBE)"]
        subgraph APP["Cofre Clínico (com.vistomia.cofreclinicoapp)"]
            UI["Views & Componentes (src/app, src/components)"]
            VM["Hooks & Contextos (useAppLock, AuthContext, BatchCapture)"]
            REPO["Repositórios SQLite (src/database/repositories)"]
            STORE["SecureStore / Android Keystore (PIN, Registro, Biometria)"]
            DB[("SQLite WAL: cofre_clinico.db")]
            FS[("Armazenamento Privado: FileSystem.documentDirectory\nalbuns/ | avatares/ | pacientes/ | rascunhos/")]
            CACHE[("Cache Temporário: FileSystem.cacheDirectory/exports/")]
        end

        UI --> VM
        VM --> REPO
        VM --> STORE
        REPO --> DB
        VM --> FS
        FS -. "Cópia temporária (Normal)" .-> CACHE
        FS -. "Leitura + Criptografia AES-128-CBC (PDF)" .-> CACHE
    end

    CACHE ==>|"FRONTEIRA DE SAÍDA\nexpo-sharing (FileProvider content:// URI)"| EXT["Apps Externos (WhatsApp, E-mail, Drive, Leitor PDF)"]
    UI -.->|"FRONTEIRA DE LINK\nLinking.openURL (apenas telefone)"| WA["WhatsApp (sem mídia)"]
```

---

## 2. O Sandbox do Android como "Guarda-Chuva" de Segurança

Todo o núcleo operacional do Cofre Clínico é protegido pelo **Android Application Sandbox**, que atua como um **guarda-chuva de isolamento fornecido pelo próprio sistema operacional** para todos os dados em repouso e em execução dentro do aplicativo:

1. **Isolamento de Processo e Usuário (Linux UID)**:
   Na instalação, o Android atribui ao pacote `com.vistomia.cofreclinicoapp` um UID (User ID) exclusivo no kernel Linux. Todo o diretório privado da aplicação (`/data/user/0/com.vistomia.cofreclinicoapp/`) recebe permissões POSIX restritas ao próprio processo. Nenhum outro aplicativo instalado consegue listar, ler ou alterar esses arquivos.
2. **Controle de Acesso Mandatório (SELinux)**:
   Mesmo que outro aplicativo descubra um caminho absoluto dentro de `FileSystem.documentDirectory` ou `SQLite/cofre_clinico.db`, políticas SELinux bloqueiam a chamada de sistema no kernel.
3. **Criptografia de Armazenamento do Sistema (FBE — File-Based Encryption)**:
   Em dispositivos Android modernos, o armazenamento interno privado é criptografado em repouso por chaves vinculadas às credenciais de desbloqueio do aparelho.
4. **Invisibilidade na Galeria Pública (MediaStore)**:
   Todas as fotos são salvas exclusivamente em `FileSystem.documentDirectory` (`albuns/`, `avatares/`, `pacientes/`, `rascunhos/`). Esse diretório **não é indexado pelo MediaStore** do Android, garantindo que imagens clínicas jamais apareçam na galeria comum, no Google Fotos ou em seletores de mídia. Além disso, o `app.json` mantém `photosPermission: false` e no `expo-camera`.
5. **Bloqueio de Android Auto Backup e Transferência entre Dispositivos (`plugins/with-android-security.js`)**:
   Por padrão, o Android pode enviar `documentDirectory` e o banco SQLite para o backup automático em nuvem (Google Drive pessoal) ou copiá-los em transferências cabo/Wi-Fi entre aparelhos. O Config Plugin `./plugins/with-android-security` (registrado em `app.json`) força no `AndroidManifest.xml`:
   - `android:allowBackup="false"` (com `tools:replace` impedindo que bibliotecas AAR sobrescrevam a flag);
   - `android:fullBackupContent="@xml/cofre_clinico_backup_rules"` (Android 6–11) excluindo todos os domínios (`root`, `file`, `database`, `sharedpref`, `external`);
   - `android:dataExtractionRules="@xml/cofre_clinico_data_extraction_rules"` (Android 12+) excluindo todos os domínios tanto de `<cloud-backup>` quanto de `<device-transfer>`.
6. **Proteção contra Print, Gravação de Tela e Miniatura do App Switcher (`FLAG_SECURE`)**:
   Em `src/app/_layout.tsx`, o aplicativo ativa globalmente `ScreenCapture.usePreventScreenCapture('cofre-clinico-global')` (`expo-screen-capture`), aplicando `WindowManager.LayoutParams.FLAG_SECURE` na `Activity` do Android desde o carregamento inicial. Isso impede capturas de tela, bloqueia gravações/projeções de tela e faz o Android renderizar uma miniatura em branco no seletor de aplicativos recentes (Recents), eliminando o risco de vazamento visual antes da tela de bloqueio ser renderizada. No iOS, `ScreenCapture.enableAppSwitcherProtectionAsync(1)` aplica desfoque de privacidade na miniatura do App Switcher.
7. **Defesa em Profundidade**:
   Sobre a proteção do sandbox do Android, o aplicativo adiciona controles internos de acesso e descarte:
   - **Acesso exclusivamente biométrico (`src/app/login.tsx`)**: a entrada no cofre exige validação biométrica nativa (`expo-local-authentication`), sem telas de login por nome/PIN em texto.
   - **Bloqueio de Sessão (`src/hooks/use-app-lock.ts`)**: trava automaticamente a interface sempre que o app entra em segundo plano (`AppState !== 'active'`) ou após **2 minutos de inatividade** (`INACTIVITY_TIMEOUT_MS = 2 * 60 * 1000`), exigindo desbloqueio biométrico nativo e disparando a limpeza do cache temporário de exportação.
   - **Wipeout Total (`src/services/wipeout.ts`)**: permite apagar de forma irreversível todas as tabelas SQLite (com `PRAGMA wal_checkpoint(TRUNCATE)` e `VACUUM`), diretórios privados de mídia, caches temporários e chaves residuais do `SecureStore`.
   - **Operação local**: o banco `cofre_clinico.db` e as mídias nunca trafegam por servidores externos automaticamente.

> **Princípio Arquitetural Central:** enquanto os dados permanecem dentro do aplicativo, o **sandbox do Android provê a proteção** (isolamento de disco, banco SQLite, avatares, lixeira e metadados). Portanto, o ponto crítico de engenharia de segurança está exatamente **nas fronteiras onde informações atravessam o ambiente externo**.

---

## 3. Fronteiras do Código com o Exterior do Aplicativo

As fronteiras do aplicativo correspondem aos pontos exatos do código onde dados entram no cofre ou **saem do sandbox do Android** para outros aplicativos do sistema.

### 3.1. Fronteira de Entrada: Captura Clínica Direto para o Sandbox

Ao fotografar uma lesão pela câmera interna (`ClinicalCamera`), a imagem nasce em um caminho temporário e é imediatamente movida (`FileSystem.moveAsync`) para o diretório privado do álbum em `FileSystem.documentDirectory`, sem jamais passar pela galeria pública:

```ts
// src/services/storage.ts
export async function salvarFotoAlbum(
  tempUri: string,
  albumId: number | string
): Promise<string> {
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
}
```

Em caso de falha parcial durante o salvamento em lote (`src/context/batch-capture-context.tsx`), o aplicativo realiza *rollback* tanto no banco SQLite (`photoRepository.discard`) quanto no sistema de arquivos (`cleanupTempPhotoUri`), evitando arquivos órfãos.

---

### 3.2. Fronteira de Saída — Compartilhamento Normal (Imagem Original)

O compartilhamento normal permite enviar uma ou mais imagens originais diretamente para outro aplicativo escolhido pelo usuário através da *Share Sheet* nativa (`expo-sharing`).

#### Como a fronteira funciona tecnicamente
1. **Higienização prévia e pós-compartilhamento (`clearExportCache` / `scheduleExportCacheCleanup`)**: remove `${FileSystem.cacheDirectory}exports/` antes de cada nova exportação, no bloco `finally` após `Sharing.shareAsync` (imediata no iOS; no Android, ao retornar para `AppState === 'active'` ou após um curto timeout de segurança para não interromper a leitura do `FileProvider` pelo app receptor), sempre que o app é bloqueado pelo `useAppLock` (`clearExportCacheOnAppLock`) e também na inicialização do app (`src/app/_layout.tsx`). Isso garante que cópias em texto claro nunca permaneçam indefinidamente em cache.
2. **Sanitização Lossless de Metadados EXIF/GPS (`src/services/image-sanitizer.ts`)**: antes de gravar a cópia no cache temporário, `prepareExportFile` passa os bytes da imagem por `stripImageMetadata`, que remove sem recompressão segmentos `APP1` (EXIF, XMP, modelo do aparelho, data/hora exata, coordenadas GPS e miniatura embutida), `APP3..APP13` (IPTC/Photoshop/MakerNotes), `COM` (comentários) e dados residuais após `EOI` em arquivos JPEG — bem como chunks `eXIf`, `tEXt`, `iTXt`, `zTXt` e `tIME` em PNG. Quando a imagem depende de rotação EXIF (`Orientation` 2–8), injeta apenas um segmento `APP1` sintético mínimo (36 bytes) contendo exclusivamente a tag `0x0112` (Orientation), sem qualquer dado identificável.
3. **Staging isolado no Cache (`prepareExportFile`)**: em vez de expor o caminho interno em `documentDirectory`, a imagem sanitizada é gravada em `cacheDirectory/exports/` com nome neutro (`cofre_clinico_<slug_album>_<AAAAMMDD_HHMM>_<id>.<ext>`), sem vazar identificadores internos de diretório.
4. **Travessia controlada via `FileProvider` (`Sharing.shareAsync`)**: no Android, o módulo `expo-sharing` não entrega um `file://` bruto ao aplicativo receptor (o que seria bloqueado por `FileUriExposedException` e violaria o sandbox). Ele encapsula o arquivo em um `content://` URI mediado por `FileProvider` com permissão temporária `FLAG_GRANT_READ_URI_PERMISSION`, restrita apenas ao app escolhido pelo profissional.
5. **Risco assumido após a fronteira**: nesse modo, o arquivo exportado é uma imagem em texto claro (porém livre de metadados EXIF/GPS); assim que recebido pelo aplicativo externo, sai do guarda-chuva do Cofre Clínico.

#### Código-fonte (`src/services/share-photo.ts`)

```ts
// src/services/share-photo.ts
const EXPORT_CACHE_SUBDIR = 'exports/';

export async function clearExportCache(): Promise<void> {
  cancelScheduledExportCacheCleanup();
  if (!FileSystem.cacheDirectory) return;
  const exportDir = `${FileSystem.cacheDirectory}${EXPORT_CACHE_SUBDIR}`;
  try {
    const info = await FileSystem.getInfoAsync(exportDir);
    if (info.exists) {
      await FileSystem.deleteAsync(exportDir, { idempotent: true });
    }
  } catch {
    // Falha ao limpar cache anterior não deve impedir o fluxo do aplicativo.
  }
}

async function prepareExportFile(
  photo: Photo,
  context?: SharePhotoContext
): Promise<{ uri: string; mimeType: string; uti: string }> {
  const sourceInfo = await FileSystem.getInfoAsync(photo.uri);
  if (!sourceInfo.exists) {
    throw new Error('O arquivo desta imagem não foi encontrado no armazenamento seguro.');
  }

  const format = resolveImageFormat(photo.uri);
  if (!FileSystem.cacheDirectory) {
    return { uri: photo.uri, mimeType: format.mimeType, uti: format.uti };
  }

  const exportDir = `${FileSystem.cacheDirectory}${EXPORT_CACHE_SUBDIR}`;
  await FileSystem.makeDirectoryAsync(exportDir, { intermediates: true });

  const parts = ['cofre_clinico'];
  const albumSlug = context?.albumName ? sanitizeFileSegment(context.albumName) : '';
  if (albumSlug) {
    parts.push(albumSlug);
  }
  parts.push(formatDateSegment(photo.createdAt));
  parts.push(String(photo.id));

  const targetUri = `${exportDir}${parts.join('_')}.${format.extension}`;
  if (format.extension === 'jpg' || format.extension === 'png') {
    const rawBase64 = await FileSystem.readAsStringAsync(photo.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const sanitizedBytes = stripImageMetadata(base64ToBytes(rawBase64));
    await FileSystem.writeAsStringAsync(targetUri, bytesToBase64(sanitizedBytes), {
      encoding: FileSystem.EncodingType.Base64,
    });
  } else {
    await FileSystem.copyAsync({ from: photo.uri, to: targetUri });
  }

  return { uri: targetUri, mimeType: format.mimeType, uti: format.uti };
}

export async function shareClinicalPhoto(
  photo: Photo,
  context?: SharePhotoContext
): Promise<void> {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('O compartilhamento de imagens não está disponível neste dispositivo.');
  }

  activeShareOperations += 1;
  try {
    await clearExportCache();
    const prepared = await prepareExportFile(photo, context);

    const dialogTitle = context?.albumName
      ? `Compartilhar imagem • ${context.albumName}`
      : 'Compartilhar imagem clínica';

    await Sharing.shareAsync(prepared.uri, {
      mimeType: prepared.mimeType,
      UTI: prepared.uti,
      dialogTitle,
    });
  } finally {
    activeShareOperations = Math.max(0, activeShareOperations - 1);
    if (activeShareOperations === 0) {
      scheduleExportCacheCleanup();
    }
  }
}
```

Para múltiplas imagens, `shareClinicalPhotos` itera sequencialmente sobre o array de fotos selecionadas, preparando e compartilhando cada item individualmente via `Sharing.shareAsync`.

---

### 3.3. Fronteira de Saída — Compartilhamento Seguro com Senha (PDF Criptografado com AES-128-CBC)

Para estender a confidencialidade **para além do guarda-chuva do sandbox do Android**, o Cofre Clínico implementa um pipeline completo de exportação em **PDF 1.6 criptografado com AES-128-CBC**, conforme a especificação **ISO 32000-1 (Standard Security Handler `V=4`, `R=4`, `/CFM /AESV2`)**.

Todo o processo ocorre **localmente em memória**, em **TypeScript puro** (`src/services/pdf-generator.ts`), sem dependências nativas externas, sem DOM e sem envio de fotos para servidores de terceiros.

> **Política de Senha Forte e Endurecimento Criptográfico (`V=4`, `R=4`)**: como a derivação de chave da Revisão 4 (ISO 32000-1) utiliza 50 rodadas de MD5 — algoritmo rápido para ataques de força bruta offline em GPU caso a senha seja curta ou apenas numérica —, o aplicativo impõe uma **política mínima obrigatória** tanto na interface (`src/components/share-export-modal.tsx`) quanto no serviço (`evaluatePdfPassword` em `src/services/share-photo.ts`): **mínimo de 8 caracteres contendo letras e números**. Além disso, todas as imagens passam por `stripImageMetadata` antes de serem embutidas no PDF, e recomenda-se como evolução futura a migração do handler para **PDF 2.0 (`V=5`, `R=6`, AES-256 com SHA-256)**.

```mermaid
sequenceDiagram
    participant UI as ShareExportModal
    participant SP as share-photo.ts
    participant FS as Sandbox (documentDirectory)
    participant PDF as pdf-generator.ts (AES-128-CBC)
    participant OS as Android Share Sheet (expo-sharing)

    UI->>SP: shareClinicalPhotosAsProtectedPdf(photos, password, context)
    loop Para cada foto selecionada
        SP->>FS: readAsStringAsync(photo.uri, Base64)
        FS-->>SP: bytes JPEG (Uint8Array)
    end
    SP->>PDF: generateEncryptedClinicalPdf({ photos, userPassword, metadados })
    PDF->>PDF: 1. Gera fileId (16B CSPRNG) e deriva /O, fileKey (128b), /U
    PDF->>PDF: 2. Monta layout A4 + metadados + anotações (WinAnsi)
    PDF->>PDF: 3. Deriva chave AES por objeto (MD5(fileKey || objNum || genNum || "sAlT"))
    PDF->>PDF: 4. Criptografa /Info, streams de página e JPEGs com AES-128-CBC + IV 16B + PKCS#7
    PDF->>PDF: 5. Serializa PDF 1.6 + dicionário /Encrypt + tabela xref
    PDF-->>SP: pdfBytes (Uint8Array)
    SP->>SP: clearExportCache() + grava .pdf em cacheDirectory/exports/
    SP->>OS: Sharing.shareAsync(targetUri, mimeType: 'application/pdf')
    SP->>SP: finally: scheduleExportCacheCleanup()
```

#### Etapa 1: Orquestração da leitura, geração e exportação (`src/services/share-photo.ts`)

A função `shareClinicalPhotosAsProtectedPdf` lê os arquivos diretamente do sandbox privado em Base64, converte para `Uint8Array`, injeta os metadados clínicos e anotações de cada foto, gera o binário PDF já criptografado e só então grava o resultado no diretório temporário de exportação:

```ts
// src/services/share-photo.ts
export async function shareClinicalPhotosAsProtectedPdf(
  photos: Photo[],
  password: string,
  context?: SharePhotoContext
): Promise<void> {
  if (photos.length === 0) {
    throw new Error('Selecione ao menos uma foto para gerar o PDF.');
  }

  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('O compartilhamento de arquivos não está disponível neste dispositivo.');
  }

  if (!FileSystem.cacheDirectory) {
    throw new Error('Diretório temporário indisponível para gerar o PDF.');
  }

  const pdfPhotos: ClinicalPdfPhotoInput[] = [];
  for (const photo of photos) {
    const info = await FileSystem.getInfoAsync(photo.uri);
    if (!info.exists) {
      throw new Error('Um dos arquivos de imagem não foi encontrado no armazenamento seguro.');
    }

    const base64Data = await FileSystem.readAsStringAsync(photo.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const photoAnnotations = context?.annotationsByPhoto?.[photo.id]?.map((item) => ({
      name: item.name,
      measurement: item.measurement,
    }));

    pdfPhotos.push({
      id: photo.id,
      jpegBytes: base64ToBytes(base64Data),
      createdAtLabel: formatPtBrTimestamp(photo.createdAt),
      description: photo.description,
      woundSize: photo.woundSize,
      annotations: photoAnnotations,
      fallbackWidth: photo.width,
      fallbackHeight: photo.height,
    });
  }

  const pdfBytes = generateEncryptedClinicalPdf({
    title: context?.albumName
      ? `Cofre Clínico - ${context.albumName}`
      : 'Cofre Clínico - Registro Fotográfico',
    patientName: context?.patientName,
    albumName: context?.albumName,
    exportedAtLabel: formatPtBrTimestamp(new Date()),
    userPassword: password,
    photos: pdfPhotos,
  });

  await clearPreviousExports();
  const exportDir = `${FileSystem.cacheDirectory}${EXPORT_CACHE_SUBDIR}`;
  await FileSystem.makeDirectoryAsync(exportDir, { intermediates: true });

  const parts = ['cofre_clinico'];
  const albumSlug = context?.albumName ? sanitizeFileSegment(context.albumName) : '';
  if (albumSlug) {
    parts.push(albumSlug);
  }
  const now = new Date();
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  parts.push(datePart);

  const targetUri = `${exportDir}${parts.join('_')}.pdf`;
  await FileSystem.writeAsStringAsync(targetUri, bytesToBase64(pdfBytes), {
    encoding: FileSystem.EncodingType.Base64,
  });

  const dialogTitle = context?.albumName
    ? `Compartilhar PDF protegido • ${context.albumName}`
    : 'Compartilhar PDF protegido por senha';

  await Sharing.shareAsync(targetUri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle,
  });
}
```

#### Etapa 2: Derivação de Chaves conforme ISO 32000-1 (`V=4`, `R=4`) (`src/services/pdf-generator.ts`)

Para garantir compatibilidade universal com leitores de PDF (Adobe Acrobat, Google Drive, Chrome, Preview/iOS, visualizadores Android), o gerador implementa exatamente os algoritmos do **Standard Security Handler Revisão 4**:

- **Entropia**: gera `fileId` de 16 bytes via `globalThis.crypto.getRandomValues` (CSPRNG) e uma `ownerPassword` aleatória derivada da senha do usuário acrescida de 6 bytes aleatórios em hexadecimal.
- **Permissões (`/P`)**: fixa `PDF_PERMISSIONS_INT = -1340` (int32 little-endian), permitindo impressão em alta qualidade e acessibilidade, mas **bloqueando edição e extração/cópia de conteúdo**.
- **Algoritmo 3 (`/O`)**: aplica 51 rodadas de MD5 sobre a senha de proprietário preenchida (32 bytes com `PDF_PADDING`) e 20 passagens de RC4 com XOR progressivo sobre a senha do usuário.
- **Algoritmo 2 (`fileKey` de 128 bits)**: calcula `MD5(paddedUser || ownerHash || pBytes || fileId)` seguido de 50 iterações de MD5, produzindo a chave mestra do documento (16 bytes).
- **Algoritmo 5 (`/U`)**: cifra `MD5(PDF_PADDING || fileId)` em 20 passagens de RC4 e concatena 16 bytes aleatórios para validação da senha na abertura.
- **Chave única por objeto (`deriveObjectAesKey`)**: nenhum objeto compartilha a mesma chave AES diretamente; para cada objeto PDF (`objNum`, `genNum`), a chave é derivada concatenando a `fileKey`, os 5 bytes de identificação do objeto (little-endian) e o sal padrão da especificação AESV2 (`0x73 0x41 0x6c 0x54` = `"sAlT"`).

```ts
// src/services/pdf-generator.ts
const AES_KEY_SALT = new Uint8Array([0x73, 0x41, 0x6c, 0x54]); // "sAlT"
const PDF_PERMISSIONS_INT = -1340;

function createPdfEncryptionContext(
  userPassword: string,
  ownerPassword: string
): PdfEncryptionContext {
  const fileId = generateRandomBytes(16);
  const paddedUser = padPdfPassword(userPassword);
  const paddedOwner = padPdfPassword(ownerPassword);

  // Algoritmo 3 (R=4): cálculo de /O
  let ownerKey = md5(paddedOwner);
  for (let i = 0; i < 50; i += 1) {
    ownerKey = md5(ownerKey);
  }
  let ownerHash = paddedUser;
  for (let i = 0; i < 20; i += 1) {
    ownerHash = rc4(xorKey(ownerKey, i), ownerHash);
  }

  // Algoritmo 2 (R=4, 128 bits): cálculo da chave de criptografia do arquivo
  const pBytes = new Uint8Array(4);
  new DataView(pBytes.buffer).setInt32(0, PDF_PERMISSIONS_INT, true);

  let fileKey = md5(concatBytes(paddedUser, ownerHash, pBytes, fileId));
  for (let i = 0; i < 50; i += 1) {
    fileKey = md5(fileKey);
  }

  // Algoritmo 5 (R=4): cálculo de /U
  const uDigest = md5(concatBytes(PDF_PADDING, fileId));
  let uEncrypted = rc4(fileKey, uDigest);
  for (let i = 1; i < 20; i += 1) {
    uEncrypted = rc4(xorKey(fileKey, i), uEncrypted);
  }
  const userHash = concatBytes(uEncrypted, generateRandomBytes(16));

  return { fileId, fileKey, ownerHash, userHash, permissions: PDF_PERMISSIONS_INT };
}

function deriveObjectAesKey(fileKey: Uint8Array, objNum: number, genNum = 0): Uint8Array {
  const objBytes = new Uint8Array([
    objNum & 0xff,
    (objNum >>> 8) & 0xff,
    (objNum >>> 16) & 0xff,
    genNum & 0xff,
    (genNum >>> 8) & 0xff,
  ]);
  return md5(concatBytes(fileKey, objBytes, AES_KEY_SALT));
}
```

#### Etapa 3: Cifra de Bloco AES-128-CBC (FIPS-197) (`src/services/pdf-generator.ts`)

A cifra **AES-128** é implementada seguindo estritamente a norma **FIPS-197**:
- **Expansão de chave (`aes128ExpandKey`)**: expande a chave de 16 bytes em 176 bytes (11 *round keys* de 16 bytes) usando `AES_SBOX` e `AES_RCON`.
- **Cifragem de bloco (`aes128EncryptBlock`)**: executa o `AddRoundKey` inicial seguido de **10 rodadas** completas de `SubBytes`, `ShiftRows`, `MixColumns` (em `GF(2^8)` via `xtime`, omitido na 10ª rodada) e `AddRoundKey`.
- **Modo CBC + Padding PKCS#7 (`aes128CbcEncrypt`)**: gera um **IV aleatório de 16 bytes** por objeto criptografado, grava o IV nos primeiros 16 bytes do stream de saída, aplica preenchimento PKCS#7 para alinhamento em múltiplos de 16 bytes e encadeia cada bloco com XOR sobre o bloco cifrado anterior.

```ts
// src/services/pdf-generator.ts
function aes128CbcEncrypt(key: Uint8Array, plaintext: Uint8Array): Uint8Array {
  const iv = generateRandomBytes(16);
  const padLen = 16 - (plaintext.length % 16);
  const paddedLen = plaintext.length + padLen;

  const output = new Uint8Array(16 + paddedLen);
  output.set(iv, 0);

  const roundKeys = aes128ExpandKey(key);
  const block = new Uint8Array(16);
  let prevOffset = 0;

  for (let offset = 0; offset < paddedLen; offset += 16) {
    for (let i = 0; i < 16; i += 1) {
      const idx = offset + i;
      const plainByte = idx < plaintext.length ? plaintext[idx] : padLen;
      block[i] = plainByte ^ output[prevOffset + i];
    }
    const writeOffset = 16 + offset;
    aes128EncryptBlock(block, 0, output, writeOffset, roundKeys);
    prevOffset = writeOffset;
  }

  return output;
}

function encryptObjectData(
  ctx: PdfEncryptionContext,
  objNum: number,
  plaintext: Uint8Array
): Uint8Array {
  const objKey = deriveObjectAesKey(ctx.fileKey, objNum, 0);
  return aes128CbcEncrypt(objKey, plaintext);
}
```

#### Etapa 4: Criptografia de Conteúdo Clínico, Imagens JPEG e Dicionário `/Encrypt`

Na montagem final (`generateEncryptedClinicalPdf`), são criptografados com AES-128-CBC:
- As strings de metadados do objeto `/Info` (`/Title`, `/Creator`, `/Producer`);
- O stream de instruções gráficas de cada página A4 (que contém nome do paciente, álbum, data, medição da ferida, observações e lista de marcações/ponteiros);
- O payload binário bruto de **cada imagem JPEG** (`/Subtype /Image /Filter /DCTDecode`).

Por fim, o dicionário `/Encrypt` (único objeto não criptografado, por exigência do padrão PDF) instrui o leitor a exigir a senha na abertura (`/AuthEvent /DocOpen`) utilizando o filtro AES-128 (`/CFM /AESV2`) tanto para streams (`/StmF`) quanto para strings (`/StrF`):

```ts
// src/services/pdf-generator.ts
const encryptedContent = encryptObjectData(encCtx, contentObjNum, rawContentStream);
const encryptedImage = encryptObjectData(encCtx, imageObjNum, photo.jpegBytes);

// ...

// Objeto /Encrypt (NÃO criptografado)
objects.push({
  objNum: encryptObjNum,
  body: asciiBytes(
    `<< /Filter /Standard /V 4 /R 4 /Length 128 /P ${encCtx.permissions} ` +
      `/O ${pdfHexString(encCtx.ownerHash)} /U ${pdfHexString(encCtx.userHash)} ` +
      `/CF << /StdCF << /Type /CryptFilter /CFM /AESV2 /AuthEvent /DocOpen /Length 16 >> >> ` +
      `/StmF /StdCF /StrF /StdCF >>`
  ),
});
```

---

### 3.4. Outras Fronteiras Secundárias de Saída

Além do compartilhamento de mídias, existem apenas duas interações pontuais com o sistema externo, ambas **sem transferência de imagens clínicas**:

- **Atalho de contato via WhatsApp (`src/app/patient/[id].tsx`)**: utiliza `Linking.openURL` apenas para abrir uma conversa com o número telefônico do paciente (sem anexar fotos nem dados clínicos):
  ```ts
  // src/app/patient/[id].tsx
  const fullNumber = digits.length <= 11 ? `55${digits}` : digits;
  const appUrl = `whatsapp://send?phone=${fullNumber}`;
  const webUrl = `https://wa.me/${fullNumber}`;

  try {
    await Linking.openURL(appUrl);
  } catch {
    await Linking.openURL(webUrl);
  }
  ```
- **Configurações do sistema / links externos**: `Linking.openSettings()` (quando a permissão de câmera é negada) e `openBrowserAsync` (`src/components/external-link.tsx`).

> **Nota sobre Backup e Wipeout:** as telas `src/app/config/backup.tsx` e `src/app/config/wipeout.tsx` encontram-se atualmente implementadas em modo **mockup**, portanto não realizam tráfego de rede ou exportação real para nuvem/servidor externo.

---

## 4. Modelo de Armazenamento: Paciente → Álbum → Fotos → Ponteiros de Fotos

O armazenamento interno combina **SQLite relacional** (metadados, relacionamentos e lixeira recuperável) com o **sistema de arquivos privado do sandbox** (arquivos binários JPEG). O banco **nunca armazena imagens como `BLOB`**, o que mantém consultas rápidas e o arquivo `.db` leve.

```mermaid
erDiagram
    patients ||--o{ albums : "possui (1:N)"
    albums ||--o{ photos : "contem (1:N)"
    photos ||--o{ photo_annotations : "tem ponteiros (1:N)"
    albums ||--o{ photo_annotations : "vinculo opcional (linked_album_id)"
```

### Fluxo Hierárquico de Armazenamento

1. **Paciente (`patients`)**:
   Entidade raiz do cofre. Armazena identificação clínica (`name`, `medical_record`, `dob`, `sector`, `diagnosis`, `phone`, `notes`, `consent`, `is_favorite`) e, opcionalmente, o caminho do avatar (`avatar_uri`) salvo em `${FileSystem.documentDirectory}avatares/`.
2. **Álbum (`albums`)**:
   Cada paciente pode possuir múltiplos álbuns (`patient_id → patients.id ON DELETE CASCADE`), representando regiões anatômicas, episódios ou tratamentos específicos (`name`, `description`).
3. **Fotos (`photos`)**:
   Cada álbum agrupa fotos cronológicas (`album_id → albums.id ON DELETE CASCADE`). O registro SQLite guarda os metadados clínicos (`description`, `wound_size`) e técnicos (`width`, `height`, `file_size`, `camera_info`), além da coluna **`uri`**, que atua como **ponteiro de arquivo** para o JPEG armazenado fisicamente dentro do sandbox em:
   ```text
   ${FileSystem.documentDirectory}albuns/<albumId>/lesao_<timestamp>_<seq>_<random>.jpg
   ```
4. **Ponteiros de Fotos (`photo_annotations`)**:
   Sobre cada foto (`photo_id → photos.id ON DELETE CASCADE`), o profissional pode fixar marcadores/alfinetes clínicos (*pins*) diretamente sobre regiões de interesse. Cada ponteiro registra:
   - **Coordenadas normalizadas `(x, y)`** no intervalo `[0.0 .. 1.0]`, relativas ao retângulo real renderizado da imagem (`computeContainedImageRect`), preservando precisão em qualquer tamanho de tela ou nível de zoom;
   - **Rótulo e medição** (`name`, `measurement`), também incluídos automaticamente na exportação do PDF protegido;
   - **Navegação cruzada (`linked_album_id → albums.id ON DELETE SET NULL`)**, permitindo vincular um ponto marcado em uma foto panorâmica diretamente a um álbum detalhado daquela lesão.

### Lixeira Recuperável (Soft-Delete) e Integridade
Exclusões de pacientes, álbuns e fotos marcam `trashed_at` e `trashed_by_parent` (diferenciando itens excluídos diretamente daqueles arrastados em cascata pelo pai, o que permite restauração fiel). Apenas na exclusão definitiva da lixeira os arquivos físicos são removidos do sandbox (`eliminarFoto`) e os registros são apagados em cascata no SQLite (`ON DELETE CASCADE`).

---

## 5. Catálogo Completo das Tabelas do Banco de Dados

- **Banco de dados:** `cofre_clinico.db` (`expo-sqlite`)
- **Localização no sandbox:** `${FileSystem.documentDirectory}SQLite/cofre_clinico.db`
- **Configurações ativas:** `PRAGMA journal_mode = WAL;` e `PRAGMA foreign_keys = ON;`
- **Versão atual do schema (`PRAGMA user_version`):** `11` (definida em `src/database/migrations.ts`)

### 5.1. Tabela `patients`
Armazena o cadastro clínico dos pacientes e controle de lixeira.

| Coluna | Tipo SQLite | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Identificador único do paciente. |
| `name` | `TEXT` | `NOT NULL` | Nome completo do paciente. |
| `medical_record` | `TEXT` | `NOT NULL` | Número do prontuário médico. |
| `dob` | `TEXT` | *Nullable* | Data de nascimento. |
| `sector` | `TEXT` | *Nullable* | Setor/unidade de atendimento. |
| `diagnosis` | `TEXT` | *Nullable* | Diagnóstico ou hipótese clínica. |
| `notes` | `TEXT` | *Nullable* | Observações clínicas gerais. |
| `avatar_uri` | `TEXT` | *Nullable* | Caminho (URI) da foto de perfil no diretório privado `avatares/`. |
| `consent` | `INTEGER` | `NOT NULL DEFAULT 0` | Flag booleana (`0`/`1`) indicando termo de consentimento (LGPD). |
| `created_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Data/hora UTC de criação do registro. |
| `updated_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Data/hora UTC da última atualização ou atividade clínica vinculada. |
| `is_favorite` | `INTEGER` | `NOT NULL DEFAULT 0` | Flag booleana (`0`/`1`) de paciente favoritado. |
| `phone` | `TEXT` | *Nullable* | Telefone de contato do paciente. |
| `trashed_at` | `TEXT` | *Nullable* | Timestamp UTC de envio para a lixeira (`NULL` quando ativo). |
| `trashed_by_parent` | `INTEGER` | `NOT NULL DEFAULT 0` | Flag (`0`/`1`) de controle de exclusão lógica em cascata. |

**Índices:** `idx_patients_name (name COLLATE NOCASE)`, `idx_patients_medical_record (medical_record)`, `idx_patients_trashed_at (trashed_at)`.

---

### 5.2. Tabela `albums`
Armazena os álbuns clínicos pertencentes a cada paciente.

| Coluna | Tipo SQLite | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Identificador único do álbum. |
| `patient_id` | `INTEGER` | `NOT NULL`, `FOREIGN KEY → patients(id) ON DELETE CASCADE` | Paciente proprietário do álbum. |
| `created_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Data/hora UTC de criação do álbum. |
| `name` | `TEXT` | `NOT NULL DEFAULT 'Álbum sem nome'` | Título/nome do álbum clínico. |
| `description` | `TEXT` | *Nullable* | Descrição clínica do álbum. |
| `trashed_at` | `TEXT` | *Nullable* | Timestamp UTC de envio para a lixeira (`NULL` quando ativo). |
| `trashed_by_parent` | `INTEGER` | `NOT NULL DEFAULT 0` | Indica se foi para a lixeira em cascata com o paciente (`1`) ou diretamente (`0`). |

**Índices:** `idx_albums_patient_id (patient_id)`, `idx_albums_trashed_at (trashed_at)`.

---

### 5.3. Tabela `photos`
Armazena os metadados e o ponteiro físico (`uri`) de cada foto clínica dentro de um álbum.

| Coluna | Tipo SQLite | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Identificador único da foto. |
| `album_id` | `INTEGER` | `NOT NULL`, `FOREIGN KEY → albums(id) ON DELETE CASCADE` | Álbum ao qual a foto pertence. |
| `uri` | `TEXT` | `NOT NULL` | Caminho físico da imagem no sandbox (`documentDirectory/albuns/<albumId>/...`). |
| `created_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Data/hora UTC da captura/registro. |
| `description` | `TEXT` | *Nullable* | Observações clínicas da fotografia. |
| `width` | `INTEGER` | *Nullable* | Largura da imagem em pixels. |
| `height` | `INTEGER` | *Nullable* | Altura da imagem em pixels. |
| `file_size` | `INTEGER` | *Nullable* | Tamanho do arquivo em bytes no armazenamento interno. |
| `camera_info` | `TEXT` | *Nullable* | Informações técnicas da captura/câmera. |
| `wound_size` | `TEXT` | *Nullable* | Medição clínica registrada da lesão/ferida. |
| `trashed_at` | `TEXT` | *Nullable* | Timestamp UTC de envio para a lixeira (`NULL` quando ativa). |
| `trashed_by_parent` | `INTEGER` | `NOT NULL DEFAULT 0` | Indica se foi para a lixeira em cascata com álbum/paciente (`1`) ou diretamente (`0`). |

**Índices:** `idx_photos_album_id (album_id)`, `idx_photos_trashed_at (trashed_at)`.

---

### 5.4. Tabela `photo_annotations`
Armazena os ponteiros/marcações clínicas posicionados sobre as fotos.

| Coluna | Tipo SQLite | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Identificador único do ponteiro/marcação. |
| `photo_id` | `INTEGER` | `NOT NULL`, `FOREIGN KEY → photos(id) ON DELETE CASCADE` | Foto na qual o ponteiro está ancorado. |
| `name` | `TEXT` | `NOT NULL` | Nome/identificação da região ou lesão marcada. |
| `measurement` | `TEXT` | `NOT NULL` | Medição associada ao ponto marcado (ex.: diâmetro/dimensões). |
| `x` | `REAL` | `NOT NULL` | Coordenada horizontal normalizada `[0.0 .. 1.0]` sobre a imagem. |
| `y` | `REAL` | `NOT NULL` | Coordenada vertical normalizada `[0.0 .. 1.0]` sobre a imagem. |
| `created_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Data/hora UTC de criação da marcação. |
| `updated_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Data/hora UTC da última edição da marcação. |
| `linked_album_id` | `INTEGER` | *Nullable*, `REFERENCES albums(id) ON DELETE SET NULL` | Álbum opcional vinculado ao ponteiro para navegação rápida. |

**Índices:** `idx_photo_annotations_photo_id (photo_id)`.

---

### 5.5. Tabela `app_settings`
Tabela chave-valor para persistência de configurações internas do aplicativo.

| Coluna | Tipo SQLite | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `key` | `TEXT` | `PRIMARY KEY NOT NULL` | Chave da configuração (em uso: `tutorial_completed`, `trash_retention_id`, `trash_custom_days`). |
| `value` | `TEXT` | `NOT NULL` | Valor serializado em texto da configuração. |

---

### 5.6. Armazenamento Complementar de Credenciais (`expo-secure-store` / Android Keystore)
Fora do SQLite, as credenciais de autenticação do profissional são gravadas no armazenamento criptografado do sistema operacional (`expo-secure-store`):

| Chave (`SecureStore`) | Finalidade |
| :--- | :--- |
| `user_name` | Nome completo do profissional cadastrado no cofre. |
| `user_register` | Registro profissional (ex.: CRM/COREN) validado no login. |
| `user_pin` | PIN local de acesso ao aplicativo. |
| `use_biometrics` | Preferência (`'true'` / `'false'`) de desbloqueio biométrico. |
