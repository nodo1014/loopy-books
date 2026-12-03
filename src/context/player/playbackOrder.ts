export type PlaybackRepeatMode = 'all' | 'one';

export type TrackFinishAction =
  | { type: 'repeat_one' }
  | { type: 'advance'; nextIndex: number }
  | { type: 'stop' };

export interface ResolveTrackFinishArgs {
  studyModeActive: boolean;
  playbackRepeatMode: PlaybackRepeatMode;
  queueLength: number;
  queueIndex: number;
  channelContinuousPlay: boolean;
  ignoreContinuousSetting: boolean;
}

/**
 * Resolves what happens when the active track finishes or reaches its ending marker.
 * Focus mode always loops the current track (`repeat_one`), while normal mode
 * follows `playbackRepeatMode` (`all` wraps around the queue; `one` loops track 1).
 */
export function resolveTrackFinishAction({
  studyModeActive,
  playbackRepeatMode,
  queueLength,
  queueIndex,
  channelContinuousPlay,
  ignoreContinuousSetting,
}: ResolveTrackFinishArgs): TrackFinishAction {
  if (studyModeActive || playbackRepeatMode === 'one') {
    return { type: 'repeat_one' };
  }

  if (!ignoreContinuousSetting && !channelContinuousPlay) {
    return { type: 'stop' };
  }

  if (queueLength <= 0) {
    return { type: 'stop' };
  }

  const nextIndex = queueIndex + 1;
  if (nextIndex < queueLength) {
    return { type: 'advance', nextIndex };
  }

  if (queueLength === 1) {
    return { type: 'repeat_one' };
  }

  return { type: 'advance', nextIndex: 0 };
}

export function resolveManualStepIndex({
  direction,
  queueLength,
  queueIndex,
  playbackRepeatMode,
}: {
  direction: 'prev' | 'next';
  queueLength: number;
  queueIndex: number;
  playbackRepeatMode: PlaybackRepeatMode;
}): number | null {
  if (queueLength <= 1) {
    return null;
  }

  if (direction === 'next') {
    const nextIdx = queueIndex + 1;
    if (nextIdx < queueLength) return nextIdx;
    return playbackRepeatMode === 'all' ? 0 : null;
  }

  const prevIdx = queueIndex - 1;
  if (prevIdx >= 0) return prevIdx;
  return playbackRepeatMode === 'all' ? queueLength - 1 : null;
}
