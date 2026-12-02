import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { usePlayer } from '../../../context/PlayerContext';
import {
  addSubscription,
  ChannelSettings,
  EpisodeSortOrder,
  getAllPlaybackPositions,
  getChannelSettings,
  getDownloads,
  getFavorites,
  isSubscribed,
  markFeedDead,
  normalizeFeedKey,
  PlaybackPosition,
  removeSubscription,
  saveChannelTags,
  subscribeDownloadsChange,
  updateChannelSettings,
} from '../../../db/storage';
import {
  fetchPodcastEpisodesPage,
  getCachedChannelFirstPageSnapshot,
  YearCount,
} from '../../../services/rssParser';
import { needsTranslation } from '../../../services/summaryApi';
import {
  HostFormat,
  PodcastChannel,
  PodcastEpisode,
  VoiceAge,
  VoiceGender,
} from '../../../types/podcast';
import { useChannelBatchOperations } from './useChannelBatchOperations';
import { useChannelTranslations } from './useChannelTranslations';

interface UseChannelDetailParams {
  refreshSubscribedState: () => void;
  learnTranscriptIfPresent: (feedUrl: string, epList: PodcastEpisode[]) => void;
  onTagUpdated?: () => void;
}

const PAGE_SIZE = 30;

export function useChannelDetail({
  refreshSubscribedState,
  learnTranscriptIfPresent,
  onTagUpdated,
}: UseChannelDetailParams) {
  const { requestedChannel, requestOpenChannel, syncChannelPlaybackRate } = usePlayer();

  const [selectedChannel, setSelectedChannel] = useState<PodcastChannel | null>(null);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [epPage, setEpPage] = useState(0);
  const [epTotal, setEpTotal] = useState(0);
  const [epSort, setEpSort] = useState<'newest' | 'oldest'>('oldest');
  const [channelSettingsOpen, setChannelSettingsOpen] = useState(false);
  const [channelCfg, setChannelCfg] = useState<ChannelSettings | null>(null);
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [epQuery, setEpQuery] = useState('');

  // 채널 설정창이 열릴 때마다 DB의 최신 설정(트랙마크로 지정된 skipIntroSec 등)을 리프레시
  useEffect(() => {
    if (channelSettingsOpen && selectedChannel) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setChannelCfg(getChannelSettings(selectedChannel));
    }
  }, [channelSettingsOpen, selectedChannel]);

  const [epYears, setEpYears] = useState<YearCount[]>([]);
  const [epYear, setEpYear] = useState<string>('');
  const [subscribed, setSubscribed] = useState(false);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [savedPositions, setSavedPositions] = useState<Map<string, PlaybackPosition>>(new Map());

  const activeChannelFeedRef = useRef<string>('');

  const translations = useChannelTranslations({ activeChannelFeedRef });

  useEffect(() => {
    return subscribeDownloadsChange(() => {
      setDownloadedIds(new Set(getDownloads().map((d) => d.episodeId)));
    });
  }, []);

  const refreshEpisodeBadges = useCallback(() => {
    setFavIds(new Set(getFavorites().map((f) => f.id)));
    setDownloadedIds(new Set(getDownloads().map((d) => d.episodeId)));
    const posMap = new Map<string, PlaybackPosition>();
    for (const p of getAllPlaybackPositions()) {
      posMap.set(p.episodeId, p);
    }
    setSavedPositions(posMap);
  }, []);

  const loadChannelPage = useCallback(
    async (
      channel: PodcastChannel,
      page: number,
      sort: 'newest' | 'oldest',
      epSearch: string,
      yearFilter: string,
      forceRefresh = false,
      autoTranslate = false
    ) => {
      const reqKey = normalizeFeedKey(channel.feedUrl);
      const res = await fetchPodcastEpisodesPage(
        channel.feedUrl,
        channel.id,
        channel.title,
        channel.artworkUrl,
        {
          page,
          pageSize: PAGE_SIZE,
          sort,
          query: epSearch,
          year: yearFilter,
          forceRefresh,
        }
      );
      if (activeChannelFeedRef.current && activeChannelFeedRef.current !== reqKey) {
        return;
      }
      setEpisodes(res.episodes);
      setEpPage(page);
      setEpTotal(res.totalCount);
      setEpYears(res.years);
      learnTranscriptIfPresent(channel.feedUrl, res.episodes);

      const targetLang = translations.learnerLangRef.current;
      const hasForeign =
        needsTranslation(channel.title, targetLang, channel.language) ||
        res.episodes.some((e) =>
          needsTranslation(e.title, targetLang, channel.language)
        );
      if (hasForeign && autoTranslate) {
        void translations.runTitleTranslation(channel, res.episodes);
      }
    },
    [learnTranscriptIfPresent, translations]
  );

  const batch = useChannelBatchOperations({
    selectedChannel,
    episodes,
    epTotal,
    epSort,
    epQuery,
    epYear,
    epYears,
    setEpYear,
    loadChannelPage,
    refreshEpisodeBadges,
  });

  const applyChannelSort = useCallback(
    (_nextSort: EpisodeSortOrder) => {
      if (!selectedChannel) return;
      setEpSort('oldest');
      setChannelCfg(updateChannelSettings(selectedChannel, { sortOrder: 'oldest' }));
      if (epSort !== 'oldest') {
        void loadChannelPage(selectedChannel, 0, 'oldest', epQuery, epYear);
      }
    },
    [epQuery, epSort, epYear, loadChannelPage, selectedChannel]
  );

  const toggleChannelContinuousPlay = useCallback(
    (next: boolean) => {
      if (!selectedChannel) return;
      setChannelCfg(updateChannelSettings(selectedChannel, { continuousPlay: next }));
    },
    [selectedChannel]
  );

  const setChannelRatePref = useCallback(
    (nextRate: number | null) => {
      if (!selectedChannel) return;
      setChannelCfg(updateChannelSettings(selectedChannel, { playbackRate: nextRate }));
      syncChannelPlaybackRate(selectedChannel);
    },
    [selectedChannel, syncChannelPlaybackRate]
  );

  const setChannelSkipIntro = useCallback(
    (skipSec: number | null) => {
      if (!selectedChannel) return;
      setChannelCfg(updateChannelSettings(selectedChannel, { skipIntroSec: skipSec }));
    },
    [selectedChannel]
  );

  const handleRefreshChannelFeed = useCallback(async () => {
    if (!selectedChannel || feedRefreshing) return;
    setFeedRefreshing(true);
    try {
      await loadChannelPage(selectedChannel, 0, epSort, epQuery, epYear, true);
    } catch {
      Alert.alert('새로고침 실패', '피드를 다시 불러올 수 없습니다.');
    } finally {
      setFeedRefreshing(false);
    }
  }, [epQuery, epSort, epYear, feedRefreshing, loadChannelPage, selectedChannel]);

  const updateSelectedChannelTag = useCallback(
    (patch: {
      voiceGender?: VoiceGender | null;
      voiceAge?: VoiceAge | null;
      hostFormat?: HostFormat | null;
      mood?: string | null;
      isKids?: boolean;
      isLegend?: boolean;
      isEnded?: boolean;
    }) => {
      if (!selectedChannel) return;
      saveChannelTags(selectedChannel, patch);
      onTagUpdated?.();
    },
    [onTagUpdated, selectedChannel]
  );

  const openChannel = useCallback(
    async (channel: PodcastChannel) => {
      activeChannelFeedRef.current = normalizeFeedKey(channel.feedUrl || '');
      const savedCfg = getChannelSettings(channel);
      setSelectedChannel(channel);
      setChannelCfg(savedCfg);
      setChannelSettingsOpen(false);
      setFeedRefreshing(false);
      translations.setTitleTranslations(new Map());
      translations.setTitleTranslating(false);
      // 자동 번역 방지: 채널 및 에피소드는 항상 원문으로 먼저 노출
      translations.setShowTitleTranslation(false);
      setSubscribed(isSubscribed(channel.id));
      refreshEpisodeBadges();
      setEpPage(0);
      setEpSort(savedCfg.sortOrder);
      setEpQuery('');
      setEpYear('');
      batch.setSelectMode(false);
      batch.setSelectedEpIds(new Set());
      batch.setSheetState(null);

      if (!channel.feedUrl) {
        setEpisodes([]);
        setEpTotal(0);
        setEpYears([]);
        setEpisodesLoading(false);
        Alert.alert('피드 없음', 'RSS 주소를 찾을 수 없습니다.');
        return;
      }

      const snapshot =
        savedCfg.sortOrder === 'oldest'
          ? getCachedChannelFirstPageSnapshot(channel.feedUrl)
          : null;
      if (snapshot) {
        setEpisodes(snapshot.episodes);
        setEpTotal(snapshot.totalCount);
        setEpYears(snapshot.years);
        setEpisodesLoading(false);
        learnTranscriptIfPresent(channel.feedUrl, snapshot.episodes);
        if (snapshot.isFresh) {
          return;
        }
      } else {
        setEpisodes([]);
        setEpTotal(0);
        setEpYears([]);
        setEpisodesLoading(true);
      }

      try {
        await loadChannelPage(
          channel,
          0,
          savedCfg.sortOrder,
          '',
          '',
          false,
          false
        );
      } catch (err) {
        console.warn('openChannel error:', channel.feedUrl, err);
        markFeedDead(channel.feedUrl, 'fetch_failed');
        if (!snapshot) {
          Alert.alert('불러오기 실패', '에피소드를 불러올 수 없거나 유효하지 않은 방송 피드입니다.');
        }
      } finally {
        if (activeChannelFeedRef.current === normalizeFeedKey(channel.feedUrl)) {
          setEpisodesLoading(false);
        }
      }
    },
    [batch, learnTranscriptIfPresent, loadChannelPage, refreshEpisodeBadges, translations]
  );

  useEffect(() => {
    if (requestedChannel) {
      const ch = requestedChannel;
      requestOpenChannel(null);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void openChannel(ch);
    }
  }, [openChannel, requestOpenChannel, requestedChannel]);

  const toggleSubscribe = useCallback(() => {
    if (!selectedChannel) return;
    if (subscribed) {
      removeSubscription(selectedChannel.id);
      setSubscribed(false);
    } else {
      addSubscription(selectedChannel);
      setSubscribed(true);
    }
    refreshSubscribedState();
  }, [refreshSubscribedState, selectedChannel, subscribed]);

  return {
    PAGE_SIZE,
    selectedChannel,
    setSelectedChannel,
    episodes,
    episodesLoading,
    epPage,
    epTotal,
    epSort,
    setEpSort,
    channelSettingsOpen,
    setChannelSettingsOpen,
    channelCfg,
    feedRefreshing,
    epQuery,
    setEpQuery,
    titleTranslations: translations.titleTranslations,
    titleTranslating: translations.titleTranslating,
    showTitleTranslation: translations.showTitleTranslation,
    setShowTitleTranslation: translations.setShowTitleTranslation,
    epYears,
    epYear,
    subscribed,
    favIds,
    downloadedIds,
    downloadingIds: batch.downloadingIds,
    setDownloadingIds: batch.setDownloadingIds,
    selectMode: batch.selectMode,
    setSelectMode: batch.setSelectMode,
    selectedEpIds: batch.selectedEpIds,
    setSelectedEpIds: batch.setSelectedEpIds,
    savedPositions,
    refreshEpisodeBadges,
    getTranslatedTitle: translations.getTranslatedTitle,
    runTitleTranslation: translations.runTitleTranslation,
    loadChannelPage,
    applyChannelSort,
    toggleChannelContinuousPlay,
    setChannelRatePref,
    setChannelSkipIntro,
    handleRefreshChannelFeed,
    updateSelectedChannelTag,
    openChannel,
    runBatchDownload: batch.runBatchDownload,
    openBatchMenu: batch.openBatchMenu,
    openYearPicker: batch.openYearPicker,
    batchSheetProps: batch.batchSheetProps,
    toggleSubscribe,
    activeChannelFeedRef,
  };
}

export type ChannelDetailHook = ReturnType<typeof useChannelDetail>;
