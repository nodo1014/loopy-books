import { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BookEpisode, BookShow, EpisodeSourceType } from '../types/feed';

const STORAGE_KEY = '@loopy_books/episode_bookmarks_v1';

export interface EpisodeBookmarkRecord {
  episodeId: string;
  showId: string;
  title: string;
  showTitle: string;
  thumbUrl?: string;
  durationSeconds: number;
  sourceType: EpisodeSourceType;
  youtubeId?: string;
  bookmarkedAt: string;
}

type BookmarkListener = (records: EpisodeBookmarkRecord[]) => void;

const listeners = new Set<BookmarkListener>();
let memoryCache: EpisodeBookmarkRecord[] | null = null;

function notifyListeners(records: EpisodeBookmarkRecord[]): void {
  memoryCache = records;
  for (const listener of listeners) {
    try {
      listener(records);
    } catch {
      // ignore listener errors
    }
  }
}

function sortLatest(records: EpisodeBookmarkRecord[]): EpisodeBookmarkRecord[] {
  return [...records].sort((a, b) => b.bookmarkedAt.localeCompare(a.bookmarkedAt));
}

async function readBookmarksFromStorage(): Promise<EpisodeBookmarkRecord[]> {
  if (memoryCache) return memoryCache;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memoryCache = [];
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? (parsed as EpisodeBookmarkRecord[]).filter(
          (item) => item && typeof item.episodeId === 'string'
        )
      : [];
    memoryCache = sortLatest(list);
    return memoryCache;
  } catch (error) {
    console.warn('[episodeBookmarkService] Failed to read bookmarks:', error);
    return [];
  }
}

async function writeBookmarksToStorage(
  records: EpisodeBookmarkRecord[]
): Promise<void> {
  const sorted = sortLatest(records);
  notifyListeners(sorted);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch (error) {
    console.warn('[episodeBookmarkService] Failed to write bookmarks:', error);
  }
}

/**
 * 저장된 에피소드 북마크 목록을 최신순으로 반환합니다.
 */
export async function getBookmarkedEpisodes(): Promise<EpisodeBookmarkRecord[]> {
  const list = await readBookmarksFromStorage();
  return sortLatest(list);
}

/**
 * 특정 에피소드의 북마크 상태를 토글합니다.
 */
export async function toggleEpisodeBookmark(
  show: BookShow,
  episode: BookEpisode
): Promise<{ bookmarked: boolean; records: EpisodeBookmarkRecord[] }> {
  const current = await readBookmarksFromStorage();
  const exists = current.some((item) => item.episodeId === episode.episodeId);
  if (exists) {
    const next = current.filter((item) => item.episodeId !== episode.episodeId);
    await writeBookmarksToStorage(next);
    return { bookmarked: false, records: next };
  }

  const record: EpisodeBookmarkRecord = {
    episodeId: episode.episodeId,
    showId: show.showId,
    title: episode.title,
    showTitle: show.title,
    thumbUrl: episode.thumbUrl || show.coverImageUrl,
    durationSeconds: episode.durationSeconds,
    sourceType: episode.sourceType,
    youtubeId: episode.youtubeId,
    bookmarkedAt: new Date().toISOString(),
  };
  const next = [record, ...current];
  await writeBookmarksToStorage(next);
  return { bookmarked: true, records: next };
}

/**
 * 특정 에피소드 북마크를 삭제합니다.
 */
export async function removeEpisodeBookmark(
  episodeId: string
): Promise<EpisodeBookmarkRecord[]> {
  const current = await readBookmarksFromStorage();
  const next = current.filter((item) => item.episodeId !== episodeId);
  await writeBookmarksToStorage(next);
  return next;
}

/**
 * 모든 에피소드 북마크를 삭제합니다.
 */
export async function clearAllEpisodeBookmarks(): Promise<void> {
  await writeBookmarksToStorage([]);
}

/**
 * 에피소드 북마크 상태와 액션을 구독하는 반응형 React 훅
 */
export function useEpisodeBookmarks() {
  const [bookmarks, setBookmarks] = useState<EpisodeBookmarkRecord[]>(
    () => memoryCache ?? []
  );
  const [isLoaded, setIsLoaded] = useState(Boolean(memoryCache));

  const refresh = useCallback(async () => {
    const list = await getBookmarkedEpisodes();
    setBookmarks(list);
    setIsLoaded(true);
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    const listener: BookmarkListener = (records) => {
      if (active) {
        setBookmarks(sortLatest(records));
        setIsLoaded(true);
      }
    };

    listeners.add(listener);
    getBookmarkedEpisodes()
      .then((list) => {
        if (active) {
          setBookmarks(list);
          setIsLoaded(true);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      listeners.delete(listener);
    };
  }, [refresh]);

  const bookmarkedMap = useMemo(() => {
    const map: Record<string, EpisodeBookmarkRecord> = {};
    for (const item of bookmarks) {
      map[item.episodeId] = item;
    }
    return map;
  }, [bookmarks]);

  return {
    bookmarks,
    bookmarkedMap,
    isLoaded,
    refresh,
    toggleEpisodeBookmark,
    removeEpisodeBookmark,
    clearAllEpisodeBookmarks,
  };
}
