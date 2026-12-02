/* eslint-disable react-hooks/refs, react-hooks/immutability */
import { useState, useRef, useCallback } from 'react';
import {
  VideoData,
  AppScreen,
  AppSettings,
  SavedLoop,
  HistoryItem,
  AudiobookHistoryItem,
  ExportedFileItem,
  DetectedVideoInfo,
  Sentence,
  FolderItem,
} from '../types';
import { SAMPLE_VIDEOS } from '../data/videos';
import { splitOversizedSentences } from '../core/sentenceSplitter';
import { useSubtitleWorkflow } from './useSubtitleWorkflow';
import { usePlayerQueue } from './player/usePlayerQueue';
import { usePlayerLoopEngine } from './player/usePlayerLoopEngine';
import { usePlayerPlayback } from './player/usePlayerPlayback';
import { useLocalMediaPlayback } from './player/useLocalMediaPlayback';
import { useRemoteMediaPlayback } from './player/useRemoteMediaPlayback';
import { usePlayerNavigation } from './player/usePlayerNavigation';

interface UsePlayerWorkflowProps {
  activeScreen: AppScreen;
  setActiveScreen: (screen: AppScreen) => void;
  activeScreenRef: React.MutableRefObject<AppScreen>;
  previousScreen: AppScreen;
  setPreviousScreen: (screen: AppScreen) => void;
  settings: AppSettings;
  onUpdateSettings?: (newSettings: Partial<AppSettings>) => void;
  exportedFiles: ExportedFileItem[];
  folders?: FolderItem[];
  setExportedFiles: React.Dispatch<React.SetStateAction<ExportedFileItem[]>>;
  watchHistory?: HistoryItem[];
  setWatchHistory: React.Dispatch<React.SetStateAction<HistoryItem[]>>;
  setAudiobookHistory: React.Dispatch<React.SetStateAction<AudiobookHistoryItem[]>>;
  setSavedLoops: React.Dispatch<React.SetStateAction<SavedLoop[]>>;
  showHud: (title: string, subtitle?: string) => void;
  setStatus: (status: any) => void;
  clearStatus: () => void;
  browserRef?: React.RefObject<any>;
  browserCurrentUrl?: string;
  browserDetectedVideo?: DetectedVideoInfo | null;
  browserReaderSentences?: Sentence[];
  setBrowserReaderSentences?: (sentences: Sentence[]) => void;
  setBrowserReaderVideoId?: (vid: string | null) => void;
  setBrowserHasSubtitles?: (has: boolean) => void;
  isReaderModalVisibleRef?: React.MutableRefObject<boolean>;
  readerSourceRef?: React.MutableRefObject<'player' | 'browser' | 'library'>;
  loopyReaderModalRef?: React.RefObject<any>;
  startTranslationForVideo: (
    vid: string,
    sentences: Sentence[],
    startIndex: number,
    forceRefresh?: boolean,
    allowAnyScreen?: boolean,
    onBatchUpdate?: (updated: Sentence[]) => void
  ) => void;
  setTranslationStatus: (status: any) => void;
  setIsBrowserVideoPlaying?: (playing: boolean) => void;
}

const NOOP = () => {};

export function usePlayerWorkflow({
  activeScreen,
  setActiveScreen,
  activeScreenRef,
  previousScreen,
  setPreviousScreen,
  settings,
  onUpdateSettings,
  exportedFiles,
  folders,
  setExportedFiles,
  watchHistory,
  setWatchHistory,
  setAudiobookHistory,
  setSavedLoops,
  showHud,
  setStatus,
  clearStatus: _clearStatus,
  browserRef: browserRefProp,
  browserCurrentUrl = '',
  browserDetectedVideo = null,
  browserReaderSentences: _browserReaderSentences = [],
  setBrowserReaderSentences: _setBrowserReaderSentences = NOOP,
  setBrowserReaderVideoId: _setBrowserReaderVideoId = NOOP,
  setBrowserHasSubtitles: _setBrowserHasSubtitles = NOOP,
  isReaderModalVisibleRef: isReaderModalVisibleRefProp,
  readerSourceRef: readerSourceRefProp,
  loopyReaderModalRef: loopyReaderModalRefProp,
  startTranslationForVideo,
  setTranslationStatus,
  setIsBrowserVideoPlaying = NOOP,
}: UsePlayerWorkflowProps) {
  const fallbackBrowserRef = useRef<any>(null);
  const fallbackBoolRef = useRef<boolean>(false);
  const fallbackReaderSourceRef = useRef<'player' | 'browser' | 'library'>('player');
  const fallbackReaderModalRef = useRef<any>(null);
  const browserRef = browserRefProp ?? fallbackBrowserRef;
  const isReaderModalVisibleRef = isReaderModalVisibleRefProp ?? fallbackBoolRef;
  const readerSourceRef = readerSourceRefProp ?? fallbackReaderSourceRef;
  const loopyReaderModalRef = loopyReaderModalRefProp ?? fallbackReaderModalRef;
  // ⭐️ 플레이어 현재 비디오 상태
  const [currentVideo, setCurrentVideo] = useState<VideoData>(() => ({
    ...SAMPLE_VIDEOS[0],
    sentences: splitOversizedSentences(SAMPLE_VIDEOS[0].sentences || [], 24),
  }));

  // Shared state refs
  const currentTimeRef = useRef<number>(0.0);
  const activeQueueRef = useRef<any>(null);
  const selectVideoByIdRef = useRef<any>(null);
  const playLocalMediaRef = useRef<any>(null);
  const advanceQueueRef = useRef<(() => boolean) | null>(null);
  const performSeekRef = useRef<((time: number, idx?: number) => void) | null>(null);
  const setIsPlayingRef = useRef<((playing: boolean) => void) | null>(null);

  const handleSubtitlesSynced = useCallback(
    (vid: string, validSentences: Sentence[]) => {
      if (
        browserDetectedVideo?.videoId === vid ||
        (browserCurrentUrl && browserCurrentUrl.includes(vid))
      ) {
        _setBrowserReaderSentences(validSentences);
        _setBrowserReaderVideoId(vid);
      }
    },
    [browserDetectedVideo?.videoId, browserCurrentUrl, _setBrowserReaderSentences, _setBrowserReaderVideoId]
  );

  // 1. 자막 비동기 페칭 및 온디바이스 생성 서브 훅
  const {
    isSubtitlesLoading,
    setIsSubtitlesLoading,
    isGeneratingOnDeviceSubtitles,
    onDeviceSubtitleStatus,
    handleRetryFetchSubtitles,
    handleSelectPlayerSubtitleTrack,
    handleGenerateOnDeviceSubtitles,
    handleRegenerateSubtitles,
  } = useSubtitleWorkflow({
    currentVideo,
    setCurrentVideo,
    setExportedFiles,
    setStatus,
    startTranslationForVideo,
    onSubtitlesSynced: handleSubtitlesSynced,
  });

  const hasSubtitles = Boolean(
    currentVideo.sentences &&
      currentVideo.sentences.length > 0 &&
      currentVideo.sentences[0].text !== '자막 준비 중...' &&
      currentVideo.captionQuality !== 'none'
  );

  // 2. 반복 및 루프 엔진 서브 훅
  const loopEngine = usePlayerLoopEngine({
    currentVideo,
    currentTimeRef,
    performSeek: (t, idx) => performSeekRef.current?.(t, idx),
    setIsPlaying: (p) => setIsPlayingRef.current?.(p),
    settings,
    showHud,
    setStatus,
    setSavedLoops,
    activeQueueRef,
    setActiveQueue: (q) => queue.setActiveQueue(q),
    activeScreen,
    browserRef,
    browserReaderSentences: _browserReaderSentences,
    hasSubtitles,
    onSelectVideoById: (id, meta, open, startAt, auto) =>
      selectVideoByIdRef.current?.(id, meta, open, startAt, auto),
  });

  // 3. 코어 재생 및 시크 서브 훅
  const playback = usePlayerPlayback({
    currentVideo,
    setCurrentVideo,
    currentTimeRef,
    activeScreenRef,
    isReaderModalVisibleRef,
    readerSourceRef,
    loopyReaderModalRef,
    setAudiobookHistory,
    settings,
    onUpdateSettings,
    setStatus,
    showHud,
    playerLoopMode: loopEngine.playerLoopMode,
    setPlayerLoopMode: loopEngine.setPlayerLoopMode,
    playerRemainingLoops: loopEngine.playerRemainingLoops,
    setPlayerRemainingLoops: loopEngine.setPlayerRemainingLoops,
    repeatMode: loopEngine.repeatMode,
    setRepeatMode: loopEngine.setRepeatMode,
    repeatCount: loopEngine.repeatCount,
    pointA: loopEngine.pointA,
    pointB: loopEngine.pointB,
    isAbActive: loopEngine.isAbActive,
    setPointA: loopEngine.setPointA,
    setPointB: loopEngine.setPointB,
    setIsAbActive: loopEngine.setIsAbActive,
    setAbBadge: loopEngine.setAbBadge,
    sentenceRepeatCounterRef: loopEngine.sentenceRepeatCounterRef,
    lastLoopRepeatTimestampRef: loopEngine.lastLoopRepeatTimestampRef,
    loopWaitTimerRef: loopEngine.loopWaitTimerRef,
    noSubLoopRangeRef: loopEngine.noSubLoopRangeRef,
    hasSegments: loopEngine.hasSegments,
    activateNoSubLoopAt: loopEngine.activateNoSubLoopAt,
    handleNoSubLoopTimeUpdate: loopEngine.handleNoSubLoopTimeUpdate,
    scheduleLoopContinue: loopEngine.scheduleLoopContinue,
    restartFullPlaybackWithWait: loopEngine.restartFullPlaybackWithWait,
    advanceQueue: () => advanceQueueRef.current?.() ?? false,
  });
  performSeekRef.current = playback.performSeek;
  setIsPlayingRef.current = playback.setIsPlaying;

  // 4. 재생목록 연속 재생 큐 서브 훅
  const queue = usePlayerQueue({
    exportedFiles,
    setStatus,
    browserRef,
    setActiveScreen,
    onSelectVideoById: (id, meta, open, startAt, auto) =>
      selectVideoByIdRef.current?.(id, meta, open, startAt, auto),
    onSeek: playback.performSeek,
    onStopPlaying: () => playback.setIsPlaying(false),
    onResetSentenceRepeatCounter: () => {
      loopEngine.sentenceRepeatCounterRef.current = 0;
    },
    onSetPlayerLoopMode: loopEngine.setPlayerLoopMode,
    onSetPlayerRemainingLoops: loopEngine.setPlayerRemainingLoops,
    activeQueueRef,
    watchHistory,
  });
  advanceQueueRef.current = queue.advanceQueue;

  // 5. 로컬 미디어 재생 서브 훅
  const localMedia = useLocalMediaPlayback({
    browserRef,
    setIsBrowserVideoPlaying,
    exportedFiles,
    folders,
    setExportedFiles,
    setWatchHistory,
    activeScreen,
    activeScreenRef,
    setPreviousScreen,
    setActiveScreen,
    setCurrentVideo,
    setCurrentTime: playback.setCurrentTime,
    setSeekTime: playback.setSeekTime,
    currentTimeRef,
    setIsPlaying: playback.setIsPlaying,
    setCurrentSentenceIndex: playback.setCurrentSentenceIndex,
    sentenceRepeatCounterRef: loopEngine.sentenceRepeatCounterRef,
    setPointA: loopEngine.setPointA,
    setPointB: loopEngine.setPointB,
    setIsAbActive: loopEngine.setIsAbActive,
    setAbBadge: loopEngine.setAbBadge,
    setHasEverOpenedPlayer: playback.setHasEverOpenedPlayer,
    startTranslationForVideo,
    activeQueueRef: queue.activeQueueRef,
    setActiveQueue: queue.setActiveQueue,
    webQueueRef: queue.webQueueRef,
    localQueueRef: queue.localQueueRef,
    setWebQueue: queue.setWebQueueAndActivate,
    setLocalQueue: queue.setLocalQueueAndActivate,
    setPlayerLoopMode: loopEngine.setPlayerLoopMode,
    setPlayerRemainingLoops: loopEngine.setPlayerRemainingLoops,
    queueSelectionRef: queue.queueSelectionRef,
  });
  playLocalMediaRef.current = localMedia.handlePlayLocalMedia;

  // 6. 원격(YouTube / Web Stream) 미디어 재생 서브 훅
  const remoteMedia = useRemoteMediaPlayback({
    settings,
    browserRef,
    setIsBrowserVideoPlaying,
    exportedFiles,
    currentVideo,
    setCurrentVideo,
    currentTime: playback.currentTime,
    setCurrentTime: playback.setCurrentTime,
    setSeekTime: playback.setSeekTime,
    currentTimeRef,
    setIsPlaying: playback.setIsPlaying,
    setCurrentSentenceIndex: playback.setCurrentSentenceIndex,
    sentenceRepeatCounterRef: loopEngine.sentenceRepeatCounterRef,
    setPointA: loopEngine.setPointA,
    setPointB: loopEngine.setPointB,
    setIsAbActive: loopEngine.setIsAbActive,
    setAbBadge: loopEngine.setAbBadge,
    setWatchHistory,
    activeScreen,
    activeScreenRef,
    setPreviousScreen,
    setActiveScreen,
    setStatus,
    startTranslationForVideo,
    handlePlayLocalMedia: (mediaItem, sub, startAt, opts) =>
      playLocalMediaRef.current?.(mediaItem, sub, startAt, opts) ?? Promise.resolve(null),
    notifyPlayerEntryFromBrowser: () => navigation.notifyPlayerEntryFromBrowser(),
    setIsSubtitlesLoading,
    setHasEverOpenedPlayer: playback.setHasEverOpenedPlayer,
    activeQueueRef: queue.activeQueueRef,
    setActiveQueue: queue.setActiveQueue,
    webQueueRef: queue.webQueueRef,
    setWebQueue: queue.setWebQueueAndActivate,
    setPlayerLoopMode: loopEngine.setPlayerLoopMode,
    setPlayerRemainingLoops: loopEngine.setPlayerRemainingLoops,
    queueSelectionRef: queue.queueSelectionRef,
  });
  selectVideoByIdRef.current = remoteMedia.handleSelectVideoById;

  // 7. 플레이어 화면 네비게이션 및 백버튼 서브 훅
  const navigation = usePlayerNavigation({
    activeScreen,
    setActiveScreen,
    activeScreenRef,
    previousScreen,
    setPreviousScreen,
    settings,
    currentVideo,
    currentTime: playback.currentTime,
    currentTimeRef: playback.currentTimeRef,
    browserRef,
    browserCurrentUrl,
    browserDetectedVideo,
    setIsBrowserVideoPlaying,
    setTranslationStatus,
    setStatus,
    setIsPlayerFullscreen: playback.setIsPlayerFullscreen,
    setIsPlaying: playback.setIsPlaying,
    setHasEverOpenedPlayer: playback.setHasEverOpenedPlayer,
    setSeekTime: playback.setSeekTime,
    setPointA: loopEngine.setPointA,
    setPointB: loopEngine.setPointB,
    setIsAbActive: loopEngine.setIsAbActive,
    setAbBadge: loopEngine.setAbBadge,
  });

  const handleClosePlayerWithQueueExit = useCallback(() => {
    queue.handleExitQueue();
    navigation.handleClosePlayer();
  }, [queue, navigation]);

  return {
    currentVideo,
    setCurrentVideo,
    currentTime: playback.currentTime,
    setCurrentTime: playback.setCurrentTime,
    currentTimeRef: playback.currentTimeRef,
    seekTime: playback.seekTime,
    setSeekTime: playback.setSeekTime,
    isPlaying: playback.isPlaying,
    setIsPlaying: playback.setIsPlaying,
    currentSentenceIndex: playback.currentSentenceIndex,
    setCurrentSentenceIndex: playback.setCurrentSentenceIndex,
    playerLoopMode: loopEngine.playerLoopMode,
    setPlayerLoopMode: loopEngine.setPlayerLoopMode,
    playerRemainingLoops: loopEngine.playerRemainingLoops,
    setPlayerRemainingLoops: loopEngine.setPlayerRemainingLoops,
    isPlayerFullscreen: playback.isPlayerFullscreen,
    setIsPlayerFullscreen: playback.setIsPlayerFullscreen,
    repeatMode: loopEngine.repeatMode,
    setRepeatMode: loopEngine.setRepeatMode,
    repeatCount: loopEngine.repeatCount,
    setRepeatCount: loopEngine.setRepeatCount,
    subtitleMode: playback.subtitleMode,
    setSubtitleMode: playback.setSubtitleMode,
    speed: playback.speed,
    setSpeed: playback.setSpeed,
    pointA: loopEngine.pointA,
    pointB: loopEngine.pointB,
    isAbActive: loopEngine.isAbActive,
    abBadge: loopEngine.abBadge,
    quickLoopSeconds: loopEngine.quickLoopSeconds,
    setPointA: loopEngine.setPointA,
    setPointB: loopEngine.setPointB,
    setIsAbActive: loopEngine.setIsAbActive,
    setAbBadge: loopEngine.setAbBadge,
    isSubtitlesLoading,
    setIsSubtitlesLoading,
    isGeneratingOnDeviceSubtitles,
    onDeviceSubtitleStatus,
    hasEverOpenedPlayer: playback.hasEverOpenedPlayer,
    setHasEverOpenedPlayer: playback.setHasEverOpenedPlayer,
    performSeek: playback.performSeek,
    handleTimeUpdate: playback.handleTimeUpdate,
    handleVideoCompletion: playback.handleVideoCompletion,
    handlePlayerStateChange: playback.handlePlayerStateChange,
    handleBackFromPlayer: navigation.handleBackFromPlayer,
    handleOpenCurrentVideoInBrowser: navigation.handleOpenCurrentVideoInBrowser,
    handleClosePlayer: handleClosePlayerWithQueueExit,
    handleTogglePlay: playback.handleTogglePlay,
    handleSelectVideoById: remoteMedia.handleSelectVideoById,
    handlePlayLocalMedia: localMedia.handlePlayLocalMedia,
    handleRetryFetchSubtitles,
    handleSelectPlayerSubtitleTrack,
    handleGenerateOnDeviceSubtitles,
    handleRegenerateSubtitles,
    handleJumpToSentence: playback.handleJumpToSentence,
    handleSeekToTime: playback.handleSeekToTime,
    handleReplayCurrent: playback.handleReplayCurrent,
    handlePrevSentence: playback.handlePrevSentence,
    handlePrevSectionOrStart: playback.handlePrevSectionOrStart,
    handleEnableRepeat: playback.handleEnableRepeat,
    handleNextSentence: playback.handleNextSentence,
    handleToggleAb: loopEngine.handleToggleAb,
    handleToggleQuickLoop: loopEngine.handleToggleQuickLoop,
    handleCycleQuickLoop: loopEngine.handleCycleQuickLoop,
    handleToggleRepeat: loopEngine.handleToggleRepeat,
    handleCycleRepeatCount: loopEngine.handleCycleRepeatCount,
    handleSelectRepeatCount: loopEngine.handleSelectRepeatCount,
    handleCycleSubtitleMode: playback.handleCycleSubtitleMode,
    handleSelectSubtitleMode: playback.handleSelectSubtitleMode,
    handleAdjustSpeed: playback.handleAdjustSpeed,
    handleSetSpeed: playback.handleSetSpeed,
    handleCyclePlayerLoopMode: loopEngine.handleCyclePlayerLoopMode,
    handleResetPlayerLoopMode: loopEngine.handleResetPlayerLoopMode,
    handlePlayBookmark: remoteMedia.handlePlayBookmark,
    handlePlayLoop: loopEngine.handlePlayLoop,
    activeQueue: queue.activeQueue,
    localQueue: queue.localQueue,
    webQueue: queue.webQueue,
    handleStartPlaylistQueue: queue.handleStartPlaylistQueue,
    handleJumpToQueueItem: queue.handleJumpToQueueItem,
    handleRemoveQueueItem: queue.handleRemoveQueueItem,
    handleRemoveQueueItems: queue.handleRemoveQueueItems,
    handleMoveQueueItem: queue.handleMoveQueueItem,
    handleClearQueue: queue.handleClearQueue,
    handleSkipUnplayableQueueItem: queue.handleSkipUnplayableQueueItem,
    handleExitQueue: queue.handleExitQueue,
    playerEntryHintNonce: navigation.playerEntryHintNonce,
    notifyPlayerEntryFromBrowser: navigation.notifyPlayerEntryFromBrowser,
  };
}
