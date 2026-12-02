/* eslint-disable react-hooks/refs */
import { useState, useRef, useEffect, useCallback } from 'react';
import {
  VideoData,
  SubtitleMode,
  PlayerLoopMode,
  RepeatMode,
  AppSettings,
  AudiobookHistoryItem,
  AppScreen,
} from '../../types';
import { StorageService } from '../../services/storage';
import { findSentenceIndexByTime } from '../../data/videos';
import { getNextSubtitleMode } from '../../core/subtitleDisplayMode';
import { MIN_PLAYBACK_SPEED, MAX_PLAYBACK_SPEED } from '../../constants/playbackSpeed';
import { usePlayerSentenceNav } from './usePlayerSentenceNav';
import { LoopTimeRange } from '../../core/noSubLoopRange';
import { emitPlayerTime } from '../../components/player/PlayerContext';

interface UsePlayerPlaybackProps {
  currentVideo: VideoData;
  setCurrentVideo: React.Dispatch<React.SetStateAction<VideoData>>;
  activeScreenRef: React.MutableRefObject<AppScreen>;
  isReaderModalVisibleRef: React.MutableRefObject<boolean>;
  readerSourceRef: React.MutableRefObject<'player' | 'browser' | 'library'>;
  loopyReaderModalRef: React.RefObject<any>;
  setAudiobookHistory: React.Dispatch<React.SetStateAction<AudiobookHistoryItem[]>>;
  settings: AppSettings;
  onUpdateSettings?: (newSettings: Partial<AppSettings>) => void;
  setStatus: (status: any) => void;
  showHud: (title: string, subtitle?: string) => void;
  playerLoopMode: PlayerLoopMode;
  setPlayerLoopMode: (mode: PlayerLoopMode) => void;
  playerRemainingLoops: number;
  setPlayerRemainingLoops: (loops: number) => void;
  repeatMode: RepeatMode;
  setRepeatMode: (mode: RepeatMode) => void;
  repeatCount: number;
  pointA: number | null;
  pointB: number | null;
  isAbActive: boolean;
  setPointA: (a: number | null) => void;
  setPointB: (b: number | null) => void;
  setIsAbActive: (active: boolean) => void;
  setAbBadge: (badge: string | null) => void;
  sentenceRepeatCounterRef: React.MutableRefObject<number>;
  lastLoopRepeatTimestampRef: React.MutableRefObject<number>;
  loopWaitTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  noSubLoopRangeRef?: React.MutableRefObject<LoopTimeRange | null>;
  hasSegments?: boolean;
  activateNoSubLoopAt?: (targetTime?: number, direction?: 'backward' | 'forward') => LoopTimeRange;
  handleNoSubLoopTimeUpdate?: (time: number, elapsedSinceSeek: number, onComplete: () => void) => boolean;
  scheduleLoopContinue: (startAt: number, targetSentenceIdx?: number) => boolean;
  restartFullPlaybackWithWait: () => void;
  advanceQueue: () => boolean;
  onSkipUnplayableQueueItem?: (index?: number) => boolean;
  currentTimeRef: React.MutableRefObject<number>;
}

export function usePlayerPlayback(props: UsePlayerPlaybackProps) {
  const {
    currentVideo, setCurrentVideo, currentTimeRef, activeScreenRef,
    isReaderModalVisibleRef, readerSourceRef, loopyReaderModalRef,
    setAudiobookHistory, settings, onUpdateSettings, setStatus, showHud,
    playerLoopMode, setPlayerLoopMode, playerRemainingLoops, setPlayerRemainingLoops,
    repeatMode, setRepeatMode, repeatCount, pointA, pointB, isAbActive,
    setPointA, setPointB, setIsAbActive, setAbBadge,
    sentenceRepeatCounterRef, lastLoopRepeatTimestampRef, loopWaitTimerRef,
    noSubLoopRangeRef, hasSegments = false, activateNoSubLoopAt, handleNoSubLoopTimeUpdate,
    scheduleLoopContinue, restartFullPlaybackWithWait, advanceQueue, onSkipUnplayableQueueItem,
  } = props;
  const [currentTime, setCurrentTime] = useState<number>(0.0);
  currentTimeRef.current = currentTime;

  const [seekTime, setSeekTime] = useState<number | null>(null);
  const [isPlaying, setIsPlayingRaw] = useState<boolean>(false);
  const isPlayingRef = useRef<boolean>(false);
  isPlayingRef.current = isPlaying;
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState<number>(0);
  const [isPlayerFullscreen, setIsPlayerFullscreen] = useState<boolean>(false);
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>(() => settings?.subtitleMode || 'hidden');
  const [speed, setSpeed] = useState<number>(1.0);
  const [hasEverOpenedPlayer, setHasEverOpenedPlayer] = useState<boolean>(false);
  const hasEverOpenedPlayerRef = useRef<boolean>(false);
  hasEverOpenedPlayerRef.current = hasEverOpenedPlayer;

  // Sync subtitle mode when persistent settings load or change
  const [prevSettingsSubtitleMode, setPrevSettingsSubtitleMode] = useState(settings?.subtitleMode);
  if (settings?.subtitleMode && settings.subtitleMode !== prevSettingsSubtitleMode) {
    setPrevSettingsSubtitleMode(settings.subtitleMode);
    setSubtitleMode(settings.subtitleMode);
  }

  // Anti-Jitter Seek Lock Ref
  const seekingTargetRef = useRef<number | null>(null);
  const seekLockTimerRef = useRef<any>(null);
  const seekStartTimeRef = useRef<number>(0);
  const lockedSentenceIndexRef = useRef<number | null>(null);
  const lastHistorySaveTimeRef = useRef<number>(0);
  const lastTimeRenderRef = useRef<number>(0);
  const isEndedRef = useRef<boolean>(false);

  useEffect(() => {
    isEndedRef.current = false;
  }, [currentVideo.id, currentVideo.youtubeId]);

  // Auto-clear seekTime after trigger
  useEffect(() => {
    if (seekTime !== null) {
      const timer = setTimeout(() => setSeekTime(null), 120);
      return () => clearTimeout(timer);
    }
  }, [seekTime]);

  // Restore latest watched video metadata & timestamp silently from history on start
  useEffect(() => {
    StorageService.getHistory()
      .then((history) => {
        if (hasEverOpenedPlayerRef.current || isPlayingRef.current) return;
        if (history && history.length > 0 && history[0].youtubeId) {
          const latest = history[0];
          let didApply = false;
          setCurrentVideo((prev) => {
            if (
              hasEverOpenedPlayerRef.current ||
              isPlayingRef.current ||
              prev.id !== 'evie-podcast'
            ) {
              return prev;
            }
            didApply = true;
            return {
              ...prev,
              id: latest.youtubeId,
              youtubeId: latest.youtubeId,
              title: latest.title || prev.title,
              channel: latest.channel || prev.channel,
              thumb: latest.thumb || prev.thumb,
              duration: latest.duration || prev.duration,
              durationSeconds: latest.durationSeconds || prev.durationSeconds,
              isLocalMedia: latest.isLocalMedia ?? prev.isLocalMedia,
              localUri: latest.localUri ?? prev.localUri,
              mediaType: latest.mediaType ?? prev.mediaType,
              url: latest.url ?? prev.url,
            };
          });
          if (didApply && latest.lastTime && latest.lastTime > 0) {
            setCurrentTime(latest.lastTime);
            currentTimeRef.current = latest.lastTime;
          }
        }
      })
      .catch(() => {});
  }, [setCurrentVideo, setCurrentTime, currentTimeRef]);

  // Clean up seek lock timer on unmount
  useEffect(() => {
    return () => {
      if (seekLockTimerRef.current) {
        clearTimeout(seekLockTimerRef.current);
      }
    };
  }, []);

  const hasSubtitles = Boolean(
    subtitleMode !== 'hidden' &&
      currentVideo.sentences &&
      currentVideo.sentences.length > 0 &&
      currentVideo.sentences[0].text !== '자막 준비 중...' &&
      currentVideo.captionQuality !== 'none'
  );

  // ⭐️ Unified Seek Controller
  const performSeek = useCallback(
    (targetTime: number, targetSentenceIdx?: number) => {
      const maxDuration = currentVideo.durationSeconds || 99999;
      const clamped = Math.max(0, Math.min(maxDuration, targetTime));
      seekingTargetRef.current = clamped;
      seekStartTimeRef.current = Date.now();

      if (clamped < maxDuration - 1.0) {
        isEndedRef.current = false;
      }

      if (typeof targetSentenceIdx === 'number') {
        lockedSentenceIndexRef.current = targetSentenceIdx;
        setCurrentSentenceIndex(targetSentenceIdx);
      }

      if (currentTimeRef) {
        currentTimeRef.current = clamped;
      }
      emitPlayerTime(clamped);
      setSeekTime(clamped);

      clearTimeout(seekLockTimerRef.current);
      seekLockTimerRef.current = setTimeout(() => {
        seekingTargetRef.current = null;
        lockedSentenceIndexRef.current = null;
      }, 2500);
    },
    [currentVideo.durationSeconds, currentTimeRef]
  );

  // ⭐️ 재생 상태 변경 및 토글: 미디어 재생이 끝난 후 다시 재생할 때는 재생헤더를 처음(0초)으로 이동
  const setIsPlaying = useCallback<React.Dispatch<React.SetStateAction<boolean>>>(
    (action) => {
      const prev = isPlayingRef.current;
      const next = typeof action === 'function' ? action(prev) : action;
      if (next && !prev) {
        const curTime = currentTimeRef?.current ?? currentTime;
        const dur = currentVideo.durationSeconds || 0;
        const isNearEnd = dur > 0 && curTime >= Math.max(0, dur - 0.6);
        const lastSentence = currentVideo.sentences?.[currentVideo.sentences.length - 1];
        const isAfterLastSentence = lastSentence ? curTime >= lastSentence.end - 0.2 : false;
        const hasEnded = isEndedRef.current;

        if (isNearEnd || isAfterLastSentence || hasEnded) {
          isEndedRef.current = false;
          sentenceRepeatCounterRef.current = 0;
          performSeek(0, 0);
        }
      }
      setIsPlayingRaw(next);
    },
    [currentTimeRef, currentTime, currentVideo.durationSeconds, currentVideo.sentences, performSeek, sentenceRepeatCounterRef]
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, [setIsPlaying]);

  // ⭐️ 완주 처리
  const handleVideoCompletion = useCallback(() => {
    const now = Date.now();
    if (now - lastLoopRepeatTimestampRef.current < 1500) {
      return;
    }
    lastLoopRepeatTimestampRef.current = now;
    sentenceRepeatCounterRef.current = 0;
    isEndedRef.current = true;

    if (playerLoopMode === 'all' || playerLoopMode === 'shuffle') {
      if (advanceQueue()) {
        isEndedRef.current = false;
        return;
      }
      setStatus({ text: '🏁 재생이 완료되었습니다', level: 'info', autoDismissMs: 2200 });
      setIsPlaying(false);
      performSeek(0, 0);
    } else {
      if (playerRemainingLoops > 1) {
        const nextRem = playerRemainingLoops - 1;
        setPlayerRemainingLoops(nextRem);
        restartFullPlaybackWithWait();
      } else {
        setPlayerLoopMode('all');
        setPlayerRemainingLoops(0);
        showHud('🏁 반복 재생 완료', '전체 순차 재생 모드로 복귀');
        setStatus({ text: '🏁 반복 재생이 완료되어 일시정지됩니다', level: 'info', autoDismissMs: 2500 });
        setIsPlaying(false);
        performSeek(0, 0);
      }
    }
  }, [
    playerLoopMode, playerRemainingLoops, showHud, setStatus, performSeek,
    advanceQueue, restartFullPlaybackWithWait, lastLoopRepeatTimestampRef,
    sentenceRepeatCounterRef, setPlayerLoopMode, setPlayerRemainingLoops,
    setIsPlaying,
  ]);

  const handlePlayerStateChange = useCallback(
    (state: 'playing' | 'paused' | 'ended') => {
      if (state === 'ended') {
        isEndedRef.current = true;
        handleVideoCompletion();
      } else if (state === 'playing') {
        isEndedRef.current = false;
      } else if (state === 'paused') {
        const curT = currentTimeRef.current;
        const vid = currentVideo.youtubeId || currentVideo.id;
        if (vid && curT > 0 && Math.abs(curT - lastHistorySaveTimeRef.current) >= 1) {
          lastHistorySaveTimeRef.current = curT;
          StorageService.updateHistoryTime(vid, curT);
        }
      }
    },
    [handleVideoCompletion, currentVideo.youtubeId, currentVideo.id, currentTimeRef]
  );

  const handleJumpToSentence = useCallback(
    (index: number) => {
      if (index >= 0 && currentVideo.sentences && index < currentVideo.sentences.length) {
        sentenceRepeatCounterRef.current = 0;
        performSeek(currentVideo.sentences[index].start, index);
      }
    },
    [currentVideo.sentences, performSeek, sentenceRepeatCounterRef]
  );

  const handleSeekToTime = useCallback(
    (targetTime: number) => {
      const clamped = Math.max(0, Math.min(currentVideo.durationSeconds || targetTime, targetTime));
      const index = currentVideo.sentences?.length
        ? findSentenceIndexByTime(currentVideo.sentences, clamped)
        : undefined;

      sentenceRepeatCounterRef.current = 0;
      if (!hasSegments && repeatMode === 'all') {
        activateNoSubLoopAt?.(clamped, 'forward');
      }
      performSeek(clamped, index);
    },
    [currentVideo.durationSeconds, currentVideo.sentences, performSeek, sentenceRepeatCounterRef, hasSegments, repeatMode, activateNoSubLoopAt]
  );

  const handleTimeUpdate = useCallback(
    (time: number) => {
      const now = Date.now();
      const elapsedSinceSeek = now - seekStartTimeRef.current;

      if (seekingTargetRef.current !== null) {
        const target = seekingTargetRef.current;
        const diff = Math.abs(time - target);

        // ⭐️ AVPlayer/HLS 청크 리셋 시 순간 방출되는 0초 역행(Snap-to-0) 무조건 차단
        if (time < 0.5 && target > 1.0) {
          return;
        }

        if (elapsedSinceSeek < 180) {
          return;
        }

        // HLS 키프레임 허용 오차 (1.5초) 도달 시 잠금 해제
        if (diff <= 1.5) {
          seekingTargetRef.current = null;
          clearTimeout(seekLockTimerRef.current);
        } else if (elapsedSinceSeek < 2500) {
          // 아직 목표 위치 청크 로딩 중이므로 이전 시간대 이벤트 무시
          return;
        } else {
          // 2.5초 안전 타임아웃 도달 시 해제
          seekingTargetRef.current = null;
        }
      }

      if (lockedSentenceIndexRef.current !== null && elapsedSinceSeek < 500 && currentVideo.sentences) {
        const targetSentence = currentVideo.sentences[lockedSentenceIndexRef.current];
        if (targetSentence && time < targetSentence.start - 0.1) {
          return;
        }
      }

      currentTimeRef.current = time;

      const isPlayerActive = activeScreenRef.current === 'player';
      const timeThrottleMs = isPlayerActive ? 250 : 500;
      if (now - lastTimeRenderRef.current >= timeThrottleMs) {
        lastTimeRenderRef.current = now;
        emitPlayerTime(time);
      }
      if (isReaderModalVisibleRef.current && readerSourceRef.current === 'player') {
        loopyReaderModalRef.current?.updateTime(time);
      }

      if (Math.abs(time - lastHistorySaveTimeRef.current) >= 15) {
        lastHistorySaveTimeRef.current = time;
        const vid = currentVideo.youtubeId || currentVideo.id;
        if (vid) {
          StorageService.updateHistoryTime(vid, time);
          if (isReaderModalVisibleRef.current) {
            StorageService.updateAudiobookHistoryTime(
              vid,
              time,
              currentVideo.durationSeconds,
              currentVideo.sentences?.length
            )
              .then((updated) => {
                if (updated && updated.length > 0) setAudiobookHistory(updated);
              })
              .catch(() => {});
          }
        }
      }

      if (
        currentVideo.durationSeconds > 0 &&
        time >= Math.max(0, currentVideo.durationSeconds - 0.35)
      ) {
        handleVideoCompletion();
        return;
      }

      if (isAbActive && pointA !== null && pointB !== null) {
        const abEndThreshold = Math.max(pointA + 0.3, pointB - 0.15);
        if (time >= abEndThreshold) {
          if (loopWaitTimerRef.current) return;
          if (!scheduleLoopContinue(pointA)) performSeek(pointA);
          return;
        }
      }

      if (repeatMode === 'all' && (!hasSegments || subtitleMode === 'hidden')) {
        if (handleNoSubLoopTimeUpdate?.(time, elapsedSinceSeek, handleVideoCompletion)) return;
      }

      if (!currentVideo.sentences || subtitleMode === 'hidden') return;

      const isLocked = lockedSentenceIndexRef.current !== null && elapsedSinceSeek < 500;
      const activeIdx = isLocked ? (lockedSentenceIndexRef.current as number) : currentSentenceIndex;
      const curSentence = currentVideo.sentences[activeIdx];

      if (curSentence) {
        if (elapsedSinceSeek >= 250) {
          const sentenceEndThreshold = Math.max(curSentence.start + 0.2, curSentence.end - 0.15);
          if (time >= sentenceEndThreshold) {
            if (loopWaitTimerRef.current) return;
            if (repeatMode === 'all') {
              if (repeatCount === 0) {
                if (!scheduleLoopContinue(curSentence.start, activeIdx))
                  performSeek(curSentence.start, activeIdx);
                return;
              } else {
                const nextCount = sentenceRepeatCounterRef.current + 1;
                if (nextCount < repeatCount) {
                  sentenceRepeatCounterRef.current = nextCount;
                  if (!scheduleLoopContinue(curSentence.start, activeIdx))
                    performSeek(curSentence.start, activeIdx);
                  return;
                } else {
                  sentenceRepeatCounterRef.current = 0;
                  if (activeIdx < currentVideo.sentences.length - 1) {
                    const nextIdx = activeIdx + 1;
                    handleJumpToSentence(nextIdx);
                    return;
                  } else {
                    handleVideoCompletion();
                    return;
                  }
                }
              }
            }
          }
        }

        if (repeatMode === 'off') {
          if (!isLocked) {
            lockedSentenceIndexRef.current = null;
            const matchingIdx = findSentenceIndexByTime(currentVideo.sentences, time);
            if (matchingIdx !== -1 && matchingIdx !== currentSentenceIndex) {
              setCurrentSentenceIndex(matchingIdx);
            }
          }
        }
      }
    },
    [
      currentVideo, activeScreenRef, isReaderModalVisibleRef, readerSourceRef,
      loopyReaderModalRef, setAudiobookHistory, handleVideoCompletion, isAbActive,
      pointA, pointB, performSeek, currentSentenceIndex, repeatMode, repeatCount,
      handleJumpToSentence, scheduleLoopContinue, currentTimeRef, loopWaitTimerRef,
      sentenceRepeatCounterRef, hasSegments, handleNoSubLoopTimeUpdate, subtitleMode,
    ]
  );

  const sentenceNav = usePlayerSentenceNav({
    currentVideo, currentTime, currentSentenceIndex, hasSubtitles, isAbActive,
    pointA, pointB, setPointA, setPointB, setIsAbActive, setAbBadge, repeatMode, setRepeatMode,
    sentenceRepeatCounterRef, noSubLoopRangeRef, activateNoSubLoopAt, performSeek, handleJumpToSentence, setCurrentVideo,
    setStatus, currentTimeRef, setIsPlaying,
    rewindThresholdSeconds: settings.rewindThresholdSeconds ?? 0.8,
    mediaSeekSeconds: settings.mediaSeekSeconds ?? 3,
  });

  const setSubtitleModeAndPersist = useCallback((updater: SubtitleMode | ((prev: SubtitleMode) => SubtitleMode)) => {
    setSubtitleMode((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      onUpdateSettings?.({ subtitleMode: next });
      return next;
    });
  }, [onUpdateSettings]);

  const handleCycleSubtitleMode = useCallback(() => {
    setSubtitleMode((prev) => {
      const next = getNextSubtitleMode(prev);
      onUpdateSettings?.({ subtitleMode: next });
      return next;
    });
  }, [onUpdateSettings]);

  const handleSelectSubtitleMode = useCallback((mode: SubtitleMode) => {
    setSubtitleMode(mode);
    onUpdateSettings?.({ subtitleMode: mode });
  }, [onUpdateSettings]);
  const handleAdjustSpeed = useCallback((delta: number) => {
    setSpeed((prev) => Math.min(MAX_PLAYBACK_SPEED, Math.max(MIN_PLAYBACK_SPEED, Math.round((prev + delta) * 10) / 10)));
  }, []);
  const handleSetSpeed = useCallback((newSpeed: number) => {
    setSpeed(Math.min(MAX_PLAYBACK_SPEED, Math.max(MIN_PLAYBACK_SPEED, Math.round(newSpeed * 10) / 10)));
  }, []);

  const handlePlaybackError = useCallback(
    (_errorCode?: number) => {
      setStatus({
        text: '이 영상을 재생할 수 없어 다음 회차로 이동합니다',
        level: 'warning',
        autoDismissMs: 2600,
      });
      showHud('재생 오류', '이 영상을 재생할 수 없어 다음 회차로 이동합니다');
      if (onSkipUnplayableQueueItem) {
        return onSkipUnplayableQueueItem();
      }
      return advanceQueue();
    },
    [setStatus, showHud, onSkipUnplayableQueueItem, advanceQueue]
  );

  return {
    currentTime,
    setCurrentTime,
    currentTimeRef,
    seekTime,
    setSeekTime,
    isPlaying,
    setIsPlaying,
    handleTogglePlay,
    currentSentenceIndex,
    setCurrentSentenceIndex,
    isPlayerFullscreen,
    setIsPlayerFullscreen,
    subtitleMode,
    setSubtitleMode: setSubtitleModeAndPersist,
    speed,
    setSpeed,
    hasEverOpenedPlayer,
    setHasEverOpenedPlayer,
    performSeek,
    handleTimeUpdate,
    handleVideoCompletion,
    handlePlayerStateChange,
    handlePlaybackError,
    handleJumpToSentence,
    handleSeekToTime,
    handleReplayCurrent: sentenceNav.handleReplayCurrent,
    handlePrevSentence: sentenceNav.handlePrevSentence,
    handlePrevSectionOrStart: sentenceNav.handlePrevSectionOrStart,
    handleEnableRepeat: sentenceNav.handleEnableRepeat,
    handleNextSentence: sentenceNav.handleNextSentence,
    handleAdjustSpeed,
    handleSetSpeed,
    handleCycleSubtitleMode,
    handleSelectSubtitleMode,
    hasSubtitles,
  };
}
