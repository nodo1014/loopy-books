/**
 * Web offline audio storage service.
 * Primary backend: Origin Private File System (OPFS) in secure contexts (`https://` or `localhost`).
 * Automatic fallback: IndexedDB (`podnyangi_web_audio`) on LAN HTTP or browsers without OPFS writable support.
 *
 * URI conventions:
 * - `opfs://podcasts/{folder}/{fileName}`
 * - `idb://{episodeId}/{fileName}`
 */

import {
  idbDeleteKey,
  idbGetAllKeys,
  idbGetBlob,
  idbPutBlob,
} from './webDownloadIdb';

const OPFS_ROOT_FOLDER = 'podcasts';
const OPFS_TEMP_FOLDER = 'stt_cache';
const IDB_TEMP_PREFIX = 'idb://stt_cache/';
const MAX_WEB_TEMP_CACHE_BYTES = 500 * 1024 * 1024;
const MAX_IDB_TEMP_ENTRIES = 100;

const verifiedUris = new Set<string>();
let indexInitialized = false;
let initPromise: Promise<void> | null = null;

// Cache `localUri -> blob:` URL and reverse lookup to prevent ObjectURL memory leaks.
const playableUrlCache = new Map<string, string>();
const blobToLocalUri = new Map<string, string>();
const inFlightPlayableResolutions = new Map<string, Promise<string>>();

let beforeUnloadHandler: ((event: BeforeUnloadEvent) => void) | null = null;

function utf8CodePointByteLength(cp: number): number {
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

function cleanUnsafeName(raw: string): string {
  return (raw || '')
    .replace(/[\x00-\x1f\x7f\\/:*?"<>|#%;]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
}

function sanitizeSegment(
  name: string,
  fallback = '기타',
  maxChars = 60,
  maxUtf8Bytes = 150
): string {
  const cleaned = cleanUnsafeName(name);
  let out = '';
  let charCount = 0;
  let byteCount = 0;
  for (const ch of cleaned) {
    const cp = ch.codePointAt(0) ?? 0;
    const bytes = utf8CodePointByteLength(cp);
    if (charCount + 1 > maxChars || byteCount + bytes > maxUtf8Bytes) break;
    out += ch;
    charCount += 1;
    byteCount += bytes;
  }
  const trimmed = out.replace(/^[.\s]+|[.\s]+$/g, '');
  return !trimmed || trimmed === '.' || trimmed === '..' ? fallback : trimmed;
}

function shortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function sanitizeFileName(fileName: string, fallback = 'episode.mp3'): string {
  const stripped = cleanUnsafeName(fileName);
  return !stripped || stripped === '.' || stripped === '..' ? fallback : stripped;
}

function toArrayBufferView(data: Uint8Array): Uint8Array<ArrayBuffer> {
  if (data.buffer instanceof ArrayBuffer) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  const copy = new Uint8Array(new ArrayBuffer(data.byteLength));
  copy.set(data);
  return copy;
}

function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage !== 'undefined' &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

async function getOpfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  if (!isOpfsSupported()) return null;
  try {
    return await navigator.storage.getDirectory();
  } catch {
    return null;
  }
}

async function iterateDirectoryEntries(
  dir: FileSystemDirectoryHandle
): Promise<FileSystemHandle[]> {
  const handles: FileSystemHandle[] = [];
  if (typeof dir.values === 'function') {
    for await (const handle of dir.values()) {
      handles.push(handle);
    }
    return handles;
  }
  if (typeof dir.entries === 'function') {
    for await (const [, handle] of dir.entries()) {
      handles.push(handle);
    }
  }
  return handles;
}

function parseOpfsSegments(localUri: string): string[] | null {
  if (!localUri.startsWith('opfs://')) return null;
  const raw = localUri.slice('opfs://'.length);
  const segments = raw
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..');
  return segments.length >= 2 ? segments : null;
}

async function resolveOpfsFileLocation(
  localUri: string
): Promise<{
  root: FileSystemDirectoryHandle;
  parentSegments: string[];
  parentDir: FileSystemDirectoryHandle;
  fileName: string;
  fileHandle: FileSystemFileHandle;
} | null> {
  const segments = parseOpfsSegments(localUri);
  if (!segments) return null;
  const root = await getOpfsRoot();
  if (!root) return null;

  const fileName = segments[segments.length - 1];
  const parentSegments = segments.slice(0, -1);
  let dir = root;
  for (const seg of parentSegments) {
    dir = await dir.getDirectoryHandle(seg, { create: false });
  }
  const fileHandle = await dir.getFileHandle(fileName, { create: false });
  return { root, parentSegments, parentDir: dir, fileName, fileHandle };
}

async function cleanupEmptyOpfsFolder(
  root: FileSystemDirectoryHandle,
  parentDir: FileSystemDirectoryHandle,
  parentSegments: string[]
): Promise<void> {
  if (parentSegments.length < 2 || parentSegments[0] !== OPFS_ROOT_FOLDER) return;
  try {
    const remaining = await iterateDirectoryEntries(parentDir);
    if (remaining.length === 0) {
      const podcastsDir = await root.getDirectoryHandle(OPFS_ROOT_FOLDER, {
        create: false,
      });
      await podcastsDir.removeEntry(parentSegments[1]).catch(() => {});
    }
  } catch {
    // Ignore cleanup errors
  }
}

async function scanOpfsFolderIntoIndex(
  root: FileSystemDirectoryHandle,
  folderName: string,
  allowSubfolders: boolean
): Promise<void> {
  let folderHandle: FileSystemDirectoryHandle;
  try {
    folderHandle = await root.getDirectoryHandle(folderName, { create: false });
  } catch {
    return;
  }

  const entries = await iterateDirectoryEntries(folderHandle);
  for (const entry of entries) {
    if (allowSubfolders && entry.kind === 'directory') {
      const subHandle = entry as FileSystemDirectoryHandle;
      const files = await iterateDirectoryEntries(subHandle);
      for (const fileEntry of files) {
        if (fileEntry.kind !== 'file') continue;
        try {
          const file = await (fileEntry as FileSystemFileHandle).getFile();
          if (file.size > 0) {
            verifiedUris.add(`opfs://${folderName}/${subHandle.name}/${fileEntry.name}`);
          }
        } catch {
          // Skip unreadable entry
        }
      }
    } else if (entry.kind === 'file') {
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        if (file.size > 0) {
          verifiedUris.add(`opfs://${folderName}/${entry.name}`);
        }
      } catch {
        // Skip unreadable entry
      }
    }
  }
}

async function scanOpfsIntoIndex(): Promise<void> {
  const root = await getOpfsRoot();
  if (!root) return;
  await scanOpfsFolderIntoIndex(root, OPFS_ROOT_FOLDER, true);
  await scanOpfsFolderIntoIndex(root, OPFS_TEMP_FOLDER, false);
}

async function scanIdbIntoIndex(): Promise<void> {
  const keys = await idbGetAllKeys();
  for (const key of keys) {
    if (key.startsWith('idb://')) {
      verifiedUris.add(key);
    }
  }
}

function getWebOpfsTempUri(episodeId: string): string {
  return `opfs://${OPFS_TEMP_FOLDER}/stt_${shortHash(episodeId)}.bin`;
}

function getWebIdbTempUri(episodeId: string): string {
  return `${IDB_TEMP_PREFIX}${episodeId}`;
}

export function getWebTempAudioUriSync(episodeId: string): string | null {
  if (!episodeId) return null;
  const opfsUri = getWebOpfsTempUri(episodeId);
  if (verifiedUris.has(opfsUri)) return opfsUri;
  const idbUri = getWebIdbTempUri(episodeId);
  if (verifiedUris.has(idbUri)) return idbUri;
  return null;
}

export function isWebLocalUri(uri: string | null | undefined): boolean {
  return typeof uri === 'string' && (uri.startsWith('opfs://') || uri.startsWith('idb://'));
}

/**
 * Scan OPFS and IndexedDB keys into the in-memory verified set on startup.
 */
export async function initWebDownloadIndex(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await Promise.all([
        scanOpfsIntoIndex().catch(() => {}),
        scanIdbIntoIndex().catch(() => {}),
      ]);
    } finally {
      indexInitialized = true;
    }
  })();

  return initPromise;
}

export function isWebDownloadIndexReady(): boolean {
  return indexInitialized;
}

/**
 * Synchronous check for whether a web-local URI is cached.
 * Returns true optimistically while startup indexing is still running.
 */
export function hasWebAudioCachedSync(localUri: string): boolean {
  if (!isWebLocalUri(localUri)) return false;
  if (!indexInitialized) return true;
  return verifiedUris.has(localUri);
}

function isHtmlContentType(response: Response): boolean {
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html') || ct.includes('application/xhtml');
}

async function fetchAudioWithProxyFallback(
  audioUrl: string,
  signal?: AbortSignal
): Promise<Response> {
  const isHttpsPage =
    typeof window !== 'undefined' && window.location?.protocol === 'https:';
  const canTryDirect = !isHttpsPage || audioUrl.startsWith('https://');

  if (canTryDirect) {
    try {
      const directResp = await fetch(audioUrl, { signal });
      if (directResp.ok && !isHtmlContentType(directResp)) {
        return directResp;
      }
      // Drain/cancel unused body before falling back to proxy
      try {
        await directResp.body?.cancel();
      } catch {}
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) {
        throw err;
      }
      // CORS or network error: fall through to same-origin audio proxy
    }
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const proxyUrl = `/api/proxy/audio?url=${encodeURIComponent(audioUrl)}`;
  const proxyResp = await fetch(proxyUrl, { signal });
  if (!proxyResp.ok) {
    try {
      await proxyResp.body?.cancel();
    } catch {}
    throw new Error(`오디오 다운로드 실패 (HTTP ${proxyResp.status})`);
  }
  if (isHtmlContentType(proxyResp)) {
    try {
      await proxyResp.body?.cancel();
    } catch {}
    throw new Error('오디오 대신 HTML 응답이 반환되었습니다.');
  }
  return proxyResp;
}

async function abortWritableSafely(
  writable: FileSystemWritableFileStream,
  alsoCloseOnError = false
): Promise<void> {
  try {
    await writable.abort();
  } catch {
    if (alsoCloseOnError) {
      try {
        await writable.close();
      } catch {}
    }
  }
}

async function tryOpenOpfsWritable(
  folderName: string,
  fileName: string
): Promise<{
  writable: FileSystemWritableFileStream;
  fileHandle: FileSystemFileHandle;
  folderDir: FileSystemDirectoryHandle;
  localUri: string;
} | null> {
  const root = await getOpfsRoot();
  if (!root) return null;
  try {
    const podcastsDir = await root.getDirectoryHandle(OPFS_ROOT_FOLDER, { create: true });
    const folderDir = await podcastsDir.getDirectoryHandle(folderName, { create: true });
    const fileHandle = await folderDir.getFileHandle(fileName, { create: true });
    if (typeof fileHandle.createWritable !== 'function') return null;
    const writable = await fileHandle.createWritable();
    return {
      writable,
      fileHandle,
      folderDir,
      localUri: `opfs://${OPFS_ROOT_FOLDER}/${folderName}/${fileName}`,
    };
  } catch {
    return null;
  }
}

/**
 * Stream-download podcast audio into OPFS (primary) or IndexedDB (fallback)
 * without triggering browser Save-As dialogs.
 */
export async function saveWebAudioFromUrl(params: {
  episodeId: string;
  folderName: string;
  fileName: string;
  audioUrl: string;
  signal?: AbortSignal;
  onProgress?: (p: { bytesWritten: number; totalBytes: number }) => void;
}): Promise<{ localUri: string; size: number }> {
  const safeFolder = sanitizeSegment(params.folderName || '기타', '기타');
  const safeFile = sanitizeFileName(params.fileName || `${params.episodeId}.mp3`);

  const response = await fetchAudioWithProxyFallback(params.audioUrl, params.signal);
  if (isHtmlContentType(response)) {
    try {
      await response.body?.cancel();
    } catch {}
    throw new Error('오디오 대신 HTML 응답이 반환되었습니다.');
  }

  const contentLengthRaw = response.headers.get('content-length');
  const parsedLength = contentLengthRaw ? parseInt(contentLengthRaw, 10) : 0;
  const totalBytes = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : 0;
  const contentType = response.headers.get('content-type') || 'audio/mpeg';

  const opfsTarget = await tryOpenOpfsWritable(safeFolder, safeFile);

  let bytesWritten = 0;
  const idbChunks: BlobPart[] = [];
  const reader = response.body?.getReader();

  const onAbort = () => {
    if (reader) {
      reader.cancel().catch(() => {});
    }
  };
  params.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    if (reader) {
      while (true) {
        if (params.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        const chunk = toArrayBufferView(value);
        if (opfsTarget) {
          await opfsTarget.writable.write(chunk);
        } else {
          idbChunks.push(chunk);
        }

        bytesWritten += chunk.byteLength;
        params.onProgress?.({ bytesWritten, totalBytes });
      }
    } else {
      if (params.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const buffer = await response.arrayBuffer();
      const chunk = new Uint8Array(buffer);
      if (chunk.byteLength > 0) {
        if (opfsTarget) {
          await opfsTarget.writable.write(chunk);
        } else {
          idbChunks.push(chunk);
        }
        bytesWritten = chunk.byteLength;
        params.onProgress?.({ bytesWritten, totalBytes });
      }
    }

    if (bytesWritten <= 0) {
      throw new Error('빈 파일이 다운로드되었습니다.');
    }

    if (opfsTarget) {
      await opfsTarget.writable.close();
      const writtenFile = await opfsTarget.fileHandle.getFile();
      if (writtenFile.size <= 0) {
        await opfsTarget.folderDir.removeEntry(safeFile).catch(() => {});
        throw new Error('빈 파일이 다운로드되었습니다.');
      }
      verifiedUris.add(opfsTarget.localUri);
      return { localUri: opfsTarget.localUri, size: writtenFile.size };
    }

    const blob = new Blob(idbChunks, { type: contentType || 'audio/mpeg' });
    if (blob.size <= 0) {
      throw new Error('빈 파일이 다운로드되었습니다.');
    }
    const idbUri = `idb://${params.episodeId}/${safeFile}`;
    await idbPutBlob(idbUri, blob);
    verifiedUris.add(idbUri);
    return { localUri: idbUri, size: blob.size };
  } catch (err) {
    if (opfsTarget) {
      await abortWritableSafely(opfsTarget.writable, true);
      await opfsTarget.folderDir.removeEntry(safeFile).catch(() => {});
    }
    throw err;
  } finally {
    params.signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Read a stored web audio file as a Blob from OPFS or IndexedDB.
 */
export async function readWebAudioBlob(localUri: string): Promise<Blob | null> {
  if (!localUri) return null;

  if (localUri.startsWith('opfs://')) {
    try {
      const location = await resolveOpfsFileLocation(localUri);
      if (!location) return null;
      const file = await location.fileHandle.getFile();
      return file.size > 0 ? file : null;
    } catch {
      return null;
    }
  }

  if (localUri.startsWith('idb://')) {
    return idbGetBlob(localUri);
  }

  return null;
}

/**
 * Resolve a stored web-local URI into a playable `blob:` Object URL (cached per localUri).
 */
export async function resolveWebAudioPlayableUri(localUri: string): Promise<string> {
  const cached = playableUrlCache.get(localUri);
  if (cached) return cached;

  const existingPromise = inFlightPlayableResolutions.get(localUri);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    const blob = await readWebAudioBlob(localUri);
    if (!blob || blob.size <= 0) {
      throw new Error('로컬 오디오 파일을 찾을 수 없습니다.');
    }
    const blobUrl = URL.createObjectURL(blob);
    playableUrlCache.set(localUri, blobUrl);
    blobToLocalUri.set(blobUrl, localUri);
    return blobUrl;
  })();

  inFlightPlayableResolutions.set(localUri, task);
  try {
    return await task;
  } finally {
    if (inFlightPlayableResolutions.get(localUri) === task) {
      inFlightPlayableResolutions.delete(localUri);
    }
  }
}

export function revokeWebAudioPlayableUri(blobUrl: string): void {
  if (!blobUrl) return;
  try {
    URL.revokeObjectURL(blobUrl);
  } catch {}
  const localUri = blobToLocalUri.get(blobUrl);
  if (localUri) {
    blobToLocalUri.delete(blobUrl);
    if (playableUrlCache.get(localUri) === blobUrl) {
      playableUrlCache.delete(localUri);
    }
  }
}

export function revokeAllWebAudioPlayableUris(): void {
  for (const blobUrl of playableUrlCache.values()) {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {}
  }
  playableUrlCache.clear();
  blobToLocalUri.clear();
}

async function opfsFileExists(
  dir: FileSystemDirectoryHandle,
  fileName: string
): Promise<boolean> {
  try {
    await dir.getFileHandle(fileName, { create: false });
    return true;
  } catch {
    return false;
  }
}

function updatePlayableCacheUri(oldUri: string, newUri: string): void {
  const cachedBlobUrl = playableUrlCache.get(oldUri);
  if (cachedBlobUrl) {
    playableUrlCache.delete(oldUri);
    playableUrlCache.set(newUri, cachedBlobUrl);
    blobToLocalUri.set(cachedBlobUrl, newUri);
  }
}

/**
 * Move an OPFS-stored audio file into a different folder directory and return the new URI.
 * For `idb://` URIs, returns `localUri` unchanged (folder grouping is metadata-based).
 */
export async function moveWebAudioToFolder(
  localUri: string,
  targetFolder: string,
  fileName: string,
  episodeId?: string
): Promise<string> {
  if (!localUri.startsWith('opfs://')) {
    return localUri;
  }

  const srcLocation = await resolveOpfsFileLocation(localUri);
  if (!srcLocation) {
    throw new Error('이동할 오디오 파일을 찾을 수 없습니다.');
  }

  const safeTargetFolder = sanitizeSegment(targetFolder || '기타', '기타');
  const safeFileName = sanitizeFileName(fileName || srcLocation.fileName, srcLocation.fileName);
  const initialUri = `opfs://${OPFS_ROOT_FOLDER}/${safeTargetFolder}/${safeFileName}`;

  if (initialUri === localUri) {
    return localUri;
  }

  const srcFile = await srcLocation.fileHandle.getFile();
  if (srcFile.size <= 0) {
    throw new Error('원본 오디오 파일이 비어 있습니다.');
  }

  const podcastsDir = await srcLocation.root.getDirectoryHandle(OPFS_ROOT_FOLDER, { create: true });
  const destFolderDir = await podcastsDir.getDirectoryHandle(safeTargetFolder, { create: true });

  let targetFileName = safeFileName;
  let attempt = 0;
  while (await opfsFileExists(destFolderDir, targetFileName)) {
    const candidateUri = `opfs://${OPFS_ROOT_FOLDER}/${safeTargetFolder}/${targetFileName}`;
    if (candidateUri === localUri) {
      return localUri;
    }
    const dotIdx = safeFileName.lastIndexOf('.');
    const base = dotIdx > 0 ? safeFileName.slice(0, dotIdx) : safeFileName;
    const ext = dotIdx > 0 ? safeFileName.slice(dotIdx) : '';
    const hash = shortHash(episodeId || localUri);
    const suffix = attempt === 0 && !base.endsWith(`_${hash}`) ? `_${hash}` : `_${hash}_${attempt + 1}`;
    targetFileName = sanitizeFileName(
      `${base.slice(0, Math.max(10, 100 - suffix.length))}${suffix}${ext}`,
      safeFileName
    );
    attempt += 1;
    if (attempt >= 50) {
      throw new Error('대상 폴더에 동일한 이름의 파일이 이미 존재합니다.');
    }
  }

  const newLocalUri = `opfs://${OPFS_ROOT_FOLDER}/${safeTargetFolder}/${targetFileName}`;
  const destFileHandle = await destFolderDir.getFileHandle(targetFileName, { create: true });

  if (typeof destFileHandle.createWritable !== 'function') {
    const fallbackEpId = episodeId || shortHash(localUri);
    const idbFallbackUri = `idb://${fallbackEpId}/${targetFileName}`;
    await idbPutBlob(idbFallbackUri, srcFile);
    await srcLocation.parentDir.removeEntry(srcLocation.fileName).catch(() => {});
    await cleanupEmptyOpfsFolder(srcLocation.root, srcLocation.parentDir, srcLocation.parentSegments);
    verifiedUris.delete(localUri);
    verifiedUris.add(idbFallbackUri);
    updatePlayableCacheUri(localUri, idbFallbackUri);
    return idbFallbackUri;
  }

  const writable = await destFileHandle.createWritable();
  try {
    if (typeof srcFile.stream === 'function') {
      await srcFile.stream().pipeTo(writable);
    } else {
      await writable.write(await srcFile.arrayBuffer());
      await writable.close();
    }
  } catch (err) {
    await abortWritableSafely(writable);
    await destFolderDir.removeEntry(targetFileName).catch(() => {});
    throw err;
  }

  await srcLocation.parentDir.removeEntry(srcLocation.fileName).catch(() => {});
  await cleanupEmptyOpfsFolder(srcLocation.root, srcLocation.parentDir, srcLocation.parentSegments);

  verifiedUris.delete(localUri);
  verifiedUris.add(newLocalUri);
  updatePlayableCacheUri(localUri, newLocalUri);
  return newLocalUri;
}

async function pruneOpfsTempCacheIfNeeded(
  tempDir: FileSystemDirectoryHandle,
  keepUri: string
): Promise<void> {
  try {
    const entries = await iterateDirectoryEntries(tempDir);
    const files: { name: string; uri: string; size: number; mtime: number }[] = [];
    let totalBytes = 0;

    for (const entry of entries) {
      if (entry.kind !== 'file') continue;
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        totalBytes += file.size;
        files.push({
          name: entry.name,
          uri: `opfs://${OPFS_TEMP_FOLDER}/${entry.name}`,
          size: file.size,
          mtime: file.lastModified ?? 0,
        });
      } catch {
        // Skip unreadable entry
      }
    }

    if (totalBytes <= MAX_WEB_TEMP_CACHE_BYTES) return;
    files.sort((a, b) => a.mtime - b.mtime);
    for (const item of files) {
      if (totalBytes <= MAX_WEB_TEMP_CACHE_BYTES * 0.85) break;
      if (item.uri === keepUri) continue;
      try {
        await tempDir.removeEntry(item.name);
        verifiedUris.delete(item.uri);
        const cachedBlobUrl = playableUrlCache.get(item.uri);
        if (cachedBlobUrl) revokeWebAudioPlayableUri(cachedBlobUrl);
        totalBytes -= item.size;
      } catch {
        // Ignore prune error
      }
    }
  } catch {
    // Non-fatal LRU prune failure
  }
}

async function pruneIdbTempCacheIfNeeded(keepUri: string): Promise<void> {
  try {
    const keys = await idbGetAllKeys();
    const tempKeys = keys.filter((k) => k.startsWith(IDB_TEMP_PREFIX) && k !== keepUri);
    while (tempKeys.length > MAX_IDB_TEMP_ENTRIES - 1) {
      const oldest = tempKeys.shift();
      if (!oldest) break;
      await deleteWebAudio(oldest);
    }
  } catch {
    // Non-fatal IDB prune failure
  }
}

/**
 * Persist fetched STT audio bytes in web temp cache (OPFS or IndexedDB) so playback
 * and seeking stay locked to the exact audio binary used for transcription (DAI-safe).
 */
export async function saveWebTempAudioBytes(
  episodeId: string,
  bytes: ArrayBuffer,
  contentType = 'audio/mpeg'
): Promise<string | null> {
  if (!episodeId || bytes.byteLength <= 1024) return null;

  const root = await getOpfsRoot();
  if (root) {
    try {
      const tempDir = await root.getDirectoryHandle(OPFS_TEMP_FOLDER, { create: true });
      const fileName = `stt_${shortHash(episodeId)}.bin`;
      const opfsUri = `opfs://${OPFS_TEMP_FOLDER}/${fileName}`;
      const fileHandle = await tempDir.getFileHandle(fileName, { create: true });
      if (typeof fileHandle.createWritable === 'function') {
        const writable = await fileHandle.createWritable();
        try {
          await writable.write(new Uint8Array(bytes));
          await writable.close();
          verifiedUris.add(opfsUri);
          void pruneOpfsTempCacheIfNeeded(tempDir, opfsUri);
          return opfsUri;
        } catch {
          await abortWritableSafely(writable, true);
          await tempDir.removeEntry(fileName).catch(() => {});
        }
      }
    } catch {
      // Fall through to IndexedDB temp cache
    }
  }

  try {
    const idbUri = getWebIdbTempUri(episodeId);
    const blob = new Blob([bytes], { type: contentType || 'audio/mpeg' });
    if (blob.size <= 1024) return null;
    await idbPutBlob(idbUri, blob);
    verifiedUris.add(idbUri);
    void pruneIdbTempCacheIfNeeded(idbUri);
    return idbUri;
  } catch {
    return null;
  }
}

export async function deleteWebTempAudio(episodeId: string): Promise<void> {
  if (!episodeId) return;
  const opfsUri = getWebOpfsTempUri(episodeId);
  const idbUri = getWebIdbTempUri(episodeId);
  if (verifiedUris.has(opfsUri)) {
    await deleteWebAudio(opfsUri);
  }
  if (verifiedUris.has(idbUri)) {
    await deleteWebAudio(idbUri);
  }
}

/**
 * Promote an episode's existing web STT temp cache entry (OPFS or IndexedDB) into
 * permanent download storage without re-downloading over the network.
 */
export async function promoteWebTempAudioToDownload(params: {
  episodeId: string;
  folderName: string;
  fileName: string;
}): Promise<{ localUri: string; size: number } | null> {
  if (!isWebDownloadIndexReady()) {
    await initWebDownloadIndex();
  }
  const tempUri = getWebTempAudioUriSync(params.episodeId);
  if (!tempUri) return null;

  const blob = await readWebAudioBlob(tempUri);
  if (!blob || blob.size <= 1024) {
    await deleteWebAudio(tempUri).catch(() => {});
    return null;
  }

  const safeFolder = sanitizeSegment(params.folderName || '기타', '기타');
  const safeFile = sanitizeFileName(params.fileName || `${params.episodeId}.mp3`);

  let destUri: string | null = null;
  const opfsTarget = await tryOpenOpfsWritable(safeFolder, safeFile);
  if (opfsTarget) {
    try {
      if (typeof blob.stream === 'function') {
        await blob.stream().pipeTo(opfsTarget.writable);
      } else {
        await opfsTarget.writable.write(await blob.arrayBuffer());
        await opfsTarget.writable.close();
      }
      const writtenFile = await opfsTarget.fileHandle.getFile();
      if (writtenFile.size > 0) {
        destUri = opfsTarget.localUri;
      } else {
        await opfsTarget.folderDir.removeEntry(safeFile).catch(() => {});
      }
    } catch {
      await abortWritableSafely(opfsTarget.writable, true);
      await opfsTarget.folderDir.removeEntry(safeFile).catch(() => {});
    }
  }

  if (!destUri) {
    const idbUri = `idb://${params.episodeId}/${safeFile}`;
    await idbPutBlob(idbUri, blob);
    destUri = idbUri;
  }

  verifiedUris.add(destUri);
  // Preserve any active blob: URL mapped to the temp URI before removing the temp entry.
  updatePlayableCacheUri(tempUri, destUri);
  await deleteWebAudio(tempUri).catch(() => {});
  return { localUri: destUri, size: blob.size };
}

export async function getWebTempAudioByteSize(episodeId: string): Promise<number> {
  const tempUri = getWebTempAudioUriSync(episodeId);
  if (!tempUri) return 0;
  const blob = await readWebAudioBlob(tempUri);
  return blob?.size ?? 0;
}

export async function clearAllWebTempAudio(): Promise<void> {
  if (!isWebDownloadIndexReady()) {
    await initWebDownloadIndex();
  }
  const opfsTempPrefix = `opfs://${OPFS_TEMP_FOLDER}/`;
  const tempUris = Array.from(verifiedUris).filter(
    (uri) => uri.startsWith(opfsTempPrefix) || uri.startsWith(IDB_TEMP_PREFIX)
  );
  await Promise.all(tempUris.map((uri) => deleteWebAudio(uri).catch(() => {})));
}

/**
 * Delete a stored audio file from OPFS or IndexedDB and revoke any cached blob URL.
 */
export async function deleteWebAudio(localUri: string): Promise<void> {
  if (!localUri) return;
  const cachedBlobUrl = playableUrlCache.get(localUri);
  if (cachedBlobUrl) revokeWebAudioPlayableUri(cachedBlobUrl);
  verifiedUris.delete(localUri);

  if (localUri.startsWith('opfs://')) {
    try {
      const location = await resolveOpfsFileLocation(localUri);
      if (!location) return;
      await location.parentDir.removeEntry(location.fileName);
      await cleanupEmptyOpfsFolder(location.root, location.parentDir, location.parentSegments);
    } catch {}
    return;
  }
  if (localUri.startsWith('idb://')) {
    await idbDeleteKey(localUri);
  }
}

export async function getWebStorageEstimate(): Promise<{
  usageBytes: number;
  quotaBytes: number;
} | null> {
  if (typeof navigator === 'undefined' || typeof navigator.storage?.estimate !== 'function') {
    return null;
  }
  try {
    const estimate = await navigator.storage.estimate();
    return { usageBytes: estimate.usage ?? 0, quotaBytes: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}

export async function requestWebPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.storage?.persist !== 'function') {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Warn users before closing/refreshing the browser tab while web downloads are active.
 */
export function setWebActiveDownloadsCount(count: number): void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return;
  }

  if (count > 0 && !beforeUnloadHandler) {
    beforeUnloadHandler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnloadHandler);
  } else if (count <= 0 && beforeUnloadHandler) {
    window.removeEventListener('beforeunload', beforeUnloadHandler);
    beforeUnloadHandler = null;
  }
}
