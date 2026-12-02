import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import * as Haptics from 'expo-haptics';
import {
  AppSettings,
  SavedLoop,
  SentenceBookmark,
  Trackmark,
} from '../types';
import {
  BookEpisode,
  BookShow,
  CuratedCatalogFeed,
  HomeFeedSection,
  Publisher,
  ShowSortOrder,
  StudyProgressRecord,
  UserFeedProfile,
} from '../types/feed';
import { CURATED_CATALOG_SEED } from '../data/curatedCatalog';
import {
  DEFAULT_STUDY_REGION,
  matchesStudyRegion,
  StudyRegionFilter,
} from '../constants/languages';
import {
  completeOnboarding,
  DEFAULT_USER_FEED_PROFILE,
  getAllShowSortOrders,
  getHomeFeedSnapshot,
  setShowSortOrder,
  sortEpisodesForShow,
  toggleFollowShow,
  updateSelectedRegion,
} from '../services/catalogFeedService';

export interface PlayEpisodeOptions {
  startAt?: number;
  openPlayer?: boolean;
  openInShadowing?: boolean;
  queueEpisodes?: BookEpisode[];
}

export interface BooksContextValue {
  catalog: CuratedCatalogFeed;
  allShows: BookShow[];
  filteredShows: BookShow[];
  allEpisodes: BookEpisode[];
  publishersById: Record<string, Publisher>;
  showsById: Record<string, BookShow>;
  episodesByShowId: Record<string, BookEpisode[]>;
  profile: UserFeedProfile;
  selectedRegion: StudyRegionFilter;
  progressMap: Record<string, StudyProgressRecord>;
  followedShowIds: string[];
  sortOrders: Record<string, ShowSortOrder>;
  sections: HomeFeedSection[];
  isLoading: boolean;
  isRefreshing: boolean;

  activeShow: BookShow | null;
  activeEpisode: BookEpisode | null;
  isPlaying: boolean;

  sentenceBookmarks: SentenceBookmark[];
  trackmarks: Trackmark[];
  savedLoops: SavedLoop[];
  settings: AppSettings;
  sleepTimerMinutes: number | null;
  sleepTimerRemainingSeconds: number | null;

  refreshFeed: (syncRemote?: boolean) => Promise<void>;
  toggleFollow: (showId: string) => Promise<void>;
  changeSortOrder: (showId: string, order: ShowSortOrder) => Promise<void>;
  playEpisode: (
    show: BookShow,
    episode: BookEpisode,
    options?: PlayEpisodeOptions
  ) => void;
  openFullPlayer: () => void;
  openGoalModal: () => void;
  openCountryPicker: () => void;
  setSelectedRegion: (region: StudyRegionFilter) => Promise<void>;
  saveOnboardingGoal: (params: {
    region?: StudyRegionFilter;
    goalIds: string[];
    level: UserFeedProfile['level'];
  }) => Promise<void>;

  onPlayBookmark: (bookmark: SentenceBookmark) => void;
  onRemoveBookmark: (id: string) => void;
  onPlayTrackmark: (trackmark: Trackmark) => void;
  onRemoveTrackmark: (id: number) => void;
  onPlayLoop: (loop: SavedLoop) => void;
  onRemoveLoop: (id: number) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  /** @deprecated Paywall removed; kept optional for legacy callers */
  onOpenPaywall?: () => void;
  onSetSleepTimer: (minutes: number | null) => void;
}

const BooksContext = createContext<BooksContextValue | null>(null);

export function useBooks(): BooksContextValue {
  const ctx = useContext(BooksContext);
  if (!ctx) {
    throw new Error('useBooks must be used within BooksProvider');
  }
  return ctx;
}

interface BooksProviderProps {
  children: React.ReactNode;
  activeShow: BookShow | null;
  activeEpisode: BookEpisode | null;
  isPlaying: boolean;
  onPlayEpisode: (
    show: BookShow,
    episode: BookEpisode,
    options?: PlayEpisodeOptions
  ) => void;
  onOpenFullPlayer: () => void;
  onOpenGoalModal: () => void;
  onGoalModalClose: () => void;
  onOpenCountryPicker: () => void;
  sentenceBookmarks: SentenceBookmark[];
  trackmarks: Trackmark[];
  savedLoops: SavedLoop[];
  settings: AppSettings;
  sleepTimerMinutes: number | null;
  sleepTimerRemainingSeconds: number | null;
  onPlayBookmark: (bookmark: SentenceBookmark) => void;
  onRemoveBookmark: (id: string) => void;
  onPlayTrackmark: (trackmark: Trackmark) => void;
  onRemoveTrackmark: (id: number) => void;
  onPlayLoop: (loop: SavedLoop) => void;
  onRemoveLoop: (id: number) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  /** @deprecated Paywall removed; kept optional for legacy callers */
  onOpenPaywall?: () => void;
  onSetSleepTimer: (minutes: number | null) => void;
  feedReloadNonce?: number;
  onCatalogLoaded?: (data: {
    showsById: Record<string, BookShow>;
    episodesByShowId: Record<string, BookEpisode[]>;
    allEpisodes: BookEpisode[];
    isLoaded: boolean;
  }) => void;
}

export const BooksProvider: React.FC<BooksProviderProps> = ({
  children,
  activeShow,
  activeEpisode,
  isPlaying,
  onPlayEpisode,
  onOpenFullPlayer,
  onOpenGoalModal,
  onGoalModalClose,
  onOpenCountryPicker,
  sentenceBookmarks,
  trackmarks,
  savedLoops,
  settings,
  sleepTimerMinutes,
  sleepTimerRemainingSeconds,
  onPlayBookmark,
  onRemoveBookmark,
  onPlayTrackmark,
  onRemoveTrackmark,
  onPlayLoop,
  onRemoveLoop,
  onUpdateSettings,
  onOpenPaywall,
  onSetSleepTimer,
  feedReloadNonce = 0,
  onCatalogLoaded,
}) => {
  const [catalog, setCatalog] = useState<CuratedCatalogFeed>(CURATED_CATALOG_SEED);
  const [profile, setProfile] = useState<UserFeedProfile>(DEFAULT_USER_FEED_PROFILE);
  const [progressMap, setProgressMap] = useState<Record<string, StudyProgressRecord>>({});
  const [followedShowIds, setFollowedShowIds] = useState<string[]>([]);
  const [sortOrders, setSortOrders] = useState<Record<string, ShowSortOrder>>({});
  const [sections, setSections] = useState<HomeFeedSection[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadSnapshot = useCallback(async (syncRemote = false) => {
    const [snapshot, savedSortOrders] = await Promise.all([
      getHomeFeedSnapshot({ syncRemote }),
      getAllShowSortOrders(),
    ]);
    setCatalog(snapshot.catalog);
    setProfile(snapshot.profile);
    setProgressMap(snapshot.progressMap);
    setFollowedShowIds(snapshot.followedShowIds);
    setSections(snapshot.sections);
    setSortOrders(savedSortOrders);
    return snapshot;
  }, []);

  useEffect(() => {
    let mounted = true;
    const timer = setTimeout(() => {
      loadSnapshot(true)
        .then((snapshot) => {
          if (mounted && !snapshot.profile.onboardingCompleted) {
            onOpenGoalModal();
          }
        })
        .catch(() => {})
        .finally(() => {
          if (mounted) setIsLoading(false);
        });
    }, 0);
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [loadSnapshot, onOpenGoalModal]);

  useEffect(() => {
    if (feedReloadNonce <= 0) return;
    const timer = setTimeout(() => {
      loadSnapshot(false).catch(() => {});
    }, 0);
    return () => clearTimeout(timer);
  }, [feedReloadNonce, loadSnapshot]);

  const refreshFeed = useCallback(
    async (syncRemote = true) => {
      setIsRefreshing(true);
      try {
        await loadSnapshot(syncRemote);
      } finally {
        setIsRefreshing(false);
      }
    },
    [loadSnapshot]
  );

  const toggleFollow = useCallback(
    async (showId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const res = await toggleFollowShow(showId);
      setFollowedShowIds(res.followedShowIds);
      await loadSnapshot(false);
    },
    [loadSnapshot]
  );

  const changeSortOrder = useCallback(
    async (showId: string, order: ShowSortOrder) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      await setShowSortOrder(showId, order);
      setSortOrders((prev) => ({ ...prev, [showId]: order }));
    },
    []
  );

  const selectedRegion: StudyRegionFilter =
    profile.selectedRegion ?? DEFAULT_STUDY_REGION;

  const setSelectedRegion = useCallback(
    async (region: StudyRegionFilter) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      await updateSelectedRegion(region);
      await loadSnapshot(false);
    },
    [loadSnapshot]
  );

  const saveOnboardingGoal = useCallback(
    async (params: {
      region?: StudyRegionFilter;
      goalIds: string[];
      level: UserFeedProfile['level'];
    }) => {
      await completeOnboarding({
        region: params.region,
        goalIds: params.goalIds,
        level: params.level,
      });
      await loadSnapshot(false);
      onGoalModalClose();
    },
    [loadSnapshot, onGoalModalClose]
  );

  const { allShows, allEpisodes, publishersById, showsById, episodesByShowId } =
    useMemo(() => {
      const pubMap: Record<string, Publisher> = {};
      for (const pub of catalog.publishers) {
        pubMap[pub.publisherId] = pub;
      }

      const showMap: Record<string, BookShow> = {};
      const epGroup: Record<string, BookEpisode[]> = {};
      const mergedShows: BookShow[] = [];
      const mergedEpisodes: BookEpisode[] = [];

      for (const show of catalog.shows) {
        if (!showMap[show.showId]) {
          showMap[show.showId] = show;
          mergedShows.push(show);
        }
      }
      for (const ep of catalog.episodes) {
        mergedEpisodes.push(ep);
        if (!epGroup[ep.showId]) epGroup[ep.showId] = [];
        epGroup[ep.showId].push(ep);
      }

      return {
        allShows: mergedShows,
        allEpisodes: mergedEpisodes,
        publishersById: pubMap,
        showsById: showMap,
        episodesByShowId: epGroup,
      };
    }, [catalog]);

  const filteredShows = useMemo(
    () => allShows.filter((show) => matchesStudyRegion(show, selectedRegion)),
    [allShows, selectedRegion]
  );

  useEffect(() => {
    onCatalogLoaded?.({
      showsById,
      episodesByShowId,
      allEpisodes,
      isLoaded: !isLoading,
    });
  }, [showsById, episodesByShowId, allEpisodes, isLoading, onCatalogLoaded]);

  const playEpisode = useCallback(
    (show: BookShow, episode: BookEpisode, options?: PlayEpisodeOptions) => {
      const resolvedQueue =
        options?.queueEpisodes ??
        sortEpisodesForShow(
          episodesByShowId[show.showId] ?? [],
          sortOrders[show.showId] ?? 'oldest_first'
        ).filter((ep) => ep.embeddable !== false);

      onPlayEpisode(show, episode, {
        ...options,
        queueEpisodes: resolvedQueue,
      });
    },
    [episodesByShowId, sortOrders, onPlayEpisode]
  );

  const value = useMemo<BooksContextValue>(
    () => ({
      catalog,
      allShows,
      filteredShows,
      allEpisodes,
      publishersById,
      showsById,
      episodesByShowId,
      profile,
      selectedRegion,
      progressMap,
      followedShowIds,
      sortOrders,
      sections,
      isLoading,
      isRefreshing,
      activeShow,
      activeEpisode,
      isPlaying,
      sentenceBookmarks,
      trackmarks,
      savedLoops,
      settings,
      sleepTimerMinutes,
      sleepTimerRemainingSeconds,
      refreshFeed,
      toggleFollow,
      changeSortOrder,
      playEpisode,
      openFullPlayer: onOpenFullPlayer,
      openGoalModal: onOpenGoalModal,
      openCountryPicker: onOpenCountryPicker,
      setSelectedRegion,
      saveOnboardingGoal,
      onPlayBookmark,
      onRemoveBookmark,
      onPlayTrackmark,
      onRemoveTrackmark,
      onPlayLoop,
      onRemoveLoop,
      onUpdateSettings,
      onOpenPaywall,
      onSetSleepTimer,
    }),
    [
      catalog,
      allShows,
      filteredShows,
      allEpisodes,
      publishersById,
      showsById,
      episodesByShowId,
      profile,
      selectedRegion,
      progressMap,
      followedShowIds,
      sortOrders,
      sections,
      isLoading,
      isRefreshing,
      activeShow,
      activeEpisode,
      isPlaying,
      sentenceBookmarks,
      trackmarks,
      savedLoops,
      settings,
      sleepTimerMinutes,
      sleepTimerRemainingSeconds,
      refreshFeed,
      toggleFollow,
      changeSortOrder,
      playEpisode,
      onOpenFullPlayer,
      onOpenGoalModal,
      onOpenCountryPicker,
      setSelectedRegion,
      saveOnboardingGoal,
      onPlayBookmark,
      onRemoveBookmark,
      onPlayTrackmark,
      onRemoveTrackmark,
      onPlayLoop,
      onRemoveLoop,
      onUpdateSettings,
      onOpenPaywall,
      onSetSleepTimer,
    ]
  );

  return <BooksContext.Provider value={value}>{children}</BooksContext.Provider>;
};
