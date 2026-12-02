/**
 * Pure TypeScript, zero-dependency Store-mode (method 0, uncompressed) ZIP builder.
 * Designed for already-compressed podcast audio binaries (MP3/M4A/AAC/OGG) with full
 * UTF-8 filename support (bit 11 flag 0x0800) for Korean/Japanese/Unicode paths.
 */

export interface ZipEntryInput {
  path: string;
  data: Uint8Array | Blob;
  modifiedAt?: number;
}

const MAX_ZIP32_ENTRIES = 0xffff; // 65,535
const MAX_ZIP32_SIZE = 0xffffffff; // 4 GiB - 1

const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const UTF8_FLAG = 0x0800;
const STORE_METHOD = 0;
const VERSION_NEEDED = 20;
const VERSION_MADE_BY = 20;

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function encodeUtf8(value: string): Uint8Array<ArrayBuffer> {
  if (textEncoder) {
    const encoded = textEncoder.encode(value);
    return new Uint8Array(encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength));
  }
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i += 1) {
    let cp = value.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (cp <= 0x7f) {
      bytes.push(cp);
    } else if (cp <= 0x7ff) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp <= 0xffff) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    }
  }
  const out = new Uint8Array(new ArrayBuffer(bytes.length));
  out.set(bytes);
  return out;
}

/**
 * Incrementally update an IEEE 802.3 CRC-32 accumulator.
 */
export function crc32Update(crc: number, data: Uint8Array): number {
  let c = crc >>> 0;
  for (let i = 0; i < data.length; i += 1) {
    c = (c >>> 8) ^ CRC32_TABLE[(c ^ data[i]) & 0xff];
  }
  return c >>> 0;
}

/**
 * Compute IEEE 802.3 CRC-32 checksum for a byte buffer.
 */
export function crc32(data: Uint8Array): number {
  return (crc32Update(0xffffffff, data) ^ 0xffffffff) >>> 0;
}

async function crc32Blob(blob: Blob, signal?: AbortSignal): Promise<number> {
  let crc = 0xffffffff;
  if (typeof blob.stream === 'function') {
    const reader = blob.stream().getReader();
    try {
      while (true) {
        if (signal?.aborted) {
          await reader.cancel().catch(() => {});
          throw new DOMException('Aborted', 'AbortError');
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          crc = crc32Update(crc, value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  const chunkSize = 4 * 1024 * 1024;
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const buf = await blob.slice(offset, offset + chunkSize).arrayBuffer();
    crc = crc32Update(crc, new Uint8Array(buf));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(timestampMs?: number): { dosTime: number; dosDate: number } {
  const date = new Date(
    typeof timestampMs === 'number' && Number.isFinite(timestampMs) ? timestampMs : Date.now()
  );
  const year = date.getFullYear();
  if (year < 1980) {
    return { dosTime: 0, dosDate: (1 << 5) | 1 };
  }
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function normalizeZipPath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\/+/, '') || 'file';
}

function toBlobSafeUint8Array(data: Uint8Array): Uint8Array<ArrayBuffer> {
  if (data.buffer instanceof ArrayBuffer) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  const copy = new Uint8Array(new ArrayBuffer(data.byteLength));
  copy.set(data);
  return copy;
}

interface CentralDirMeta {
  nameBytes: Uint8Array<ArrayBuffer>;
  crc: number;
  size: number;
  dosTime: number;
  dosDate: number;
  localHeaderOffset: number;
}

function createLocalFileHeader(
  nameBytes: Uint8Array<ArrayBuffer>,
  crc: number,
  size: number,
  dosTime: number,
  dosDate: number
): Uint8Array<ArrayBuffer> {
  const localHeader = new Uint8Array(new ArrayBuffer(30 + nameBytes.byteLength));
  const view = new DataView(localHeader.buffer);
  view.setUint32(0, 0x04034b50, true); // Local file header signature
  view.setUint16(4, VERSION_NEEDED, true);
  view.setUint16(6, UTF8_FLAG, true);
  view.setUint16(8, STORE_METHOD, true);
  view.setUint16(10, dosTime, true);
  view.setUint16(12, dosDate, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameBytes.byteLength, true);
  view.setUint16(28, 0, true); // Extra field length
  localHeader.set(nameBytes, 30);
  return localHeader;
}

function finalizeZipParts(
  parts: BlobPart[],
  centralRecords: CentralDirMeta[],
  centralDirectoryOffset: number
): Blob {
  let centralDirectorySize = 0;

  for (const rec of centralRecords) {
    const cdHeader = new Uint8Array(new ArrayBuffer(46 + rec.nameBytes.byteLength));
    const view = new DataView(cdHeader.buffer);
    view.setUint32(0, 0x02014b50, true); // Central directory file header signature
    view.setUint16(4, VERSION_MADE_BY, true);
    view.setUint16(6, VERSION_NEEDED, true);
    view.setUint16(8, UTF8_FLAG, true);
    view.setUint16(10, STORE_METHOD, true);
    view.setUint16(12, rec.dosTime, true);
    view.setUint16(14, rec.dosDate, true);
    view.setUint32(16, rec.crc, true);
    view.setUint32(20, rec.size, true);
    view.setUint32(24, rec.size, true);
    view.setUint16(28, rec.nameBytes.byteLength, true);
    view.setUint16(30, 0, true); // Extra field length
    view.setUint16(32, 0, true); // File comment length
    view.setUint16(34, 0, true); // Disk number start
    view.setUint16(36, 0, true); // Internal file attributes
    view.setUint32(38, 0, true); // External file attributes
    view.setUint32(42, rec.localHeaderOffset >>> 0, true);
    cdHeader.set(rec.nameBytes, 46);

    parts.push(cdHeader);
    centralDirectorySize += cdHeader.byteLength;
  }

  if (centralDirectoryOffset + centralDirectorySize + 22 > MAX_ZIP32_SIZE) {
    throw new Error(
      'ZIP 파일 총 크기가 4GB 제한을 초과합니다. 더 작은 묶음으로 나누어 내보내 주세요.'
    );
  }

  const eocd = new Uint8Array(new ArrayBuffer(22));
  const eocdView = new DataView(eocd.buffer);
  const count = centralRecords.length;
  eocdView.setUint32(0, 0x06054b50, true); // End of central directory signature
  eocdView.setUint16(4, 0, true); // Number of this disk
  eocdView.setUint16(6, 0, true); // Disk where central directory starts
  eocdView.setUint16(8, count, true); // Number of central directory records on this disk
  eocdView.setUint16(10, count, true); // Total number of central directory records
  eocdView.setUint32(12, centralDirectorySize >>> 0, true);
  eocdView.setUint32(16, centralDirectoryOffset >>> 0, true);
  eocdView.setUint16(20, 0, true); // Comment length

  parts.push(eocd);
  return new Blob(parts, { type: 'application/zip' });
}

function validateEntryLimits(entriesCount: number): void {
  if (entriesCount > MAX_ZIP32_ENTRIES) {
    throw new Error(
      `한 번에 ZIP으로 내보낼 수 있는 최대 파일 수(${MAX_ZIP32_ENTRIES.toLocaleString()}개)를 초과했습니다. 여러 번 나누어 내보내 주세요.`
    );
  }
}

function assertZipSizeFits(nextOffset: number, entrySize: number): void {
  if (entrySize > MAX_ZIP32_SIZE || nextOffset > MAX_ZIP32_SIZE) {
    throw new Error(
      'ZIP 파일 총 크기가 4GB 제한을 초과합니다. 더 작은 묶음으로 나누어 내보내 주세요.'
    );
  }
}

/**
 * Build a Store-mode (uncompressed) ZIP archive Blob from in-memory byte entries.
 */
export function buildZipBlob(entries: ZipEntryInput[]): Blob {
  validateEntryLimits(entries.length);
  const parts: BlobPart[] = [];
  const centralRecords: CentralDirMeta[] = [];
  let currentOffset = 0;

  for (const entry of entries) {
    if (!(entry.data instanceof Uint8Array)) {
      throw new Error('Blob entries require buildZipBlobAsync.');
    }
    const cleanPath = normalizeZipPath(entry.path);
    const nameBytes = encodeUtf8(cleanPath);
    const payload = toBlobSafeUint8Array(entry.data);
    const size = payload.byteLength;
    assertZipSizeFits(currentOffset + 30 + nameBytes.byteLength + size, size);

    const crc = crc32(payload);
    const { dosTime, dosDate } = toDosDateTime(entry.modifiedAt);
    const localHeader = createLocalFileHeader(nameBytes, crc, size, dosTime, dosDate);

    parts.push(localHeader, payload);
    centralRecords.push({
      nameBytes,
      crc,
      size,
      dosTime,
      dosDate,
      localHeaderOffset: currentOffset,
    });

    currentOffset += localHeader.byteLength + size;
  }

  return finalizeZipParts(parts, centralRecords, currentOffset);
}

/**
 * Async Store-mode ZIP builder that streams Blob entries for CRC-32 calculation
 * without loading entire files into JS RAM and yields periodically to the event loop.
 */
export async function buildZipBlobAsync(
  entries: ZipEntryInput[],
  options?: { signal?: AbortSignal }
): Promise<Blob> {
  validateEntryLimits(entries.length);
  const parts: BlobPart[] = [];
  const centralRecords: CentralDirMeta[] = [];
  let currentOffset = 0;

  for (let i = 0; i < entries.length; i += 1) {
    if (options?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const entry = entries[i];
    const cleanPath = normalizeZipPath(entry.path);
    const nameBytes = encodeUtf8(cleanPath);

    let payloadPart: BlobPart;
    let size: number;
    let crc: number;

    if (entry.data instanceof Uint8Array) {
      const safe = toBlobSafeUint8Array(entry.data);
      size = safe.byteLength;
      assertZipSizeFits(currentOffset + 30 + nameBytes.byteLength + size, size);
      crc = crc32(safe);
      payloadPart = safe;
    } else {
      size = entry.data.size;
      assertZipSizeFits(currentOffset + 30 + nameBytes.byteLength + size, size);
      crc = await crc32Blob(entry.data, options?.signal);
      payloadPart = entry.data;
    }

    const { dosTime, dosDate } = toDosDateTime(entry.modifiedAt);
    const localHeader = createLocalFileHeader(nameBytes, crc, size, dosTime, dosDate);

    parts.push(localHeader, payloadPart);
    centralRecords.push({
      nameBytes,
      crc,
      size,
      dosTime,
      dosDate,
      localHeaderOffset: currentOffset,
    });

    currentOffset += localHeader.byteLength + size;

    if (i % 4 === 3) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  return finalizeZipParts(parts, centralRecords, currentOffset);
}
