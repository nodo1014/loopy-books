import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DownloadQueueItem,
  downloadQueueManager,
} from '../services/downloadService';
import { PodcastEpisode } from '../types/podcast';

interface DownloadContextValue {
  queue: DownloadQueueItem[];
  activeCount: number;
  isPaused: boolean;
  pauseQueue: () => Promise<void>;
  resumeQueue: () => Promise<void>;
  cancelItem: (episodeId: string) => void;
  retryItem: (episodeId: string) => void;
  retryAllFailed: (channelTitle?: string) => number;
  clearCompleted: () => void;
  enqueueBatch: (episodes: PodcastEpisode[]) => void;
  enqueueSingle: (episode: PodcastEpisode) => void;
}

const DownloadContext = createContext<DownloadContextValue | null>(null);
export const DownloadBadgeContext = createContext<number>(0);

export function useDownloadBadge(): number {
  return useContext(DownloadBadgeContext);
}

export function DownloadProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<DownloadQueueItem[]>(() =>
    downloadQueueManager.getQueue()
  );
  const [isPaused, setIsPaused] = useState<boolean>(() =>
    downloadQueueManager.isQueuePaused()
  );

  useEffect(() => {
    const unsubscribe = downloadQueueManager.subscribe((newQueue) => {
      setQueue(newQueue);
      setIsPaused(downloadQueueManager.isQueuePaused());
    });
    return unsubscribe;
  }, []);

  const activeCount = useMemo(() => {
    return queue.filter(
      (item) => item.status === 'queued' || item.status === 'downloading'
    ).length;
  }, [queue]);

  const pauseQueue = useCallback(async () => {
    downloadQueueManager.pauseQueue();
    setIsPaused(true);
  }, []);

  const resumeQueue = useCallback(async () => {
    downloadQueueManager.resumeQueue();
    setIsPaused(false);
  }, []);

  const cancelItem = useCallback((episodeId: string) => {
    downloadQueueManager.cancelItem(episodeId);
  }, []);

  const retryItem = useCallback((episodeId: string) => {
    downloadQueueManager.retryItem(episodeId);
  }, []);

  const retryAllFailed = useCallback((channelTitle?: string) => {
    return downloadQueueManager.retryAllFailed(channelTitle);
  }, []);

  const clearCompleted = useCallback(() => {
    downloadQueueManager.clearCompleted();
  }, []);

  const enqueueBatch = useCallback((episodes: PodcastEpisode[]) => {
    downloadQueueManager.enqueueBatch(episodes);
  }, []);

  const enqueueSingle = useCallback((episode: PodcastEpisode) => {
    downloadQueueManager.enqueueSingle(episode);
  }, []);

  const value = useMemo(
    () => ({
      queue,
      activeCount,
      isPaused,
      pauseQueue,
      resumeQueue,
      cancelItem,
      retryItem,
      retryAllFailed,
      clearCompleted,
      enqueueBatch,
      enqueueSingle,
    }),
    [
      queue,
      activeCount,
      isPaused,
      pauseQueue,
      resumeQueue,
      cancelItem,
      retryItem,
      retryAllFailed,
      clearCompleted,
      enqueueBatch,
      enqueueSingle,
    ]
  );

  return (
    <DownloadBadgeContext.Provider value={activeCount}>
      <DownloadContext.Provider value={value}>
        {children}
      </DownloadContext.Provider>
    </DownloadBadgeContext.Provider>
  );
}

export function useDownload(): DownloadContextValue {
  const ctx = useContext(DownloadContext);
  if (!ctx) {
    throw new Error('useDownload must be used within a DownloadProvider');
  }
  return ctx;
}
