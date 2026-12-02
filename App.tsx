/* eslint-disable react-hooks/refs */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import {
  SafeAreaProvider,
  initialWindowMetrics,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import {
  BottomTabBar,
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import './src/core/safeHaptics';
import { GlobalStatusProvider, useGlobalStatus } from './src/services/globalStatus';
import { ThemeProvider, useTheme } from './src/theme';
import { cinemaDarkTokens } from './src/theme/tokens';
import {
  detectLanguage,
  resolveTargetLanguage,
} from './src/services/translation';
import { updateEpisodeProgress } from './src/services/catalogFeedService';
import { useNetworkStatus } from './src/services/networkService';
import { loadValidatedCachedSubtitles } from './src/core/srtManager';
import { useAppStorage } from './src/hooks/useAppStorage';
import { useTranslationWorkflow } from './src/hooks/useTranslationWorkflow';
import { usePlayerWorkflow } from './src/hooks/usePlayerWorkflow';
import { useTrackmarks } from './src/hooks/useTrackmarks';
import { useTimerWorkflow } from './src/hooks/useTimerWorkflow';
import { useAppModalState } from './src/hooks/useAppModalState';
import {
  AppScreen,
  TargetLanguage,
  VideoData,
} from './src/types';
import { BookEpisode, BookShow } from './src/types/feed';
import { BooksStackParamList, BooksTabParamList } from './src/types/navigation';

import { ErrorBoundary } from './src/components/ErrorBoundary';
import { LoopyPlayerView } from './src/components/LoopyPlayerView';
import { ExportModal } from './src/components/ExportModal';
import { SettingsModal } from './src/components/SettingsModal';
import { SubtitleModeModal } from './src/components/SubtitleModeModal';
import { PlayerQuickSettingsModal } from './src/components/player/PlayerQuickSettingsModal';
import { PlayerWaveformQuickSettingsModal } from './src/components/player/PlayerWaveformQuickSettingsModal';
import { PlayerQueueTrackmarkModal } from './src/components/player/PlayerQueueTrackmarkModal';
import { PlayerScriptModal } from './src/components/player/PlayerScriptModal';
import { useSubscribedPlayerTime } from './src/components/player/PlayerContext';
import { ActionSheetHost } from './src/components/settings/ActionSheetHost';
import { BooksMiniPlayer } from './src/components/books/BooksMiniPlayer';
import {
  DesktopBooksSidebar,
  SidebarTabKey,
} from './src/components/books/DesktopBooksSidebar';
import { OnboardingGoalModal } from './src/components/books/OnboardingGoalModal';
import { CountryPickerModal } from './src/components/books/CountryPickerModal';
import { useBooksPalette } from './src/components/books/booksTheme';
import {
  DESKTOP_MAX_CONTENT_WIDTH,
  useDesktopLayout,
} from './src/hooks/useDesktopLayout';
import {
  BooksProvider,
  PlayEpisodeOptions,
  useBooks,
} from './src/context/BooksContext';

import { BooksHomeScreen } from './src/screens/books/BooksHomeScreen';
import { BooksDiscoverScreen } from './src/screens/books/BooksDiscoverScreen';
import { CategoryShowsScreen } from './src/screens/books/CategoryShowsScreen';
import { ShowDetailScreen } from './src/screens/books/ShowDetailScreen';
import { BooksLibraryScreen } from './src/screens/books/BooksLibraryScreen';
import { ReviewDetailScreen } from './src/screens/books/ReviewDetailScreen';
import { BooksSettingsScreen } from './src/screens/books/BooksSettingsScreen';

const Tab = createBottomTabNavigator<BooksTabParamList>();
const HomeStack = createNativeStackNavigator<BooksStackParamList>();
const DiscoverStack = createNativeStackNavigator<BooksStackParamList>();
const LibraryStack = createNativeStackNavigator<BooksStackParamList>();
const SettingsStack = createNativeStackNavigator<BooksStackParamList>();
const rootNavRef = createNavigationContainerRef<BooksTabParamList>();

const ACTIVE_BOOK_STORAGE_KEY = '@loopy_books/active_book_v1';

interface PersistedActiveBookState {
  showId: string;
  episodeId: string;
  positionSec: number;
  updatedAt: number;
}

function formatEpisodeDurationLabel(durationSeconds?: number): string {
  if (!durationSeconds || durationSeconds <= 0) return '0:00';
  const mins = Math.floor(durationSeconds / 60);
  const secs = Math.floor(durationSeconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function persistActiveBookState(state: PersistedActiveBookState | null): void {
  if (!state) {
    AsyncStorage.removeItem(ACTIVE_BOOK_STORAGE_KEY).catch(() => {});
    return;
  }
  AsyncStorage.setItem(ACTIVE_BOOK_STORAGE_KEY, JSON.stringify(state)).catch(() => {});
}

function HomeStackNavigator() {
  return (
    <HomeStack.Navigator screenOptions={{ headerShown: false }}>
      <HomeStack.Screen name="HomeMain" component={BooksHomeScreen} />
      <HomeStack.Screen name="ShowDetail" component={ShowDetailScreen} />
      <HomeStack.Screen name="ReviewDetail" component={ReviewDetailScreen} />
    </HomeStack.Navigator>
  );
}

function DiscoverStackNavigator() {
  return (
    <DiscoverStack.Navigator screenOptions={{ headerShown: false }}>
      <DiscoverStack.Screen name="DiscoverMain" component={BooksDiscoverScreen} />
      <DiscoverStack.Screen name="CategoryShows" component={CategoryShowsScreen} />
      <DiscoverStack.Screen name="ShowDetail" component={ShowDetailScreen} />
    </DiscoverStack.Navigator>
  );
}

function LibraryStackNavigator() {
  return (
    <LibraryStack.Navigator screenOptions={{ headerShown: false }}>
      <LibraryStack.Screen name="LibraryMain" component={BooksLibraryScreen} />
      <LibraryStack.Screen name="ShowDetail" component={ShowDetailScreen} />
    </LibraryStack.Navigator>
  );
}

function SettingsStackNavigator() {
  return (
    <SettingsStack.Navigator screenOptions={{ headerShown: false }}>
      <SettingsStack.Screen name="SettingsMain" component={BooksSettingsScreen} />
    </SettingsStack.Navigator>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <GlobalStatusProvider>
          <ThemeProvider>
            <AppInner />
            <ActionSheetHost />
          </ThemeProvider>
        </GlobalStatusProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

function AppInner() {
  useFonts({
    ...Ionicons.font,
    'Pretendard-Bold': require('./assets/fonts/Pretendard-Bold.otf'),
    'Pretendard-SemiBold': require('./assets/fonts/Pretendard-SemiBold.otf'),
  });

  const insets = useSafeAreaInsets();
  const { isOffline } = useNetworkStatus();
  const { setThemeMode, isDark } = useTheme();
  const palette = useBooksPalette();
  const { setStatus, clearStatus, showHud } = useGlobalStatus();
  const { isDesktopWeb } = useDesktopLayout();
  const [activeTab, setActiveTab] = useState<SidebarTabKey>('HomeTab');

  const syncActiveTab = useCallback(() => {
    if (!rootNavRef.isReady()) return;
    const route = rootNavRef.getCurrentRoute();
    const state = rootNavRef.getRootState();
    const topTab = state?.routes?.[state.index ?? 0]?.name as SidebarTabKey | undefined;
    if (topTab) {
      setActiveTab(topTab);
    } else if (route?.name && route.name in { HomeTab: 1, DiscoverTab: 1, LibraryTab: 1, SettingsTab: 1 }) {
      setActiveTab(route.name as SidebarTabKey);
    }
  }, []);

  const [activeScreen, setActiveScreen] = useState<AppScreen>('home');
  const activeScreenRef = useRef<AppScreen>('home');
  const [previousScreen, setPreviousScreen] = useState<AppScreen>('home');

  const [activeBook, setActiveBook] = useState<{
    show: BookShow;
    episode: BookEpisode;
  } | null>(null);
  const [goalModalVisible, setGoalModalVisible] = useState(false);
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const [feedReloadNonce, setFeedReloadNonce] = useState(0);

  const currentVideoRef = useRef<VideoData | null>(null);
  const setCurrentVideoRef = useRef<React.Dispatch<React.SetStateAction<VideoData>> | null>(null);
  const startTranslationForVideoRef = useRef<any>(null);
  const setTranslationStatusRef = useRef<any>(null);
  const lastProgressSyncRef = useRef<number>(0);

  const catalogIndexRef = useRef<{
    showsById: Record<string, BookShow>;
    episodesByShowId: Record<string, BookEpisode[]>;
    allEpisodes: BookEpisode[];
    isLoaded: boolean;
  }>({
    showsById: {},
    episodesByShowId: {},
    allEpisodes: [],
    isLoaded: false,
  });
  const activeBookQueueRef = useRef<{
    show: BookShow;
    episodes: BookEpisode[];
  } | null>(null);
  const persistedActiveBookRef = useRef<PersistedActiveBookState | null | undefined>(
    undefined
  );
  const hasRestoredActiveBookRef = useRef(false);
  const hasUserPlayedRef = useRef(false);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => {});
  }, []);

  const stableStartTranslationForVideo = useCallback((...args: any[]) => {
    return startTranslationForVideoRef.current?.(...args);
  }, []);

  const stableSetTranslationStatus = useCallback((...args: any[]) => {
    return setTranslationStatusRef.current?.(...args);
  }, []);

  const {
    savedLoops,
    setSavedLoops,
    sentenceBookmarks,
    watchHistory,
    setWatchHistory,
    setAudiobookHistory,
    exportedFiles,
    setExportedFiles,
    folders,
    settings,
    setSettings,
    controlMode,
    squareCrop,
    playerDisplayMode,
    isSmartShadowing,
    setIsSmartShadowing,
    handleUpdateSettings,
    handleUpdateControlMode,
    handleToggleSquareCrop,
    handleToggleSmartShadowing,
    handleToggleCurrentVideoBookmark,
    isSentenceBookmarked,
    handleToggleSentenceBookmark,
    handleRemoveSentenceBookmark,
    handleRemoveLoop,
    handleRemoveLoops,
  } = useAppStorage({
    setThemeMode,
    showHud,
    setStatus,
    onTargetLanguageChanged: (newTargetLang) => {
      const vidObj = currentVideoRef.current;
      const vid = vidObj?.youtubeId || vidObj?.id;
      if (vid && vidObj?.sentences && vidObj.sentences.length > 0) {
        const sampleText = vidObj.sentences.slice(0, 5).map((s) => s.text).join(' ');
        const sourceLang = (vidObj.sourceLanguage || detectLanguage(sampleText)).toLowerCase();
        const newTarget = resolveTargetLanguage(newTargetLang as TargetLanguage, sourceLang);
        if (sourceLang.startsWith(newTarget)) {
          setCurrentVideoRef.current?.((prev) => ({
            ...prev,
            sentences: prev.sentences.map((s) => ({ ...s, ko: undefined })),
          }));
          clearStatus();
          setTranslationStatusRef.current?.({
            isTranslating: false,
            translated: vidObj.sentences.length,
            total: vidObj.sentences.length,
            percent: 100,
          });
        } else {
          startTranslationForVideoRef.current?.(vid, vidObj.sentences, 0, true);
        }
      }
    },
  });

  const player = usePlayerWorkflow({
    activeScreen,
    setActiveScreen,
    activeScreenRef,
    previousScreen,
    setPreviousScreen,
    settings,
    onUpdateSettings: handleUpdateSettings,
    exportedFiles,
    folders,
    setExportedFiles,
    watchHistory,
    setWatchHistory,
    setAudiobookHistory,
    setSavedLoops,
    showHud,
    setStatus,
    clearStatus,
    startTranslationForVideo: stableStartTranslationForVideo,
    setTranslationStatus: stableSetTranslationStatus,
  });

  currentVideoRef.current = player.currentVideo;
  setCurrentVideoRef.current = player.setCurrentVideo;

  const isPlayingSetterRef = useRef(player.setIsPlaying);
  isPlayingSetterRef.current = player.setIsPlaying;

  const {
    sleepTimerMinutes,
    sleepTimerRemainingSeconds,
    handleSetSleepTimer,
  } = useTimerWorkflow({
    settings,
    setSettings,
    setStatus,
    onSleepTimerExpire: useCallback(() => {
      isPlayingSetterRef.current(false);
    }, []),
  });

  const {
    translationStatus,
    setTranslationStatus,
    startTranslationForVideo,
    handleRetryTranslation,
  } = useTranslationWorkflow({
    currentVideo: player.currentVideo,
    setCurrentVideo: player.setCurrentVideo,
    activeScreen,
    activeScreenRef,
    settings,
    currentSentenceIndex: player.currentSentenceIndex,
    setStatus,
    clearStatus,
  });

  startTranslationForVideoRef.current = startTranslationForVideo;
  setTranslationStatusRef.current = setTranslationStatus;

  const {
    allTrackmarks,
    currentTrackmarks,
    trackmarkModalVisible,
    setTrackmarkModalVisible,
    handleAddTrackmark,
    handleDeleteCurrentTrackmark,
    handleDeleteTrackmark,
    handleDeleteTrackmarks,
    handleSelectTrackmark,
    handlePlayTrackmark,
  } = useTrackmarks({
    currentVideo: player.currentVideo,
    currentSentenceIndex: player.currentSentenceIndex,
    currentTime: player.currentTime,
    currentTimeRef: player.currentTimeRef,
    performSeek: player.performSeek,
    handleJumpToSentence: player.handleJumpToSentence,
    handleSelectVideoById: player.handleSelectVideoById,
    setIsPlaying: player.setIsPlaying,
    activeScreen,
    showHud,
    setStatus,
  });

  const modals = useAppModalState({
    handleSelectVideoById: player.handleSelectVideoById,
    isTranslating: translationStatus.isTranslating,
  });

  const clearActiveBook = useCallback(() => {
    hasUserPlayedRef.current = true;
    setActiveBook(null);
    activeBookQueueRef.current = null;
    persistActiveBookState(null);
  }, []);

  const tryRestoreActiveBook = useCallback(() => {
    if (hasRestoredActiveBookRef.current || hasUserPlayedRef.current) return;
    const persisted = persistedActiveBookRef.current;
    if (persisted === undefined) return;
    if (!persisted) {
      hasRestoredActiveBookRef.current = true;
      return;
    }

    const { showsById, allEpisodes, isLoaded } = catalogIndexRef.current;
    const show = showsById[persisted.showId];
    const episode = allEpisodes.find(
      (ep) => ep.episodeId === persisted.episodeId
    );

    if (!show || !episode) {
      if (isLoaded) {
        hasRestoredActiveBookRef.current = true;
      }
      return;
    }

    hasRestoredActiveBookRef.current = true;
    const restoredPos = Math.max(0, persisted.positionSec || 0);
    const mediaId =
      episode.sourceType === 'youtube' && episode.youtubeId
        ? episode.youtubeId
        : episode.episodeId;
    const isLocalOrStream =
      episode.sourceType !== 'youtube' && Boolean(episode.audioUri);
    const isLocalFile = Boolean(
      episode.audioUri &&
        (episode.audioUri.startsWith('file://') ||
          (episode.audioUri.startsWith('/') && !episode.audioUri.startsWith('//')))
    );
    const thumb =
      episode.thumbUrl ||
      show.coverImageUrl ||
      (episode.youtubeId
        ? `https://i.ytimg.com/vi/${episode.youtubeId}/hqdefault.jpg`
        : '');

    setActiveBook({ show, episode });
    player.setCurrentTime(restoredPos);
    player.setSeekTime(restoredPos > 0 ? restoredPos : null);
    player.setCurrentVideo({
      id: mediaId,
      youtubeId: mediaId,
      title: episode.title,
      channel: show.title,
      views: '',
      duration: formatEpisodeDurationLabel(episode.durationSeconds),
      durationSeconds: episode.durationSeconds,
      thumb,
      avatar: show.coverImageUrl || '',
      sentences: [],
      hasPunctuation: episode.hasPunctuation,
      isManualCaption: episode.isManualCaption,
      captionQuality: episode.captionQuality,
      isShorts: Boolean(episode.isShort),
      localUri: isLocalOrStream ? episode.audioUri : undefined,
      streamUrl:
        isLocalOrStream && episode.audioUri?.startsWith('http')
          ? episode.audioUri
          : undefined,
      mediaType: isLocalOrStream ? 'audio' : undefined,
      isLocalMedia: isLocalFile,
      subtitleUri: episode.subtitleUri,
      subtitleFormat: episode.subtitleUri?.toLowerCase().endsWith('.lrc')
        ? 'lrc'
        : episode.subtitleUri
        ? 'srt'
        : undefined,
      url:
        episode.sourceType === 'youtube' && episode.youtubeId
          ? episode.isShort
            ? `https://www.youtube.com/shorts/${episode.youtubeId}`
            : `https://www.youtube.com/watch?v=${episode.youtubeId}`
          : episode.audioUri,
    });
    player.setHasEverOpenedPlayer(true);

    if (settings.autoParseSubtitles || episode.subtitleUri) {
      void loadValidatedCachedSubtitles([mediaId], episode.durationSeconds)
        .then((cached) => {
          if (!cached || cached.sentences.length === 0) return;
          player.setCurrentVideo((prev) => {
            if (prev.youtubeId !== mediaId && prev.id !== mediaId) return prev;
            if (prev.sentences.length > 0) return prev;
            return {
              ...prev,
              sentences: cached.sentences,
              hasRealSubtitles: true,
              isVirtualChunk: false,
              hasPunctuation: cached.hasPunctuation,
              isManualCaption: cached.isManualCaption,
              captionQuality: cached.quality,
              sourceLanguage: cached.sourceLanguage,
              isDualSubtitle: cached.isDualSubtitle,
            };
          });
        })
        .catch(() => {});
    }
  }, [player]);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(ACTIVE_BOOK_STORAGE_KEY)
      .then((raw) => {
        if (!mounted) return;
        if (!raw) {
          persistedActiveBookRef.current = null;
        } else {
          try {
            const parsed = JSON.parse(raw) as PersistedActiveBookState;
            persistedActiveBookRef.current =
              parsed?.showId && parsed?.episodeId ? parsed : null;
          } catch {
            persistedActiveBookRef.current = null;
          }
        }
        tryRestoreActiveBook();
      })
      .catch(() => {
        if (!mounted) return;
        persistedActiveBookRef.current = null;
      });
    return () => {
      mounted = false;
    };
  }, [tryRestoreActiveBook]);

  const handleCatalogLoaded = useCallback(
    (data: {
      showsById: Record<string, BookShow>;
      episodesByShowId: Record<string, BookEpisode[]>;
      allEpisodes: BookEpisode[];
      isLoaded: boolean;
    }) => {
      catalogIndexRef.current = data;
      tryRestoreActiveBook();
    },
    [tryRestoreActiveBook]
  );

  // Sync progress periodically to catalogFeedService for the active book episode
  const syncActiveBookProgress = useCallback(
    (timeSec: number, completed = false) => {
      if (!activeBook) return;
      const playingId = player.currentVideo.youtubeId || player.currentVideo.id;
      const episodeMediaId =
        activeBook.episode.youtubeId || activeBook.episode.episodeId;
      if (!playingId || !episodeMediaId || playingId !== episodeMediaId) {
        return;
      }

      const durationSec =
        player.currentVideo.durationSeconds > 0
          ? player.currentVideo.durationSeconds
          : activeBook.episode.durationSeconds;

      persistActiveBookState({
        showId: activeBook.show.showId,
        episodeId: activeBook.episode.episodeId,
        positionSec: completed ? 0 : timeSec,
        updatedAt: Date.now(),
      });

      updateEpisodeProgress({
        episodeId: activeBook.episode.episodeId,
        showId: activeBook.show.showId,
        lastPositionSec: timeSec,
        durationSec,
        completed,
      })
        .then(() => {
          if (completed) {
            setFeedReloadNonce((n) => n + 1);
          }
        })
        .catch(() => {});
    },
    [
      activeBook,
      player.currentVideo.durationSeconds,
      player.currentVideo.id,
      player.currentVideo.youtubeId,
    ]
  );

  useEffect(() => {
    const queue = player.activeQueue;
    if (!activeBook || !queue || queue.items.length === 0) return;
    if (queue.name !== activeBook.show.title) return;
    const currentItem = queue.items[queue.index];
    if (!currentItem) return;

    const candidates =
      activeBookQueueRef.current?.show.showId === activeBook.show.showId
        ? activeBookQueueRef.current.episodes
        : catalogIndexRef.current.episodesByShowId[activeBook.show.showId] ?? [];

    const matched = candidates.find((ep) => {
      if (currentItem.localId && ep.episodeId === currentItem.localId) return true;
      if (currentItem.youtubeId && ep.youtubeId === currentItem.youtubeId) return true;
      if (currentItem.localUri && ep.audioUri === currentItem.localUri) return true;
      if (currentItem.url && ep.audioUri === currentItem.url) return true;
      return false;
    });

    if (matched && matched.episodeId !== activeBook.episode.episodeId) {
      setActiveBook({ show: activeBook.show, episode: matched });
      persistActiveBookState({
        showId: activeBook.show.showId,
        episodeId: matched.episodeId,
        positionSec: 0,
        updatedAt: Date.now(),
      });
      setFeedReloadNonce((n) => n + 1);
    }
  }, [player.activeQueue, activeBook]);

  const handlePlayerTimeUpdateWithProgress = useCallback(
    (time: number) => {
      player.handleTimeUpdate(time);
      const now = Date.now();
      if (activeBook && now - lastProgressSyncRef.current > 5000) {
        lastProgressSyncRef.current = now;
        syncActiveBookProgress(time, false);
      }
    },
    [player, activeBook, syncActiveBookProgress]
  );

  const handlePlayerStateChangeWithProgress = useCallback(
    (state: 'playing' | 'paused' | 'ended') => {
      player.handlePlayerStateChange(state);
      if (activeBook && (state === 'paused' || state === 'ended')) {
        const cur = player.currentTimeRef.current || player.currentTime;
        syncActiveBookProgress(cur, state === 'ended');
        setFeedReloadNonce((n) => n + 1);
      }
    },
    [player, activeBook, syncActiveBookProgress]
  );

  const handleMinimizePlayer = useCallback(() => {
    if (activeBook) {
      const cur = player.currentTimeRef.current || player.currentTime;
      syncActiveBookProgress(cur, false);
      setFeedReloadNonce((n) => n + 1);
    }
    player.setIsPlayerFullscreen(false);
    setPreviousScreen('home');
    activeScreenRef.current = 'home';
    setActiveScreen('home');
    if (settings.backgroundAudio === false) {
      player.setIsPlaying(false);
    }
  }, [activeBook, player, settings.backgroundAudio, syncActiveBookProgress]);

  const handlePlayEpisode = useCallback(
    (
      show: BookShow,
      episode: BookEpisode,
      options?: PlayEpisodeOptions
    ) => {
      hasUserPlayedRef.current = true;
      const startAt = options?.startAt ?? 0;
      const openPlayer = options?.openPlayer ?? true;

      if (options?.openInShadowing) {
        setIsSmartShadowing(true);
        handleUpdateSettings({ isSmartShadowing: true, repeatMode: 'all' });
        player.setRepeatMode('all');
      }

      const baseEpisodes =
        options?.queueEpisodes && options.queueEpisodes.length > 0
          ? options.queueEpisodes
          : [episode];
      const queueEpisodes = baseEpisodes.some(
        (ep) => ep.episodeId === episode.episodeId
      )
        ? baseEpisodes
        : [episode, ...baseEpisodes];

      activeBookQueueRef.current = { show, episodes: queueEpisodes };
      setActiveBook({ show, episode });
      lastProgressSyncRef.current = Date.now();
      persistActiveBookState({
        showId: show.showId,
        episodeId: episode.episodeId,
        positionSec: startAt,
        updatedAt: Date.now(),
      });

      const queueItems = queueEpisodes
        .filter(
          (ep) =>
            (ep.sourceType === 'youtube' && Boolean(ep.youtubeId)) ||
            Boolean(ep.audioUri)
        )
        .map((ep) => {
          const isYoutube = ep.sourceType === 'youtube' && Boolean(ep.youtubeId);
          const isRemoteStream = Boolean(
            ep.audioUri &&
              (ep.audioUri.startsWith('http://') ||
                ep.audioUri.startsWith('https://'))
          );
          return {
            youtubeId: isYoutube ? ep.youtubeId : undefined,
            localId: isYoutube || isRemoteStream ? undefined : ep.episodeId,
            localUri: !isYoutube ? ep.audioUri : undefined,
            streamUrl: !isYoutube && isRemoteStream ? ep.audioUri : undefined,
            url: isYoutube
              ? ep.isShort
                ? `https://www.youtube.com/shorts/${ep.youtubeId}`
                : `https://www.youtube.com/watch?v=${ep.youtubeId}`
              : ep.audioUri,
            thumb: ep.thumbUrl || show.coverImageUrl,
            title: ep.title,
            channelTitle: show.title,
            duration: formatEpisodeDurationLabel(ep.durationSeconds),
            durationSeconds: ep.durationSeconds,
            isShorts: Boolean(ep.isShort),
            mediaType: isYoutube ? undefined : ('audio' as const),
            subtitleUri: ep.subtitleUri,
            subtitleFormat: ep.subtitleUri?.toLowerCase().endsWith('.lrc')
              ? ('lrc' as const)
              : ep.subtitleUri
              ? ('srt' as const)
              : undefined,
          };
        });

      const targetIndex = Math.max(
        0,
        queueItems.findIndex((item) =>
          episode.sourceType === 'youtube' && episode.youtubeId
            ? item.youtubeId === episode.youtubeId
            : item.localId === episode.episodeId ||
              item.localUri === episode.audioUri
        )
      );

      setPreviousScreen('home');
      if (queueItems.length > 0) {
        player.handleStartPlaylistQueue(
          show.title,
          queueItems,
          targetIndex,
          startAt,
          { openPlayer }
        );
      }
    },
    [player, handleUpdateSettings, setIsSmartShadowing]
  );

  const handlePlaybackError = useCallback(
    (index?: number): boolean => {
      if (isOffline && !player.currentVideo.isLocalMedia) {
        setStatus({
          text: '오프라인 상태 · 저장된 카탈로그/오프라인 파일만 재생 가능',
          level: 'warning',
          autoDismissMs: 2800,
        });
        player.setIsPlaying(false);
        return false;
      }

      const hasQueue = Boolean(
        player.activeQueue && player.activeQueue.items.length > 1
      );
      if (hasQueue) {
        setStatus({
          text: '이 영상을 재생할 수 없어 다음 회차로 이동합니다',
          level: 'warning',
          autoDismissMs: 2600,
        });
        showHud('재생 오류', '이 영상을 재생할 수 없어 다음 회차로 이동합니다');
        return player.handleSkipUnplayableQueueItem(index);
      }

      setStatus({
        text: '이 영상을 재생할 수 없습니다',
        level: 'warning',
        autoDismissMs: 2500,
      });
      return false;
    },
    [isOffline, player, setStatus, showHud]
  );

  const handleOpenFullPlayer = useCallback(() => {
    setPreviousScreen('home');
    activeScreenRef.current = 'player';
    setActiveScreen('player');
    player.setHasEverOpenedPlayer(true);
  }, [player]);

  const activeSentenceBookmarked = useMemo(() => {
    const curSentence = player.currentVideo.sentences?.[player.currentSentenceIndex];
    if (!curSentence) return false;
    const vid = player.currentVideo.youtubeId || player.currentVideo.id;
    return isSentenceBookmarked(curSentence, vid);
  }, [player.currentVideo, player.currentSentenceIndex, isSentenceBookmarked]);

  const isPlayerVisible = activeScreen === 'player';
  const showMiniPlayer =
    player.hasEverOpenedPlayer &&
    !isPlayerVisible &&
    Boolean(player.currentVideo?.id || activeBook);

  const isLiveTimeNeeded = Boolean(
    modals.isPlayerQueueVisible ||
      modals.isPlayerScriptVisible ||
      trackmarkModalVisible
  );
  const livePlayerTime = useSubscribedPlayerTime(isLiveTimeNeeded, 250);
  const activeModalTime = livePlayerTime > 0 ? livePlayerTime : player.currentTime;

  const hasPlayerSegments = Boolean(
    player.subtitleMode !== 'hidden' &&
      player.currentVideo?.sentences &&
      player.currentVideo.sentences.length > 0 &&
      player.currentVideo.sentences[0].text !== '자막 준비 중...' &&
      player.currentVideo.captionQuality !== 'none'
  );

  const curYoutubeId = player.currentVideo?.youtubeId;
  const curVideoId = player.currentVideo?.id;
  const currentMediaIds = useMemo(() => {
    const ids: string[] = [];
    if (curYoutubeId) ids.push(curYoutubeId);
    if (curVideoId && curVideoId !== curYoutubeId) {
      ids.push(curVideoId);
    }
    return ids;
  }, [curYoutubeId, curVideoId]);

  return (
    <BooksProvider
      activeShow={activeBook?.show ?? null}
      activeEpisode={activeBook?.episode ?? null}
      isPlaying={player.isPlaying}
      onPlayEpisode={handlePlayEpisode}
      onOpenFullPlayer={handleOpenFullPlayer}
      onOpenGoalModal={() => setGoalModalVisible(true)}
      onGoalModalClose={() => setGoalModalVisible(false)}
      onOpenCountryPicker={() => setCountryPickerVisible(true)}
      sentenceBookmarks={sentenceBookmarks}
      trackmarks={allTrackmarks}
      savedLoops={savedLoops}
      settings={settings}
      sleepTimerMinutes={sleepTimerMinutes}
      sleepTimerRemainingSeconds={sleepTimerRemainingSeconds}
      onPlayBookmark={(bm) => {
        clearActiveBook();
        setPreviousScreen('home');
        player.handlePlayBookmark(bm);
      }}
      onRemoveBookmark={handleRemoveSentenceBookmark}
      onPlayTrackmark={(tm) => {
        clearActiveBook();
        setPreviousScreen('home');
        handlePlayTrackmark(tm);
      }}
      onRemoveTrackmark={handleDeleteTrackmark}
      onPlayLoop={(loop) => {
        clearActiveBook();
        setPreviousScreen('home');
        player.handlePlayLoop(loop);
      }}
      onRemoveLoop={handleRemoveLoop}
      onUpdateSettings={handleUpdateSettings}
      onSetSleepTimer={handleSetSleepTimer}
      feedReloadNonce={feedReloadNonce}
      onCatalogLoaded={handleCatalogLoaded}
    >
      <View style={[styles.root, { backgroundColor: palette.bgPrimary }]}>
        <StatusBar style={isPlayerVisible || isDark ? 'light' : 'dark'} />

        {isOffline && (
          <View
            pointerEvents="none"
            style={[
              styles.offlineBannerWrap,
              { top: Math.max(insets.top, 6) + 4 },
            ]}
          >
            <View
              style={[
                styles.offlineBannerPill,
                {
                  backgroundColor: isDark
                    ? 'rgba(44, 44, 46, 0.94)'
                    : 'rgba(28, 28, 30, 0.88)',
                },
              ]}
            >
              <Ionicons name="cloud-offline-outline" size={14} color="#FBBF24" />
              <Text style={styles.offlineBannerText} numberOfLines={1}>
                오프라인 상태 · 저장된 카탈로그/오프라인 파일만 재생 가능
              </Text>
            </View>
          </View>
        )}

        <View
          style={[
            styles.shellRow,
            { flexDirection: isDesktopWeb ? 'row' : 'column' },
          ]}
        >
          {isDesktopWeb && (
            <DesktopBooksSidebar
              activeTab={activeTab}
              onSelectTab={(tab) => {
                setActiveTab(tab);
                if (rootNavRef.isReady()) {
                  (rootNavRef as any).navigate(tab);
                }
              }}
            />
          )}

          <View style={[styles.shellMain, { backgroundColor: palette.bgPrimary }]}>
            <View
              style={[
                styles.shellContent,
                isDesktopWeb && {
                  maxWidth: DESKTOP_MAX_CONTENT_WIDTH,
                  alignSelf: 'center',
                },
              ]}
            >
              <NavigationContainer
                ref={rootNavRef}
                onReady={syncActiveTab}
                onStateChange={syncActiveTab}
              >
                <Tab.Navigator
                  initialRouteName="HomeTab"
                  screenOptions={{
                    headerShown: false,
                    tabBarActiveTintColor: palette.accent,
                    tabBarInactiveTintColor: palette.textTertiary,
                    tabBarStyle: {
                      backgroundColor: palette.tabBarBg,
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: palette.separator,
                    },
                    tabBarLabelStyle: {
                      fontSize: 12,
                      fontWeight: '600',
                    },
                  }}
                  tabBar={(tabProps) => {
                    if (isDesktopWeb && !showMiniPlayer) {
                      return null;
                    }
                    return (
                      <View
                        style={{
                          backgroundColor: palette.tabBarBg,
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: palette.separator,
                        }}
                      >
                        <BooksMiniPlayer
                          visible={showMiniPlayer}
                          title={activeBook?.episode.title || player.currentVideo.title}
                          artworkUrl={
                            activeBook?.episode.thumbUrl ||
                            activeBook?.show.coverImageUrl ||
                            player.currentVideo.thumb
                          }
                          isPlaying={player.isPlaying}
                          progressRatio={
                            player.currentVideo.durationSeconds > 0
                              ? player.currentTime / player.currentVideo.durationSeconds
                              : 0
                          }
                          onExpand={handleOpenFullPlayer}
                          onTogglePlay={player.handleTogglePlay}
                          onRewind3s={() => {
                            const cur =
                              player.currentTimeRef.current || player.currentTime;
                            player.handleSeekToTime(Math.max(0, cur - 3));
                          }}
                        />
                        {!isDesktopWeb && <BottomTabBar {...tabProps} />}
                      </View>
                    );
                  }}
                >
                  <Tab.Screen
                    name="HomeTab"
                    component={HomeStackNavigator}
                    options={{
                      tabBarLabel: '홈',
                      tabBarIcon: ({ focused, color, size }) => (
                        <Ionicons
                          name={focused ? 'home' : 'home-outline'}
                          size={size}
                          color={color}
                        />
                      ),
                    }}
                  />
                  <Tab.Screen
                    name="DiscoverTab"
                    component={DiscoverStackNavigator}
                    options={{
                      tabBarLabel: '탐색',
                      tabBarIcon: ({ focused, color, size }) => (
                        <Ionicons
                          name={focused ? 'compass' : 'compass-outline'}
                          size={size}
                          color={color}
                        />
                      ),
                    }}
                  />
                  <Tab.Screen
                    name="LibraryTab"
                    component={LibraryStackNavigator}
                    options={{
                      tabBarLabel: '보관함',
                      tabBarIcon: ({ focused, color, size }) => (
                        <Ionicons
                          name={focused ? 'library' : 'library-outline'}
                          size={size}
                          color={color}
                        />
                      ),
                    }}
                  />
                  <Tab.Screen
                    name="SettingsTab"
                    component={SettingsStackNavigator}
                    options={{
                      tabBarLabel: '설정',
                      tabBarIcon: ({ focused, color, size }) => (
                        <Ionicons
                          name={focused ? 'settings' : 'settings-outline'}
                          size={size}
                          color={color}
                        />
                      ),
                    }}
                  />
                </Tab.Navigator>
              </NavigationContainer>
            </View>
          </View>
        </View>

        {/* Full-screen LoopyPlayerView Layer (kept mounted during background playback) */}
        {(player.hasEverOpenedPlayer || isPlayerVisible) && (
          <View
            collapsable={false}
            style={isPlayerVisible ? styles.playerOverlay : styles.hiddenPlayer}
            pointerEvents={isPlayerVisible ? 'auto' : 'none'}
          >
            <LoopyPlayerView
              isActive={isPlayerVisible}
              video={player.currentVideo}
              currentTime={player.currentTime}
              currentTimeRef={player.currentTimeRef}
              duration={player.currentVideo.durationSeconds}
              isPlaying={player.isPlaying}
              currentSentenceIndex={player.currentSentenceIndex}
              repeatMode={player.repeatMode}
              repeatCount={player.repeatCount}
              subtitleMode={player.subtitleMode}
              speed={player.speed}
              isAbActive={player.isAbActive}
              abBadge={player.abBadge}
              pointA={player.pointA}
              pointB={player.pointB}
              trackmarks={currentTrackmarks}
              seekTime={player.seekTime}
              squareCrop={squareCrop}
              playerDisplayMode={playerDisplayMode}
              onToggleSquareCrop={handleToggleSquareCrop}
              isSubtitlesLoading={player.isSubtitlesLoading}
              forceOriginalAudio={settings.forceOriginalAudio ?? true}
              preferredAudioLanguage={settings.preferredAudioLanguage ?? 'original'}
              audioLanguageOrder={settings.audioLanguageOrder}
              backgroundAudio={settings.backgroundAudio ?? true}
              playerHandedness={settings.playerHandedness ?? 'right'}
              onChangePlayerHandedness={(handedness) =>
                handleUpdateSettings({ playerHandedness: handedness })
              }
              playerControlDeckTheme={settings.playerControlDeckTheme ?? 'spacious'}
              onChangePlayerControlDeckTheme={(theme) =>
                handleUpdateSettings({ playerControlDeckTheme: theme })
              }
              gestureSettings={settings.gestureSettings}
              mediaSeekSeconds={settings.mediaSeekSeconds ?? 3}
              rewindThresholdSeconds={settings.rewindThresholdSeconds ?? 0.8}
              timelineSpan={settings.timelineSpan ?? 'auto'}
              onToggleBookmark={() => handleToggleCurrentVideoBookmark(player.currentVideo)}
              onTimeUpdate={handlePlayerTimeUpdateWithProgress}
              onDurationChange={(dur) => {
                if (typeof dur !== 'number' || Number.isNaN(dur) || dur <= 0) return;
                const mins = Math.floor(dur / 60);
                const secs = Math.floor(dur % 60);
                const durStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
                player.setCurrentVideo((v) => {
                  if (Math.abs((v.durationSeconds || 0) - dur) < 0.2) return v;
                  return {
                    ...v,
                    duration: v.duration && v.duration !== '0:00' ? v.duration : durStr,
                    durationSeconds: dur,
                  };
                });
              }}
              onBack={handleMinimizePlayer}
              onClosePlayer={handleMinimizePlayer}
              onMinimizePlayer={handleMinimizePlayer}
              loopMode={player.playerLoopMode}
              remainingLoops={player.playerRemainingLoops}
              activeQueue={player.activeQueue}
              onJumpToQueueItem={player.handleJumpToQueueItem}
              playButtonHoldSpeed={settings.playButtonHoldSpeed ?? 0.7}
              trackSkipHoldDuration={settings.trackSkipHoldDuration ?? 0.5}
              onCycleLoopMode={player.handleCyclePlayerLoopMode}
              onResetLoopMode={player.handleResetPlayerLoopMode}
              onStateChange={handlePlayerStateChangeWithProgress}
              entryHintNonce={player.playerEntryHintNonce}
              onTogglePlay={player.handleTogglePlay}
              onReplayCurrent={player.handleReplayCurrent}
              onPrevSentence={player.handlePrevSentence}
              onPrevSectionOrStart={player.handlePrevSectionOrStart}
              onNextSentence={player.handleNextSentence}
              onEnableRepeat={player.handleEnableRepeat}
              onJumpToSentence={player.handleJumpToSentence}
              onSeekToTime={player.handleSeekToTime}
              onToggleAb={player.handleToggleAb}
              quickLoopSeconds={player.quickLoopSeconds}
              onToggleQuickLoop={player.handleToggleQuickLoop}
              onCycleQuickLoop={player.handleCycleQuickLoop}
              onToggleRepeat={player.handleToggleRepeat}
              onCycleRepeatCount={player.handleCycleRepeatCount}
              onSelectRepeatCount={player.handleSelectRepeatCount}
              onCycleSubtitleMode={player.handleCycleSubtitleMode}
              onSelectSubtitleMode={player.handleSelectSubtitleMode}
              onAdjustSpeed={player.handleAdjustSpeed}
              onSetSpeed={player.handleSetSpeed}
              onBookmarkSentence={async (sentence) => {
                const res = await handleToggleSentenceBookmark(
                  sentence,
                  player.currentVideo
                );
                return typeof res === 'boolean' ? res : true;
              }}
              isCurrentSentenceBookmarked={activeSentenceBookmarked}
              sentenceBookmarks={sentenceBookmarks}
              onOpenScript={() => modals.setIsPlayerScriptVisible(true)}
              onOpenExport={() => modals.setExportModalVisible(true)}
              onAddTrackmark={handleAddTrackmark}
              onDeleteCurrentTrackmark={handleDeleteCurrentTrackmark}
              onOpenTrackmarkList={() => setTrackmarkModalVisible(true)}
              onOpenQueueModal={() => modals.setIsPlayerQueueVisible(true)}
              onToggleShadowing={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              }}
              controlMode={controlMode}
              onChangeControlMode={handleUpdateControlMode}
              isSmartShadowing={isSmartShadowing}
              onToggleSmartShadowing={handleToggleSmartShadowing}
              translationStatus={translationStatus}
              onRetryTranslation={() => handleRetryTranslation(false)}
              onRetryFetchSubtitles={() => player.handleRetryFetchSubtitles(true)}
              onRetranslateAll={() => handleRetryTranslation(true)}
              onRegenerateSubtitles={player.handleRegenerateSubtitles}
              isGeneratingSubtitles={player.isGeneratingOnDeviceSubtitles}
              generatingSubtitlesStatus={player.onDeviceSubtitleStatus}
              onGenerateSubtitles={player.handleGenerateOnDeviceSubtitles}
              subtitleFontSize={settings.subtitleFontSize ?? 'medium'}
              subtitleFontFamily={settings.subtitleFontFamily ?? 'pretendard'}
              subtitleBackgroundStyle={settings.subtitleBackgroundStyle ?? 'outline'}
              landscapeViewMode={settings.landscapeViewMode ?? 'immersive'}
              onChangeLandscapeViewMode={(mode) =>
                handleUpdateSettings({ landscapeViewMode: mode })
              }
              onOpenSettings={() => modals.setSettingsModalVisible(true)}
              onOpenQuickSettings={() => modals.setQuickSettingsModalVisible(true)}
              onOpenSubtitleSettings={() => modals.setIsSubModalVisible(true)}
              onOpenWaveformQuickSettings={() =>
                modals.setWaveformQuickSettingsModalVisible(true)
              }
              onSkipUnplayableQueueItem={handlePlaybackError}
            />
          </View>
        )}

        {/* Companion Player Modals */}
        {(modals.isPlayerQueueVisible || trackmarkModalVisible) && (
          <PlayerQueueTrackmarkModal
            visible={modals.isPlayerQueueVisible || trackmarkModalVisible}
            defaultTab={
              trackmarkModalVisible && !modals.isPlayerQueueVisible
                ? 'abLoops'
                : 'bookmarks'
            }
            onClose={() => {
              modals.setIsPlayerQueueVisible(false);
              setTrackmarkModalVisible(false);
            }}
            currentVideoId={
              player.currentVideo?.youtubeId || player.currentVideo?.id
            }
            currentVideoIds={currentMediaIds}
            sentenceBookmarks={sentenceBookmarks}
            onPlayBookmark={(bm) => {
              clearActiveBook();
              player.handlePlayBookmark(bm);
            }}
            onRemoveSentenceBookmark={handleRemoveSentenceBookmark}
            queueName={player.activeQueue?.name || ''}
            queueItems={player.activeQueue?.items || []}
            queueCurrentIndex={player.activeQueue?.index ?? -1}
            onPlayQueueItem={player.handleJumpToQueueItem}
            onRemoveQueueItem={player.handleRemoveQueueItem}
            onRemoveQueueItems={player.handleRemoveQueueItems}
            onMoveQueueItem={player.handleMoveQueueItem}
            onClearQueue={player.handleClearQueue}
            onExit={() => {
              player.handleExitQueue();
              modals.setIsPlayerQueueVisible(false);
            }}
            savedLoops={savedLoops}
            onRemoveSavedLoop={handleRemoveLoop}
            onClearSavedLoops={handleRemoveLoops}
            trackmarks={currentTrackmarks}
            onSelectTrackmark={(tm) => {
              clearActiveBook();
              handleSelectTrackmark(tm);
            }}
            onDeleteTrackmark={handleDeleteTrackmark}
            onDeleteTrackmarks={handleDeleteTrackmarks}
            isAbActive={player.isAbActive}
            pointA={player.pointA}
            pointB={player.pointB}
            currentTime={activeModalTime}
            duration={player.currentVideo.durationSeconds || 0}
            isPlaying={player.isPlaying}
            onTogglePlay={player.handleTogglePlay}
            onSeek={player.handleSeekToTime}
            onPrevSectionOrStart={player.handlePrevSectionOrStart}
            onNextSentence={player.handleNextSentence}
            speed={player.speed}
            onSetSpeed={player.handleSetSpeed}
            loopMode={player.playerLoopMode}
            onCycleLoopMode={player.handleCyclePlayerLoopMode}
            repeatMode={player.repeatMode}
            onToggleRepeat={player.handleToggleRepeat}
            hasSegments={hasPlayerSegments}
            mediaSeekSeconds={settings.mediaSeekSeconds ?? 3}
          />
        )}

        {modals.isPlayerScriptVisible && (
          <PlayerScriptModal
            visible={modals.isPlayerScriptVisible}
            onClose={() => modals.setIsPlayerScriptVisible(false)}
            sentences={player.currentVideo?.sentences || []}
            currentSentenceIndex={player.currentSentenceIndex}
            onSeekToSentence={(time, idx) => {
              if (typeof idx === 'number' && idx >= 0) {
                player.handleJumpToSentence(idx);
              } else {
                player.handleSeekToTime(time);
              }
            }}
            queueCurrentIndex={player.activeQueue?.index ?? -1}
            queueTotalCount={player.activeQueue?.items.length ?? 0}
            onPlayQueueItem={player.handleJumpToQueueItem}
            currentTime={activeModalTime}
            duration={player.currentVideo.durationSeconds || 0}
            isPlaying={player.isPlaying}
            onTogglePlay={player.handleTogglePlay}
            onSeek={player.handleSeekToTime}
            onPrevSectionOrStart={player.handlePrevSectionOrStart}
            onNextSentence={player.handleNextSentence}
            speed={player.speed}
            onSetSpeed={player.handleSetSpeed}
            loopMode={player.playerLoopMode}
            onCycleLoopMode={player.handleCyclePlayerLoopMode}
            repeatMode={player.repeatMode}
            onToggleRepeat={player.handleToggleRepeat}
            hasSegments={hasPlayerSegments}
            mediaSeekSeconds={settings.mediaSeekSeconds ?? 3}
          />
        )}

        {modals.exportModalVisible && (
          <ExportModal
            visible={modals.exportModalVisible}
            video={player.currentVideo}
            sentences={player.currentVideo?.sentences || []}
            bookmarks={sentenceBookmarks}
            onClose={() => modals.setExportModalVisible(false)}
            onExportSuccess={(file) => {
              setExportedFiles((prev) => [
                file,
                ...prev.filter((f) => f.id !== file.id),
              ]);
            }}
          />
        )}

        {modals.settingsModalVisible && (
          <SettingsModal
            visible={modals.settingsModalVisible}
            settings={settings}
            onClose={() => modals.setSettingsModalVisible(false)}
            onUpdateSettings={handleUpdateSettings}
            sleepTimerMinutes={sleepTimerMinutes}
            sleepTimerRemainingSeconds={sleepTimerRemainingSeconds}
            onSetSleepTimer={handleSetSleepTimer}
            initialTab={modals.settingsInitialTab}
          />
        )}

        {modals.isSubModalVisible && (
          <SubtitleModeModal
            visible={modals.isSubModalVisible}
            currentMode={player.subtitleMode}
            currentFontSize={settings.subtitleFontSize ?? 'large'}
            currentFontFamily={settings.subtitleFontFamily ?? 'system'}
            sentences={player.currentVideo.sentences}
            translationStatus={translationStatus}
            onClose={() => modals.setIsSubModalVisible(false)}
            onSelectMode={player.handleSelectSubtitleMode}
            onResumeTranslation={() => handleRetryTranslation(false)}
            onRetranslateAll={() => handleRetryTranslation(true)}
            onRegenerateSubtitles={player.handleRegenerateSubtitles}
            onOpenSettings={() => {
              modals.setSettingsInitialTab('subtitles');
              modals.setSettingsModalVisible(true);
            }}
          />
        )}

        {modals.quickSettingsModalVisible && (
          <PlayerQuickSettingsModal
            visible={modals.quickSettingsModalVisible}
            onClose={() => modals.setQuickSettingsModalVisible(false)}
            speed={player.speed}
            onSelectSpeed={player.handleSetSpeed}
            repeatCount={player.repeatCount}
            onSelectRepeatCount={player.handleSelectRepeatCount}
            subtitleMode={player.subtitleMode}
            onSelectSubtitleMode={player.handleSelectSubtitleMode}
            sentences={player.currentVideo.sentences}
            sourceLanguage={player.currentVideo.sourceLanguage}
            availableTracks={player.currentVideo.availableTracks}
            onSelectOriginalTrack={player.handleSelectPlayerSubtitleTrack}
            translationStatus={translationStatus}
            onResumeTranslation={() => handleRetryTranslation(false)}
            onRetranslateAll={() => handleRetryTranslation(true)}
            onRegenerateSubtitles={player.handleRegenerateSubtitles}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onOpenMainSettings={(tab) => {
              modals.setQuickSettingsModalVisible(false);
              modals.setSettingsInitialTab(tab || 'playback');
              modals.setSettingsModalVisible(true);
            }}
          />
        )}

        {modals.waveformQuickSettingsModalVisible && (
          <PlayerWaveformQuickSettingsModal
            visible={modals.waveformQuickSettingsModalVisible}
            onClose={() => modals.setWaveformQuickSettingsModalVisible(false)}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            repeatCount={player.repeatCount}
            onSelectRepeatCount={player.handleSelectRepeatCount}
            onOpenMainSettings={(tab) => {
              modals.setWaveformQuickSettingsModalVisible(false);
              modals.setSettingsInitialTab(tab || 'playback');
              modals.setSettingsModalVisible(true);
            }}
          />
        )}

        {/* Books-specific Modals (Onboarding Goal & Country Picker) */}
        <BooksModalsHost
          goalModalVisible={goalModalVisible}
          onCloseGoalModal={() => setGoalModalVisible(false)}
          countryPickerVisible={countryPickerVisible}
          onCloseCountryPicker={() => setCountryPickerVisible(false)}
        />
      </View>
    </BooksProvider>
  );
}

const BooksModalsHost: React.FC<{
  goalModalVisible: boolean;
  onCloseGoalModal: () => void;
  countryPickerVisible: boolean;
  onCloseCountryPicker: () => void;
}> = ({
  goalModalVisible,
  onCloseGoalModal,
  countryPickerVisible,
  onCloseCountryPicker,
}) => {
  const { profile, selectedRegion, setSelectedRegion, saveOnboardingGoal } =
    useBooks();

  return (
    <>
      <OnboardingGoalModal
        visible={goalModalVisible}
        initialRegion={selectedRegion}
        initialGoalIds={profile.selectedGoalIds}
        initialLevel={profile.level}
        onClose={onCloseGoalModal}
        onSave={({ region, goalIds, level }) => {
          void saveOnboardingGoal({ region, goalIds, level });
        }}
      />
      <CountryPickerModal
        visible={countryPickerVisible}
        activeRegion={selectedRegion}
        onSelectRegion={(region) => {
          void setSelectedRegion(region);
        }}
        onClose={onCloseCountryPicker}
      />
    </>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  shellRow: {
    flex: 1,
  },
  shellMain: {
    flex: 1,
    minWidth: 0,
  },
  shellContent: {
    flex: 1,
    width: '100%',
  },
  playerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: cinemaDarkTokens.playerBg,
    zIndex: 100,
  },
  hiddenPlayer: {
    position: 'absolute',
    top: 0,
    left: -10000,
    width: '100%',
    height: '100%',
    opacity: 0,
    zIndex: -1,
  },
  offlineBannerWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 120,
    alignItems: 'center',
  },
  offlineBannerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    maxWidth: '100%',
  },
  offlineBannerText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
