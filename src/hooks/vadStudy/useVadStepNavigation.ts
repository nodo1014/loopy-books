import { useCallback, useEffect } from 'react';

import type { VadSegment } from '../../../modules/speater-vad/src';
import { findSegmentIndexAtTime } from './segmentMath';
import { RESTART_ANCHOR_TTL_MS, REWIND_THRESHOLD_SEC } from './types';

interface UseVadStepNavigationArgs {
  segments: VadSegment[];
  currentTimeSec: number;
  latestTimeRef: React.MutableRefObject<number>;
  lockedSegmentIdxRef: React.MutableRefObject<number>;
  restartAnchorRef: React.MutableRefObject<{
    targetTime: number;
    setAtMs: number;
  } | null>;
  navSeekLockUntilMsRef: React.MutableRefObject<number>;
  cancelRepeatPause: () => void;
  seekExact: (sec: number) => Promise<void>;
  onSeekSnap: (sec: number) => void;
}

export function useVadStepNavigation({
  segments,
  currentTimeSec,
  latestTimeRef,
  lockedSegmentIdxRef,
  restartAnchorRef,
  navSeekLockUntilMsRef,
  cancelRepeatPause,
  seekExact,
  onSeekSnap,
}: UseVadStepNavigationArgs) {
  // Clear restart anchor once playback settles near the anchor or TTL expires
  useEffect(() => {
    const anchor = restartAnchorRef.current;
    if (!anchor) return;
    if (
      Math.abs(currentTimeSec - anchor.targetTime) < 0.25 ||
      Date.now() - anchor.setAtMs > RESTART_ANCHOR_TTL_MS
    ) {
      restartAnchorRef.current = null;
    }
  }, [currentTimeSec, restartAnchorRef]);

  // Port of xpeater_audio AudioPlayerEngine+Subtitles moveToPreviousOrRestartSegment (0.8s rewind threshold + idempotent restartAnchor)
  const stepPreviousOrRestartSegment = useCallback(async () => {
    if (segments.length === 0) return;
    cancelRepeatPause();

    const anchor = restartAnchorRef.current;
    const useAnchor =
      anchor != null && Date.now() - anchor.setAtMs <= RESTART_ANCHOR_TTL_MS;
    const effectiveTime = useAnchor ? anchor.targetTime : latestTimeRef.current;

    const currentIdx = findSegmentIndexAtTime(segments, effectiveTime);
    if (currentIdx >= 0) {
      const cur = segments[currentIdx];
      if (!useAnchor && effectiveTime - cur.start > REWIND_THRESHOLD_SEC) {
        restartAnchorRef.current = {
          targetTime: cur.start,
          setAtMs: Date.now(),
        };
        lockedSegmentIdxRef.current = currentIdx;
        latestTimeRef.current = cur.start;
        navSeekLockUntilMsRef.current = Date.now() + 850;
        onSeekSnap(cur.start);
        await seekExact(cur.start);
      } else {
        const prevIdx = Math.max(0, currentIdx - 1);
        const prevSeg = segments[prevIdx];
        restartAnchorRef.current = {
          targetTime: prevSeg.start,
          setAtMs: Date.now(),
        };
        lockedSegmentIdxRef.current = prevIdx;
        latestTimeRef.current = prevSeg.start;
        navSeekLockUntilMsRef.current = Date.now() + 850;
        onSeekSnap(prevSeg.start);
        await seekExact(prevSeg.start);
      }
      return;
    }

    // In a silence gap: locate most recent started segment before effectiveTime
    let prevStartedIdx = -1;
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      if (segments[i].start <= effectiveTime - 0.05) {
        prevStartedIdx = i;
        break;
      }
    }

    if (prevStartedIdx < 0) {
      restartAnchorRef.current = null;
      lockedSegmentIdxRef.current = 0;
      latestTimeRef.current = 0;
      navSeekLockUntilMsRef.current = Date.now() + 850;
      onSeekSnap(0);
      await seekExact(0);
      return;
    }

    const seg = segments[prevStartedIdx];
    if (!useAnchor && effectiveTime - seg.start > REWIND_THRESHOLD_SEC) {
      restartAnchorRef.current = {
        targetTime: seg.start,
        setAtMs: Date.now(),
      };
      lockedSegmentIdxRef.current = prevStartedIdx;
      latestTimeRef.current = seg.start;
      navSeekLockUntilMsRef.current = Date.now() + 850;
      onSeekSnap(seg.start);
      await seekExact(seg.start);
    } else {
      const prevIdx = Math.max(0, prevStartedIdx - 1);
      const targetSeg = segments[prevIdx];
      restartAnchorRef.current = {
        targetTime: targetSeg.start,
        setAtMs: Date.now(),
      };
      lockedSegmentIdxRef.current = prevIdx;
      latestTimeRef.current = targetSeg.start;
      navSeekLockUntilMsRef.current = Date.now() + 850;
      onSeekSnap(targetSeg.start);
      await seekExact(targetSeg.start);
    }
  }, [
    segments,
    seekExact,
    onSeekSnap,
    cancelRepeatPause,
    restartAnchorRef,
    lockedSegmentIdxRef,
    latestTimeRef,
    navSeekLockUntilMsRef,
  ]);

  // Port of xpeater_audio moveToNextSegment
  const stepNextSegment = useCallback(async () => {
    if (segments.length === 0) return;
    cancelRepeatPause();
    restartAnchorRef.current = null;
    const nowTime = latestTimeRef.current;

    for (let i = 0; i < segments.length; i += 1) {
      if (segments[i].start > nowTime + 0.03) {
        lockedSegmentIdxRef.current = i;
        latestTimeRef.current = segments[i].start;
        navSeekLockUntilMsRef.current = Date.now() + 850;
        onSeekSnap(segments[i].start);
        await seekExact(segments[i].start);
        return;
      }
    }
  }, [
    segments,
    seekExact,
    onSeekSnap,
    cancelRepeatPause,
    restartAnchorRef,
    latestTimeRef,
    lockedSegmentIdxRef,
    navSeekLockUntilMsRef,
  ]);

  return {
    stepPreviousOrRestartSegment,
    stepNextSegment,
  };
}
