import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { showPlatformAlert } from '../../../utils/platformAlert';
import { usePlayer, usePlayerBuffering } from '../../../context/PlayerContext';
import {
  addSubscription,
  getChannelSettings,
  markFeedDead,
  normalizeFeedKey,
} from '../../../db/storage';
import { getBookPodcastChannels } from '../../../services/bookCatalogAdapter';
import { countryToLanguage } from '../../../i18n/languages';
import {
  fetchPodcastEpisodes,
  fetchPodcastEpisodesPage,
  getCachedChannelFirstPageSnapshot,
} from '../../../services/rssParser';
import { PodcastChannel, PodcastEpisode } from '../../../types/podcast';
import { matchAndRankSearchChannels } from '../homeUtils';

interface UseHomeSearchParams {
  region: string;
  localChannels?: PodcastChannel[];
  openChannel: (channel: PodcastChannel) => Promise<void>;
  refreshSubscribedState: () => void;
  learnTranscriptIfPresent: (feedUrl: string, epList: PodcastEpisode[]) => void;
}

export function useHomeSearch({
  region,
  localChannels = [],
  openChannel,
  refreshSubscribedState,
  learnTranscriptIfPresent,
}: UseHomeSearchParams) {
  const {
    currentEpisode,
    currentChannel,
    isPlaying,
    togglePlayPause,
    playQueue,
    setPlayerExpanded,
  } = usePlayer();
  const isBuffering = usePlayerBuffering();

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PodcastChannel[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [rssOpen, setRssOpen] = useState(false);
  const [rssUrl, setRssUrl] = useState('');
  const [quickPlayingId, setQuickPlayingId] = useState<string | null>(null);

  const searchSeqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isSameChannelAsCurrent = useCallback(
    (channel: PodcastChannel) => {
      if (!currentEpisode) return false;
      const curFeed = currentChannel?.feedUrl
        ? normalizeFeedKey(currentChannel.feedUrl)
        : '';
      const chFeed = channel.feedUrl ? normalizeFeedKey(channel.feedUrl) : '';
      if (curFeed && chFeed && curFeed === chFeed) {
        return true;
      }
      return (
        currentEpisode.channelId === channel.id ||
        currentEpisode.channelTitle === channel.title
      );
    },
    [currentChannel, currentEpisode]
  );

  const isChannelPlaying = useCallback(
    (channel: PodcastChannel) => isPlaying && isSameChannelAsCurrent(channel),
    [isPlaying, isSameChannelAsCurrent]
  );

  const isChannelLoading = useCallback(
    (channel: PodcastChannel) =>
      quickPlayingId === channel.id ||
      (isBuffering && isSameChannelAsCurrent(channel)),
    [isBuffering, isSameChannelAsCurrent, quickPlayingId]
  );

  const quickPlayChannel = useCallback(
    async (channel: PodcastChannel, options?: { expandPlayer?: boolean }) => {
      const expandPlayer = options?.expandPlayer ?? true;
      try {
        if (isSameChannelAsCurrent(channel)) {
          if (expandPlayer) {
            setPlayerExpanded(true);
            if (!isPlaying) {
              void togglePlayPause();
            }
          } else {
            void togglePlayPause();
          }
          return;
        }
        if (!channel.feedUrl) {
          void openChannel(channel);
          return;
        }
        setQuickPlayingId(channel.id);
        const savedCfg = getChannelSettings(channel);
        const snapshot =
          savedCfg.sortOrder === 'oldest'
            ? getCachedChannelFirstPageSnapshot(channel.feedUrl)
            : null;
        if (snapshot && snapshot.episodes.length > 0) {
          learnTranscriptIfPresent(channel.feedUrl, snapshot.episodes);
          if (expandPlayer) {
            setPlayerExpanded(true);
          }
          void playQueue(snapshot.episodes, 0, channel);
          return;
        }
        const res = await fetchPodcastEpisodesPage(
          channel.feedUrl,
          channel.id,
          channel.title,
          channel.artworkUrl,
          { page: 0, pageSize: 30, sort: savedCfg.sortOrder }
        );
        const list = res.episodes;
        if (list.length === 0) {
          markFeedDead(channel.feedUrl, 'empty_episodes');
          showPlatformAlert('에피소드 없음', '에피소드가 전혀 없거나 제공처에서 삭제된 방송입니다.');
          return;
        }
        learnTranscriptIfPresent(channel.feedUrl, list);
        if (expandPlayer) {
          setPlayerExpanded(true);
        }
        void playQueue(list, 0, channel);
      } catch {
        showPlatformAlert('재생 실패', '오디오를 불러올 수 없습니다.');
      } finally {
        setQuickPlayingId(null);
      }
    },
    [
      isPlaying,
      isSameChannelAsCurrent,
      learnTranscriptIfPresent,
      openChannel,
      playQueue,
      setPlayerExpanded,
      togglePlayPause,
    ]
  );

  const searchPool = useMemo((): PodcastChannel[] => {
    const catalogBooks = getBookPodcastChannels('all');
    const seen = new Set<string>();
    const merged: PodcastChannel[] = [];

    for (const ch of [...catalogBooks, ...localChannels]) {
      const feedKey = ch.feedUrl ? normalizeFeedKey(ch.feedUrl).toLowerCase() : '';
      const dedupeKey = feedKey || ch.id;
      if (!dedupeKey || seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      merged.push(ch);
    }
    return merged;
  }, [localChannels]);

  const executeSearch = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      const seq = ++searchSeqRef.current;

      if (!trimmed) {
        setSearchResults([]);
        setIsSearching(false);
        return;
      }

      const localMatches = matchAndRankSearchChannels(
        trimmed,
        searchPool,
        []
      );
      if (searchSeqRef.current === seq) {
        setSearchResults(localMatches);
        setIsSearching(false);
      }
    },
    [searchPool]
  );

  const updateQuery = useCallback(
    (nextText: string) => {
      setQuery(nextText);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const trimmed = nextText.trim();
      if (!trimmed) {
        searchSeqRef.current += 1;
        setSearchResults([]);
        setIsSearching(false);
        return;
      }

      setSearchResults(
        matchAndRankSearchChannels(trimmed, searchPool, [])
      );
    },
    [searchPool]
  );

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleSearch = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    await executeSearch(query);
  }, [executeSearch, query]);

  const handleAddRss = useCallback(async () => {
    const trimmed = rssUrl.trim();
    if (!trimmed.startsWith('http')) {
      showPlatformAlert('올바른 RSS 피드 주소를 입력하세요');
      return;
    }
    try {
      const list = await fetchPodcastEpisodes(trimmed, trimmed, '개인 MP3 피드');
      if (list.length === 0) {
        showPlatformAlert('에피소드 없음');
        return;
      }
      const ch: PodcastChannel = {
        id: trimmed,
        title: list[0].channelTitle || '개인 RSS',
        author: 'RSS',
        language: countryToLanguage(region),
        country: region === 'ambient' ? undefined : region,
        feedUrl: trimmed,
        artworkUrl: list[0].artworkUrl,
      };
      addSubscription(ch);
      refreshSubscribedState();
      learnTranscriptIfPresent(trimmed, list);
      setRssUrl('');
      setRssOpen(false);
      await openChannel(ch);
    } catch {
      showPlatformAlert('RSS 파싱 실패');
    }
  }, [learnTranscriptIfPresent, openChannel, refreshSubscribedState, region, rssUrl]);

  return {
    searchOpen,
    setSearchOpen,
    query,
    setQuery: updateQuery,
    searchResults,
    setSearchResults,
    isSearching,
    isChannelPlaying,
    isChannelLoading,
    rssOpen,
    setRssOpen,
    rssUrl,
    setRssUrl,
    quickPlayingId,
    quickPlayChannel,
    handleSearch,
    handleAddRss,
  };
}

export type HomeSearchHook = ReturnType<typeof useHomeSearch>;
