const JPEG_SOI_0 = 0xff;
const JPEG_SOI_1 = 0xd8;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_SENSITIVE_CHUNKS = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function matchesAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) {
      return false;
    }
  }
  return true;
}

/**
 * Lê apenas a tag TIFF Orientation (0x0112) de um segmento APP1 EXIF,
 * descartando todos os demais campos (modelo, data/hora, GPS, MakerNote, miniatura).
 */
function extractExifOrientation(payload: Uint8Array): number | null {
  // Header "Exif\0\0" (6 bytes) + header TIFF mínimo (8 bytes)
  if (payload.length < 14) return null;
  if (!matchesAscii(payload, 0, 'Exif\0\0')) return null;

  const tiffStart = 6;
  const isLittleEndian = payload[tiffStart] === 0x49 && payload[tiffStart + 1] === 0x49;
  const isBigEndian = payload[tiffStart] === 0x4d && payload[tiffStart + 1] === 0x4d;
  if (!isLittleEndian && !isBigEndian) return null;

  const read16 = isLittleEndian ? readUint16LE : readUint16BE;
  const read32 = isLittleEndian ? readUint32LE : readUint32BE;

  if (read16(payload, tiffStart + 2) !== 0x002a) return null;

  const ifd0Offset = read32(payload, tiffStart + 4);
  const ifd0Pos = tiffStart + ifd0Offset;
  if (ifd0Pos + 2 > payload.length) return null;

  const entryCount = read16(payload, ifd0Pos);
  for (let i = 0; i < entryCount; i += 1) {
    const entryPos = ifd0Pos + 2 + i * 12;
    if (entryPos + 12 > payload.length) break;

    const tag = read16(payload, entryPos);
    if (tag === 0x0112) {
      const value = read16(payload, entryPos + 8);
      if (value >= 1 && value <= 8) {
        return value;
      }
      return null;
    }
  }

  return null;
}

/**
 * Constrói um segmento APP1 sintético mínimo (36 bytes) contendo exclusivamente
 * a tag TIFF Orientation (0x0112), sem qualquer metadado sensível.
 */
function buildMinimalOrientationApp1(orientation: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xe1, // APP1
    0x00, 0x22, // tamanho = 34 bytes (2 length + 32 payload)
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, // TIFF Big-Endian ("MM", magic 42)
    0x00, 0x00, 0x00, 0x08, // offset IFD0 = 8
    0x00, 0x01, // 1 entrada no IFD0
    0x01, 0x12, // Tag 0x0112 (Orientation)
    0x00, 0x03, // Tipo SHORT (3)
    0x00, 0x00, 0x00, 0x01, // Count = 1
    0x00, orientation & 0xff, 0x00, 0x00, // Valor SHORT alinhado à esquerda (Big-Endian)
    0x00, 0x00, 0x00, 0x00, // Próximo IFD = 0 (sem miniatura)
  ]);
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.length;
  }

  const output = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }

  return output;
}

function findEntropyScanEnd(bytes: Uint8Array, scanDataStart: number): number {
  let i = scanDataStart;
  while (i < bytes.length - 1) {
    if (bytes[i] === 0xff) {
      const next = bytes[i + 1];
      if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
        // Byte stuffing (0xFF 0x00) ou restart marker (RST0..RST7)
        i += 2;
        continue;
      }
      if (next === 0xff) {
        // Padding 0xFF
        i += 1;
        continue;
      }
      if (next === 0xd9) {
        // EOI (End of Image) — descarta eventuais bytes extras anexados após o JPEG
        return i + 2;
      }
    }
    i += 1;
  }
  return bytes.length;
}

function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== JPEG_SOI_0 || bytes[1] !== JPEG_SOI_1) {
    return bytes;
  }

  const keptSegments: Uint8Array[] = [];
  let preservedOrientation: number | null = null;
  let offset = 2;

  while (offset < bytes.length) {
    // Pula preenchimento 0xFF
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;

    const marker = bytes[offset];
    const markerStart = offset - 1;
    offset += 1;

    // EOI encontrado antes de SOS
    if (marker === 0xd9) {
      keptSegments.push(new Uint8Array([0xff, 0xd9]));
      break;
    }

    // Marcadores sem payload (TEM, RST0..RST7, SOI)
    if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      keptSegments.push(bytes.subarray(markerStart, offset));
      continue;
    }

    // SOS (Start of Scan): preserva cabeçalho SOS + fluxo de entropia até EOI
    if (marker === 0xda) {
      if (offset + 2 > bytes.length) return bytes;
      const sosHeaderLength = readUint16BE(bytes, offset);
      const scanDataStart = offset + sosHeaderLength;
      if (scanDataStart > bytes.length) return bytes;

      const scanEnd = findEntropyScanEnd(bytes, scanDataStart);
      keptSegments.push(bytes.subarray(markerStart, scanEnd));
      break;
    }

    if (offset + 2 > bytes.length) return bytes;
    const segmentLength = readUint16BE(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      return bytes;
    }

    const segmentEnd = offset + segmentLength;
    const payload = bytes.subarray(offset + 2, segmentEnd);

    if (marker === 0xe1) {
      // APP1 (EXIF / XMP): extrai somente Orientation (se ainda não encontrado) e descarta todo o resto
      if (preservedOrientation === null) {
        const orientation = extractExifOrientation(payload);
        if (orientation !== null && orientation !== 1) {
          preservedOrientation = orientation;
        }
      }
    } else if (marker === 0xe2) {
      // APP2: preserva apenas perfil ICC de cores; descarta FlashPix/outros metadados
      if (matchesAscii(payload, 0, 'ICC_PROFILE\0')) {
        keptSegments.push(bytes.subarray(markerStart, segmentEnd));
      }
    } else if (
      marker === 0xfe || // COM (comentários)
      (marker >= 0xe3 && marker <= 0xed) || // APP3..APP13 (IPTC, Photoshop, MakerNotes)
      marker === 0xef // APP15
    ) {
      // Descarta silenciosamente
    } else {
      // Preserva APP0 (JFIF), APP14 (Adobe), SOF*, DHT, DQT, DRI, DAC etc.
      keptSegments.push(bytes.subarray(markerStart, segmentEnd));
    }

    offset = segmentEnd;
  }

  const finalChunks: Uint8Array[] = [new Uint8Array([JPEG_SOI_0, JPEG_SOI_1])];
  if (preservedOrientation !== null) {
    finalChunks.push(buildMinimalOrientationApp1(preservedOrientation));
  }
  finalChunks.push(...keptSegments);

  return concatUint8Arrays(finalChunks);
}

function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  if (!isPng(bytes)) return bytes;

  const chunks: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const dataLength = readUint32BE(bytes, offset);
    const chunkTotalLength = 12 + dataLength;
    if (offset + chunkTotalLength > bytes.length) {
      return bytes;
    }

    const chunkType = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );

    if (!PNG_SENSITIVE_CHUNKS.has(chunkType)) {
      chunks.push(bytes.subarray(offset, offset + chunkTotalLength));
    }

    offset += chunkTotalLength;
    if (chunkType === 'IEND') break;
  }

  return concatUint8Arrays(chunks);
}

/**
 * Remove metadados EXIF, GPS, XMP, IPTC, comentários e chunks textuais de imagens
 * JPEG e PNG sem recompressão (lossless), preservando apenas a tag mínima de
 * orientação (0x0112) quando necessária para manter a imagem na posição correta.
 */
export function stripImageMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length >= 2 && bytes[0] === JPEG_SOI_0 && bytes[1] === JPEG_SOI_1) {
    return stripJpegMetadata(bytes);
  }

  if (isPng(bytes)) {
    return stripPngMetadata(bytes);
  }

  return bytes;
}
