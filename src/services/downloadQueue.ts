import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { isZipRangeTrackUri, resolveWebAudioStreamUrl } from '../core/zipRangeUri';
import { getSettingBool, saveDownload } from '../db/storage';
import { resolveZipTrackToLocalFile } from './zipTrackStreamService';
import { PodcastEpisode } from '../types/podcast';
import {
  getChannelDirectory,
  getEpisodeFileName,
  getVerifiedLocalUri,
  normalizeDownloadUrl,
} from './downloadService';
import { notifyLocalAudioReady } from './localAudioEvents';
import {
  deleteWebAudio,
  initWebDownloadIndex,
  isWebDownloadIndexReady,
  promoteWebTempAudioToDownload,
  saveWebAudioFromUrl,
  setWebActiveDownloadsCount,
} from './webDownloadStorage';
import {
  getTempVadAudioFileOnly,
  notifyTempAudioCacheChange,
} from './vadAudioCache';

export interface DownloadQueueItem {
  episode: PodcastEpisode;
  status: 'queued' | 'downloading' | 'paused' | 'failed' | 'completed';
  progress: number; // 0 to 1
  bytesWritten: number;
  totalBytes: number;
  speedBps: number;
  error?: string;
}

const DOWNLOAD_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 PodcastApp/1.0',
  Accept: '*/*',
};

const MAX_TRANSIENT_RETRIES = 2;
const TRANSIENT_RETRY_DELAYS_MS = [800, 2000];
const BATCH_PACING_DELAY_MS = 150;

function isTransientDownloadError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  if (!msg) return true;
  if (
    msg.includes('status 400') ||
    msg.includes('status: 400') ||
    msg.includes('status 401') ||
    msg.includes('status: 401') ||
    msg.includes('status 403') ||
    msg.includes('status: 403') ||
    msg.includes('status 404') ||
    msg.includes('status: 404') ||
    msg.includes('status 410') ||
    msg.includes('status: 410') ||
    msg.includes('status 451') ||
    msg.includes('status: 451') ||
    msg.includes('오디오 주소') ||
    msg.includes('destination already exists')
  ) {
    return false;
  }
  return true;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function executeAudioDownload(
  episode: PodcastEpisode,
  destFile: File,
  options?: {
    signal?: AbortSignal;
    onProgress?: (progress: { bytesWritten: number; totalBytes: number }) => void;
    isAborted?: () => boolean;
  }
): Promise<File> {
  const primaryUrl = normalizeDownloadUrl(episode.audioUrl);
  if (!primaryUrl) {
    throw new Error('오디오 주소가 없습니다.');
  }

  if (isZipRangeTrackUri(episode.audioUrl)) {
    await resolveZipTrackToLocalFile(episode.audioUrl, destFile.uri);
    if (!destFile.exists || (destFile.size ?? 0) <= 0) {
      throw new Error('ZIP 트랙 추출 파일이 비어 있습니다.');
    }
    return destFile;
  }

  const urlsToTry = [primaryUrl];
  if (primaryUrl.startsWith('http://')) {
    urlsToTry.push(`https://${primaryUrl.slice('http://'.length)}`);
  }

  let lastError: unknown;

  for (let urlIdx = 0; urlIdx < urlsToTry.length; urlIdx += 1) {
    const targetUrl = urlsToTry[urlIdx];
    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
      if (options?.signal?.aborted || options?.isAborted?.()) {
        throw new Error('다운로드가 중단되었습니다.');
      }

      try {
        const downloaded = await File.downloadFileAsync(targetUrl, destFile, {
          idempotent: true,
          headers: DOWNLOAD_HEADERS,
          signal: options?.signal,
          onProgress: options?.onProgress,
        });

        if (downloaded.size != null && downloaded.size <= 0) {
          try {
            if (downloaded.exists) downloaded.delete();
          } catch {}
          throw new Error('빈 파일이 다운로드되었습니다.');
        }

        return downloaded;
      } catch (err) {
        lastError = err;
        if (options?.signal?.aborted || options?.isAborted?.()) {
          throw err;
        }
        const canRetrySameUrl =
          attempt < MAX_TRANSIENT_RETRIES && isTransientDownloadError(err);
        if (canRetrySameUrl) {
          const delay =
            TRANSIENT_RETRY_DELAYS_MS[attempt] ??
            TRANSIENT_RETRY_DELAYS_MS[TRANSIENT_RETRY_DELAYS_MS.length - 1];
          await sleepWithAbort(delay, options?.signal);
          continue;
        }
        break;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('다운로드 실패');
}

// -----------------------------------------------------------------------------
// Sequential Download Queue Manager (Concurrency = 1)
// -----------------------------------------------------------------------------
export class DownloadQueueManager {
  private queue: DownloadQueueItem[] = [];
  private listeners: Set<(queue: DownloadQueueItem[]) => void> = new Set();
  private abortController: AbortController | null = null;
  private currentEpisodeId: string | null = null;
  private cancelledIds: Set<string> = new Set();
  private isProcessing = false;
  private isPaused = false;
  private lastBytes = 0;
  private lastTime = 0;
  private lastProgressNotifyTime = 0;

  public subscribe(listener: (queue: DownloadQueueItem[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.getQueue());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    if (Platform.OS === 'web') {
      setWebActiveDownloadsCount(this.getActiveCount());
    }
    const snapshot = this.getQueue();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.warn('DownloadQueue listener error:', err);
      }
    }
  }

  public getQueue(): DownloadQueueItem[] {
    return this.queue.map((item) => ({ ...item }));
  }

  public getActiveCount(): number {
    return this.queue.filter(
      (item) => item.status === 'queued' || item.status === 'downloading'
    ).length;
  }

  public isQueuePaused(): boolean {
    return this.isPaused;
  }

  public isEpisodeActivelyDownloading(episodeId: string): boolean {
    return this.currentEpisodeId === episodeId && this.isProcessing;
  }

  public isEpisodeInQueue(episodeId: string): boolean {
    return this.queue.some(
      (item) =>
        item.episode.id === episodeId &&
        (item.status === 'queued' || item.status === 'downloading')
    );
  }

  public markCompletedExternally(episodeId: string): void {
    const item = this.queue.find((q) => q.episode.id === episodeId);
    if (!item || item.status === 'downloading') return;
    item.status = 'completed';
    item.progress = 1;
    item.speedBps = 0;
    item.error = undefined;
    this.notify();
  }

  public enqueueBatch(episodes: PodcastEpisode[]): void {
    let added = false;
    for (const ep of episodes) {
      if (!ep.audioUrl) continue;
      if (getVerifiedLocalUri(ep.id)) continue;
      this.cancelledIds.delete(ep.id);
      const exists = this.queue.find((item) => item.episode.id === ep.id);
      if (exists) {
        if (exists.status === 'failed') {
          exists.status = 'queued';
          exists.error = undefined;
          exists.progress = 0;
          added = true;
        }
        continue;
      }
      this.queue.push({
        episode: ep,
        status: 'queued',
        progress: 0,
        bytesWritten: 0,
        totalBytes: 0,
        speedBps: 0,
      });
      added = true;
    }
    if (added) {
      this.notify();
      void this.processNext();
    }
  }

  public enqueueSingle(episode: PodcastEpisode): void {
    this.enqueueBatch([episode]);
  }

  public pauseQueue(): void {
    this.isPaused = true;
    if (this.abortController) {
      try {
        this.abortController.abort();
      } catch {}
      this.abortController = null;
    }
    const active = this.queue.find((item) => item.episode.id === this.currentEpisodeId);
    if (active && active.status === 'downloading') {
      active.status = 'paused';
      active.speedBps = 0;
    }
    this.notify();
  }

  public resumeQueue(): void {
    this.isPaused = false;
    for (const item of this.queue) {
      if (item.status === 'paused') {
        item.status = 'queued';
      }
    }
    this.notify();
    void this.processNext();
  }

  public cancelItem(episodeId: string): void {
    this.cancelledIds.add(episodeId);
    if (this.currentEpisodeId === episodeId && this.abortController) {
      try {
        this.abortController.abort();
      } catch {}
      this.abortController = null;
      this.currentEpisodeId = null;
    }
    this.queue = this.queue.filter((item) => item.episode.id !== episodeId);
    this.notify();
    if (!this.isPaused) {
      void this.processNext();
    }
  }

  public retryItem(episodeId: string): void {
    const item = this.queue.find((i) => i.episode.id === episodeId);
    if (item && item.status === 'failed') {
      this.cancelledIds.delete(episodeId);
      this.isPaused = false;
      item.status = 'queued';
      item.error = undefined;
      item.progress = 0;
      item.bytesWritten = 0;
      item.totalBytes = 0;
      item.speedBps = 0;
      this.notify();
      void this.processNext();
    }
  }

  public retryAllFailed(channelTitle?: string): number {
    let retried = 0;
    for (const item of this.queue) {
      if (item.status !== 'failed') continue;
      if (
        channelTitle &&
        (item.episode.channelTitle || '기타 팟캐스트') !== channelTitle
      ) {
        continue;
      }
      this.cancelledIds.delete(item.episode.id);
      item.status = 'queued';
      item.error = undefined;
      item.progress = 0;
      item.bytesWritten = 0;
      item.totalBytes = 0;
      item.speedBps = 0;
      retried += 1;
    }
    if (retried > 0) {
      this.isPaused = false;
      this.notify();
      void this.processNext();
    }
    return retried;
  }

  public clearCompleted(): void {
    this.queue = this.queue.filter((item) => item.status !== 'completed');
    this.notify();
  }

  private async processNext(): Promise<void> {
    if (this.isProcessing || this.isPaused) return;

    const nextItem = this.queue.find((item) => item.status === 'queued');
    if (!nextItem) return;

    const epId = nextItem.episode.id;
    this.cancelledIds.delete(epId);
    this.isProcessing = true;
    this.currentEpisodeId = epId;
    nextItem.status = 'downloading';
    nextItem.progress = 0;
    nextItem.bytesWritten = 0;
    nextItem.totalBytes = 0;
    nextItem.speedBps = 0;
    this.lastBytes = 0;
    this.lastTime = Date.now();
    this.notify();

    try {
      if (Platform.OS === 'web' && !isWebDownloadIndexReady()) {
        await initWebDownloadIndex();
      }

      if (this.isPaused || this.cancelledIds.has(epId)) {
        if (this.isPaused && nextItem.status === 'downloading') {
          nextItem.status = 'paused';
        }
        return;
      }

      // Dedup against concurrent direct download of the same episode
      const directTask = inFlightDirectDownloads.get(epId);
      if (directTask) {
        await directTask;
        if (getVerifiedLocalUri(epId)) {
          nextItem.status = 'completed';
          nextItem.progress = 1;
          return;
        }
      }

      // Check if already downloaded
      if (getVerifiedLocalUri(epId)) {
        nextItem.status = 'completed';
        nextItem.progress = 1;
        return;
      }

      const fileName = getEpisodeFileName(nextItem.episode);
      const promotedUri = await tryPromoteTempAudioToDownload(nextItem.episode, fileName);
      if (promotedUri) {
        const wasCancelled =
          this.cancelledIds.has(epId) ||
          !this.queue.some((q) => q.episode.id === epId);
        if (wasCancelled) {
          if (Platform.OS === 'web') {
            void deleteWebAudio(promotedUri).catch(() => {});
          } else {
            try {
              const f = new File(promotedUri);
              if (f.exists) f.delete();
            } catch {}
          }
        } else {
          saveDownload(nextItem.episode, promotedUri);
          notifyLocalAudioReady(nextItem.episode.id, promotedUri);
          nextItem.status = 'completed';
          nextItem.progress = 1;
          nextItem.speedBps = 0;
        }
        return;
      }

      if (!nextItem.episode.audioUrl) {
        nextItem.status = 'failed';
        nextItem.error = '오디오 주소 없음';
        return;
      }

      const controller = new AbortController();
      this.abortController = controller;

      const handleProgress = ({
        bytesWritten,
        totalBytes,
      }: {
        bytesWritten: number;
        totalBytes: number;
      }) => {
        if (this.isPaused || this.cancelledIds.has(epId)) return;
        const now = Date.now();
        const elapsed = (now - this.lastTime) / 1000;
        if (elapsed >= 0.5) {
          const speed = (bytesWritten - this.lastBytes) / elapsed;
          nextItem.speedBps = Math.max(0, speed);
          this.lastBytes = bytesWritten;
          this.lastTime = now;
        }
        nextItem.bytesWritten = bytesWritten;
        nextItem.totalBytes = Math.max(0, totalBytes);
        nextItem.progress =
          totalBytes > 0 ? Math.min(1, bytesWritten / totalBytes) : 0;
        if (now - this.lastProgressNotifyTime >= 300) {
          this.lastProgressNotifyTime = now;
          this.notify();
        }
      };

      if (Platform.OS === 'web') {
        const normalizedUrl = isZipRangeTrackUri(nextItem.episode.audioUrl)
          ? resolveWebAudioStreamUrl(nextItem.episode.audioUrl)
          : normalizeDownloadUrl(nextItem.episode.audioUrl);
        if (!normalizedUrl) {
          throw new Error('오디오 주소가 없습니다.');
        }
        const webResult = await saveWebAudioFromUrl({
          episodeId: nextItem.episode.id,
          folderName: nextItem.episode.channelTitle || '기타',
          fileName,
          audioUrl: normalizedUrl,
          signal: controller.signal,
          onProgress: handleProgress,
        });

        const wasCancelled =
          this.cancelledIds.has(epId) ||
          !this.queue.some((q) => q.episode.id === epId);

        if (wasCancelled) {
          void deleteWebAudio(webResult.localUri).catch(() => {});
        } else {
          saveDownload(nextItem.episode, webResult.localUri);
          notifyLocalAudioReady(nextItem.episode.id, webResult.localUri);
          nextItem.status = 'completed';
          nextItem.progress = 1;
          nextItem.speedBps = 0;
        }
      } else {
        const channelDir = getChannelDirectory(nextItem.episode.channelTitle);
        const destFile = new File(channelDir, fileName);

        const downloadedFile = await executeAudioDownload(nextItem.episode, destFile, {
          signal: controller.signal,
          isAborted: () => this.isPaused || this.cancelledIds.has(epId),
          onProgress: handleProgress,
        });

        const wasCancelled =
          this.cancelledIds.has(epId) ||
          !this.queue.some((q) => q.episode.id === epId);

        if (wasCancelled) {
          try {
            if (downloadedFile?.exists) downloadedFile.delete();
          } catch {}
        } else if (downloadedFile) {
          saveDownload(nextItem.episode, downloadedFile.uri);
          notifyLocalAudioReady(nextItem.episode.id, downloadedFile.uri);
          nextItem.status = 'completed';
          nextItem.progress = 1;
          nextItem.speedBps = 0;
        }
      }
    } catch (err: unknown) {
      if (this.cancelledIds.has(epId)) {
        // Already removed from queue by cancelItem
      } else if (this.isPaused) {
        if (nextItem.status === 'downloading') {
          nextItem.status = 'paused';
        }
      } else if (nextItem.status === 'downloading') {
        nextItem.status = 'failed';
        nextItem.speedBps = 0;
        nextItem.error = err instanceof Error ? err.message : '다운로드 실패';
      }
    } finally {
      this.cancelledIds.delete(epId);
      this.abortController = null;
      this.currentEpisodeId = null;
      this.isProcessing = false;
      this.notify();
      if (!this.isPaused && this.queue.some((item) => item.status === 'queued')) {
        setTimeout(() => {
          if (!this.isPaused) {
            void this.processNext();
          }
        }, BATCH_PACING_DELAY_MS);
      }
    }
  }
}

export const downloadQueueManager = new DownloadQueueManager();

const inFlightDirectDownloads = new Map<string, Promise<string>>();

function waitForQueuedEpisode(episodeId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const unsubscribe = downloadQueueManager.subscribe((queue) => {
      const verified = getVerifiedLocalUri(episodeId);
      if (verified) {
        unsubscribe();
        resolve(verified);
        return;
      }
      const item = queue.find((q) => q.episode.id === episodeId);
      if (!item) {
        unsubscribe();
        reject(new Error('다운로드가 취소되었습니다.'));
        return;
      }
      if (item.status === 'paused') {
        unsubscribe();
        reject(new Error('다운로드가 일시정지되었습니다.'));
        return;
      }
      if (item.status === 'failed') {
        unsubscribe();
        reject(new Error(item.error || '다운로드 실패'));
      }
    });
  });
}

async function tryPromoteTempAudioToDownload(
  episode: PodcastEpisode,
  fileName: string
): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      const promoted = await promoteWebTempAudioToDownload({
        episodeId: episode.id,
        folderName: episode.channelTitle || '기타',
        fileName,
      });
      if (promoted?.localUri) {
        notifyTempAudioCacheChange();
        return promoted.localUri;
      }
      return null;
    }

    const tempFile = getTempVadAudioFileOnly(episode);
    if (!tempFile || !tempFile.exists || (tempFile.size ?? 0) <= 1024) {
      return null;
    }

    const channelDir = getChannelDirectory(episode.channelTitle);
    const destFile = new File(channelDir, fileName);
    await tempFile.copy(destFile, { overwrite: true });
    if (!destFile.exists || (destFile.size ?? 0) <= 1024) {
      return null;
    }
    try {
      if (tempFile.exists) tempFile.delete();
    } catch {
      // Non-fatal if source cache file is currently locked
    }
    notifyTempAudioCacheChange();
    return destFile.uri;
  } catch {
    return null;
  }
}

/**
 * Single-episode download helper (deduped against concurrent direct & queue downloads).
 * Promotes existing STT/VAD temp cache audio into permanent storage with 0 network usage when available.
 */
export async function downloadEpisode(episode: PodcastEpisode): Promise<string> {
  if (Platform.OS === 'web' && !isWebDownloadIndexReady()) {
    await initWebDownloadIndex();
  }

  const existing = getVerifiedLocalUri(episode.id);
  if (existing) return existing;

  const inFlight = inFlightDirectDownloads.get(episode.id);
  if (inFlight) return inFlight;

  if (downloadQueueManager.isEpisodeInQueue(episode.id)) {
    return waitForQueuedEpisode(episode.id);
  }

  const task = (async () => {
    const fileName = getEpisodeFileName(episode);
    const promotedUri = await tryPromoteTempAudioToDownload(episode, fileName);
    if (promotedUri) {
      saveDownload(episode, promotedUri);
      notifyLocalAudioReady(episode.id, promotedUri);
      downloadQueueManager.markCompletedExternally(episode.id);
      return promotedUri;
    }

    if (!episode.audioUrl) {
      throw new Error('오디오 주소가 없습니다.');
    }

    if (Platform.OS === 'web') {
      const normalizedUrl = normalizeDownloadUrl(episode.audioUrl);
      if (!normalizedUrl) {
        throw new Error('오디오 주소가 없습니다.');
      }
      const result = await saveWebAudioFromUrl({
        episodeId: episode.id,
        folderName: episode.channelTitle || '기타',
        fileName,
        audioUrl: normalizedUrl,
      });
      saveDownload(episode, result.localUri);
      notifyLocalAudioReady(episode.id, result.localUri);
      downloadQueueManager.markCompletedExternally(episode.id);
      return result.localUri;
    }

    const channelDir = getChannelDirectory(episode.channelTitle);
    const destFile = new File(channelDir, fileName);

    const downloaded = await executeAudioDownload(episode, destFile);
    saveDownload(episode, downloaded.uri);
    notifyLocalAudioReady(episode.id, downloaded.uri);
    downloadQueueManager.markCompletedExternally(episode.id);
    return downloaded.uri;
  })();

  inFlightDirectDownloads.set(episode.id, task);
  try {
    return await task;
  } finally {
    if (inFlightDirectDownloads.get(episode.id) === task) {
      inFlightDirectDownloads.delete(episode.id);
    }
  }
}

export async function maybeAutoSaveTranscribedAudio(
  episode: PodcastEpisode
): Promise<void> {
  if (!getSettingBool('auto_save_transcribed_audio', false)) return;
  if (getVerifiedLocalUri(episode.id)) return;
  try {
    await downloadEpisode(episode);
  } catch {
    // Non-fatal: auto-save failure should never interrupt transcription results
  }
}

export async function downloadBatch(
  episodes: PodcastEpisode[],
  onProgress?: (episodeId: string, state: 'start' | 'done' | 'error') => void
): Promise<number> {
  const targets = episodes.filter((ep) => Boolean(ep.audioUrl));
  if (onProgress && targets.length > 0) {
    const pendingIds = new Set(targets.map((ep) => ep.id));
    const startedIds = new Set<string>();
    let armed = false;
    let unsubscribe = () => {};

    const syncFromQueue = (queue: DownloadQueueItem[]) => {
      if (!armed) return;
      for (const id of Array.from(pendingIds)) {
        const item = queue.find((q) => q.episode.id === id);
        if (!item) {
          pendingIds.delete(id);
          onProgress(id, getVerifiedLocalUri(id) ? 'done' : 'error');
          continue;
        }
        if (item.status === 'downloading' && !startedIds.has(id)) {
          startedIds.add(id);
          onProgress(id, 'start');
        } else if (item.status === 'completed') {
          pendingIds.delete(id);
          onProgress(id, 'done');
        } else if (item.status === 'failed') {
          pendingIds.delete(id);
          onProgress(id, 'error');
        }
      }
      if (pendingIds.size === 0) {
        unsubscribe();
      }
    };

    unsubscribe = downloadQueueManager.subscribe(syncFromQueue);
    armed = true;
    downloadQueueManager.enqueueBatch(episodes);
    syncFromQueue(downloadQueueManager.getQueue());
    return episodes.length;
  }
  downloadQueueManager.enqueueBatch(episodes);
  return episodes.length;
}
