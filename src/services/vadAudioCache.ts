import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

import { isZipRangeTrackUri } from '../core/zipRangeUri';
import { getDb } from '../db/client';
import { resolveZipTrackToLocalFile } from './zipTrackStreamService';
import { getVerifiedLocalUri, normalizeDownloadUrl } from './downloadService';
import { notifyLocalAudioReady, subscribeLocalAudioReady } from './localAudioEvents';
import {
  clearAllWebTempAudio,
  deleteWebTempAudio,
  getWebTempAudioByteSize,
  getWebTempAudioUriSync,
  initWebDownloadIndex,
  isWebDownloadIndexReady,
} from './webDownloadStorage';
import type { PodcastEpisode } from '../types/podcast';

export interface CachedTempAudioItem {
  episode: PodcastEpisode;
  tempUri: string;
  sizeBytes: number;
  updatedAt: number;
  hasTranscript: boolean;
}

const tempCacheListeners = new Set<() => void>();
let localAudioForwardingBound = false;

function ensureLocalAudioForwarding(): void {
  if (localAudioForwardingBound) return;
  localAudioForwardingBound = true;
  subscribeLocalAudioReady(() => {
    notifyTempAudioCacheChange();
  });
}

export function notifyTempAudioCacheChange(): void {
  tempCacheListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Non-fatal listener guard
    }
  });
}

export function subscribeTempAudioCacheChange(listener: () => void): () => void {
  ensureLocalAudioForwarding();
  tempCacheListeners.add(listener);
  return () => {
    tempCacheListeners.delete(listener);
  };
}

const VAD_CACHE_DIR_NAME = 'vad_audio';
const LEGACY_STT_CACHE_DIR_NAME = 'stt_audio';
const MAX_VAD_CACHE_BYTES = 500 * 1024 * 1024; // 500 MB LRU cap
const inFlightDownloads = new Map<string, Promise<string>>();

function extractAudioExtension(audioUrl?: string): string {
  if (!audioUrl) return '.mp3';
  if (isZipRangeTrackUri(audioUrl)) return '.mp3';
  const cleanUrl = audioUrl.split('?')[0]?.split('#')[0] ?? '';
  const match = /\.(mp3|m4a|aac|wav|ogg|opus|flac|mp4)$/i.exec(cleanUrl);
  return match ? `.${match[1].toLowerCase()}` : '.mp3';
}

function vadCacheFileName(episodeId: string, audioUrl?: string): string {
  let h1 = 2166136261;
  for (let i = 0; i < episodeId.length; i += 1) {
    h1 ^= episodeId.charCodeAt(i);
    h1 = Math.imul(h1, 16777619);
  }
  const unsigned = h1 >>> 0;
  return `vad_${unsigned.toString(16)}${extractAudioExtension(audioUrl)}`;
}

function legacySttCacheFileName(episodeId: string, audioUrl?: string): string {
  const safeId = episodeId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safeId}${extractAudioExtension(audioUrl)}`;
}

function getVadCacheDir(): Directory {
  const dir = new Directory(Paths.cache, VAD_CACHE_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export function isValidLocalAudioFileUri(uri: string | null | undefined): boolean {
  if (!uri || !uri.startsWith('file://')) return false;
  try {
    const file = new File(uri);
    return file.exists && (file.size ?? 0) > 1024;
  } catch {
    return false;
  }
}

export function getTempVadAudioFileOnly(
  episode: Pick<PodcastEpisode, 'id' | 'audioUrl'>
): File | null {
  if (Platform.OS === 'web') return null;

  try {
    const dir = new Directory(Paths.cache, VAD_CACHE_DIR_NAME);
    if (dir.exists) {
      const candidate = new File(dir, vadCacheFileName(episode.id, episode.audioUrl));
      if (candidate.exists && (candidate.size ?? 0) > 1024) {
        return candidate;
      }
    }
  } catch {
    // ignore vad cache file check error
  }

  try {
    const sttDir = new Directory(Paths.cache, LEGACY_STT_CACHE_DIR_NAME);
    if (sttDir.exists) {
      const legacyFile = new File(sttDir, legacySttCacheFileName(episode.id, episode.audioUrl));
      if (legacyFile.exists && (legacyFile.size ?? 0) > 1024) {
        return legacyFile;
      }
    }
  } catch {
    // ignore legacy stt cache file check error
  }

  return null;
}

export function getExistingVadLocalAudioUri(
  episode: Pick<PodcastEpisode, 'id' | 'audioUrl'>
): string | null {
  if (Platform.OS === 'web') {
    return getVerifiedLocalUri(episode.id) ?? getWebTempAudioUriSync(episode.id);
  }
  if (episode.audioUrl?.startsWith('file://') && isValidLocalAudioFileUri(episode.audioUrl)) {
    return episode.audioUrl;
  }

  const explicitLocal = getVerifiedLocalUri(episode.id);
  if (explicitLocal) {
    return explicitLocal;
  }

  return getTempVadAudioFileOnly(episode)?.uri ?? null;
}

export function clearTempLocalAudioCache(
  episode: Pick<PodcastEpisode, 'id' | 'audioUrl'>,
  activeSourceUri?: string | null
): void {
  if (Platform.OS === 'web') {
    void deleteWebTempAudio(episode.id).finally(() => {
      notifyTempAudioCacheChange();
    });
    return;
  }
  let removed = false;
  try {
    const dir = new Directory(Paths.cache, VAD_CACHE_DIR_NAME);
    if (dir.exists) {
      const vadFile = new File(dir, vadCacheFileName(episode.id, episode.audioUrl));
      if (vadFile.exists && vadFile.uri !== activeSourceUri) {
        vadFile.delete();
        removed = true;
      }
    }
  } catch {
    // Non-fatal
  }

  try {
    const sttDir = new Directory(Paths.cache, LEGACY_STT_CACHE_DIR_NAME);
    if (sttDir.exists) {
      const sttFile = new File(sttDir, legacySttCacheFileName(episode.id, episode.audioUrl));
      if (sttFile.exists && sttFile.uri !== activeSourceUri) {
        sttFile.delete();
        removed = true;
      }
    }
  } catch {
    // Non-fatal
  }

  if (removed) {
    notifyTempAudioCacheChange();
  }
}

function pruneVadCacheIfNeeded(keepUri: string): void {
  try {
    const dir = getVadCacheDir();
    const entries = dir.list();
    const files: { file: File; size: number; mtime: number }[] = [];
    let totalBytes = 0;

    for (const entry of entries) {
      if (entry instanceof File && entry.exists) {
        const size = entry.size ?? 0;
        const mtime = entry.modificationTime ?? 0;
        totalBytes += size;
        files.push({ file: entry, size, mtime });
      }
    }

    if (totalBytes <= MAX_VAD_CACHE_BYTES) {
      return;
    }

    files.sort((a, b) => a.mtime - b.mtime);
    for (const item of files) {
      if (totalBytes <= MAX_VAD_CACHE_BYTES * 0.85) break;
      if (item.file.uri === keepUri) continue;
      try {
        item.file.delete();
        totalBytes -= item.size;
      } catch {
        // ignore delete failure
      }
    }
  } catch {
    // non-fatal LRU prune failure
  }
}

function awaitWithAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new Error('VAD download aborted'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new Error('VAD download aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export async function resolveOrDownloadVadAudio(
  episode: Pick<PodcastEpisode, 'id' | 'audioUrl'>,
  signal?: AbortSignal
): Promise<string> {
  if (signal?.aborted) {
    throw new Error('VAD download aborted');
  }

  const existing = getExistingVadLocalAudioUri(episode);
  if (existing) {
    return existing;
  }

  if (!episode.audioUrl) {
    throw new Error('Missing audio URL for VAD cache');
  }

  const normalizedUrl = normalizeDownloadUrl(episode.audioUrl);
  if (!normalizedUrl) {
    throw new Error('Invalid audio URL for VAD cache');
  }

  const inFlight = inFlightDownloads.get(episode.id);
  if (inFlight) {
    return awaitWithAbortSignal(inFlight, signal);
  }

  const task = (async () => {
    const dir = getVadCacheDir();
    const destFile = new File(dir, vadCacheFileName(episode.id, episode.audioUrl));
    try {
      if (isZipRangeTrackUri(episode.audioUrl)) {
        const extractedUri = await resolveZipTrackToLocalFile(
          episode.audioUrl,
          destFile.uri
        );
        pruneVadCacheIfNeeded(extractedUri);
        notifyLocalAudioReady(episode.id, extractedUri);
        return extractedUri;
      }
      const downloaded = await File.downloadFileAsync(normalizedUrl, destFile, {
        idempotent: true,
      });
      if (!downloaded.exists || (downloaded.size ?? 0) <= 1024) {
        try {
          if (downloaded.exists) downloaded.delete();
        } catch {
          // ignore cleanup failure
        }
        throw new Error('다운로드한 오디오 파일이 유효하지 않습니다.');
      }
      pruneVadCacheIfNeeded(downloaded.uri);
      notifyLocalAudioReady(episode.id, downloaded.uri);
      return downloaded.uri;
    } catch (err) {
      try {
        if (destFile.exists) {
          destFile.delete();
        }
      } catch {
        // ignore cleanup failure
      }
      throw err;
    }
  })().finally(() => {
    if (inFlightDownloads.get(episode.id) === task) {
      inFlightDownloads.delete(episode.id);
    }
  });

  inFlightDownloads.set(episode.id, task);
  return awaitWithAbortSignal(task, signal);
}

export function clearVadAudioDiskCache(): void {
  try {
    const dir = new Directory(Paths.cache, VAD_CACHE_DIR_NAME);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // ignore
  }
}

export async function clearAllTempAudioCache(): Promise<void> {
  if (Platform.OS === 'web') {
    await clearAllWebTempAudio();
    notifyTempAudioCacheChange();
    return;
  }

  clearVadAudioDiskCache();
  try {
    const legacyDir = new Directory(Paths.cache, LEGACY_STT_CACHE_DIR_NAME);
    if (legacyDir.exists) {
      legacyDir.delete();
    }
  } catch {
    // ignore
  }
  notifyTempAudioCacheChange();
}

function collectCandidateEpisodesForTempCache(): {
  candidates: Map<string, { episode: PodcastEpisode; updatedAt: number }>;
  transcriptUpdatedAt: Map<string, number>;
  downloadedIds: Set<string>;
} {
  const db = getDb();
  const transcriptUpdatedAt = new Map<string, number>();
  const downloadedIds = new Set<string>();
  const candidates = new Map<string, { episode: PodcastEpisode; updatedAt: number }>();

  try {
    const tRows = db.getAllSync<{ episodeId: string; updatedAt: number }>(
      'SELECT episodeId, updatedAt FROM transcript_cache ORDER BY updatedAt DESC'
    );
    for (const r of tRows) {
      if (r.episodeId) transcriptUpdatedAt.set(r.episodeId, r.updatedAt || 0);
    }

    const dRows = db.getAllSync<{ episodeId: string }>('SELECT episodeId FROM downloads');
    for (const r of dRows) {
      if (r.episodeId) downloadedIds.add(r.episodeId);
    }

    const rRows = db.getAllSync<{ episodeId: string; episodeJson: string; updatedAt: number }>(
      'SELECT episodeId, episodeJson, updatedAt FROM recent_plays ORDER BY updatedAt DESC'
    );
    for (const r of rRows) {
      if (!r.episodeId || downloadedIds.has(r.episodeId)) continue;
      try {
        const ep = JSON.parse(r.episodeJson) as PodcastEpisode;
        if (ep?.id && ep.audioUrl) {
          candidates.set(ep.id, {
            episode: ep,
            updatedAt: Math.max(r.updatedAt || 0, transcriptUpdatedAt.get(ep.id) ?? 0),
          });
        }
      } catch {
        // skip malformed JSON
      }
    }

    const missingIds = new Set<string>();
    for (const epId of transcriptUpdatedAt.keys()) {
      if (!downloadedIds.has(epId) && !candidates.has(epId)) {
        missingIds.add(epId);
      }
    }

    if (missingIds.size > 0) {
      const favRows = db.getAllSync<{
        episodeId: string;
        channelId: string;
        channelTitle: string;
        title: string;
        description: string;
        audioUrl: string;
        artworkUrl: string;
        durationSec: number;
        publishedAt: string;
        transcriptUrl: string | null;
        transcriptType: string | null;
        createdAt: number;
      }>('SELECT * FROM favorites');
      for (const r of favRows) {
        if (!missingIds.has(r.episodeId) || !r.audioUrl) continue;
        candidates.set(r.episodeId, {
          episode: {
            id: r.episodeId,
            channelId: r.channelId || '',
            channelTitle: r.channelTitle || '기타 팟캐스트',
            title: r.title || '',
            description: r.description || '',
            audioUrl: r.audioUrl,
            artworkUrl: r.artworkUrl || '',
            durationSec: r.durationSec || 0,
            publishedAt: r.publishedAt || '',
            transcriptUrl: r.transcriptUrl || undefined,
            transcriptType: (r.transcriptType as PodcastEpisode['transcriptType']) || undefined,
          },
          updatedAt: Math.max(r.createdAt || 0, transcriptUpdatedAt.get(r.episodeId) ?? 0),
        });
        missingIds.delete(r.episodeId);
      }
    }

    if (missingIds.size > 0) {
      const feedRows = db.getAllSync<{ episodesJson: string }>('SELECT episodesJson FROM feed_cache');
      for (const r of feedRows) {
        if (missingIds.size === 0) break;
        try {
          const eps = JSON.parse(r.episodesJson) as PodcastEpisode[];
          if (!Array.isArray(eps)) continue;
          for (const ep of eps) {
            if (!ep?.id || !missingIds.has(ep.id) || !ep.audioUrl) continue;
            candidates.set(ep.id, {
              episode: ep,
              updatedAt: transcriptUpdatedAt.get(ep.id) ?? 0,
            });
            missingIds.delete(ep.id);
          }
        } catch {
          // skip malformed feed cache
        }
      }
    }
  } catch {
    // non-fatal DB lookup guard
  }

  return { candidates, transcriptUpdatedAt, downloadedIds };
}

/**
 * List episodes whose audio is currently cached only in temporary STT/VAD storage
 * (not yet promoted into permanent Library Downloads).
 */
export async function listCachedTempAudioItems(): Promise<CachedTempAudioItem[]> {
  if (Platform.OS === 'web' && !isWebDownloadIndexReady()) {
    await initWebDownloadIndex();
  }

  const { candidates, transcriptUpdatedAt, downloadedIds } = collectCandidateEpisodesForTempCache();
  const matched: CachedTempAudioItem[] = [];

  for (const { episode, updatedAt } of candidates.values()) {
    if (downloadedIds.has(episode.id) || getVerifiedLocalUri(episode.id)) continue;

    if (Platform.OS === 'web') {
      const tempUri = getWebTempAudioUriSync(episode.id);
      if (!tempUri) continue;
      matched.push({
        episode,
        tempUri,
        sizeBytes: 0,
        updatedAt,
        hasTranscript: transcriptUpdatedAt.has(episode.id),
      });
    } else {
      const tempFile = getTempVadAudioFileOnly(episode);
      if (!tempFile) continue;
      matched.push({
        episode,
        tempUri: tempFile.uri,
        sizeBytes: tempFile.size ?? 0,
        updatedAt,
        hasTranscript: transcriptUpdatedAt.has(episode.id),
      });
    }
  }

  if (Platform.OS === 'web' && matched.length > 0) {
    const sizes = await Promise.all(
      matched.map((item) => getWebTempAudioByteSize(item.episode.id).catch(() => 0))
    );
    for (let i = 0; i < matched.length; i += 1) {
      matched[i].sizeBytes = sizes[i];
    }
  }

  matched.sort((a, b) => b.updatedAt - a.updatedAt);
  return matched;
}
