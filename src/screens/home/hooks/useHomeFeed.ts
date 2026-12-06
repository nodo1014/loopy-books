import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  DEFAULT_STUDY_REGION,
  normalizeStudyLanguageFilter,
} from '../../../constants/languages';
import {
  ChannelTagOverride,
  getAllChannelTags,
  getDeadFeedUrls,
  getSettingString,
  getSubscriptions,
  getTranscriptFeedUrls,
  normalizeFeedKey,
  setSettingString,
  subscribeCurationUpdates,
} from '../../../db/storage';
import {
  getBookPodcastChannels,
  refreshBookCatalogRemote,
} from '../../../services/bookCatalogAdapter';
import {
  ALL_BOOK_CATEGORY_ID,
  getAvailableBookCategories,
  matchesBookCategory,
} from '../../../services/bookCategories';
import { AmbientCategory, PodcastChannel, PodcastEpisode } from '../../../types/podcast';
import { matchesVoiceFilters, VoiceFilterMatcherParams } from '../homeUtils';
import { UnifiedEntry } from '../types';

interface UseHomeFeedParams {
  filters: VoiceFilterMatcherParams;
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) {
    if (!b.has(v)) return false;
  }
  return true;
}

export function useHomeFeed({ filters }: UseHomeFeedParams) {
  const _savedRegion = getSettingString('browse_region', DEFAULT_STUDY_REGION);
  const _initialRegion = normalizeStudyLanguageFilter(_savedRegion);

  const [region, setRegion] = useState<string>(() => _initialRegion);
  const [ambientTab, setAmbientTab] = useState<'all' | AmbientCategory>('all');
  const [chartGenreId, setChartGenreId] = useState<string>(ALL_BOOK_CATEGORY_ID);
  const [books, setBooks] = useState<PodcastChannel[]>(() =>
    getBookPodcastChannels(_initialRegion)
  );
  const [chartsLoading, setChartsLoading] = useState(false);
  const [chartsRefreshing, setChartsRefreshing] = useState(false);
  const [channelTagsMap, setChannelTagsMap] = useState<
    Map<string, ChannelTagOverride>
  >(() => getAllChannelTags());

  const activeRegionRef = useRef<string>(region);
  useLayoutEffect(() => {
    activeRegionRef.current = region;
  });

  const [subscribedIds, setSubscribedIds] = useState<Set<string>>(new Set());
  const [subscribedFeeds, setSubscribedFeeds] = useState<Set<string>>(new Set());
  const [learnedTranscriptFeeds, setLearnedTranscriptFeeds] = useState<
    Set<string>
  >(() => getTranscriptFeedUrls());
  const [deadFeedUrls, setDeadFeedUrls] = useState<Set<string>>(() => getDeadFeedUrls());

  const hasChannelTranscript = useCallback(
    (_ch: PodcastChannel): boolean => false,
    []
  );

  const learnTranscriptIfPresent = useCallback(
    (_feedUrl: string, _epList: PodcastEpisode[]) => {
      // External subtitles are disabled; transcripts are generated locally via VAD + Whisper.
    },
    []
  );

  const refreshSubscribedState = useCallback(() => {
    const subs = getSubscriptions();
    const nextIds = new Set(subs.map((s) => s.id));
    const nextFeeds = new Set(
      subs
        .map((s) => (s.feedUrl ? normalizeFeedKey(s.feedUrl) : ''))
        .filter(Boolean)
    );
    setSubscribedIds((prev) => (setsEqual(prev, nextIds) ? prev : nextIds));
    setSubscribedFeeds((prev) => (setsEqual(prev, nextFeeds) ? prev : nextFeeds));
  }, []);

  const isChannelSubscribed = useCallback(
    (ch: PodcastChannel): boolean => {
      const feedKey = ch.feedUrl ? normalizeFeedKey(ch.feedUrl) : '';
      return (
        subscribedIds.has(ch.id) ||
        (Boolean(feedKey) && subscribedFeeds.has(feedKey))
      );
    },
    [subscribedFeeds, subscribedIds]
  );

  useFocusEffect(
    useCallback(() => {
      refreshSubscribedState();
      const nextTranscripts = getTranscriptFeedUrls();
      setLearnedTranscriptFeeds((prev) =>
        setsEqual(prev, nextTranscripts) ? prev : nextTranscripts
      );
      const nextDead = getDeadFeedUrls();
      setDeadFeedUrls((prev) => (setsEqual(prev, nextDead) ? prev : nextDead));
    }, [refreshSubscribedState])
  );

  const selectRegion = useCallback((nextRegion: string) => {
    const normalized = normalizeStudyLanguageFilter(nextRegion);
    setRegion(normalized);
    setSettingString('browse_region', normalized);
    setBooks(getBookPodcastChannels(normalized));
    setChartGenreId(ALL_BOOK_CATEGORY_ID);
  }, []);

  const loadFeed = useCallback(async (selectedRegion: string) => {
    setBooks(getBookPodcastChannels(selectedRegion));
    setChartsLoading(false);
    try {
      await refreshBookCatalogRemote();
      if (activeRegionRef.current === selectedRegion) {
        setBooks(getBookPodcastChannels(selectedRegion));
      }
    } catch {
      // Seed catalog remains visible when offline
    }
  }, []);

  const refreshChartsManually = useCallback(async () => {
    if (chartsRefreshing) return;
    const targetRegion = region;
    setChartsRefreshing(true);
    try {
      await refreshBookCatalogRemote();
      if (activeRegionRef.current === targetRegion) {
        setBooks(getBookPodcastChannels(targetRegion));
      }
    } catch {
      Alert.alert('목록 갱신 실패', '잠시 후 다시 시도해 주세요.');
    } finally {
      if (activeRegionRef.current === targetRegion) {
        setChartsRefreshing(false);
      }
    }
  }, [chartsRefreshing, region]);

  const loadMoreCharts = useCallback(async () => {
    // Full book catalog is loaded in-memory; no remote pagination needed.
  }, []);

  useEffect(() => {
    return subscribeCurationUpdates(() => {
      setBooks(getBookPodcastChannels(activeRegionRef.current));
      setChannelTagsMap(getAllChannelTags());
    });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadFeed(region);
  }, [region, loadFeed]);

  const enrichChannelWithTags = useCallback(
    (ch: PodcastChannel): PodcastChannel => ch,
    []
  );

  const availableCategories = useMemo(
    () => getAvailableBookCategories(books),
    [books]
  );

  const liveBooks = useMemo(
    () =>
      books.filter((ch) => {
        const k = normalizeFeedKey(ch.feedUrl || '') || ch.id;
        return !deadFeedUrls.has(k) && !deadFeedUrls.has(normalizeFeedKey(ch.feedUrl || ''));
      }),
    [books, deadFeedUrls]
  );

  const realtimeChartEntries = useMemo<UnifiedEntry[]>(
    () => liveBooks.map((ch) => ({ ch, rank: null })),
    [liveBooks]
  );

  const unifiedEntries = useMemo<UnifiedEntry[]>(() => {
    return liveBooks
      .filter((ch) => {
        if (!matchesBookCategory(ch, chartGenreId)) return false;
        return matchesVoiceFilters(ch, filters, false);
      })
      .map((ch) => ({ ch, rank: null }));
  }, [chartGenreId, filters, liveBooks]);

  const emptyChannels: PodcastChannel[] = useMemo(() => [], []);

  return {
    region,
    pinnedExtraCountry: null as string | null,
    ambientTab,
    curated: liveBooks,
    ambientChannels: emptyChannels,
    chartGenreId,
    allowExplicit: false,
    charts: liveBooks,
    chartsLoading,
    chartsRefreshing,
    chartLimit: liveBooks.length,
    isLoadingMore: false,
    hasMoreCharts: false,
    loadMoreCharts,
    archiveChannels: liveBooks,
    honeyVoiceChannels: emptyChannels,
    archivalChannels: liveBooks,
    randomHoneyChannels: emptyChannels,
    randomArchivalChannels: liveBooks,
    endedLegendChannels: emptyChannels,
    calmHealingChannels: emptyChannels,
    spotlightChannel: liveBooks[0] ?? null,
    realtimeChartEntries,
    unifiedEntries,
    availableCategories,
    learnedTranscriptFeeds,
    channelTagsMap,
    setAmbientTab,
    setChartGenreId,
    selectRegion,
    refreshChartsManually,
    refreshSubscribedState,
    isChannelSubscribed,
    hasChannelTranscript,
    learnTranscriptIfPresent,
    enrichChannelWithTags,
    setChannelTagsMap,
  };
}

export type HomeFeedHook = ReturnType<typeof useHomeFeed>;
