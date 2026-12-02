import { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { sentencesToSrt } from '../core/srtManager';
import { BookEpisode, BookShow } from '../types/feed';
import { YouTubeService } from './youtube';

const STORAGE_KEY = '@loopy_books/offline_downloads_v1';

export type OfflineDownloadStatus = 'downloading' | 'completed' | 'failed';

export interface OfflineDownloadRecord {
  episodeId: string;
  showId: string;
  title: string;
  showTitle: string;
  audioLocalUri?: string;
  subtitleLocalUri?: string;
  bytes: number;
  downloadedAt: string;
  status: OfflineDownloadStatus;
}

type DownloadListener = (records: OfflineDownloadRecord[]) => void;

const listeners = new Set<DownloadListener>();
let memoryCache: OfflineDownloadRecord[] | null = null;

function notifyListeners(records: OfflineDownloadRecord[]): void {
  memoryCache = records;
  for (const listener of listeners) {
    try {
      listener(records);
    } catch {
      // ignore listener errors
    }
  }
}

function getOfflineDirectoryUri(): string | null {
  if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
    return null;
  }
  return `${FileSystem.documentDirectory}loopy_books_offline/`;
}

function sanitizeFileSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'episode';
}

function inferExtension(uri: string, fallback: string): string {
  const clean = uri.split('?')[0].split('#')[0];
  const lastDot = clean.lastIndexOf('.');
  if (lastDot === -1 || lastDot === clean.length - 1) return fallback;
  const ext = clean.slice(lastDot + 1).toLowerCase();
  if (ext.length > 5 || !/^[a-z0-9]+$/.test(ext)) return fallback;
  return ext;
}

function isRemoteUri(uri: string): boolean {
  return /^https?:\/\//i.test(uri.trim());
}

async function ensureOfflineDirectory(): Promise<string | null> {
  const dir = getOfflineDirectoryUri();
  if (!dir) return null;
  try {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
    return dir;
  } catch (error) {
    console.warn('[offlineDownloadService] Failed to create directory:', error);
    return null;
  }
}

async function getFileSizeBytes(uri?: string): Promise<number> {
  if (!uri || Platform.OS === 'web') return 0;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && typeof info.size === 'number') {
      return info.size;
    }
  } catch {
    // ignore
  }
  return 0;
}

async function safeDeleteFile(uri?: string): Promise<void> {
  if (!uri || Platform.OS === 'web') return;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists) {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    }
  } catch {
    // ignore
  }
}

async function readRecordsFromStorage(): Promise<OfflineDownloadRecord[]> {
  if (memoryCache) return memoryCache;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memoryCache = [];
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? (parsed as OfflineDownloadRecord[]).filter(
          (item) => item && typeof item.episodeId === 'string'
        )
      : [];
    memoryCache = list;
    return list;
  } catch (error) {
    console.warn('[offlineDownloadService] Failed to read records:', error);
    return [];
  }
}

async function writeRecordsToStorage(
  records: OfflineDownloadRecord[]
): Promise<void> {
  notifyListeners(records);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (error) {
    console.warn('[offlineDownloadService] Failed to write records:', error);
  }
}

async function upsertRecord(record: OfflineDownloadRecord): Promise<void> {
  const current = await readRecordsFromStorage();
  const next = [
    record,
    ...current.filter((item) => item.episodeId !== record.episodeId),
  ];
  await writeRecordsToStorage(next);
}

/**
 * 저장된 오프라인 다운로드 목록을 최신순으로 반환합니다.
 */
export async function getDownloadedEpisodes(): Promise<OfflineDownloadRecord[]> {
  const list = await readRecordsFromStorage();
  return [...list].sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

/**
 * 바이트 크기를 읽기 쉬운 문자열(B, KB, MB, GB)로 포맷합니다.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let unitIdx = 0;
  while (val >= 1024 && unitIdx < units.length - 1) {
    val /= 1024;
    unitIdx += 1;
  }
  if (unitIdx === 0) return `${Math.round(val)} B`;
  return `${val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[unitIdx]}`;
}

/**
 * 전체 오프라인 다운로드에 사용 중인 바이트 합계를 반환합니다.
 */
export async function getTotalDownloadBytes(): Promise<number> {
  const records = await readRecordsFromStorage();
  return records.reduce(
    (sum, item) => sum + (item.status === 'completed' ? Math.max(0, item.bytes || 0) : 0),
    0
  );
}

/**
 * 에피소드 오디오 및/또는 오프라인 자막을 로컬에 다운로드합니다.
 * - 오디오 URI가 있으면 파일 시스템에 저장 (웹에서는 메타데이터/자막 캐시만 안전하게 처리)
 * - 유튜브 에피소드는 자막 캐시/SRT 텍스트를 함께 저장하여 오프라인 학습을 지원
 */
export async function downloadEpisode(
  show: BookShow,
  episode: BookEpisode
): Promise<OfflineDownloadRecord> {
  const baseRecord: OfflineDownloadRecord = {
    episodeId: episode.episodeId,
    showId: show.showId,
    title: episode.title,
    showTitle: show.title,
    bytes: 0,
    downloadedAt: new Date().toISOString(),
    status: 'downloading',
  };

  await upsertRecord(baseRecord);

  let audioLocalUri: string | undefined;
  let subtitleLocalUri: string | undefined;
  let totalBytes = 0;

  try {
    if (Platform.OS === 'web') {
      if (episode.sourceType === 'youtube' && episode.youtubeId) {
        const subResult = await YouTubeService.fetchSubtitles(episode.youtubeId);
        if (subResult.hasCaptions && subResult.sentences.length > 0) {
          totalBytes = sentencesToSrt(subResult.sentences).length;
        }
      }
      const completedRecord: OfflineDownloadRecord = {
        ...baseRecord,
        audioLocalUri: episode.audioUri,
        subtitleLocalUri: episode.subtitleUri,
        bytes: totalBytes,
        downloadedAt: new Date().toISOString(),
        status: 'completed',
      };
      await upsertRecord(completedRecord);
      return completedRecord;
    }

    const dir = await ensureOfflineDirectory();
    if (!dir) {
      throw new Error('오프라인 저장 디렉터리를 생성할 수 없습니다.');
    }

    const safeId = sanitizeFileSegment(episode.episodeId);

    // 1. Audio download / copy
    if (episode.audioUri && episode.audioUri.trim().length > 0) {
      const ext = inferExtension(episode.audioUri, 'mp3');
      const targetAudioPath = `${dir}${safeId}.${ext}`;
      if (isRemoteUri(episode.audioUri)) {
        const result = await FileSystem.downloadAsync(
          episode.audioUri,
          targetAudioPath
        );
        if (result.status < 200 || result.status >= 300) {
          throw new Error(`오디오 다운로드 실패 (HTTP ${result.status})`);
        }
        audioLocalUri = result.uri;
      } else {
        await FileSystem.copyAsync({
          from: episode.audioUri,
          to: targetAudioPath,
        });
        audioLocalUri = targetAudioPath;
      }
      totalBytes += await getFileSizeBytes(audioLocalUri);
    }

    // 2. Subtitle download / copy or YouTube transcript cache
    if (episode.subtitleUri && episode.subtitleUri.trim().length > 0) {
      const subExt = inferExtension(episode.subtitleUri, 'srt');
      const targetSubPath = `${dir}${safeId}.${subExt}`;
      try {
        if (isRemoteUri(episode.subtitleUri)) {
          const subRes = await FileSystem.downloadAsync(
            episode.subtitleUri,
            targetSubPath
          );
          if (subRes.status >= 200 && subRes.status < 300) {
            subtitleLocalUri = subRes.uri;
          }
        } else {
          await FileSystem.copyAsync({
            from: episode.subtitleUri,
            to: targetSubPath,
          });
          subtitleLocalUri = targetSubPath;
        }
        totalBytes += await getFileSizeBytes(subtitleLocalUri);
      } catch (subErr) {
        console.warn('[offlineDownloadService] Subtitle download skipped:', subErr);
      }
    } else if (episode.sourceType === 'youtube' && episode.youtubeId) {
      try {
        const subResult = await YouTubeService.fetchSubtitles(episode.youtubeId);
        if (subResult.hasCaptions && subResult.sentences.length > 0) {
          const srtText = sentencesToSrt(subResult.sentences);
          const targetSubPath = `${dir}${safeId}.srt`;
          await FileSystem.writeAsStringAsync(targetSubPath, srtText, {
            encoding: FileSystem.EncodingType.UTF8,
          });
          subtitleLocalUri = targetSubPath;
          const fileBytes = await getFileSizeBytes(targetSubPath);
          totalBytes += fileBytes > 0 ? fileBytes : srtText.length;
        }
      } catch (ytErr) {
        console.warn('[offlineDownloadService] YouTube transcript cache skipped:', ytErr);
      }
    }

    if (
      !audioLocalUri &&
      !subtitleLocalUri &&
      episode.sourceType !== 'youtube'
    ) {
      throw new Error('다운로드할 오디오 또는 자막 소스가 없습니다.');
    }

    const completedRecord: OfflineDownloadRecord = {
      ...baseRecord,
      audioLocalUri,
      subtitleLocalUri,
      bytes: totalBytes,
      downloadedAt: new Date().toISOString(),
      status: 'completed',
    };
    await upsertRecord(completedRecord);
    return completedRecord;
  } catch (error) {
    console.warn('[offlineDownloadService] downloadEpisode failed:', error);
    await safeDeleteFile(audioLocalUri);
    await safeDeleteFile(subtitleLocalUri);
    const failedRecord: OfflineDownloadRecord = {
      ...baseRecord,
      bytes: 0,
      downloadedAt: new Date().toISOString(),
      status: 'failed',
    };
    await upsertRecord(failedRecord);
    return failedRecord;
  }
}

/**
 * 특정 에피소드의 오프라인 다운로드 파일과 기록을 삭제합니다.
 */
export async function removeDownloadedEpisode(
  episodeId: string
): Promise<OfflineDownloadRecord[]> {
  const current = await readRecordsFromStorage();
  const target = current.find((item) => item.episodeId === episodeId);
  if (target) {
    await safeDeleteFile(target.audioLocalUri);
    await safeDeleteFile(target.subtitleLocalUri);
  }
  const next = current.filter((item) => item.episodeId !== episodeId);
  await writeRecordsToStorage(next);
  return next;
}

/**
 * 모든 오프라인 다운로드 파일과 저장 기록을 삭제합니다.
 */
export async function clearAllDownloads(): Promise<void> {
  const current = await readRecordsFromStorage();
  await Promise.all(
    current.flatMap((item) => [
      safeDeleteFile(item.audioLocalUri),
      safeDeleteFile(item.subtitleLocalUri),
    ])
  );
  const dir = getOfflineDirectoryUri();
  if (dir) {
    await safeDeleteFile(dir);
  }
  await writeRecordsToStorage([]);
}

/**
 * 오프라인 다운로드 상태와 액션을 구독하는 반응형 React 훅
 */
export function useOfflineDownloads() {
  const [downloads, setDownloads] = useState<OfflineDownloadRecord[]>(
    () => memoryCache ?? []
  );
  const [isLoaded, setIsLoaded] = useState(Boolean(memoryCache));

  const refresh = useCallback(async () => {
    const list = await getDownloadedEpisodes();
    setDownloads(list);
    setIsLoaded(true);
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    const listener: DownloadListener = (records) => {
      if (active) {
        setDownloads(
          [...records].sort((a, b) =>
            b.downloadedAt.localeCompare(a.downloadedAt)
          )
        );
        setIsLoaded(true);
      }
    };

    listeners.add(listener);
    getDownloadedEpisodes()
      .then((list) => {
        if (active) {
          setDownloads(list);
          setIsLoaded(true);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      listeners.delete(listener);
    };
  }, [refresh]);

  const downloadedMap = useMemo(() => {
    const map: Record<string, OfflineDownloadRecord> = {};
    for (const item of downloads) {
      map[item.episodeId] = item;
    }
    return map;
  }, [downloads]);

  const completedDownloads = useMemo(
    () => downloads.filter((item) => item.status === 'completed'),
    [downloads]
  );

  const totalBytes = useMemo(
    () =>
      completedDownloads.reduce(
        (sum, item) => sum + Math.max(0, item.bytes || 0),
        0
      ),
    [completedDownloads]
  );

  return {
    downloads,
    completedDownloads,
    downloadedMap,
    totalBytes,
    isLoaded,
    refresh,
    downloadEpisode,
    removeDownloadedEpisode,
    clearAllDownloads,
    formatBytes,
  };
}
