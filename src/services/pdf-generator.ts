/**
 * Gerador puro em TypeScript de PDF 1.6 criptografado com AES-128-CBC
 * (ISO 32000-1 Standard Security Handler V=4, R=4, /CFM /AESV2).
 *
 * Sem dependências nativas ou DOM: funciona em Expo Go, iOS, Android e Web.
 */

export interface ClinicalPdfPhotoInput {
  id: number;
  jpegBytes: Uint8Array;
  createdAtLabel: string;
  description?: string | null;
  woundSize?: string | null;
  annotations?: { name: string; measurement: string }[];
  fallbackWidth?: number | null;
  fallbackHeight?: number | null;
}

export interface ClinicalPdfDocumentOptions {
  title: string;
  patientName?: string | null;
  albumName?: string | null;
  exportedAtLabel: string;
  userPassword: string;
  ownerPassword?: string;
  photos: ClinicalPdfPhotoInput[];
}

// ============================================================================
// Base64 (puro Uint8Array, compatível com Hermes / React Native)
// ============================================================================

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const BASE64_LOOKUP = (() => {
  const table = new Uint8Array(128).fill(255);
  for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

export function base64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const len = cleaned.length;
  if (len === 0) return new Uint8Array(0);

  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;

  const byteLen = ((len * 3) >> 2) - padding;
  const output = new Uint8Array(byteLen);

  let outIdx = 0;
  for (let i = 0; i < len; i += 4) {
    const c1 = BASE64_LOOKUP[cleaned.charCodeAt(i)] ?? 0;
    const c2 = BASE64_LOOKUP[cleaned.charCodeAt(i + 1)] ?? 0;
    const c3 = cleaned[i + 2] === '=' ? 0 : (BASE64_LOOKUP[cleaned.charCodeAt(i + 2)] ?? 0);
    const c4 = cleaned[i + 3] === '=' ? 0 : (BASE64_LOOKUP[cleaned.charCodeAt(i + 3)] ?? 0);

    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (outIdx < byteLen) output[outIdx++] = (triple >>> 16) & 0xff;
    if (outIdx < byteLen) output[outIdx++] = (triple >>> 8) & 0xff;
    if (outIdx < byteLen) output[outIdx++] = triple & 0xff;
  }

  return output;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const len = bytes.length;

  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;

    const triple = (b0 << 16) | (b1 << 8) | b2;
    chunks.push(
      BASE64_ALPHABET[(triple >>> 18) & 0x3f] +
        BASE64_ALPHABET[(triple >>> 12) & 0x3f] +
        (has1 ? BASE64_ALPHABET[(triple >>> 6) & 0x3f] : '=') +
        (has2 ? BASE64_ALPHABET[triple & 0x3f] : '=')
    );
  }

  return chunks.join('');
}

// ============================================================================
// Primitivas criptográficas para PDF 1.6 V=4 R=4 (MD5, RC4, AES-128-CBC)
// ============================================================================

const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = (() => {
  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i += 1) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }
  return k;
})();

function md5(input: Uint8Array): Uint8Array {
  const bitLen = input.length * 8;
  const paddedLen = (((input.length + 8) >> 6) + 1) << 6;
  const msg = new Uint8Array(paddedLen);
  msg.set(input);
  msg[input.length] = 0x80;

  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let j = 0; j < 16; j += 1) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i += 1) {
      let F: number;
      let g: number;

      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) & 15;
      }

      const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
      const shift = MD5_SHIFTS[i];
      const rotated = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;

      A = D;
      D = C;
      C = B;
      B = (B + rotated) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) S[i] = i;

  let j = 0;
  for (let i = 0; i < 256; i += 1) {
    j = (j + S[i] + key[i % key.length]) & 0xff;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
  }

  const out = new Uint8Array(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k += 1) {
    i = (i + 1) & 0xff;
    j = (j + S[i]) & 0xff;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
    out[k] = data[k] ^ S[(S[i] + S[j]) & 0xff];
  }
  return out;
}

// FIPS-197 AES-128 S-box e Rcon
const AES_SBOX = new Uint8Array([
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
]);

const AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function xtime(value: number): number {
  return ((value << 1) ^ (value & 0x80 ? 0x1b : 0)) & 0xff;
}

function aes128ExpandKey(key: Uint8Array): Uint8Array {
  const expanded = new Uint8Array(176);
  expanded.set(key.subarray(0, 16), 0);

  let bytesGenerated = 16;
  let rconIndex = 0;
  const temp = new Uint8Array(4);

  while (bytesGenerated < 176) {
    temp[0] = expanded[bytesGenerated - 4];
    temp[1] = expanded[bytesGenerated - 3];
    temp[2] = expanded[bytesGenerated - 2];
    temp[3] = expanded[bytesGenerated - 1];

    if (bytesGenerated % 16 === 0) {
      const t = temp[0];
      temp[0] = AES_SBOX[temp[1]] ^ AES_RCON[rconIndex++];
      temp[1] = AES_SBOX[temp[2]];
      temp[2] = AES_SBOX[temp[3]];
      temp[3] = AES_SBOX[t];
    }

    for (let i = 0; i < 4; i += 1) {
      expanded[bytesGenerated] = expanded[bytesGenerated - 16] ^ temp[i];
      bytesGenerated += 1;
    }
  }

  return expanded;
}

function aes128EncryptBlock(
  input: Uint8Array,
  inOffset: number,
  output: Uint8Array,
  outOffset: number,
  roundKeys: Uint8Array
): void {
  const s = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) {
    s[i] = input[inOffset + i] ^ roundKeys[i];
  }

  for (let round = 1; round <= 10; round += 1) {
    // SubBytes
    for (let i = 0; i < 16; i += 1) {
      s[i] = AES_SBOX[s[i]];
    }

    // ShiftRows
    let t = s[1];
    s[1] = s[5];
    s[5] = s[9];
    s[9] = s[13];
    s[13] = t;

    t = s[2];
    s[2] = s[10];
    s[10] = t;
    t = s[6];
    s[6] = s[14];
    s[14] = t;

    t = s[15];
    s[15] = s[11];
    s[11] = s[7];
    s[7] = s[3];
    s[3] = t;

    // MixColumns (omitido na última rodada)
    if (round < 10) {
      for (let c = 0; c < 4; c += 1) {
        const idx = c * 4;
        const a0 = s[idx];
        const a1 = s[idx + 1];
        const a2 = s[idx + 2];
        const a3 = s[idx + 3];
        const xorAll = a0 ^ a1 ^ a2 ^ a3;
        s[idx] = a0 ^ xorAll ^ xtime(a0 ^ a1);
        s[idx + 1] = a1 ^ xorAll ^ xtime(a1 ^ a2);
        s[idx + 2] = a2 ^ xorAll ^ xtime(a2 ^ a3);
        s[idx + 3] = a3 ^ xorAll ^ xtime(a3 ^ a0);
      }
    }

    // AddRoundKey
    const rkOffset = round * 16;
    for (let i = 0; i < 16; i += 1) {
      s[i] ^= roundKeys[rkOffset + i];
    }
  }

  output.set(s, outOffset);
}

function generateRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
    return bytes;
  }

  for (let i = 0; i < length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256) & 0xff;
  }
  return bytes;
}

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

// ============================================================================
// Standard Security Handler PDF V=4 R=4 (AES-128)
// ============================================================================

const PDF_PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

const AES_KEY_SALT = new Uint8Array([0x73, 0x41, 0x6c, 0x54]); // "sAlT"

// Permissões: permite impressão (alta qualidade) e acessibilidade; bloqueia edição e cópia.
const PDF_PERMISSIONS_INT = -1340;

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function xorKey(key: Uint8Array, value: number): Uint8Array {
  const out = new Uint8Array(key.length);
  for (let i = 0; i < key.length; i += 1) {
    out[i] = key[i] ^ value;
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function encodeWinAnsi(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0xff) {
      out.push(code);
    } else if (code === 0x2013) {
      out.push(0x96); // en-dash
    } else if (code === 0x2014) {
      out.push(0x97); // em-dash
    } else if (code === 0x2022) {
      out.push(0x95); // bullet •
    } else if (code === 0x201c) {
      out.push(0x93);
    } else if (code === 0x201d) {
      out.push(0x94);
    } else if (code === 0x2018) {
      out.push(0x91);
    } else if (code === 0x2019) {
      out.push(0x92);
    } else if (code === 0x2026) {
      out.push(0x85); // ellipsis
    } else if (code === 0x00d7) {
      out.push(0xd7); // ×
    } else {
      out.push(0x3f); // '?'
    }
  }
  return new Uint8Array(out);
}

function padPdfPassword(password: string): Uint8Array {
  const raw = encodeWinAnsi(password);
  const padded = new Uint8Array(32);
  const copyLen = Math.min(raw.length, 32);
  padded.set(raw.subarray(0, copyLen), 0);
  if (copyLen < 32) {
    padded.set(PDF_PADDING.subarray(0, 32 - copyLen), copyLen);
  }
  return padded;
}

interface PdfEncryptionContext {
  fileId: Uint8Array;
  fileKey: Uint8Array;
  ownerHash: Uint8Array;
  userHash: Uint8Array;
  permissions: number;
}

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

  return {
    fileId,
    fileKey,
    ownerHash,
    userHash,
    permissions: PDF_PERMISSIONS_INT,
  };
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

function encryptObjectData(
  ctx: PdfEncryptionContext,
  objNum: number,
  plaintext: Uint8Array
): Uint8Array {
  const objKey = deriveObjectAesKey(ctx.fileKey, objNum, 0);
  return aes128CbcEncrypt(objKey, plaintext);
}

// ============================================================================
// Leitura de dimensões JPEG (SOF0 / SOF1 / SOF2)
// ============================================================================

interface JpegMeta {
  width: number;
  height: number;
  colorSpace: '/DeviceGray' | '/DeviceRGB' | '/DeviceCMYK';
}

function parseJpegMeta(
  bytes: Uint8Array,
  fallbackWidth?: number | null,
  fallbackHeight?: number | null
): JpegMeta {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Formato de imagem inválido para exportação em PDF (esperado JPEG).');
  }

  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;

    const marker = bytes[offset];
    offset += 1;

    // Markers sem payload
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    // Start of Scan -> fim dos cabeçalhos
    if (marker === 0xda) {
      break;
    }

    if (offset + 1 >= bytes.length) break;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2) break;

    const isSofMarker =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;

    if (isSofMarker && offset + 7 < bytes.length) {
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const components = bytes[offset + 7];
      const colorSpace =
        components === 1
          ? '/DeviceGray'
          : components === 4
            ? '/DeviceCMYK'
            : '/DeviceRGB';

      if (width > 0 && height > 0) {
        return { width, height, colorSpace };
      }
    }

    offset += segmentLength;
  }

  return {
    width: fallbackWidth && fallbackWidth > 0 ? fallbackWidth : 1200,
    height: fallbackHeight && fallbackHeight > 0 ? fallbackHeight : 1600,
    colorSpace: '/DeviceRGB',
  };
}

// ============================================================================
// Montagem do PDF clínico A4 com texto WinAnsi + imagens JPEG + AES-128
// ============================================================================

function asciiBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    bytes[i] = text.charCodeAt(i) & 0x7f;
  }
  return bytes;
}

function pdfHexString(bytes: Uint8Array): string {
  return `<${bytesToHex(bytes)}>`;
}

function pdfLiteralHexWinAnsi(text: string): string {
  return pdfHexString(encodeWinAnsi(text));
}

function wrapTextLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) break;
      }
      current = word.length > maxCharsPerLine ? `${word.slice(0, maxCharsPerLine - 1)}-` : word;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines && cleaned.length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length > maxCharsPerLine - 3 ? `${last.slice(0, maxCharsPerLine - 3)}...` : `${last}...`;
  }

  return lines;
}

function buildClinicalPageStream(params: {
  pageIndex: number;
  totalPages: number;
  patientName?: string | null;
  albumName?: string | null;
  exportedAtLabel: string;
  photo: ClinicalPdfPhotoInput;
  imageWidth: number;
  imageHeight: number;
}): Uint8Array {
  const pageW = 595.28;
  const pageH = 841.89;
  const marginX = 36;
  const contentW = pageW - marginX * 2;

  const ops: string[] = [];

  // Faixa superior em verde-petróleo (#036259)
  const headerH = 56;
  ops.push('0.0118 0.3843 0.3490 rg');
  ops.push(`0 ${(pageH - headerH).toFixed(2)} ${pageW.toFixed(2)} ${headerH.toFixed(2)} re f`);

  // Título no cabeçalho
  ops.push('1 1 1 rg');
  ops.push(`BT /F2 14 Tf ${marginX} ${(pageH - 27).toFixed(2)} Td ${pdfLiteralHexWinAnsi('Cofre Clínico')} Tj ET`);
  ops.push(
    `BT /F1 9.5 Tf ${marginX} ${(pageH - 43).toFixed(2)} Td ${pdfLiteralHexWinAnsi('Registro Fotográfico Clínico • Documento protegido por senha')} Tj ET`
  );

  // Contador de página à direita
  const pageCounterText = `Página ${params.pageIndex + 1} de ${params.totalPages}`;
  ops.push(
    `BT /F2 10 Tf ${(pageW - marginX - 78).toFixed(2)} ${(pageH - 33).toFixed(2)} Td ${pdfLiteralHexWinAnsi(pageCounterText)} Tj ET`
  );

  // Cartão de metadados clínicos
  const metaLines: { label: string; value: string }[] = [];
  if (params.patientName?.trim()) {
    metaLines.push({ label: 'Paciente:', value: params.patientName.trim() });
  }
  if (params.albumName?.trim()) {
    metaLines.push({ label: 'Álbum:', value: params.albumName.trim() });
  }
  metaLines.push({ label: 'Data do registro:', value: params.photo.createdAtLabel });
  if (params.photo.woundSize?.trim()) {
    metaLines.push({ label: 'Medição clínica:', value: params.photo.woundSize.trim() });
  }

  const descriptionLines = params.photo.description?.trim()
    ? wrapTextLines(params.photo.description.trim(), 84, 3)
    : [];

  const annotationSummary =
    params.photo.annotations && params.photo.annotations.length > 0
      ? params.photo.annotations
          .map((a) => (a.measurement.trim() ? `${a.name} (${a.measurement.trim()})` : a.name))
          .join(' • ')
      : '';
  const annotationLines = annotationSummary
    ? wrapTextLines(`Marcações: ${annotationSummary}`, 84, 2)
    : [];

  const metaLineHeight = 14.5;
  const totalMetaRows =
    metaLines.length +
    (descriptionLines.length > 0 ? descriptionLines.length + 0.4 : 0) +
    (annotationLines.length > 0 ? annotationLines.length + 0.3 : 0);
  const metaBoxH = Math.max(46, totalMetaRows * metaLineHeight + 18);
  const metaBoxTop = pageH - headerH - 16;
  const metaBoxBottom = metaBoxTop - metaBoxH;

  // Fundo suave (#E6F8F7)
  ops.push('0.9020 0.9725 0.9686 rg');
  ops.push(`${marginX} ${metaBoxBottom.toFixed(2)} ${contentW.toFixed(2)} ${metaBoxH.toFixed(2)} re f`);

  let cursorY = metaBoxTop - 16;
  for (const row of metaLines) {
    ops.push('0.0118 0.3843 0.3490 rg');
    ops.push(`BT /F2 9.5 Tf ${(marginX + 12).toFixed(2)} ${cursorY.toFixed(2)} Td ${pdfLiteralHexWinAnsi(row.label)} Tj ET`);
    ops.push('0.0706 0.1608 0.1490 rg');
    ops.push(
      `BT /F1 9.5 Tf ${(marginX + 98).toFixed(2)} ${cursorY.toFixed(2)} Td ${pdfLiteralHexWinAnsi(row.value.slice(0, 72))} Tj ET`
    );
    cursorY -= metaLineHeight;
  }

  if (descriptionLines.length > 0) {
    cursorY -= 3;
    ops.push('0.0706 0.1608 0.1490 rg');
    for (let i = 0; i < descriptionLines.length; i += 1) {
      const prefix = i === 0 ? 'Observações: ' : '';
      ops.push(
        `BT /F1 9.2 Tf ${(marginX + 12).toFixed(2)} ${cursorY.toFixed(2)} Td ${pdfLiteralHexWinAnsi(`${prefix}${descriptionLines[i]}`)} Tj ET`
      );
      cursorY -= metaLineHeight;
    }
  }

  if (annotationLines.length > 0) {
    cursorY -= 2;
    ops.push('0.0118 0.3843 0.3490 rg');
    for (const line of annotationLines) {
      ops.push(
        `BT /F2 9 Tf ${(marginX + 12).toFixed(2)} ${cursorY.toFixed(2)} Td ${pdfLiteralHexWinAnsi(line)} Tj ET`
      );
      cursorY -= metaLineHeight;
    }
  }

  // Área reservada para a imagem clínica (mantendo proporção exata)
  const footerY = 24;
  const imgAreaTop = metaBoxBottom - 16;
  const imgAreaBottom = footerY + 20;
  const maxImgW = contentW;
  const maxImgH = Math.max(120, imgAreaTop - imgAreaBottom);

  const scale = Math.min(maxImgW / params.imageWidth, maxImgH / params.imageHeight);
  const drawW = params.imageWidth * scale;
  const drawH = params.imageHeight * scale;
  const drawX = marginX + (maxImgW - drawW) / 2;
  const drawY = imgAreaBottom + (maxImgH - drawH) / 2;

  // Moldura discreta ao redor da imagem
  ops.push('0.83 0.90 0.89 RG 0.75 w');
  ops.push(`${(drawX - 1).toFixed(2)} ${(drawY - 1).toFixed(2)} ${(drawW + 2).toFixed(2)} ${(drawH + 2).toFixed(2)} re S`);

  // Desenho da imagem JPEG (/Im0)
  ops.push('q');
  ops.push(`${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm`);
  ops.push('/Im0 Do');
  ops.push('Q');

  // Rodapé discreto
  ops.push('0.38 0.48 0.47 rg');
  const footerText = `Exportado pelo Cofre Clínico em ${params.exportedAtLabel} • Confidencial (LGPD)`;
  ops.push(`BT /F1 8.2 Tf ${marginX} ${footerY.toFixed(2)} Td ${pdfLiteralHexWinAnsi(footerText)} Tj ET`);

  return asciiBytes(`${ops.join('\n')}\n`);
}

interface PdfObjectEntry {
  objNum: number;
  body: Uint8Array;
}

export function generateEncryptedClinicalPdf(options: ClinicalPdfDocumentOptions): Uint8Array {
  if (options.photos.length === 0) {
    throw new Error('Selecione ao menos uma imagem para gerar o PDF.');
  }

  const trimmedPassword = options.userPassword.trim();
  if (trimmedPassword.length < 4) {
    throw new Error('A senha do PDF deve ter pelo menos 4 caracteres.');
  }

  const ownerPassword =
    options.ownerPassword?.trim() ||
    `${trimmedPassword}_${bytesToHex(generateRandomBytes(6))}`;

  const encCtx = createPdfEncryptionContext(trimmedPassword, ownerPassword);

  // Alocação de números de objetos:
  // 1: Catalog
  // 2: Info
  // 3: Pages
  // 4: Font Helvetica (/F1)
  // 5: Font Helvetica-Bold (/F2)
  // Para cada foto i (0..N-1):
  //   pageObj = 6 + i * 3
  //   contentObj = 7 + i * 3
  //   imageObj = 8 + i * 3
  // encryptObj = 6 + N * 3

  const photoCount = options.photos.length;
  const catalogObjNum = 1;
  const infoObjNum = 2;
  const pagesObjNum = 3;
  const fontRegularObjNum = 4;
  const fontBoldObjNum = 5;
  const encryptObjNum = 6 + photoCount * 3;

  const objects: PdfObjectEntry[] = [];
  const pageRefs: string[] = [];

  // 1: Catalog
  objects.push({
    objNum: catalogObjNum,
    body: asciiBytes(`<< /Type /Catalog /Pages ${pagesObjNum} 0 R >>`),
  });

  // 2: Info (strings criptografadas com AES-128 usando objNum = 2)
  const encTitle = encryptObjectData(encCtx, infoObjNum, encodeWinAnsi(options.title));
  const encCreator = encryptObjectData(encCtx, infoObjNum, encodeWinAnsi('Cofre Clínico'));
  const encProducer = encryptObjectData(
    encCtx,
    infoObjNum,
    encodeWinAnsi('Cofre Clínico AES-128 PDF')
  );
  objects.push({
    objNum: infoObjNum,
    body: asciiBytes(
      `<< /Title ${pdfHexString(encTitle)} /Creator ${pdfHexString(encCreator)} /Producer ${pdfHexString(encProducer)} >>`
    ),
  });

  // 3: Pages (preenchido após montar refs)
  for (let i = 0; i < photoCount; i += 1) {
    pageRefs.push(`${6 + i * 3} 0 R`);
  }
  objects.push({
    objNum: pagesObjNum,
    body: asciiBytes(`<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${photoCount} >>`),
  });

  // 4 e 5: Fontes padrão com WinAnsiEncoding (suporte total a acentos pt-BR)
  objects.push({
    objNum: fontRegularObjNum,
    body: asciiBytes(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
    ),
  });
  objects.push({
    objNum: fontBoldObjNum,
    body: asciiBytes(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
    ),
  });

  // Páginas, conteúdos e imagens JPEG criptografadas
  for (let i = 0; i < photoCount; i += 1) {
    const photo = options.photos[i];
    const pageObjNum = 6 + i * 3;
    const contentObjNum = 7 + i * 3;
    const imageObjNum = 8 + i * 3;

    const jpegMeta = parseJpegMeta(photo.jpegBytes, photo.fallbackWidth, photo.fallbackHeight);

    const rawContentStream = buildClinicalPageStream({
      pageIndex: i,
      totalPages: photoCount,
      patientName: options.patientName,
      albumName: options.albumName,
      exportedAtLabel: options.exportedAtLabel,
      photo,
      imageWidth: jpegMeta.width,
      imageHeight: jpegMeta.height,
    });

    const encryptedContent = encryptObjectData(encCtx, contentObjNum, rawContentStream);
    const encryptedImage = encryptObjectData(encCtx, imageObjNum, photo.jpegBytes);

    objects.push({
      objNum: pageObjNum,
      body: asciiBytes(
        `<< /Type /Page /Parent ${pagesObjNum} 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ${fontRegularObjNum} 0 R /F2 ${fontBoldObjNum} 0 R >> /XObject << /Im0 ${imageObjNum} 0 R >> >> /Contents ${contentObjNum} 0 R >>`
      ),
    });

    objects.push({
      objNum: contentObjNum,
      body: concatBytes(
        asciiBytes(`<< /Length ${encryptedContent.length} >>\nstream\n`),
        encryptedContent,
        asciiBytes('\nendstream')
      ),
    });

    objects.push({
      objNum: imageObjNum,
      body: concatBytes(
        asciiBytes(
          `<< /Type /XObject /Subtype /Image /Width ${jpegMeta.width} /Height ${jpegMeta.height} /ColorSpace ${jpegMeta.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${encryptedImage.length} >>\nstream\n`
        ),
        encryptedImage,
        asciiBytes('\nendstream')
      ),
    });
  }

  // Objeto /Encrypt (NÃO criptografado)
  objects.push({
    objNum: encryptObjNum,
    body: asciiBytes(
      `<< /Filter /Standard /V 4 /R 4 /Length 128 /P ${encCtx.permissions} /O ${pdfHexString(encCtx.ownerHash)} /U ${pdfHexString(encCtx.userHash)} /CF << /StdCF << /Type /CryptFilter /CFM /AESV2 /AuthEvent /DocOpen /Length 16 >> >> /StmF /StdCF /StrF /StdCF >>`
    ),
  });

  // Serialização final do arquivo PDF + tabela xref
  const chunks: Uint8Array[] = [];
  let byteOffset = 0;

  const pushChunk = (chunk: Uint8Array) => {
    chunks.push(chunk);
    byteOffset += chunk.length;
  };

  // Cabeçalho PDF 1.6 + comentário binário
  pushChunk(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x36, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets = new Map<number, number>();
  for (const obj of objects) {
    offsets.set(obj.objNum, byteOffset);
    pushChunk(asciiBytes(`${obj.objNum} 0 obj\n`));
    pushChunk(obj.body);
    pushChunk(asciiBytes('\nendobj\n'));
  }

  const xrefOffset = byteOffset;
  const totalObjects = encryptObjNum + 1;
  const xrefLines: string[] = [`xref\n0 ${totalObjects}\n0000000000 65535 f \n`];
  for (let objNum = 1; objNum < totalObjects; objNum += 1) {
    const off = offsets.get(objNum) ?? 0;
    xrefLines.push(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  pushChunk(asciiBytes(xrefLines.join('')));

  const fileIdHex = pdfHexString(encCtx.fileId);
  pushChunk(
    asciiBytes(
      `trailer\n<< /Size ${totalObjects} /Root ${catalogObjNum} 0 R /Info ${infoObjNum} 0 R /Encrypt ${encryptObjNum} 0 R /ID [${fileIdHex} ${fileIdHex}] >>\nstartxref\n${xrefOffset}\n%%EOF\n`
    )
  );

  return concatBytes(...chunks);
}
