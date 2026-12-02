import { useState, useRef, useCallback, useEffect } from 'react';
import * as Haptics from 'expo-haptics';
import {
  PlayerLoopMode,
  RepeatMode,
  SavedLoop,
  AppSettings,
  Sentence,
  PlayerQueueState,
  AppScreen,
  VideoData,
} from '../../types';
import { StorageService } from '../../services/storage';
import { formatTime, findSentenceIndexByTime } from '../../data/videos';
import { cleanSubtitleText } from '../../core/sentenceSplitter';
import { YouTubeService } from '../../services/youtube';
import { ThumbnailService } from '../../services/thumbnailService';
import {
  LoopTimeRange,
  hasVideoSegments,
  computeBackwardLoopRange,
  computeForwardLoopRange,
} from '../../core/noSubLoopRange';

interface UsePlayerLoopEngineProps {
  currentVideo: VideoData;
  currentTimeRef: React.MutableRefObject<number>;
  performSeek: (targetTime: number, targetSentenceIdx?: number) => void;
  setIsPlaying: (playing: boolean) => void;
  settings: AppSettings;
  showHud: (title: string, subtitle?: string) => void;
  setStatus: (status: any) => void;
  setSavedLoops: React.Dispatch<React.SetStateAction<SavedLoop[]>>;
  activeQueueRef: React.MutableRefObject<PlayerQueueState | null>;
  setActiveQueue: (queue: PlayerQueueState | null) => void;
  activeScreen: AppScreen;
  browserRef: React.RefObject<any>;
  browserReaderSentences: Sentence[];
  hasSubtitles: boolean;
  onSelectVideoById: (
    youtubeId: string,
    meta?: any,
    openPlayer?: boolean,
    startAt?: number,
    autoPlay?: boolean
  ) => void;
}

export function usePlayerLoopEngine({
  currentVideo,
  currentTimeRef,
  performSeek,
  setIsPlaying,
  settings,
  showHud,
  setStatus,
  setSavedLoops,
  activeQueueRef,
  setActiveQueue,
  activeScreen,
  browserRef,
  browserReaderSentences,
  hasSubtitles,
  onSelectVideoById,
}: UsePlayerLoopEngineProps) {
  // ⭐️ 플레이어 전용 곡 반복 모드 (전체 순차 재생(기본) ↔ 1곡 100회 반복 ↔ 셔플)
  const [playerLoopMode, setPlayerLoopMode] = useState<PlayerLoopMode>('all');
  const [playerRemainingLoops, setPlayerRemainingLoops] = useState<number>(0);

  // Repeat & Subtitle Settings
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => settings?.repeatMode || 'off');
  const [prevSettingsRepeatMode, setPrevSettingsRepeatMode] = useState<RepeatMode | undefined>(settings?.repeatMode);
  if (settings?.repeatMode !== undefined && settings.repeatMode !== prevSettingsRepeatMode) {
    setPrevSettingsRepeatMode(settings.repeatMode);
    setRepeatMode(settings.repeatMode);
  }

  const [repeatCount, setRepeatCount] = useState<number>(() => settings?.repeatCount ?? 5);
  const [prevSettingsCount, setPrevSettingsCount] = useState<number | undefined>(settings?.repeatCount);

  if (settings?.repeatCount !== undefined && settings.repeatCount !== prevSettingsCount) {
    setPrevSettingsCount(settings.repeatCount);
    setRepeatCount(settings.repeatCount);
  }

  // A-B Loop & Quick Loop Points
  const [pointA, setPointA] = useState<number | null>(null);
  const [pointB, setPointB] = useState<number | null>(null);
  const [isAbActive, setIsAbActive] = useState<boolean>(false);
  const [abBadge, setAbBadge] = useState<string | null>(null);
  const [quickLoopSeconds, setQuickLoopSeconds] = useState<3 | 5 | null>(null);
  const videoKey = `${currentVideo.id}::${currentVideo.youtubeId || ''}`;
  const [prevVideoKey, setPrevVideoKey] = useState(videoKey);
  if (videoKey !== prevVideoKey) {
    setPrevVideoKey(videoKey);
    if (quickLoopSeconds !== null) {
      setQuickLoopSeconds(null);
    }
  }

  const sentenceRepeatCounterRef = useRef<number>(0);
  const lastLoopRepeatTimestampRef = useRef<number>(0);
  const loopWaitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noSubLoopRangeRef = useRef<LoopTimeRange | null>(null);

  const hasSegments = hasVideoSegments(currentVideo, hasSubtitles);
  const noSubIntervalSec = settings.mediaSeekSeconds ?? 3;

  const activateNoSubLoopAt = useCallback(
    (targetTime?: number, direction: 'backward' | 'forward' = 'backward'): LoopTimeRange => {
      const baseTime = targetTime ?? currentTimeRef.current;
      const dur = currentVideo.durationSeconds || 0;
      const range =
        direction === 'backward'
          ? computeBackwardLoopRange(baseTime, noSubIntervalSec, dur)
          : computeForwardLoopRange(baseTime, noSubIntervalSec, dur);
      noSubLoopRangeRef.current = range;
      sentenceRepeatCounterRef.current = 0;
      return range;
    },
    [currentTimeRef, currentVideo.durationSeconds, noSubIntervalSec]
  );

  // 영상 변경, 자막/VAD 로드, 반복 해제 시 자막없는 구간반복 범위 초기화
  useEffect(() => {
    noSubLoopRangeRef.current = null;
  }, [currentVideo.id, currentVideo.youtubeId]);

  useEffect(() => {
    if (hasSegments || repeatMode === 'off') {
      noSubLoopRangeRef.current = null;
    }
  }, [hasSegments, repeatMode]);

  // ⭐️ 구간(문장/A-B) 반복 "재생 후 대기시간" 제어기
  const clearLoopWaitTimer = useCallback(() => {
    if (loopWaitTimerRef.current) {
      clearTimeout(loopWaitTimerRef.current);
      loopWaitTimerRef.current = null;
    }
  }, []);

  const scheduleLoopContinue = useCallback(
    (startAt: number, targetSentenceIdx?: number) => {
      const waitSec = settings.loopPostWaitSeconds ?? 0;
      if (waitSec <= 0) return false;
      if (loopWaitTimerRef.current) return true;
      setIsPlaying(false);
      loopWaitTimerRef.current = setTimeout(() => {
        loopWaitTimerRef.current = null;
        performSeek(startAt, targetSentenceIdx);
        setIsPlaying(true);
      }, waitSec * 1000);
      return true;
    },
    [settings.loopPostWaitSeconds, performSeek, setIsPlaying]
  );

  useEffect(() => () => clearLoopWaitTimer(), [clearLoopWaitTimer]);

  // ⭐️ 영상/곡 전체 반복(10회/100회) 공통 대기시간 적용
  const restartFullPlaybackWithWait = useCallback(() => {
    performSeek(0, 0);
    const waitSec = settings.loopPostWaitSeconds ?? 0;
    clearLoopWaitTimer();
    if (waitSec <= 0) {
      setIsPlaying(true);
      return;
    }
    setIsPlaying(false);
    loopWaitTimerRef.current = setTimeout(() => {
      loopWaitTimerRef.current = null;
      setIsPlaying(true);
    }, waitSec * 1000);
  }, [performSeek, clearLoopWaitTimer, settings.loopPostWaitSeconds, setIsPlaying]);

  // ⭐️ 곡 반복 모드 토글: 버튼 아이콘/뱃지 변화 + 햅틱으로만 직관적 전달 (화면 배너 일체 금지)
  const handleCyclePlayerLoopMode = useCallback(() => {
    setPlayerLoopMode((prev) => {
      if (prev === 'all') {
        setPlayerRemainingLoops(100);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        return '100x';
      }
      if (prev === '100x') {
        setPlayerRemainingLoops(0);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        const queue = activeQueueRef.current;
        if (queue && queue.items.length > 1) {
          const current = queue.items[queue.index] || queue.items[0];
          const rest = queue.items.filter((_, i) => i !== queue.index);
          const shuffled = [...rest].sort(() => Math.random() - 0.5);
          setActiveQueue({ ...queue, items: [current, ...shuffled], index: 0 });
        }
        return 'shuffle';
      }
      setPlayerRemainingLoops(0);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      return 'all';
    });
  }, [activeQueueRef, setActiveQueue]);

  const handleResetPlayerLoopMode = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPlayerLoopMode('all');
    setPlayerRemainingLoops(0);
  }, []);

  // 퀵루프 (이전 3초 / 이전 5초 즉시 반복) 토글
  const handleToggleQuickLoop = useCallback(
    (seconds: 3 | 5) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      clearLoopWaitTimer();
      noSubLoopRangeRef.current = null;

      if (quickLoopSeconds === seconds && isAbActive) {
        setQuickLoopSeconds(null);
        setPointA(null);
        setPointB(null);
        setIsAbActive(false);
        setAbBadge(null);
        return;
      }

      const curTime = currentTimeRef.current;
      const dur = currentVideo.durationSeconds || 0;
      const end =
        curTime >= 0.5
          ? dur > 0
            ? Math.min(dur, curTime)
            : curTime
          : dur > 0
          ? Math.min(dur, seconds)
          : seconds;
      const start = Math.max(0, end - seconds);
      const safeEnd = Math.max(start + 0.3, end);

      setQuickLoopSeconds(seconds);
      setPointA(start);
      setPointB(safeEnd);
      setIsAbActive(true);
      setAbBadge(`-${seconds}s`);
      performSeek(start);
      setIsPlaying(true);
    },
    [
      quickLoopSeconds,
      isAbActive,
      clearLoopWaitTimer,
      currentTimeRef,
      currentVideo.durationSeconds,
      performSeek,
      setIsPlaying,
    ]
  );

  // 퀵루프 순환 (끄기 -> -3초 -> -5초 -> 끄기)
  const handleCycleQuickLoop = useCallback(() => {
    if (quickLoopSeconds === null) {
      handleToggleQuickLoop(3);
    } else if (quickLoopSeconds === 3) {
      handleToggleQuickLoop(5);
    } else {
      handleToggleQuickLoop(5); // OFF
    }
  }, [quickLoopSeconds, handleToggleQuickLoop]);

  // A-B 구간 설정 토글
  const handleToggleAb = useCallback(() => {
    const curTime = currentTimeRef.current;
    if (quickLoopSeconds !== null) {
      clearLoopWaitTimer();
      setQuickLoopSeconds(null);
      setPointA(curTime);
      setPointB(null);
      setIsAbActive(false);
      setAbBadge('A');
      return;
    }
    if (pointA === null) {
      setPointA(curTime);
      setPointB(null);
      setIsAbActive(false);
      setAbBadge('A');
    } else if (pointB === null) {
      noSubLoopRangeRef.current = null;
      const end = curTime > pointA ? curTime : pointA + 3.0;
      setPointB(end);
      setIsAbActive(true);
      setAbBadge('AB');
      performSeek(pointA);

      const now = new Date();
      const yy = String(now.getFullYear()).slice(-2);
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const hh = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      const dateStr = `${yy}.${mm}.${dd} ${hh}:${min}`;

      const firstSentenceInLoop = currentVideo.sentences?.find(
        (s) => (s.end > pointA && s.start < end) || (s.start >= pointA && s.start <= end)
      );
      const firstSubtitle = firstSentenceInLoop?.text
        ? cleanSubtitleText(firstSentenceInLoop.text).trim()
        : '';
      const loopTitle = firstSubtitle || `${currentVideo.title} [A-B]`;
      const loopText =
        firstSubtitle || `${formatTime(pointA)} ~ ${formatTime(end)} 집중 반복 구간 (자막 미지원)`;

      const targetVid = currentVideo.youtubeId || currentVideo.id;
      const initialThumb = YouTubeService.getTimeframeThumbnail(
        targetVid,
        pointA,
        currentVideo.durationSeconds
      );

      StorageService.saveLoop({
        title: loopTitle,
        videoTitle: currentVideo.title,
        videoId: targetVid,
        channel: currentVideo.channel,
        thumb: initialThumb,
        url: currentVideo.url,
        streamUrl: currentVideo.streamUrl || currentVideo.localUri,
        start: pointA,
        end: end,
        label: `${formatTime(pointA)} - ${formatTime(end)} (${(end - pointA).toFixed(1)}s)`,
        text: loopText,
        createdAt: dateStr,
      }).then((updated) => {
        setSavedLoops(updated);
        if (targetVid) {
          ThumbnailService.captureExactFrame(targetVid, pointA, currentVideo.durationSeconds, currentVideo.localUri || currentVideo.streamUrl)
            .then((exactThumb) => {
              if (exactThumb && exactThumb !== initialThumb) {
                const targetId = updated[0]?.id;
                if (targetId) {
                  StorageService.updateSavedLoopThumb(targetId, exactThumb).then(setSavedLoops);
                }
              }
            })
            .catch(() => {});
        }
      });
    } else {
      clearLoopWaitTimer();
      setPointA(null);
      setPointB(null);
      setIsAbActive(false);
      setAbBadge(null);
      setQuickLoopSeconds(null);
    }
  }, [pointA, pointB, quickLoopSeconds, currentTimeRef, currentVideo, setSavedLoops, clearLoopWaitTimer, performSeek]);

  // 자막 없는 미디어 자동 구간반복 활성화 헬퍼 (현 시간 기준 -설정시간 부터 반복)
  const activateRepeatRangeFromCurrent = useCallback(
    (curTime: number) => {
      if (activeScreen === 'browser' && browserRef.current) {
        const sentences = browserReaderSentences;
        if (sentences && sentences.length > 0) {
          const curIdx = findSentenceIndexByTime(sentences, curTime);
          const target = curIdx >= 0 ? sentences[curIdx] : sentences[0];
          if (target) {
            browserRef.current.seekTo?.(target.start);
            browserRef.current.setSentenceLoop?.(target.start, target.end);
          }
        } else {
          const range = computeBackwardLoopRange(curTime, noSubIntervalSec, 0);
          browserRef.current.seekTo?.(range.start);
          browserRef.current.setSentenceLoop?.(range.start, range.end);
        }
        return;
      }

      if (!hasSegments) {
        const range = activateNoSubLoopAt(curTime, 'backward');
        performSeek(range.start);
      }
    },
    [
      activeScreen,
      browserRef,
      browserReaderSentences,
      hasSegments,
      noSubIntervalSec,
      activateNoSubLoopAt,
      performSeek,
    ]
  );

  // 문장/구간 반복 모드 2단계 토글 (off <-> all)
  const handleToggleRepeat = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sentenceRepeatCounterRef.current = 0;
    const curTime = currentTimeRef.current;
    const next: RepeatMode = repeatMode === 'off' ? 'all' : 'off';

    setRepeatMode(next);
    StorageService.saveSettings({ repeatMode: next }).catch(() => {});

    if (next === 'off') {
      clearLoopWaitTimer();
      noSubLoopRangeRef.current = null;
      if (activeScreen === 'browser' && browserRef.current) {
        browserRef.current.setSentenceLoop?.(undefined, undefined);
      }
      return;
    }

    activateRepeatRangeFromCurrent(curTime);
  }, [
    repeatMode,
    currentTimeRef,
    setRepeatMode,
    clearLoopWaitTimer,
    activeScreen,
    browserRef,
    activateRepeatRangeFromCurrent,
  ]);

  const handleCycleRepeatCount = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    // ⭐️ 구간 반복 횟수 3단계 순환: 2회 -> 5회 -> 무한(0) -> 2회
    const countSequence = [2, 5, 0];
    const currentIdx = countSequence.indexOf(repeatCount);
    const nextCount = currentIdx === -1 ? 2 : countSequence[(currentIdx + 1) % countSequence.length];

    setRepeatCount(nextCount);
    sentenceRepeatCounterRef.current = 0;
    if (repeatMode === 'off') {
      const nextMode: RepeatMode = 'all';
      setRepeatMode(nextMode);
      StorageService.saveSettings({ repeatCount: nextCount, repeatMode: nextMode }).catch(() => {});
      activateRepeatRangeFromCurrent(currentTimeRef.current);
    } else {
      StorageService.saveSettings({ repeatCount: nextCount }).catch(() => {});
    }
  }, [repeatCount, repeatMode, setRepeatMode, activateRepeatRangeFromCurrent, currentTimeRef]);

  const handleNoSubLoopTimeUpdate = useCallback(
    (time: number, elapsedSinceSeek: number, onComplete: () => void): boolean => {
      if (repeatMode !== 'all' || hasSegments) return false;
      const range = noSubLoopRangeRef.current ?? activateNoSubLoopAt(time, 'backward');
      if (elapsedSinceSeek < 250) return false;
      const endThreshold = Math.max(range.start + 0.2, range.end - 0.15);
      if (time < endThreshold) return false;
      if (loopWaitTimerRef.current) return true;

      if (repeatCount === 0) {
        if (!scheduleLoopContinue(range.start)) performSeek(range.start);
        return true;
      }

      const nextCount = sentenceRepeatCounterRef.current + 1;
      if (nextCount < repeatCount) {
        sentenceRepeatCounterRef.current = nextCount;
        if (!scheduleLoopContinue(range.start)) performSeek(range.start);
        return true;
      }

      sentenceRepeatCounterRef.current = 0;
      const dur = currentVideo.durationSeconds || 0;
      if (dur > 0 && range.end >= dur - 0.35) {
        onComplete();
        return true;
      }
      const nextRange = activateNoSubLoopAt(range.end, 'forward');
      if (!scheduleLoopContinue(nextRange.start)) performSeek(nextRange.start);
      return true;
    },
    [
      repeatMode,
      hasSegments,
      activateNoSubLoopAt,
      repeatCount,
      scheduleLoopContinue,
      performSeek,
      currentVideo.durationSeconds,
    ]
  );

  const handleSelectRepeatCount = useCallback((count: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setRepeatCount(count);
    sentenceRepeatCounterRef.current = 0;
    StorageService.saveSettings({ repeatCount: count }).catch(() => {});
  }, []);

  const handlePlayLoop = useCallback(
    (loop: SavedLoop) => {
      const vid = loop.videoId || currentVideo.youtubeId || currentVideo.id;
      setPointA(loop.start);
      setPointB(loop.end);
      setIsAbActive(true);
      setAbBadge('AB');
      const hasMeta = Boolean(loop.videoTitle || loop.title || loop.channel || loop.thumb);
      onSelectVideoById(
        vid,
        hasMeta
          ? {
              title: loop.videoTitle || loop.title,
              channel: loop.channel,
              thumb: loop.thumb,
            }
          : undefined,
        true,
        loop.start
      );
    },
    [currentVideo.youtubeId, currentVideo.id, onSelectVideoById]
  );

  return {
    playerLoopMode,
    setPlayerLoopMode,
    playerRemainingLoops,
    setPlayerRemainingLoops,
    repeatMode,
    setRepeatMode,
    repeatCount,
    setRepeatCount,
    pointA,
    setPointA,
    pointB,
    setPointB,
    isAbActive,
    setIsAbActive,
    abBadge,
    setAbBadge,
    quickLoopSeconds,
    setQuickLoopSeconds,
    sentenceRepeatCounterRef,
    lastLoopRepeatTimestampRef,
    loopWaitTimerRef,
    noSubLoopRangeRef,
    hasSegments,
    activateNoSubLoopAt,
    handleNoSubLoopTimeUpdate,
    clearLoopWaitTimer,
    scheduleLoopContinue,
    restartFullPlaybackWithWait,
    handleCyclePlayerLoopMode,
    handleResetPlayerLoopMode,
    handleToggleQuickLoop,
    handleCycleQuickLoop,
    handleToggleAb,
    handleToggleRepeat,
    handleCycleRepeatCount,
    handleSelectRepeatCount,
    handlePlayLoop,
  };
}
