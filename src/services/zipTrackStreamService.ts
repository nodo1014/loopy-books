import * as FileSystem from 'expo-file-system/legacy';
import { isZipRangeTrackUri, parseZipRangeTrackUri, ZipRangeTrackSpec } from '../core/zipRangeUri';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pako: { inflateRaw: (input: Uint8Array) => Uint8Array } = require('pako');

const ZIP_TRACK_CACHE_DIR = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? ''}zip-tracks/`;
const LOCAL_HEADER_LOOKAHEAD = 4096;
const MAX_INFLATED_TRACK_BYTES = 60_000_000;

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const memoryUriCache = new Map<string, string>();
const inFlightResolutions = new Map<string, Promise<string>>();

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const len = bytes.byteLength;
  const chunks: string[] = [];
  let i = 0;

  while (i < len) {
    const end = Math.min(i + 12288, len);
    let out = '';
    for (; i + 2 < end; i += 3) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      out +=
        BASE64_ALPHABET[(n >> 18) & 63] +
        BASE64_ALPHABET[(n >> 12) & 63] +
        BASE64_ALPHABET[(n >> 6) & 63] +
        BASE64_ALPHABET[n & 63];
    }
    const rem = end - i;
    if (rem === 1) {
      const n = bytes[i++];
      out +=
        BASE64_ALPHABET[(n >> 2) & 63] +
        BASE64_ALPHABET[(n << 4) & 63] +
        '==';
    } else if (rem === 2) {
      const n = (bytes[i] << 8) | bytes[i + 1];
      i += 2;
      out +=
        BASE64_ALPHABET[(n >> 10) & 63] +
        BASE64_ALPHABET[(n >> 4) & 63] +
        BASE64_ALPHABET[(n << 2) & 63] +
        '=';
    }
    chunks.push(out);
  }
  return chunks.join('');
}

function hashUriKey(uri: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < uri.length; i += 1) {
    const ch = uri.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
  }
  return `z_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

async function ensureDir(dirUri: string): Promise<void> {
  if (!dirUri) throw new Error('로컬 캐시 디렉터리를 사용할 수 없습니다.');
  const info = await FileSystem.getInfoAsync(dirUri);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dirUri, { intermediates: true });
  }
}

/**
 * Fetches a single compressed ZIP entry via HTTP Range and inflates it into MP3 bytes.
 */
export async function fetchAndExtractZipTrackBytes(spec: ZipRangeTrackSpec): Promise<Uint8Array> {
  const origin = new URL(spec.zipUrl).origin;
  const rangeEnd = spec.offset + LOCAL_HEADER_LOOKAHEAD + spec.csize - 1;
  const response = await fetch(spec.zipUrl, {
    headers: {
      Range: `bytes=${spec.offset}-${rangeEnd}`,
      Referer: `${origin}/`,
    },
  });

  if (response.status !== 206 && response.status !== 200) {
    throw new Error(`ZIP 트랙 부분 요청 실패 (HTTP ${response.status})`);
  }

  const sliceBuf = new Uint8Array(await response.arrayBuffer());
  if (sliceBuf.byteLength < 30) {
    throw new Error('ZIP 로컬 파일 헤더가 손상되었습니다.');
  }

  const view = new DataView(sliceBuf.buffer, sliceBuf.byteOffset, sliceBuf.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50) {
    throw new Error('유효한 ZIP 로컬 엔트리 시그니처가 아닙니다.');
  }

  const fnLen = view.getUint16(26, true);
  const exLen = view.getUint16(28, true);
  const dataStart = 30 + fnLen + exLen;
  if (dataStart + spec.csize > sliceBuf.byteLength) {
    throw new Error('ZIP 트랙 데이터 범위가 불완전합니다.');
  }

  const compressed = sliceBuf.subarray(dataStart, dataStart + spec.csize);
  if (spec.method === 0) {
    return compressed;
  }
  if (spec.method === 8) {
    if (spec.usize > MAX_INFLATED_TRACK_BYTES) {
      throw new Error('트랙 크기가 허용 한도를 초과했습니다.');
    }
    return pako.inflateRaw(compressed);
  }
  throw new Error(`지원하지 않는 ZIP 압축 방식입니다 (method=${spec.method})`);
}

export function getCachedZipTrackLocalUri(uri?: string | null): string | null {
  if (!uri) return null;
  return memoryUriCache.get(uri) ?? null;
}

/**
 * Resolves a `#zip=...` MP3 URI into a playable local `file://` MP3 file via HTTP Range (~1MB).
 */
export async function resolveZipTrackToLocalFile(
  uri: string,
  targetPathOverride?: string
): Promise<string> {
  if (!isZipRangeTrackUri(uri)) {
    return uri;
  }

  const spec = parseZipRangeTrackUri(uri);
  if (!spec) {
    throw new Error('유효하지 않은 ZIP 트랙 주소입니다.');
  }

  if (!targetPathOverride) {
    const memHit = memoryUriCache.get(uri);
    if (memHit) {
      const info = await FileSystem.getInfoAsync(memHit);
      if (info.exists) return memHit;
      memoryUriCache.delete(uri);
    }
  }

  const flightKey = targetPathOverride ? `${uri}::${targetPathOverride}` : uri;
  const existingFlight = inFlightResolutions.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const task = (async () => {
    const destUri = targetPathOverride || `${ZIP_TRACK_CACHE_DIR}${hashUriKey(uri)}.mp3`;
    if (!targetPathOverride) {
      await ensureDir(ZIP_TRACK_CACHE_DIR);
      const existingInfo = await FileSystem.getInfoAsync(destUri);
      if (existingInfo.exists && (existingInfo.size ?? 0) > 1024) {
        memoryUriCache.set(uri, destUri);
        return destUri;
      }
    }

    const mp3Bytes = await fetchAndExtractZipTrackBytes(spec);
    const b64 = uint8ArrayToBase64(mp3Bytes);
    await FileSystem.writeAsStringAsync(destUri, b64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (!targetPathOverride) {
      memoryUriCache.set(uri, destUri);
    }
    return destUri;
  })().finally(() => {
    inFlightResolutions.delete(flightKey);
  });

  inFlightResolutions.set(flightKey, task);
  return task;
}

export function prefetchZipTrack(uri?: string | null): void {
  if (!uri || !isZipRangeTrackUri(uri)) return;
  if (memoryUriCache.has(uri)) return;
  void resolveZipTrackToLocalFile(uri).catch(() => {});
}
