import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { isZipRangeTrackUri } from '../core/zipRangeUri';
import { normalizeFeedKey } from '../db/client';
import {
  DownloadedEpisode,
  getDownloadRecord,
  getDownloadsByChannel,
  getDownloadsByFolder,
  getLegacyEmptyChannelDownloads,
  getSubscriptions,
  moveDownloadsToFolder,
  removeCustomDownloadFolder,
  removeDownload,
  removeDownloadsBatch,
  removeDownloadsByChannel,
  removeDownloadsByFolder,
  removeLegacyEmptyChannelDownloads,
  renameDownloadFolder,
  updateDownloadLocalUri,
  updateDownloadMetadataBatch,
} from '../db/storage';
import { PodcastEpisode } from '../types/podcast';
import { readDiskFeedXml } from './rss/rssDiskCache';
import { parsePodcastRss } from './rss/rssItemParser';
import {
  deleteWebAudio,
  hasWebAudioCachedSync,
  isWebDownloadIndexReady,
  isWebLocalUri,
  moveWebAudioToFolder,
} from './webDownloadStorage';

export {
  DownloadQueueManager,
  downloadBatch,
  downloadEpisode,
  downloadQueueManager,
  maybeAutoSaveTranscribedAudio,
} from './downloadQueue';
export type { DownloadQueueItem } from './downloadQueue';

function extractAudioExtension(audioUrl?: string): string {
  if (!audioUrl) return '.mp3';
  if (isZipRangeTrackUri(audioUrl)) return '.mp3';
  const cleanUrl = audioUrl.split('?')[0]?.split('#')[0] ?? '';
  const match = /\.(mp3|m4a|aac|wav|ogg|opus|flac|mp4)$/i.exec(cleanUrl);
  return match ? `.${match[1].toLowerCase()}` : '.mp3';
}

function shortEpisodeHash(episodeId: string): string {
  let h = 2166136261;
  for (let i = 0; i < episodeId.length; i += 1) {
    h ^= episodeId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function utf8CodePointByteLength(cp: number): number {
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/**
 * Truncate string on whole Unicode code point boundaries so UTF-16 surrogate pairs
 * are never split and the resulting UTF-8 byte length stays strictly within maxUtf8Bytes.
 */
function truncateUtf8Safe(input: string, maxChars: number, maxUtf8Bytes: number): string {
  let out = '';
  let charCount = 0;
  let byteCount = 0;
  for (const ch of input) {
    const cp = ch.codePointAt(0) ?? 0;
    const bytes = utf8CodePointByteLength(cp);
    if (charCount + 1 > maxChars || byteCount + bytes > maxUtf8Bytes) {
      break;
    }
    out += ch;
    charCount += 1;
    byteCount += bytes;
  }
  return out;
}

/**
 * Sanitize strings for PC/Mac/Linux/iOS/Android safe file & folder names,
 * keeping UTF-8 byte length well below filesystem NAME_MAX (255 bytes).
 */
export function sanitizePathComponent(
  name: string,
  fallback = '기타',
  maxChars = 60,
  maxUtf8Bytes = 150
): string {
  const cleaned = (name || '')
    .replace(/[\x00-\x1f\x7f\\/:*?"<>|#%;]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  const truncated = truncateUtf8Safe(cleaned, maxChars, maxUtf8Bytes)
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if (!truncated || truncated === '.' || truncated === '..') {
    return fallback;
  }
  return truncated;
}

/**
 * Generate human-readable collision-free cross-platform filename:
 * E0001_EpisodeTitle_a1b2c3d4.mp3 (guaranteed < 200 UTF-8 bytes)
 */
export function getEpisodeFileName(episode: PodcastEpisode): string {
  const epNum = episode.episodeNumber && episode.episodeNumber > 0 ? episode.episodeNumber : 0;
  const prefix = `E${String(epNum).padStart(4, '0')}_`;
  const cleanTitle = sanitizePathComponent(episode.title || 'episode', 'episode', 60, 150);
  const hash = shortEpisodeHash(episode.id || `${episode.channelTitle}::${episode.audioUrl}`);
  const ext = extractAudioExtension(episode.audioUrl);
  return `${prefix}${cleanTitle}_${hash}${ext}`;
}

/**
 * Normalize an episode enclosure URL so spaces, tabs/newlines, and unescaped non-ASCII
 * characters do not fail native Swift URL / Kotlin URI parsing without double-encoding %XX.
 */
export function normalizeDownloadUrl(rawUrl: string): string {
  const stripped = (rawUrl || '').replace(/[\r\n\t]/g, '').trim();
  if (!stripped) return '';
  const withScheme = stripped.startsWith('//') ? `https:${stripped}` : stripped;
  const encodedUnsafe = withScheme.replace(/[\s[\]{}|\\^`"<>]/g, (ch) =>
    encodeURIComponent(ch)
  );
  // Encode non-ASCII characters while leaving already-valid ASCII & %XX intact
  const asciiSafe = encodedUnsafe.replace(/[^\x20-\x7e]/g, (ch) => {
    try {
      return encodeURIComponent(ch);
    } catch {
      return '';
    }
  });
  try {
    return new URL(asciiSafe).toString();
  } catch {
    return asciiSafe;
  }
}

/**
 * Get dedicated directory for the podcast show: Documents/podcasts/[ShowName]/
 */
export function getChannelDirectory(channelTitle: string): Directory {
  const safeTitle = sanitizePathComponent(channelTitle || '기타', '기타');
  const dir = new Directory(Paths.document, 'podcasts', safeTitle);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function decodeUriSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function isNonEmptyFile(file: File): boolean {
  return file.exists && (file.size == null || file.size > 0);
}

/**
 * Resolve an existing downloaded audio file from its stored URI, recovering from
 * iOS sandbox container UUID changes without double-encoding percent-encoded segments.
 */
function resolveExistingLocalFile(
  uri: string,
  channelTitle?: string
): { file: File; recovered: boolean } | null {
  if (!uri) return null;

  try {
    const direct = new File(uri);
    if (isNonEmptyFile(direct)) {
      return { file: direct, recovered: false };
    }
  } catch {
    // Fall through to container-change recovery
  }

  const rawParts = uri.split('?')[0]?.split('#')[0]?.split('/').filter(Boolean) ?? [];
  const rawFileName = rawParts[rawParts.length - 1];
  const rawFolderName = rawParts.length >= 2 ? rawParts[rawParts.length - 2] : undefined;

  if (!rawFileName) return null;

  const decodedFileName = decodeUriSegment(rawFileName);
  const decodedFolderName = rawFolderName ? decodeUriSegment(rawFolderName) : undefined;

  const candidates: File[] = [];

  try {
    if (decodedFolderName && decodedFolderName !== 'podcasts') {
      candidates.push(
        new File(new Directory(Paths.document, 'podcasts', decodedFolderName), decodedFileName)
      );
      if (decodedFileName !== rawFileName || decodedFolderName !== rawFolderName) {
        candidates.push(
          new File(
            new Directory(Paths.document, 'podcasts', rawFolderName ?? decodedFolderName),
            rawFileName
          )
        );
      }
    }

    if (channelTitle) {
      const safeChannel = sanitizePathComponent(channelTitle, '기타');
      if (safeChannel !== decodedFolderName) {
        candidates.push(
          new File(new Directory(Paths.document, 'podcasts', safeChannel), decodedFileName)
        );
      }
    }

    candidates.push(new File(new Directory(Paths.document, 'podcasts'), decodedFileName));
  } catch {
    // Ignore candidate construction error
  }

  for (const candidate of candidates) {
    try {
      if (isNonEmptyFile(candidate)) {
        return { file: candidate, recovered: true };
      }
    } catch {
      // Check next candidate
    }
  }

  return null;
}

export function getVerifiedLocalUri(episodeId: string): string | null {
  const record = getDownloadRecord(episodeId);
  if (!record?.localUri) return null;

  if (Platform.OS === 'web') {
    if (isWebLocalUri(record.localUri) && hasWebAudioCachedSync(record.localUri)) {
      return record.localUri;
    }
    if (isWebDownloadIndexReady()) {
      removeDownload(episodeId);
    }
    return null;
  }

  const resolved = resolveExistingLocalFile(
    record.localUri,
    record.folderName || record.channelTitle
  );
  if (resolved) {
    if (resolved.recovered && resolved.file.uri !== record.localUri) {
      updateDownloadLocalUri(episodeId, resolved.file.uri);
    }
    return resolved.file.uri;
  }

  // Clean up corrupted 0-byte leftover if present
  try {
    const emptyFile = new File(record.localUri);
    if (emptyFile.exists && emptyFile.size === 0) {
      emptyFile.delete();
    }
  } catch {
    // ignore
  }

  // Only remove the DB record when the Documents root is readable so a transient
  // filesystem access issue never wipes saved download metadata.
  try {
    const docsDir = new Directory(Paths.document);
    if (docsDir.exists) {
      removeDownload(episodeId);
    }
  } catch {
    // Do not delete metadata if directory check itself threw
  }

  return null;
}

function deleteLocalFileByRecord(localUri: string, channelTitle?: string): void {
  if (!localUri) return;
  const resolved = resolveExistingLocalFile(localUri, channelTitle);
  if (resolved) {
    try {
      resolved.file.delete();
      return;
    } catch {
      // Fall back to direct delete below
    }
  }
  try {
    const file = new File(localUri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore missing file on delete
  }
}

function extractFileNameFromUri(uri: string, episodeId: string): string {
  const rawParts = uri.split('?')[0]?.split('#')[0]?.split('/').filter(Boolean) ?? [];
  const last = rawParts[rawParts.length - 1];
  if (last) {
    const decoded = decodeUriSegment(last);
    if (decoded) return decoded;
  }
  return `ep_${shortEpisodeHash(episodeId)}.mp3`;
}

function deleteStoredAudioByRecord(localUri: string, folderOrChannel?: string): void {
  if (!localUri) return;
  if (Platform.OS === 'web') {
    if (isWebLocalUri(localUri)) {
      void deleteWebAudio(localUri).catch((err: unknown) => {
        console.warn('Error deleting web audio:', err);
      });
    }
    return;
  }
  deleteLocalFileByRecord(localUri, folderOrChannel);
}

function removeEmptyNativeFolder(folderName: string): void {
  if (Platform.OS === 'web') return;
  try {
    const safeTitle = sanitizePathComponent(folderName || '기타', '기타');
    const dir = new Directory(Paths.document, 'podcasts', safeTitle);
    if (dir.exists && dir.list().length === 0) {
      dir.delete();
    }
  } catch (err) {
    console.warn('Error deleting empty channel folder:', err);
  }
}

function buildDisambiguatedFileName(
  fileName: string,
  episodeId: string,
  attempt: number
): string {
  const dotIdx = fileName.lastIndexOf('.');
  const base = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
  const ext = dotIdx > 0 ? fileName.slice(dotIdx) : '';
  const hash = shortEpisodeHash(episodeId);
  const suffix =
    attempt === 0 && !base.endsWith(`_${hash}`)
      ? `_${hash}`
      : `_${hash}_${attempt + 1}`;
  const maxBaseChars = Math.max(10, 60 - suffix.length);
  const trimmedBase = truncateUtf8Safe(base, maxBaseChars, 140);
  return `${trimmedBase}${suffix}${ext}`;
}

async function moveStoredEpisodeFile(
  episodeId: string,
  localUri: string,
  currentFolderHint: string,
  targetFolderName: string
): Promise<boolean> {
  if (!localUri) return false;
  const fileName = extractFileNameFromUri(localUri, episodeId);

  if (Platform.OS === 'web') {
    if (!isWebLocalUri(localUri)) return false;
    if (isWebDownloadIndexReady() && !hasWebAudioCachedSync(localUri)) {
      return false;
    }
    try {
      const nextUri = await moveWebAudioToFolder(
        localUri,
        targetFolderName,
        fileName,
        episodeId
      );
      if (nextUri && nextUri !== localUri) {
        updateDownloadLocalUri(episodeId, nextUri);
      }
      return true;
    } catch (err) {
      console.warn('Error moving web download file:', err);
      return false;
    }
  }

  try {
    const resolved = resolveExistingLocalFile(localUri, currentFolderHint);
    if (!resolved) return false;
    const targetDir = getChannelDirectory(targetFolderName);
    const resolvedName = extractFileNameFromUri(resolved.file.uri, episodeId);
    let destFile = new File(targetDir, resolvedName);
    if (resolved.file.uri !== destFile.uri) {
      let attempt = 0;
      while (destFile.exists && attempt < 50) {
        const candidateName = buildDisambiguatedFileName(
          resolvedName,
          episodeId,
          attempt
        );
        destFile = new File(targetDir, candidateName);
        attempt += 1;
      }
      if (destFile.exists) {
        return false;
      }
      await resolved.file.move(destFile);
      updateDownloadLocalUri(episodeId, destFile.uri);
    } else if (resolved.recovered && resolved.file.uri !== localUri) {
      updateDownloadLocalUri(episodeId, resolved.file.uri);
    }
    return true;
  } catch (err) {
    console.warn('Error moving native download file:', err);
    return false;
  }
}

export function deleteDownloadedEpisode(episodeId: string): void {
  const record = getDownloadRecord(episodeId);
  if (record?.localUri) {
    deleteStoredAudioByRecord(record.localUri, record.folderName || record.channelTitle);
  }
  removeDownload(episodeId);
}

export function deleteDownloadedEpisodesBatch(episodeIds: string[]): void {
  if (episodeIds.length === 0) return;
  for (const episodeId of episodeIds) {
    const record = getDownloadRecord(episodeId);
    if (record?.localUri) {
      deleteStoredAudioByRecord(record.localUri, record.folderName || record.channelTitle);
    }
  }
  removeDownloadsBatch(episodeIds);
}

/**
 * Delete all downloads for an entire channel/show (files + empty subfolder + SQLite records)
 */
export function deleteChannelDownloads(channelTitle: string): void {
  try {
    const rows = getDownloadsByChannel(channelTitle);
    for (const row of rows) {
      deleteStoredAudioByRecord(row.localUri, row.folderName || channelTitle);
    }
  } catch (err) {
    console.warn('Error deleting channel files:', err);
  }

  try {
    removeDownloadsByChannel(channelTitle);
  } catch (err) {
    console.warn('Error deleting channel records:', err);
  }

  removeEmptyNativeFolder(channelTitle);
}

/**
 * Delete all downloads in a logical folder (matching explicit folderName or legacy channelTitle)
 */
export function deleteFolderDownloads(folderName: string): void {
  if (!folderName || !folderName.trim()) return;

  try {
    const rows = getDownloadsByFolder(folderName);
    for (const row of rows) {
      deleteStoredAudioByRecord(
        row.localUri,
        row.folderName || row.channelTitle || folderName
      );
    }
  } catch (err) {
    console.warn('Error deleting folder files:', err);
  }

  try {
    removeDownloadsByFolder(folderName);
  } catch (err) {
    console.warn('Error deleting folder records:', err);
  }

  try {
    removeCustomDownloadFolder(folderName);
  } catch (err) {
    console.warn('Error removing custom folder entry:', err);
  }

  removeEmptyNativeFolder(folderName);
}

/**
 * Delete legacy downloads that have both empty folderName and empty channelTitle.
 */
export function deleteLegacyEmptyChannelDownloads(): void {
  try {
    const rows = getLegacyEmptyChannelDownloads();
    for (const row of rows) {
      deleteStoredAudioByRecord(
        row.localUri,
        row.folderName || row.channelTitle || '기타'
      );
    }
  } catch (err) {
    console.warn('Error deleting legacy empty channel files:', err);
  }

  try {
    removeLegacyEmptyChannelDownloads();
  } catch (err) {
    console.warn('Error deleting legacy empty channel records:', err);
  }
}

export async function moveDownloadedEpisodesToFolder(
  episodeIds: string[],
  targetFolderName: string
): Promise<void> {
  const cleanTarget = targetFolderName.trim();
  if (episodeIds.length === 0 || !cleanTarget) return;

  const movedIds: string[] = [];
  for (const episodeId of episodeIds) {
    const record = getDownloadRecord(episodeId);
    if (!record?.localUri) continue;
    const ok = await moveStoredEpisodeFile(
      episodeId,
      record.localUri,
      record.folderName || record.channelTitle,
      cleanTarget
    );
    if (ok) {
      movedIds.push(episodeId);
    }
  }

  if (movedIds.length > 0) {
    moveDownloadsToFolder(movedIds, cleanTarget);
  }
}

export async function renameDownloadFolderWithFiles(
  oldFolderName: string,
  newFolderName: string
): Promise<void> {
  const oldName = oldFolderName.trim();
  const newName = newFolderName.trim();
  if (!oldName || !newName || oldName === newName) return;

  const rows = getDownloadsByFolder(oldName);
  const movedIds: string[] = [];
  let allSucceeded = true;

  for (const row of rows) {
    const ok = await moveStoredEpisodeFile(
      row.episodeId,
      row.localUri,
      row.folderName || row.channelTitle || oldName,
      newName
    );
    if (ok) {
      movedIds.push(row.episodeId);
    } else {
      allSucceeded = false;
    }
  }

  if (
    Platform.OS !== 'web' &&
    sanitizePathComponent(oldName || '기타', '기타') !==
      sanitizePathComponent(newName || '기타', '기타')
  ) {
    removeEmptyNativeFolder(oldName);
  }

  if (movedIds.length > 0) {
    moveDownloadsToFolder(movedIds, newName);
  }
  if (allSucceeded) {
    renameDownloadFolder(oldName, newName);
  }
}

function extractMatchingRssSnippet(xml: string, needle: string): string | null {
  if (!needle) return null;
  const idx = xml.indexOf(needle);
  if (idx === -1) return null;

  for (const tag of ['item', 'entry'] as const) {
    const closeTag = `</${tag}>`;
    const openIdx = xml.lastIndexOf(`<${tag}`, idx);
    const closeIdx = xml.indexOf(closeTag, idx);
    if (openIdx !== -1 && closeIdx !== -1 && openIdx < idx) {
      return xml.slice(openIdx, closeIdx + closeTag.length);
    }
  }
  return null;
}

/**
 * Recover publishedAt / episodeNumber for legacy downloads from local cached RSS XML files
 * without making any network requests.
 */
export async function recoverDownloadMetadataFromDiskCache(
  downloads: DownloadedEpisode[]
): Promise<boolean> {
  const missing = downloads.filter((d) => !d.publishedAt);
  if (missing.length === 0) return false;

  const subs = getSubscriptions();
  if (subs.length === 0) return false;

  const byChannel = new Map<string, DownloadedEpisode[]>();
  for (const d of missing) {
    const key = d.channelTitle || '';
    const list = byChannel.get(key) ?? [];
    list.push(d);
    byChannel.set(key, list);
  }

  const updates: {
    episodeId: string;
    publishedAt: string;
    episodeNumber?: number;
  }[] = [];

  for (const sub of subs) {
    const candidates = byChannel.get(sub.title) ?? [];
    if (candidates.length === 0 || !sub.feedUrl) continue;

    const disk = await readDiskFeedXml(normalizeFeedKey(sub.feedUrl));
    if (!disk?.xml) continue;

    const snippets: string[] = [];
    for (const d of candidates) {
      const snippet =
        extractMatchingRssSnippet(disk.xml, d.audioUrl) ??
        extractMatchingRssSnippet(disk.xml, d.episodeId);
      if (snippet) snippets.push(snippet);
    }
    if (snippets.length === 0) continue;

    const miniXml = `<rss version="2.0"><channel><title>cache</title>${snippets.join('')}</channel></rss>`;
    const parsed = parsePodcastRss(miniXml, sub.id, sub.title, sub.artworkUrl, 0);
    for (const d of candidates) {
      const match = parsed.find(
        (ep) => ep.id === d.episodeId || (d.audioUrl && ep.audioUrl === d.audioUrl)
      );
      if (match?.publishedAt) {
        updates.push({
          episodeId: d.episodeId,
          publishedAt: match.publishedAt,
          episodeNumber: match.episodeNumber,
        });
      }
    }
  }

  if (updates.length > 0) {
    updateDownloadMetadataBatch(updates);
    return true;
  }
  return false;
}
