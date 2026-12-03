import { Platform } from 'react-native';
import { Directory, File } from 'expo-file-system';
import { DownloadedEpisode } from '../db/downloads';
import { getVerifiedLocalUri, sanitizePathComponent } from './downloadService';
import { readWebAudioBlob } from './webDownloadStorage';
import { buildZipBlobAsync, ZipEntryInput } from './zipBuilder';

export type ExportMode = 'copy' | 'move';

export interface ExportProgress {
  completed: number;
  total: number;
  currentTitle: string;
}

export interface ExportResult {
  exportedCount: number;
  failedCount: number;
  method: 'directory-picker' | 'zip' | 'native-saf';
  canceled?: boolean;
}

type ExportableEpisode = DownloadedEpisode & { folderName?: string };

interface DirectoryPickerWindow {
  showDirectoryPicker: (options?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}

const AUDIO_EXT_REGEX = /\.(mp3|m4a|aac|wav|ogg|opus|flac|mp4)$/i;

function hasShowDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    'showDirectoryPicker' in window &&
    typeof (window as unknown as Partial<DirectoryPickerWindow>).showDirectoryPicker === 'function'
  );
}

function isUserCanceledError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error) {
    if (err.name === 'AbortError') return true;
    const msg = err.message.toLowerCase();
    if (msg.includes('cancel') || msg.includes('abort') || msg.includes('dismiss')) {
      return true;
    }
  }
  const str = String(err).toLowerCase();
  return str.includes('cancel') || str.includes('abort');
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function inferAudioMimeType(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.flac')) return 'audio/flac';
  return 'audio/mpeg';
}

function resolveExportFileName(item: ExportableEpisode): string {
  const rawUri = item.localUri || '';
  const rawPath = rawUri.startsWith('idb://')
    ? rawUri
    : rawUri.split('?')[0]?.split('#')[0] ?? '';
  const rawLastSegment = rawPath.split('/').filter(Boolean).pop() ?? '';
  const decoded = safeDecodeSegment(rawLastSegment)
    .replace(/[\x00-\x1f\x7f\\/:*?"<>|#%;]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');

  if (decoded && AUDIO_EXT_REGEX.test(decoded)) {
    return decoded;
  }

  const audioUrlClean = (item.audioUrl || '').split('?')[0]?.split('#')[0] ?? '';
  const extMatch = AUDIO_EXT_REGEX.exec(audioUrlClean);
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.mp3';
  const epNum = item.episodeNumber && item.episodeNumber > 0 ? item.episodeNumber : 0;
  const prefix = `E${String(epNum).padStart(4, '0')}_`;
  const cleanTitle = sanitizePathComponent(item.title || 'episode', 'episode', 60, 150);
  return `${prefix}${cleanTitle}${ext}`;
}

function makeUniqueFileName(
  desiredName: string,
  folderKey: string,
  usedNames: Set<string>
): string {
  const candidateKey = `${folderKey}::${desiredName}`;
  if (!usedNames.has(candidateKey)) {
    usedNames.add(candidateKey);
    return desiredName;
  }

  const dotIdx = desiredName.lastIndexOf('.');
  const base = dotIdx > 0 ? desiredName.slice(0, dotIdx) : desiredName;
  const ext = dotIdx > 0 ? desiredName.slice(dotIdx) : '';

  let counter = 1;
  while (true) {
    const nextName = `${base}_${counter}${ext}`;
    const nextKey = `${folderKey}::${nextName}`;
    if (!usedNames.has(nextKey)) {
      usedNames.add(nextKey);
      return nextName;
    }
    counter += 1;
  }
}

function formatDateStamp(): string {
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

function triggerSingleZipDownload(zipBlob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('브라우저 다운로드를 시작할 수 없습니다.');
  }
  const url = URL.createObjectURL(zipBlob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  }, 60_000);
}

async function exportWebWithDirectoryPicker(
  items: ExportableEpisode[],
  groupByFolder: boolean,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<{
  succeededIds: string[];
  failedCount: number;
  canceled?: boolean;
}> {
  if (signal?.aborted) {
    return { succeededIds: [], failedCount: 0, canceled: true };
  }
  const pickerFn = (window as unknown as DirectoryPickerWindow).showDirectoryPicker;
  let rootHandle: FileSystemDirectoryHandle;
  try {
    rootHandle = await pickerFn({ mode: 'readwrite' });
  } catch (err) {
    if (isUserCanceledError(err)) {
      return { succeededIds: [], failedCount: 0, canceled: true };
    }
    throw err;
  }

  const folderHandles = new Map<string, FileSystemDirectoryHandle>();
  const usedNames = new Set<string>();
  const succeededIds: string[] = [];
  let failedCount = 0;

  for (let i = 0; i < items.length; i += 1) {
    if (signal?.aborted) {
      return { succeededIds, failedCount, canceled: true };
    }
    const item = items[i];
    const folderName = sanitizePathComponent(
      item.folderName || item.channelTitle || '기타',
      '기타'
    );
    const desiredFileName = resolveExportFileName(item);
    const folderKey = groupByFolder ? folderName : '';
    const uniqueFileName = makeUniqueFileName(desiredFileName, folderKey, usedNames);

    onProgress?.({
      completed: i,
      total: items.length,
      currentTitle: item.title || uniqueFileName,
    });

    try {
      const blob = await readWebAudioBlob(item.localUri);
      if (signal?.aborted) {
        return { succeededIds, failedCount, canceled: true };
      }
      if (!blob || blob.size <= 0) {
        failedCount += 1;
        continue;
      }

      let targetDir = rootHandle;
      if (groupByFolder) {
        const cachedDir = folderHandles.get(folderName);
        if (cachedDir) {
          targetDir = cachedDir;
        } else {
          targetDir = await rootHandle.getDirectoryHandle(folderName, { create: true });
          folderHandles.set(folderName, targetDir);
        }
      }

      const fileHandle = await targetDir.getFileHandle(uniqueFileName, { create: true });
      const writable = await fileHandle.createWritable();
      try {
        await writable.write(blob);
        await writable.close();
      } catch (writeErr) {
        try {
          await writable.abort();
        } catch {}
        await targetDir.removeEntry(uniqueFileName).catch(() => {});
        throw writeErr;
      }

      succeededIds.push(item.episodeId);
    } catch {
      if (signal?.aborted) {
        return { succeededIds, failedCount, canceled: true };
      }
      failedCount += 1;
    }
  }

  onProgress?.({
    completed: items.length,
    total: items.length,
    currentTitle: '',
  });

  return { succeededIds, failedCount };
}

async function exportWebAsZip(
  items: ExportableEpisode[],
  groupByFolder: boolean,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<{
  succeededIds: string[];
  failedCount: number;
  canceled?: boolean;
}> {
  if (signal?.aborted) {
    return { succeededIds: [], failedCount: 0, canceled: true };
  }
  const usedNames = new Set<string>();
  const zipEntries: ZipEntryInput[] = [];
  const succeededIds: string[] = [];
  let failedCount = 0;

  for (let i = 0; i < items.length; i += 1) {
    if (signal?.aborted) {
      return { succeededIds: [], failedCount: 0, canceled: true };
    }
    const item = items[i];
    const folderName = sanitizePathComponent(
      item.folderName || item.channelTitle || '기타',
      '기타'
    );
    const desiredFileName = resolveExportFileName(item);
    const folderKey = groupByFolder ? folderName : '';
    const uniqueFileName = makeUniqueFileName(desiredFileName, folderKey, usedNames);

    onProgress?.({
      completed: i,
      total: items.length,
      currentTitle: item.title || uniqueFileName,
    });

    try {
      const blob = await readWebAudioBlob(item.localUri);
      if (signal?.aborted) {
        return { succeededIds: [], failedCount: 0, canceled: true };
      }
      if (!blob || blob.size <= 0) {
        failedCount += 1;
        continue;
      }

      const entryPath = groupByFolder ? `${folderName}/${uniqueFileName}` : uniqueFileName;
      zipEntries.push({
        path: entryPath,
        data: blob,
        modifiedAt: item.createdAt || Date.now(),
      });
      succeededIds.push(item.episodeId);
    } catch {
      failedCount += 1;
    }
  }

  if (signal?.aborted) {
    return { succeededIds: [], failedCount: 0, canceled: true };
  }

  if (zipEntries.length > 0) {
    try {
      const zipBlob = await buildZipBlobAsync(zipEntries, { signal });
      if (signal?.aborted) {
        return { succeededIds: [], failedCount: 0, canceled: true };
      }
      triggerSingleZipDownload(zipBlob, `podcast-books-downloads-${formatDateStamp()}.zip`);
    } catch (err) {
      if (isUserCanceledError(err) || signal?.aborted) {
        return { succeededIds: [], failedCount: 0, canceled: true };
      }
      throw err;
    }
  }

  onProgress?.({
    completed: items.length,
    total: items.length,
    currentTitle: '',
  });

  return { succeededIds, failedCount };
}

function getOrCreateNativeSubdirectory(
  parentDir: Directory,
  folderName: string
): Directory | null {
  try {
    const existing = parentDir
      .list()
      .find(
        (entry): entry is Directory =>
          entry instanceof Directory && entry.name === folderName
      );
    if (existing) return existing;
  } catch {
    // Ignore list errors and try creating directly
  }

  try {
    return parentDir.createDirectory(folderName);
  } catch {
    // On file:// URIs, createDirectory throws if the folder already exists
    if (!parentDir.uri.startsWith('content://')) {
      try {
        const candidate = new Directory(parentDir, folderName);
        if (candidate.exists) return candidate;
      } catch {}
    }
    return null;
  }
}

async function writeNativeFileToDirectory(
  targetDir: Directory,
  fileName: string,
  srcFile: File,
  existingFilesMap: Map<string, Map<string, File>>
): Promise<void> {
  const dirKey = targetDir.uri;
  let existingMap = existingFilesMap.get(dirKey);
  if (!existingMap) {
    existingMap = new Map<string, File>();
    try {
      for (const entry of targetDir.list()) {
        if (entry instanceof File) {
          existingMap.set(entry.name, entry);
        }
      }
    } catch {
      // Ignore list failure
    }
    existingFilesMap.set(dirKey, existingMap);
  }

  const existing = existingMap.get(fileName);
  if (existing) {
    try {
      existing.delete();
      existingMap.delete(fileName);
    } catch {
      // Continue and overwrite if delete fails
    }
  }

  const mimeType = inferAudioMimeType(fileName);
  let destFile: File;
  try {
    destFile = targetDir.createFile(mimeType, fileName);
  } catch (createErr) {
    if (!targetDir.uri.startsWith('content://')) {
      destFile = new File(targetDir, fileName);
      destFile.create({ overwrite: true, intermediates: true });
    } else {
      throw createErr;
    }
  }

  try {
    const bytes = await srcFile.bytes();
    await destFile.write(bytes);
    existingMap.set(fileName, destFile);
  } catch (writeErr) {
    try {
      destFile.delete();
    } catch {}
    throw writeErr;
  }
}

async function exportNativeWithSaf(
  items: ExportableEpisode[],
  groupByFolder: boolean,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<{
  succeededIds: string[];
  failedCount: number;
  canceled?: boolean;
}> {
  if (signal?.aborted) {
    return { succeededIds: [], failedCount: 0, canceled: true };
  }
  let pickedDir: Directory;
  try {
    pickedDir = await Directory.pickDirectoryAsync();
  } catch (err) {
    if (isUserCanceledError(err)) {
      return { succeededIds: [], failedCount: 0, canceled: true };
    }
    throw err;
  }

  if (!pickedDir?.uri) {
    return { succeededIds: [], failedCount: 0, canceled: true };
  }

  const subDirs = new Map<string, Directory | null>();
  const existingFilesMap = new Map<string, Map<string, File>>();
  const usedNames = new Set<string>();
  const succeededIds: string[] = [];
  let failedCount = 0;

  for (let i = 0; i < items.length; i += 1) {
    if (signal?.aborted) {
      return { succeededIds, failedCount, canceled: true };
    }
    const item = items[i];
    const folderName = sanitizePathComponent(
      item.folderName || item.channelTitle || '기타',
      '기타'
    );
    const desiredFileName = resolveExportFileName(item);

    let targetDir: Directory = pickedDir;
    let targetFileName = desiredFileName;
    let folderKey = '';

    if (groupByFolder) {
      let subDir = subDirs.get(folderName);
      if (subDir === undefined) {
        subDir = getOrCreateNativeSubdirectory(pickedDir, folderName);
        subDirs.set(folderName, subDir);
      }
      if (subDir) {
        targetDir = subDir;
        folderKey = folderName;
      } else {
        targetFileName = `${folderName}_${desiredFileName}`;
      }
    }

    const uniqueFileName = makeUniqueFileName(targetFileName, folderKey, usedNames);

    onProgress?.({
      completed: i,
      total: items.length,
      currentTitle: item.title || uniqueFileName,
    });

    try {
      const resolvedUri = getVerifiedLocalUri(item.episodeId) || item.localUri;
      if (!resolvedUri) {
        failedCount += 1;
        continue;
      }
      const srcFile = new File(resolvedUri);
      if (!srcFile.exists || (srcFile.size != null && srcFile.size <= 0)) {
        failedCount += 1;
        continue;
      }

      await writeNativeFileToDirectory(targetDir, uniqueFileName, srcFile, existingFilesMap);
      succeededIds.push(item.episodeId);
    } catch {
      failedCount += 1;
    }
  }

  onProgress?.({
    completed: items.length,
    total: items.length,
    currentTitle: '',
  });

  return { succeededIds, failedCount };
}

/**
 * Export or move downloaded episodes into a user-selected OS folder (or single ZIP on web fallback).
 */
export async function exportDownloadedEpisodesToDeviceFolder(
  items: DownloadedEpisode[],
  options: {
    mode: ExportMode;
    groupByFolder?: boolean;
    signal?: AbortSignal;
    onProgress?: (p: ExportProgress) => void;
    deleteAfterExport?: (episodeIds: string[]) => void;
  }
): Promise<ExportResult> {
  const groupByFolder = options.groupByFolder ?? true;

  if (Platform.OS === 'web') {
    if (items.length === 0) {
      return {
        exportedCount: 0,
        failedCount: 0,
        method: hasShowDirectoryPicker() ? 'directory-picker' : 'zip',
      };
    }

    if (hasShowDirectoryPicker()) {
      const res = await exportWebWithDirectoryPicker(
        items,
        groupByFolder,
        options.onProgress,
        options.signal
      );
      if (res.canceled) {
        return {
          exportedCount: res.succeededIds.length,
          failedCount: res.failedCount,
          method: 'directory-picker',
          canceled: true,
        };
      }
      if (options.mode === 'move' && res.succeededIds.length > 0) {
        options.deleteAfterExport?.(res.succeededIds);
      }
      return {
        exportedCount: res.succeededIds.length,
        failedCount: res.failedCount,
        method: 'directory-picker',
      };
    }

    const res = await exportWebAsZip(
      items,
      groupByFolder,
      options.onProgress,
      options.signal
    );
    if (res.canceled) {
      return {
        exportedCount: 0,
        failedCount: 0,
        method: 'zip',
        canceled: true,
      };
    }
    // Never delete local files after Web ZIP export: <a download> only initiates
    // an async browser save and cannot verify completion or user cancellation.
    return {
      exportedCount: res.succeededIds.length,
      failedCount: res.failedCount,
      method: 'zip',
    };
  }

  if (items.length === 0) {
    return {
      exportedCount: 0,
      failedCount: 0,
      method: 'native-saf',
    };
  }

  const res = await exportNativeWithSaf(
    items,
    groupByFolder,
    options.onProgress,
    options.signal
  );
  if (res.canceled) {
    return {
      exportedCount: res.succeededIds.length,
      failedCount: res.failedCount,
      method: 'native-saf',
      canceled: true,
    };
  }
  if (options.mode === 'move' && res.succeededIds.length > 0) {
    options.deleteAfterExport?.(res.succeededIds);
  }
  return {
    exportedCount: res.succeededIds.length,
    failedCount: res.failedCount,
    method: 'native-saf',
  };
}
