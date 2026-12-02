import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useDownloadBadge } from '../../../context/DownloadContext';
import {
  getBookmarksCount,
  getCachedFeedPage,
  getDownloadsCount,
  getFavoritesCount,
  getSettingString,
  getSubscriptions,
  setSettingString,
  subscribeDownloadsChange,
} from '../../../db/storage';
import { buildSubscriptionInbox } from '../../../services/rssParser';
import { PodcastChannel } from '../../../types/podcast';
import { formatUpdatedBadge } from '../utils/libraryDates';
import {
  LibraryMenuItemConfig,
  LibraryMenuItemId,
  RecentlyUpdatedShow,
} from '../types';

const MENU_CONFIG_STORAGE_KEY = 'library_menu_items_config_v1';

const DEFAULT_MENU_ITEMS: LibraryMenuItemConfig[] = [
  { id: 'shows', label: '프로그램', visible: true, order: 0 },
  { id: 'saved', label: '저장됨', visible: true, order: 1 },
  { id: 'downloads', label: '다운로드됨', visible: true, order: 2 },
  { id: 'latest', label: '다음 진도', visible: true, order: 3 },
];

function loadSavedMenuConfig(): LibraryMenuItemConfig[] {
  try {
    const raw = getSettingString(MENU_CONFIG_STORAGE_KEY, '');
    if (!raw) return DEFAULT_MENU_ITEMS;
    const parsed = JSON.parse(raw) as LibraryMenuItemConfig[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Merge with default in case new items were added
      return DEFAULT_MENU_ITEMS.map((def) => {
        const found = parsed.find((p) => p.id === def.id);
        return found ? { ...def, visible: found.visible, order: found.order } : def;
      }).sort((a, b) => a.order - b.order);
    }
  } catch {
    // ignore parse errors
  }
  return DEFAULT_MENU_ITEMS;
}

export function useLibraryData() {
  const queueActiveCount = useDownloadBadge();

  const [subs, setSubs] = useState<PodcastChannel[]>(() => getSubscriptions());
  const [savedCount, setSavedCount] = useState<number>(
    () => getFavoritesCount() + getBookmarksCount()
  );
  const [downloadsCount, setDownloadsCount] = useState<number>(
    () => getDownloadsCount()
  );
  const [latestEpisodesCount, setLatestEpisodesCount] = useState<number>(0);
  const [menuConfig, setMenuConfig] = useState<LibraryMenuItemConfig[]>(loadSavedMenuConfig);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Reload local DB counts
  const reload = useCallback(() => {
    const nextSubs = getSubscriptions();
    setSubs((prev) => {
      if (
        prev.length === nextSubs.length &&
        prev.every((ch, i) => ch.id === nextSubs[i]?.id)
      ) {
        return prev;
      }
      return nextSubs;
    });
    setSavedCount(getFavoritesCount() + getBookmarksCount());
    setDownloadsCount(getDownloadsCount());
  }, []);

  // Reload when screen gains focus
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  // Keep downloadsCount reactive when mutated via modals or background queue
  useEffect(() => {
    return subscribeDownloadsChange(() => {
      setDownloadsCount(getDownloadsCount());
    });
  }, []);

  // Re-fetch inbox episodes count in background
  const refreshLatestEpisodes = useCallback(async (channels: PodcastChannel[]) => {
    if (channels.length === 0) {
      setLatestEpisodesCount(0);
      return;
    }
    try {
      const inbox = await buildSubscriptionInbox(channels, {
        forceRefresh: false,
        concurrency: 2,
      });
      setLatestEpisodesCount(inbox.items.length);
    } catch {
      // ignore network errors
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshLatestEpisodes(subs);
  }, [subs, refreshLatestEpisodes]);

  // Pull-to-refresh handler
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    reload();
    try {
      const inbox = await buildSubscriptionInbox(subs, {
        forceRefresh: true,
        concurrency: 3,
      });
      setLatestEpisodesCount(inbox.items.length);
    } finally {
      setIsRefreshing(false);
    }
  }, [subs, reload]);

  // Toggle item visibility in edit mode
  const toggleMenuItemVisibility = useCallback((id: LibraryMenuItemId) => {
    setMenuConfig((prev) => {
      const next = prev.map((item) =>
        item.id === id ? { ...item, visible: !item.visible } : item
      );
      setSettingString(MENU_CONFIG_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // Reset menu configuration
  const resetMenuConfig = useCallback(() => {
    setMenuConfig(DEFAULT_MENU_ITEMS);
    setSettingString(MENU_CONFIG_STORAGE_KEY, JSON.stringify(DEFAULT_MENU_ITEMS));
  }, []);

  // Calculate Recently Updated Shows
  const recentlyUpdatedShows = useMemo<RecentlyUpdatedShow[]>(() => {
    return subs.map((channel) => {
      let latestEpisodeTitle: string | undefined;
      let latestEpisodeDate: string | undefined;

      const cached = getCachedFeedPage(channel.feedUrl);
      if (cached && cached.episodes && cached.episodes.length > 0) {
        const firstEp = cached.episodes[0];
        latestEpisodeTitle = firstEp.title;
        latestEpisodeDate = firstEp.publishedAt;
      }

      const updateText = formatUpdatedBadge(latestEpisodeDate, channel.author);

      return {
        channel,
        latestEpisodeTitle,
        latestEpisodeDate,
        updateText,
      };
    }).sort((a, b) => {
      const timeA = a.latestEpisodeDate ? Date.parse(a.latestEpisodeDate) : 0;
      const timeB = b.latestEpisodeDate ? Date.parse(b.latestEpisodeDate) : 0;
      return timeB - timeA;
    });
  }, [subs]);

  return {
    subs,
    showsCount: subs.length,
    savedCount,
    downloadsCount,
    queueActiveCount,
    latestEpisodesCount,
    menuConfig,
    recentlyUpdatedShows,
    isRefreshing,
    handleRefresh,
    toggleMenuItemVisibility,
    resetMenuConfig,
    reload,
  };
}
