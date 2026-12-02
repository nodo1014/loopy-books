import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';

import { setChannelStudyMode } from '../../db/storage';
import type {
  UseVadStudyControllerArgs,
  VadStudyControllerResult,
} from './types';
import { useVadPipeline } from './useVadPipeline';
import { useVadRepeatStateMachine } from './useVadRepeatStateMachine';
import { useVadStepNavigation } from './useVadStepNavigation';

export function useVadStudyController({
  currentEpisode,
  currentChannel,
  durationSec,
  currentTimeSec,
  isPlaying,
  isBuffering,
  playbackRate,
  isPro,
  vadSensitivity,
  vadTargetInterval,
  vadRepeatPause,
  getLivePositionSec,
  seekExact,
  onSeekSnap,
  pausePlayback,
  resumePlayback,
  onClearAbLoopForSegmentRepeat,
}: UseVadStudyControllerArgs): VadStudyControllerResult {
  const lockedSegmentIdxRef = useRef<number>(-1);
  const restartAnchorRef = useRef<{
    targetTime: number;
    setAtMs: number;
  } | null>(null);

  const navSeekLockUntilMsRef = useRef<number>(0);
  const latestTimeRef = useRef(currentTimeSec);
  useLayoutEffect(() => {
    if (Date.now() > navSeekLockUntilMsRef.current) {
      latestTimeRef.current = currentTimeSec;
    }
  }, [currentTimeSec]);

  const cancelRepeatPauseRef = useRef<() => void>(() => {});

  const handleEpisodeReset = useCallback(() => {
    cancelRepeatPauseRef.current();
    lockedSegmentIdxRef.current = -1;
    restartAnchorRef.current = null;
    navSeekLockUntilMsRef.current = 0;
  }, []);

  const pipeline = useVadPipeline({
    currentEpisode,
    currentChannel,
    durationSec,
    isPro,
    vadSensitivity,
    vadTargetInterval,
    onEpisodeReset: handleEpisodeReset,
  });

  const repeatState = useVadRepeatStateMachine({
    studyModeActive: pipeline.studyModeActive,
    segments: pipeline.segments,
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
  });

  useLayoutEffect(() => {
    cancelRepeatPauseRef.current = repeatState.cancelRepeatPause;
  }, [repeatState.cancelRepeatPause]);

  const stepNav = useVadStepNavigation({
    segments: pipeline.segments,
    currentTimeSec,
    latestTimeRef,
    lockedSegmentIdxRef,
    restartAnchorRef,
    navSeekLockUntilMsRef,
    cancelRepeatPause: repeatState.cancelRepeatPause,
    seekExact,
    onSeekSnap,
  });

  const { studyModeEnabled, setStudyModeEnabled } = pipeline;
  const { cancelRepeatPause, setSegmentRepeatEnabled } = repeatState;

  const toggleStudyMode = useCallback((): boolean => {
    if (!isPro || !currentEpisode) {
      return false;
    }
    const next = !studyModeEnabled;
    const channelTarget = currentChannel ?? currentEpisode.channelId;
    setChannelStudyMode(channelTarget, next);
    setStudyModeEnabled(next);
    if (!next) {
      cancelRepeatPause();
      setSegmentRepeatEnabled(false);
    }
    return true;
  }, [
    isPro,
    currentEpisode,
    currentChannel,
    studyModeEnabled,
    setStudyModeEnabled,
    cancelRepeatPause,
    setSegmentRepeatEnabled,
  ]);

  return useMemo(
    () => ({
      studyModeEnabled: pipeline.studyModeEnabled,
      studyModeActive: pipeline.studyModeActive,
      vadStatus: pipeline.vadStatus,
      vadProgress: pipeline.vadProgress,
      vadError: pipeline.vadError,
      vadMediaKey: pipeline.currentMediaKey,
      segments: pipeline.segments,
      segmentRepeatEnabled: repeatState.segmentRepeatEnabled,
      isRepeatPauseWaiting: repeatState.isRepeatPauseWaiting,
      cancelRepeatPause: repeatState.cancelRepeatPause,
      toggleStudyMode,
      toggleSegmentRepeat: repeatState.toggleSegmentRepeat,
      disableSegmentRepeat: repeatState.disableSegmentRepeat,
      syncLockAfterExternalSeek: repeatState.syncLockAfterExternalSeek,
      stepPreviousOrRestartSegment: stepNav.stepPreviousOrRestartSegment,
      stepNextSegment: stepNav.stepNextSegment,
    }),
    [
      pipeline.studyModeEnabled,
      pipeline.studyModeActive,
      pipeline.vadStatus,
      pipeline.vadProgress,
      pipeline.vadError,
      pipeline.currentMediaKey,
      pipeline.segments,
      repeatState.segmentRepeatEnabled,
      repeatState.isRepeatPauseWaiting,
      repeatState.cancelRepeatPause,
      toggleStudyMode,
      repeatState.toggleSegmentRepeat,
      repeatState.disableSegmentRepeat,
      repeatState.syncLockAfterExternalSeek,
      stepNav.stepPreviousOrRestartSegment,
      stepNav.stepNextSegment,
    ]
  );
}
