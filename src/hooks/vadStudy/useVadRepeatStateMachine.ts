import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { VadSegment } from '../../../modules/speater-vad/src';
import type { RepeatPauseMode } from '../../services/vadService';
import { findBestLockSegmentIndex } from './segmentMath';
import { SEGMENT_LOOP_DEBOUNCE_MS } from './types';

interface UseVadRepeatStateMachineArgs {
  studyModeActive: boolean;
  segments: VadSegment[];
  currentTimeSec: number;
  isPlaying: boolean;
  isBuffering: boolean;
  playbackRate: number;
  vadRepeatPause: RepeatPauseMode;
  getLivePositionSec: () => number;
  seekExact: (sec: number) => Promise<void>;
  onSeekSnap: (sec: number) => void;
  pausePlayback: () => void;
  resumePlayback: () => void;
  onClearAbLoopForSegmentRepeat: () => void;
  lockedSegmentIdxRef: React.MutableRefObject<number>;
  latestTimeRef: React.MutableRefObject<number>;
  navSeekLockUntilMsRef: React.MutableRefObject<number>;
}

const FALLBACK_REPEAT_WINDOW_SEC = 5;

function buildFallbackRepeatSegment(anchorSec: number): VadSegment {
  const safeAnchor = Math.max(0, Number.isFinite(anchorSec) ? anchorSec : 0);
  const start = Math.max(0, safeAnchor - FALLBACK_REPEAT_WINDOW_SEC);
  const end =
    start === 0 ? Math.max(FALLBACK_REPEAT_WINDOW_SEC, safeAnchor) : safeAnchor;
  return { id: 'fallback_5s', start, end };
}

export function useVadRepeatStateMachine({
  studyModeActive,
  segments,
  currentTimeSec,
  isPlaying,
  isBuffering,
  playbackRate,
  vadRepeatPause,
  getLivePositionSec,
  seekExact,
  onSeekSnap,
  pausePlayback,
  resumePlayback,
  onClearAbLoopForSegmentRepeat,
  lockedSegmentIdxRef,
  latestTimeRef,
  navSeekLockUntilMsRef,
}: UseVadRepeatStateMachineArgs) {
  const [segmentRepeatEnabled, setSegmentRepeatEnabled] = useState(false);
  const [isRepeatPauseWaiting, setIsRepeatPauseWaiting] = useState(false);

  const lastSegLoopSeekAtRef = useRef<number>(0);
  const isLoopSeekingRef = useRef(false);
  const loopSeekPromisePendingRef = useRef(false);
  const loopSeekTargetEndRef = useRef(0);
  const loopSeekTargetStartRef = useRef(0);
  const loopSeekClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const repeatPauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boundaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRepeatPausedRef = useRef(false);
  const repeatPauseGenerationRef = useRef(0);
  const segmentRepeatActiveRef = useRef(false);
  const fallbackRepeatSegRef = useRef<VadSegment | null>(null);

  const getLivePositionSecRef = useRef(getLivePositionSec);
  useLayoutEffect(() => {
    getLivePositionSecRef.current = getLivePositionSec;
  }, [getLivePositionSec]);
  const prevIsPlayingRef = useRef(isPlaying);

  const clearBoundaryTimer = useCallback(() => {
    if (boundaryTimerRef.current) {
      clearTimeout(boundaryTimerRef.current);
      boundaryTimerRef.current = null;
    }
  }, []);

  const clearLoopSeekGuard = useCallback(() => {
    if (loopSeekClearTimerRef.current) {
      clearTimeout(loopSeekClearTimerRef.current);
      loopSeekClearTimerRef.current = null;
    }
    loopSeekPromisePendingRef.current = false;
    isLoopSeekingRef.current = false;
  }, []);

  const cancelRepeatPause = useCallback(() => {
    repeatPauseGenerationRef.current += 1;
    clearBoundaryTimer();
    if (repeatPauseTimerRef.current) {
      clearTimeout(repeatPauseTimerRef.current);
      repeatPauseTimerRef.current = null;
    }
    if (isRepeatPausedRef.current) {
      isRepeatPausedRef.current = false;
      setIsRepeatPauseWaiting(false);
    }
    clearLoopSeekGuard();
  }, [clearBoundaryTimer, clearLoopSeekGuard]);

  const segmentRepeatActive = studyModeActive && segmentRepeatEnabled;
  useLayoutEffect(() => {
    segmentRepeatActiveRef.current = segmentRepeatActive;
  }, [segmentRepeatActive]);

  useEffect(() => () => cancelRepeatPause(), [cancelRepeatPause]);

  useEffect(() => {
    if (!studyModeActive || !segmentRepeatEnabled) {
      fallbackRepeatSegRef.current = null;
      if (isRepeatPausedRef.current) {
        cancelRepeatPause();
      }
    }
  }, [studyModeActive, segmentRepeatEnabled, cancelRepeatPause]);

  useEffect(() => {
    if (vadRepeatPause !== 'auto') {
      cancelRepeatPause();
    }
  }, [vadRepeatPause, cancelRepeatPause]);

  // If the user resumes playback manually (UI or Lock Screen) during auto-repeat pause, cancel timer
  useEffect(() => {
    const wasPlaying = prevIsPlayingRef.current;
    prevIsPlayingRef.current = isPlaying;
    if (!wasPlaying && isPlaying && isRepeatPausedRef.current) {
      cancelRepeatPause();
    }
  }, [isPlaying, cancelRepeatPause]);

  // Release loop seek guard once seek promise has settled and currentTimeSec lands near the target start
  useEffect(() => {
    if (
      isLoopSeekingRef.current &&
      !loopSeekPromisePendingRef.current &&
      currentTimeSec <= loopSeekTargetStartRef.current + 0.6
    ) {
      clearLoopSeekGuard();
    }
  }, [currentTimeSec, clearLoopSeekGuard]);

  const triggerSegmentRepeat = useCallback(
    (seg: VadSegment) => {
      const now = Date.now();
      if (now - lastSegLoopSeekAtRef.current <= SEGMENT_LOOP_DEBOUNCE_MS) {
        return;
      }
      lastSegLoopSeekAtRef.current = now;
      clearBoundaryTimer();

      if (vadRepeatPause === 'auto') {
        isRepeatPausedRef.current = true;
        setIsRepeatPauseWaiting(true);
        const gen = repeatPauseGenerationRef.current + 1;
        repeatPauseGenerationRef.current = gen;
        if (repeatPauseTimerRef.current) {
          clearTimeout(repeatPauseTimerRef.current);
          repeatPauseTimerRef.current = null;
        }

        pausePlayback();
        onSeekSnap(seg.start);
        void seekExact(seg.start);

        const segDurationSec = Math.max(0, seg.end - seg.start);
        const pauseMs = Math.max(1000, Math.round((segDurationSec + 1.0) * 1000));

        repeatPauseTimerRef.current = setTimeout(() => {
          repeatPauseTimerRef.current = null;
          void (async () => {
            try {
              if (Math.abs(latestTimeRef.current - seg.start) > 0.35) {
                onSeekSnap(seg.start);
                await seekExact(seg.start);
              }
              if (
                repeatPauseGenerationRef.current !== gen ||
                !isRepeatPausedRef.current ||
                !segmentRepeatActiveRef.current
              ) {
                return;
              }
              isRepeatPausedRef.current = false;
              setIsRepeatPauseWaiting(false);
              lastSegLoopSeekAtRef.current = Date.now();
              resumePlayback();
            } catch {
              if (repeatPauseGenerationRef.current === gen) {
                isRepeatPausedRef.current = false;
                setIsRepeatPauseWaiting(false);
              }
            }
          })();
        }, pauseMs);
        return;
      }

      isLoopSeekingRef.current = true;
      loopSeekPromisePendingRef.current = true;
      loopSeekTargetEndRef.current = seg.end;
      loopSeekTargetStartRef.current = seg.start;
      onSeekSnap(seg.start);
      if (loopSeekClearTimerRef.current) {
        clearTimeout(loopSeekClearTimerRef.current);
      }
      loopSeekClearTimerRef.current = setTimeout(() => {
        clearLoopSeekGuard();
      }, 1200);

      void seekExact(seg.start).finally(() => {
        loopSeekPromisePendingRef.current = false;
        if (latestTimeRef.current <= seg.start + 0.6) {
          clearLoopSeekGuard();
        } else {
          if (loopSeekClearTimerRef.current) {
            clearTimeout(loopSeekClearTimerRef.current);
          }
          loopSeekClearTimerRef.current = setTimeout(() => {
            clearLoopSeekGuard();
          }, 180);
        }
      });
    },
    [
      clearBoundaryTimer,
      clearLoopSeekGuard,
      latestTimeRef,
      onSeekSnap,
      pausePlayback,
      resumePlayback,
      seekExact,
      vadRepeatPause,
    ]
  );

  // Enforce single-segment repeat boundary when enabled (reactive + lookahead timer to avoid 150ms overshoot)
  useEffect(() => {
    clearBoundaryTimer();
    if (
      !studyModeActive ||
      !segmentRepeatEnabled ||
      !isPlaying ||
      isRepeatPausedRef.current ||
      isLoopSeekingRef.current ||
      Date.now() < navSeekLockUntilMsRef.current
    ) {
      return;
    }

    let seg: VadSegment | undefined;
    if (segments.length > 0) {
      fallbackRepeatSegRef.current = null;
      if (
        lockedSegmentIdxRef.current < 0 ||
        lockedSegmentIdxRef.current >= segments.length
      ) {
        lockedSegmentIdxRef.current = findBestLockSegmentIndex(
          segments,
          currentTimeSec
        );
      }
      seg = segments[lockedSegmentIdxRef.current];
    } else {
      if (!fallbackRepeatSegRef.current) {
        fallbackRepeatSegRef.current = buildFallbackRepeatSegment(currentTimeSec);
      }
      seg = fallbackRepeatSegRef.current;
    }
    if (!seg) return;

    // Reject stale audio ticks from distant segments while seeking or transitioning
    if (currentTimeSec < seg.start - 0.50 || currentTimeSec > seg.end + 1.20) {
      return;
    }

    const remainingAudioSec = seg.end - currentTimeSec;
    if (remainingAudioSec <= 0.025) {
      triggerSegmentRepeat(seg);
      return;
    }

    if (isBuffering) {
      return;
    }

    const safeRate = Math.max(0.25, playbackRate);
    const remainingMs = (remainingAudioSec / safeRate) * 1000;
    if (remainingMs <= 2000) {
      // Trigger ~35ms before predicted boundary so pause/seek lands right at seg.end instead of ~200ms after
      const delayMs = Math.max(0, Math.round(remainingMs - 35));
      const checkAndTrigger = () => {
        boundaryTimerRef.current = null;
        if (
          !segmentRepeatActiveRef.current ||
          isRepeatPausedRef.current ||
          isLoopSeekingRef.current
        ) {
          return;
        }
        const liveSec = getLivePositionSecRef.current();
        if (liveSec >= seg.end - 0.035) {
          triggerSegmentRepeat(seg);
          return;
        }
        const leftMs = ((seg.end - liveSec) / safeRate) * 1000;
        if (leftMs <= 1500) {
          boundaryTimerRef.current = setTimeout(
            checkAndTrigger,
            Math.max(8, Math.round(leftMs - 20))
          );
        }
      };
      boundaryTimerRef.current = setTimeout(checkAndTrigger, delayMs);
    }

    return () => {
      clearBoundaryTimer();
    };
  }, [
    studyModeActive,
    segmentRepeatEnabled,
    isPlaying,
    isBuffering,
    playbackRate,
    segments,
    currentTimeSec,
    clearBoundaryTimer,
    triggerSegmentRepeat,
    lockedSegmentIdxRef,
  ]);

  const toggleSegmentRepeat = useCallback(() => {
    cancelRepeatPause();
    if (!studyModeActive) {
      fallbackRepeatSegRef.current = null;
      setSegmentRepeatEnabled(false);
      return;
    }
    setSegmentRepeatEnabled((prev) => {
      const next = !prev;
      if (next) {
        onClearAbLoopForSegmentRepeat();
        const liveSec = getLivePositionSecRef.current();
        const anchorSec =
          Number.isFinite(liveSec) && liveSec >= 0 ? liveSec : latestTimeRef.current;
        if (segments.length > 0) {
          fallbackRepeatSegRef.current = null;
          lockedSegmentIdxRef.current = findBestLockSegmentIndex(
            segments,
            anchorSec
          );
        } else {
          lockedSegmentIdxRef.current = -1;
          fallbackRepeatSegRef.current = buildFallbackRepeatSegment(anchorSec);
        }
      } else {
        lockedSegmentIdxRef.current = -1;
        fallbackRepeatSegRef.current = null;
      }
      return next;
    });
  }, [
    cancelRepeatPause,
    studyModeActive,
    segments,
    onClearAbLoopForSegmentRepeat,
    lockedSegmentIdxRef,
    latestTimeRef,
  ]);

  const disableSegmentRepeat = useCallback(() => {
    cancelRepeatPause();
    setSegmentRepeatEnabled(false);
    lockedSegmentIdxRef.current = -1;
    fallbackRepeatSegRef.current = null;
  }, [cancelRepeatPause, lockedSegmentIdxRef]);

  const syncLockAfterExternalSeek = useCallback(
    (targetSec: number) => {
      cancelRepeatPause();
      navSeekLockUntilMsRef.current = Date.now() + 850;
      latestTimeRef.current = targetSec;
      if (!segmentRepeatEnabled) return;
      if (segments.length > 0) {
        fallbackRepeatSegRef.current = null;
        lockedSegmentIdxRef.current = findBestLockSegmentIndex(segments, targetSec);
      } else {
        const safeStart = Math.max(0, Number.isFinite(targetSec) ? targetSec : 0);
        fallbackRepeatSegRef.current = {
          id: 'fallback_5s',
          start: safeStart,
          end: safeStart + FALLBACK_REPEAT_WINDOW_SEC,
        };
      }
    },
    [cancelRepeatPause, segmentRepeatEnabled, segments, lockedSegmentIdxRef, latestTimeRef, navSeekLockUntilMsRef]
  );

  return {
    segmentRepeatEnabled,
    setSegmentRepeatEnabled,
    isRepeatPauseWaiting,
    cancelRepeatPause,
    triggerSegmentRepeat,
    toggleSegmentRepeat,
    disableSegmentRepeat,
    syncLockAfterExternalSeek,
    clearBoundaryTimer,
    clearLoopSeekGuard,
  };
}
