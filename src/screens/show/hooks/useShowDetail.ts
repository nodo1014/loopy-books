import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { showPlatformAlert } from '../../../utils/platformAlert';
import { usePlayer } from '../../../context/PlayerContext';
import { usePro } from '../../../context/ProContext';
import {
  addSubscription,
  ChannelSettings,
  EpisodeSortOrder,
  getAllPlaybackPositions,
  getChannelSettings,
  getDownloads,
  getEpisodeInboxStates,
  getFavorites,
  isSubscribed,
  normalizeFeedKey,
  PlaybackPosition,
  removeSubscription,
  saveChannelTags,
  subscribeDownloadsChange,
  subscribeFavoritesChange,
  toggleFavorite,
  updateChannelSettings,
} from '../../../db/storage';
import {
  getBookAllEpisodes,
  isBookShowFeedUrl,
} from '../../../services/bookCatalogAdapter';
import {
  deleteDownloadedEpisode,
  downloadEpisode,
} from '../../../services/downloadService';
import {
  fetchPodcastEpisodesPage,
  getCachedChannelFirstPageSnapshot,
  YearCount,
} from '../../../services/rssParser';
import { needsTranslation } from '../../../services/summaryApi';
import type { ShowDetailNavigationProp } from '../../../types/navigation';
import {
  HostFormat,
  PodcastChannel,
  PodcastEpisode,
  VoiceAge,
  VoiceGender,
} from '../../../types/podcast';
import {
  BATCH_DOWNLOAD_PRO_DESC,
  BATCH_DOWNLOAD_PRO_TITLE,
  useChannelBatchOperations,
} from '../../home/hooks/useChannelBatchOperations';
import { useChannelTranslations } from '../../home/hooks/useChannelTranslations';
import { computeBookProgress, isEpisodeCompleted } from '../utils/bookProgress';
import {
  openEpisodeActionSheet,
  openShowActionSheet,
  openSortFilterActionSheet,
} from '../utils/podcastMenus';

const PAGE_SIZE = 30;

export function useShowDetail(
  channel: PodcastChannel,
  navigation: ShowDetailNavigationProp
) {
  const {
    currentEpisode,
    isPlaying,
    playQueue,
    addToPlayNext,
    addToQueueEnd,
    pausePlayback,
    setPlayerExpanded,
    syncChannelPlaybackRate,
  } = usePlayer();
  const { isPro, openProGate } = usePro();

  const initialSnapshot = getCachedChannelFirstPageSnapshot(channel.feedUrl);
  const hasSnapshot = Boolean(initialSnapshot && initialSnapshot.episodes.length > 0);

  const [episodes, setEpisodes] = useState<PodcastEpisode[]>(
    () => initialSnapshot?.episodes ?? []
  );
  const [episodesLoading, setEpisodesLoading] = useState(!hasSnapshot);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [epPage, setEpPage] = useState(0);
  const [epTotal, setEpTotal] = useState(() => initialSnapshot?.totalCount ?? 0);
  const [epSort] = useState<'oldest'>('oldest');
  const [channelSettingsOpen, setChannelSettingsOpen] = useState(false);
  const [channelCfg, setChannelCfg] = useState<ChannelSettings | null>(
    () => getChannelSettings(channel)
  );
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [epQuery, setEpQuery] = useState('');
  const [epYears, setEpYears] = useState<YearCount[]>(
    () => initialSnapshot?.years ?? []
  );
  const [epYear, setEpYear] = useState<string>('');
  const [onlyUnfinished, setOnlyUnfinished] = useState(false);
  const [subscribed, setSubscribed] = useState(() => isSubscribed(channel.id));
  const [favIds, setFavIds] = useState<Set<string>>(
    () => new Set(getFavorites().map((f) => f.id))
  );
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(
    () => new Set(getDownloads().map((d) => d.episodeId))
  );
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());
  const [savedPositions, setSavedPositions] = useState<
    Map<string, PlaybackPosition>
  >(() => {
    const posMap = new Map<string, PlaybackPosition>();
    for (const p of getAllPlaybackPositions()) {
      posMap.set(p.episodeId, p);
    }
    return posMap;
  });

  const activeChannelFeedRef = useRef<string>(normalizeFeedKey(channel.feedUrl || ''));
  const pageRequestSeqRef = useRef(0);
  const translations = useChannelTranslations({ activeChannelFeedRef });
  const translationsRef = useRef(translations);
  useEffect(() => {
    translationsRef.current = translations;
  });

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
      ch: PodcastChannel,
      page: number,
      sort: 'newest' | 'oldest',
      epSearch: string,
      yearFilter: string,
      forceRefresh = false,
      autoTranslate?: boolean
    ) => {
      if (!ch?.feedUrl) {
        setEpisodesLoading(false);
        return;
      }
      setEpisodesLoading(true);
      setLoadError(null);
      const reqSeq = ++pageRequestSeqRef.current;
      try {
        const reqKey = normalizeFeedKey(ch.feedUrl);
        const res = await fetchPodcastEpisodesPage(
          ch.feedUrl,
          ch.id,
          ch.title,
          ch.artworkUrl,
          {
            page,
            pageSize: PAGE_SIZE,
            sort,
            query: epSearch,
            year: yearFilter,
            forceRefresh,
          }
        );
        if (
          pageRequestSeqRef.current !== reqSeq ||
          (activeChannelFeedRef.current && activeChannelFeedRef.current !== reqKey)
        ) {
          return;
        }
        setEpisodes(res.episodes);
        setEpPage(page);
        setEpTotal(res.totalCount);
        setEpYears(res.years);

        try {
          const currentTrans = translationsRef.current;
          const targetLang = currentTrans.learnerLangRef.current;
          const hasForeign =
            needsTranslation(ch.title, targetLang, ch.language) ||
            res.episodes.some((e) =>
              needsTranslation(e.title, targetLang, ch.language)
            );
          const shouldTranslate = autoTranslate ?? currentTrans.showTitleTranslation;
          if (hasForeign && (shouldTranslate || page === 0)) {
            if (page === 0) currentTrans.setShowTitleTranslation(true);
            void currentTrans.runTitleTranslation(ch, res.episodes);
          }
        } catch (transErr) {
          console.warn('title translation error in loadChannelPage:', transErr);
        }
      } catch (err) {
        if (pageRequestSeqRef.current !== reqSeq) return;
        console.warn('loadChannelPage error:', err);
        setLoadError(
          err instanceof Error ? err.message : '에피소드를 불러올 수 없습니다.'
        );
      } finally {
        if (pageRequestSeqRef.current === reqSeq) {
          setEpisodesLoading(false);
        }
      }
    },
    []
  );

  const batch = useChannelBatchOperations({
    selectedChannel: channel,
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

  const channelFeedKey = normalizeFeedKey(channel?.feedUrl || '');
  const loadedFeedRef = useRef<string>('');
  useEffect(() => {
    activeChannelFeedRef.current = channelFeedKey;
    if (!channel?.feedUrl) return;
    if (loadedFeedRef.current !== channelFeedKey) {
      loadedFeedRef.current = channelFeedKey;
      const cfg = getChannelSettings(channel);
      void loadChannelPage(channel, 0, cfg.sortOrder, '', '');
    }
  }, [channel, channelFeedKey, loadChannelPage]);

  useFocusEffect(
    useCallback(() => {
      if (channel.id) {
        setSubscribed(isSubscribed(channel.id));
        refreshEpisodeBadges();
      }
    }, [channel.id, refreshEpisodeBadges])
  );

  useEffect(() => {
    const unsubDownloads = subscribeDownloadsChange(() => {
      setDownloadedIds(new Set(getDownloads().map((d) => d.episodeId)));
    });
    const unsubFavorites = subscribeFavoritesChange(() => {
      setFavIds(new Set(getFavorites().map((f) => f.id)));
    });
    return () => {
      unsubDownloads();
      unsubFavorites();
    };
  }, []);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
        searchTimerRef.current = null;
      }
    };
  }, []);

  const handleSearchChange = useCallback(
    (q: string) => {
      setEpQuery(q);
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }
      searchTimerRef.current = setTimeout(() => {
        void loadChannelPage(channel, 0, epSort, q, epYear);
      }, 300);
    },
    [channel, epSort, epYear, loadChannelPage]
  );

  const resetFilters = useCallback(() => {
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    setEpQuery('');
    setEpYear('');
    setOnlyUnfinished(false);
    void loadChannelPage(channel, 0, epSort, '', '');
  }, [channel, epSort, loadChannelPage]);

  const toggleSubscribe = useCallback(() => {
    if (subscribed) {
      removeSubscription(channel.id);
      setSubscribed(false);
    } else {
      addSubscription(channel);
      setSubscribed(true);
    }
  }, [channel, subscribed]);

  const handleRefresh = useCallback(async () => {
    if (feedRefreshing) return;
    setFeedRefreshing(true);
    setLoadError(null);
    try {
      await loadChannelPage(channel, 0, epSort, epQuery, epYear, true);
    } catch {
      showPlatformAlert('새로고침 실패', '피드를 다시 불러올 수 없습니다.');
    } finally {
      setFeedRefreshing(false);
    }
  }, [channel, epQuery, epSort, epYear, feedRefreshing, loadChannelPage]);

  const applySort = useCallback(
    (_nextSort: EpisodeSortOrder) => {
      setChannelCfg(updateChannelSettings(channel, { sortOrder: 'oldest' }));
      void loadChannelPage(channel, 0, 'oldest', epQuery, epYear);
    },
    [channel, epQuery, epYear, loadChannelPage]
  );

  const setRatePref = useCallback(
    (rate: number | null) => {
      setChannelCfg(updateChannelSettings(channel, { playbackRate: rate }));
      syncChannelPlaybackRate(channel);
    },
    [channel, syncChannelPlaybackRate]
  );

  const setSkipIntro = useCallback(
    (sec: number | null) => {
      setChannelCfg(updateChannelSettings(channel, { skipIntroSec: sec }));
    },
    [channel]
  );

  const toggleContinuousPlay = useCallback(
    (next: boolean) => {
      setChannelCfg(updateChannelSettings(channel, { continuousPlay: next }));
    },
    [channel]
  );

  const updateChannelTag = useCallback(
    (patch: {
      voiceGender?: VoiceGender | null;
      voiceAge?: VoiceAge | null;
      hostFormat?: HostFormat | null;
      mood?: string | null;
      isKids?: boolean;
      isLegend?: boolean;
      isEnded?: boolean;
    }) => {
      saveChannelTags(channel, patch);
    },
    [channel]
  );

  const toggleOnlyUnfinished = useCallback(() => {
    setOnlyUnfinished((prev) => !prev);
  }, []);

  const allBookEpisodes = useMemo(() => {
    if (!channel?.feedUrl || !isBookShowFeedUrl(channel.feedUrl)) {
      return null;
    }
    return getBookAllEpisodes(channel.feedUrl, epSort);
    // Re-evaluate once web episode shard finishes async load (episodes.length changes 0 -> N)
  }, [channel?.feedUrl, epSort, episodes.length]);

  const bookProgress = useMemo(
    () =>
      computeBookProgress(
        allBookEpisodes && allBookEpisodes.length > 0 ? allBookEpisodes : episodes,
        savedPositions
      ),
    [allBookEpisodes, episodes, savedPositions]
  );

  const filteredEpisodes = useMemo(() => {
    if (!onlyUnfinished) return episodes;
    // For book feeds without active search/year pagination, filter across all tracks so
    // completing page 0 (tracks 1..30) still surfaces tracks 31+ in unfinished mode.
    const source =
      allBookEpisodes && allBookEpisodes.length > 0 && !epQuery && !epYear
        ? allBookEpisodes
        : episodes;
    return source.filter(
      (ep) => !isEpisodeCompleted(ep, savedPositions.get(ep.id))
    );
  }, [allBookEpisodes, epQuery, epYear, episodes, onlyUnfinished, savedPositions]);

  const toggleSelectEp = useCallback((epId: string) => {
    batch.setSelectedEpIds((prev) => {
      const next = new Set(prev);
      if (next.has(epId)) {
        next.delete(epId);
      } else {
        next.add(epId);
      }
      return next;
    });
  }, [batch]);

  const toggleSelectAll = useCallback(() => {
    if (filteredEpisodes.length === 0) return;
    batch.setSelectedEpIds((prev) => {
      const allCurrentSelected = filteredEpisodes.every((e) => prev.has(e.id));
      const next = new Set(prev);
      if (allCurrentSelected) {
        for (const e of filteredEpisodes) {
          next.delete(e.id);
        }
      } else {
        for (const e of filteredEpisodes) {
          next.add(e.id);
        }
      }
      return next;
    });
  }, [batch, filteredEpisodes]);

  const downloadSelected = useCallback(async () => {
    const targets = batch.getSelectedEpisodes();
    if (targets.length === 0) return;
    await batch.runBatchDownload(targets, { fromBatchAction: true });
  }, [batch]);

  const downloadLatestN = useCallback(
    async (count: number, options?: { skipProGate?: boolean }) => {
      const targets = episodes.slice(0, count);
      if (targets.length === 0) return;
      await batch.runBatchDownload(targets, { ...options, fromBatchAction: true });
    },
    [batch, episodes]
  );

  const downloadAllFiltered = useCallback(
    async (options?: { skipProGate?: boolean }) => {
      try {
        const scopeLabel = epYear ? `${epYear}년 ` : epQuery ? '검색결과 ' : '';
        const pageSize = Math.max(epTotal, 1000);
        const res = await fetchPodcastEpisodesPage(
          channel.feedUrl,
          channel.id,
          channel.title,
          channel.artworkUrl,
          {
            page: 0,
            pageSize,
            sort: epSort,
            query: epQuery,
            year: epYear,
          }
        );
        const targets = res.episodes;
        if (targets.length === 0) {
          batch.showNotice('다운로드', '다운로드할 에피소드가 없습니다.');
          return;
        }
        const batchOpts = { ...options, fromBatchAction: true };
        if (targets.length > 50) {
          if (Platform.OS === 'ios') {
            Alert.alert(
              `${scopeLabel}전체 ${targets.length}화 다운로드`,
              '다운로드 용량이 클 수 있습니다. 계속 진행할까요?',
              [
                { text: '취소', style: 'cancel' },
                {
                  text: '다운로드 시작',
                  onPress: () => void batch.runBatchDownload(targets, batchOpts),
                },
              ]
            );
          } else {
            batch.setSheetState({
              kind: 'confirm',
              title: `${scopeLabel}전체 ${targets.length}화 다운로드`,
              message: '다운로드 용량이 클 수 있습니다. 계속 진행할까요?',
              confirmLabel: '다운로드 시작',
              onConfirm: () => {
                void batch.runBatchDownload(targets, batchOpts);
              },
            });
          }
        } else {
          void batch.runBatchDownload(targets, batchOpts);
        }
      } catch (err) {
        console.warn('downloadAllFiltered error:', err);
        batch.showNotice('다운로드 오류', '에피소드 목록을 불러올 수 없습니다.');
      }
    },
    [batch, channel, epQuery, epSort, epTotal, epYear]
  );

  const openBatchDownloadSheetUnlocked = useCallback(() => {
    const scopeLabel = epYear
      ? `${epYear}년 전체 (${epTotal}화)`
      : `전체 에피소드 (${epTotal}화)`;

    const menuItems = [
      {
        id: 'latest-5',
        label: '앞 5개 트랙 즉시 다운로드',
        onPress: () => {
          void downloadLatestN(5, { skipProGate: true });
        },
      },
      {
        id: 'current-screen',
        label: `현재 화면 (${filteredEpisodes.length}트랙) 다운로드`,
        onPress: () => {
          void batch.runBatchDownload(filteredEpisodes, { skipProGate: true });
        },
      },
      {
        id: 'all-filtered',
        label: `${scopeLabel} 일괄 다운로드`,
        onPress: () => {
          void downloadAllFiltered({ skipProGate: true });
        },
      },
      {
        id: 'select-mode',
        label: '선택하여 다운로드 (다중 선택 모드)',
        onPress: () => {
          batch.setSelectMode(true);
          batch.setSelectedEpIds(new Set());
        },
      },
    ];

    if (Platform.OS === 'ios') {
      const options = [...menuItems.map((item) => item.label), '취소'];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: '트랙 일괄 다운로드',
          message: '오프라인 학습을 위해 한 번에 다운로드합니다.',
          options,
          cancelButtonIndex: options.length - 1,
        },
        (idx) => {
          const picked = menuItems[idx];
          if (picked) picked.onPress();
        }
      );
    } else {
      batch.setSheetState({
        kind: 'menu',
        title: '트랙 일괄 다운로드',
        message: '오프라인 학습을 위해 한 번에 다운로드합니다.',
        options: menuItems,
      });
    }
  }, [batch, downloadAllFiltered, downloadLatestN, epTotal, epYear, filteredEpisodes]);

  const openBatchDownloadSheet = useCallback(() => {
    if (!isPro) {
      openProGate(BATCH_DOWNLOAD_PRO_TITLE, BATCH_DOWNLOAD_PRO_DESC, () => {
        openBatchDownloadSheetUnlocked();
      });
      return;
    }
    openBatchDownloadSheetUnlocked();
  }, [isPro, openBatchDownloadSheetUnlocked, openProGate]);

  const handleSelectYear = useCallback(
    (year: string) => {
      setEpYear(year);
      void loadChannelPage(channel, 0, epSort, epQuery, year);
    },
    [channel, epSort, epQuery, loadChannelPage]
  );

  const handleDownloadSingle = useCallback(
    async (item: PodcastEpisode) => {
      if (downloadedIds.has(item.id) || downloadingIds.has(item.id)) return;
      setDownloadingIds((prev) => new Set(prev).add(item.id));
      try {
        await downloadEpisode(item);
        refreshEpisodeBadges();
      } finally {
        setDownloadingIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    },
    [downloadedIds, downloadingIds, refreshEpisodeBadges]
  );

  const handleToggleFavoriteSingle = useCallback(
    (item: PodcastEpisode) => {
      toggleFavorite(item);
      refreshEpisodeBadges();
    },
    [refreshEpisodeBadges]
  );

  const handlePrevPage = useCallback(() => {
    if (epPage <= 0) return;
    void loadChannelPage(channel, epPage - 1, epSort, epQuery, epYear);
  }, [channel, epPage, epQuery, epSort, epYear, loadChannelPage]);

  const handleNextPage = useCallback(() => {
    const totalPages = Math.ceil(epTotal / PAGE_SIZE);
    if (epPage >= totalPages - 1) return;
    void loadChannelPage(channel, epPage + 1, epSort, epQuery, epYear);
  }, [channel, epPage, epQuery, epSort, epTotal, epYear, loadChannelPage]);

  const handlePlayEpisode = useCallback((index: number) => {
    void playQueue(filteredEpisodes, index, channel);
    setPlayerExpanded(true);
  }, [filteredEpisodes, channel, playQueue, setPlayerExpanded]);

  const handleOpenEpisodeDetail = useCallback((episode: PodcastEpisode) => {
    if (batch.selectMode) {
      toggleSelectEp(episode.id);
      return;
    }
    navigation.navigate('EpisodeDetail', { channel, episode });
  }, [batch.selectMode, channel, navigation, toggleSelectEp]);

  const handleOpenShowMenu = useCallback(() => {
    const playableQueue =
      filteredEpisodes.length > 0
        ? filteredEpisodes
        : allBookEpisodes && allBookEpisodes.length > 0
        ? allBookEpisodes
        : episodes;
    openShowActionSheet({
      channel,
      subscribed,
      onToggleSubscribe: toggleSubscribe,
      onPlayFirst: playableQueue[0]
        ? () => void playQueue(playableQueue, 0, channel)
        : undefined,
      onOpenBatchMenu: openBatchDownloadSheet,
      onOpenSettings: () => setChannelSettingsOpen(true),
      onRefreshFeed: () => void handleRefresh(),
    });
  }, [allBookEpisodes, channel, subscribed, toggleSubscribe, episodes, playQueue, filteredEpisodes, openBatchDownloadSheet, handleRefresh]);

  const handleOpenSortFilter = useCallback(() => {
    openSortFilterActionSheet({
      currentSort: epSort,
      epYears,
      currentYear: epYear,
      onSelectSort: (sort) => applySort(sort),
      onSelectYear: (year) => {
        setEpYear(year);
        void loadChannelPage(channel, 0, epSort, epQuery, year);
      },
    });
  }, [epSort, epYears, epYear, applySort, loadChannelPage, channel, epQuery]);

  const handleEpisodeMenu = useCallback((item: PodcastEpisode, index: number) => {
    const isCurrentPlaying = currentEpisode?.id === item.id && isPlaying;
    const isFav = favIds.has(item.id);
    const isDownloaded = downloadedIds.has(item.id);

    openEpisodeActionSheet({
      episode: item,
      channelTitle: channel.title,
      isCurrentPlaying,
      isFav,
      isDownloaded,
      onTogglePlay: () => {
        if (isCurrentPlaying) {
          pausePlayback();
        } else {
          void playQueue(filteredEpisodes, index, channel);
        }
      },
      onPlayNext: () => {
        addToPlayNext(item);
        showPlatformAlert('대기열 추가', '다음에 재생할 목록에 추가되었습니다.');
      },
      onAddToQueue: () => {
        addToQueueEnd(item);
        showPlatformAlert('대기열 추가', '대기열 끝에 추가되었습니다.');
      },
      onToggleFav: () => {
        toggleFavorite(item);
        refreshEpisodeBadges();
      },
      onToggleDownload: async () => {
        if (isDownloaded) {
          deleteDownloadedEpisode(item.id);
          refreshEpisodeBadges();
        } else {
          setDownloadingIds((prev) => new Set(prev).add(item.id));
          try {
            await downloadEpisode(item);
            refreshEpisodeBadges();
          } finally {
            setDownloadingIds((prev) => {
              const next = new Set(prev);
              next.delete(item.id);
              return next;
            });
          }
        }
      },
    });
  }, [
    addToPlayNext,
    addToQueueEnd,
    pausePlayback,
    channel,
    currentEpisode?.id,
    downloadedIds,
    favIds,
    filteredEpisodes,
    isPlaying,
    playQueue,
    refreshEpisodeBadges,
  ]);

  const combinedDownloadingIds = useMemo(() => {
    if (batch.downloadingIds.size === 0) return downloadingIds;
    if (downloadingIds.size === 0) return batch.downloadingIds;
    return new Set([...downloadingIds, ...batch.downloadingIds]);
  }, [downloadingIds, batch.downloadingIds]);

  const primaryPlayTarget = useMemo(() => {
    const basePool =
      onlyUnfinished
        ? filteredEpisodes
        : allBookEpisodes && allBookEpisodes.length > 0 && !epQuery && !epYear
        ? allBookEpisodes
        : filteredEpisodes;
    if (basePool.length === 0) return null;

    if (currentEpisode) {
      const activeIdx = basePool.findIndex(
        (ep) => ep.id === currentEpisode.id
      );
      if (activeIdx >= 0) {
        return {
          episode: basePool[activeIdx],
          index: activeIdx,
          queue: basePool,
          isResume: true,
        };
      }
    }

    let bestPosIdx = -1;
    let bestUpdatedAt = -1;
    for (let i = 0; i < basePool.length; i++) {
      const ep = basePool[i];
      const pos = savedPositions.get(ep.id);
      if (
        pos &&
        pos.positionSec > 5 &&
        !isEpisodeCompleted(ep, pos) &&
        pos.updatedAt > bestUpdatedAt
      ) {
        bestUpdatedAt = pos.updatedAt;
        bestPosIdx = i;
      }
    }
    if (bestPosIdx >= 0) {
      return {
        episode: basePool[bestPosIdx],
        index: bestPosIdx,
        queue: basePool,
        isResume: true,
      };
    }

    const inboxStates = getEpisodeInboxStates();
    let hasCompletedAny = false;
    let firstUncompletedIdx = -1;
    for (let i = 0; i < basePool.length; i++) {
      const ep = basePool[i];
      const st = inboxStates.get(ep.id);
      const completed = Boolean(st?.completed) || isEpisodeCompleted(ep, savedPositions.get(ep.id));
      if (completed) {
        hasCompletedAny = true;
      } else if (firstUncompletedIdx === -1) {
        firstUncompletedIdx = i;
      }
    }
    if (hasCompletedAny && firstUncompletedIdx >= 0) {
      return {
        episode: basePool[firstUncompletedIdx],
        index: firstUncompletedIdx,
        queue: basePool,
        isResume: true,
      };
    }

    return {
      episode: basePool[0],
      index: 0,
      queue: basePool,
      isResume: false,
    };
  }, [allBookEpisodes, currentEpisode, epQuery, epYear, filteredEpisodes, onlyUnfinished, savedPositions]);

  const handlePlayPrimary = useCallback(() => {
    if (!primaryPlayTarget) return;
    void playQueue(primaryPlayTarget.queue, primaryPlayTarget.index, channel);
    setPlayerExpanded(true);
  }, [channel, playQueue, primaryPlayTarget, setPlayerExpanded]);

  return {
    episodes,
    filteredEpisodes,
    bookProgress,
    onlyUnfinished,
    setOnlyUnfinished,
    toggleOnlyUnfinished,
    resetFilters,
    primaryPlayTarget,
    handlePlayPrimary,
    episodesLoading,
    loadError,
    epPage,
    epTotal,
    epSort,
    epQuery,
    epYear,
    epYears,
    pageSize: PAGE_SIZE,
    feedRefreshing,
    subscribed,
    favIds,
    downloadedIds,
    downloadingIds: combinedDownloadingIds,
    setDownloadingIds,
    savedPositions,
    channelCfg,
    channelSettingsOpen,
    setChannelSettingsOpen,
    translations: {
      ...translations,
      toggleTitleTranslation: () =>
        translations.setShowTitleTranslation((prev) => !prev),
    },
    batch,
    batchSheetProps: batch.batchSheetProps,
    selectMode: batch.selectMode,
    setSelectMode: batch.setSelectMode,
    selectedEpIds: batch.selectedEpIds,
    toggleSelectEp,
    toggleSelectAll,
    downloadSelected,
    downloadLatestN,
    downloadAllFiltered,
    openBatchDownloadSheet,
    handleSelectYear,
    handleDownloadSingle,
    handleToggleFavoriteSingle,
    handlePrevPage,
    handleNextPage,
    handlePlayEpisode,
    handleOpenEpisodeDetail,
    handleOpenShowMenu,
    handleOpenSortFilter,
    handleEpisodeMenu,
    toggleSubscribe,
    handleRefresh,
    applySort,
    setRatePref,
    setSkipIntro,
    toggleContinuousPlay,
    updateChannelTag,
    loadChannelPage,
    refreshEpisodeBadges,
    setEpQuery,
    handleSearchChange,
  };
}
