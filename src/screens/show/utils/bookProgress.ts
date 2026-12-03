import type { PlaybackPosition } from '../../../db/playback';
import type { PodcastEpisode } from '../../../types/podcast';

export interface BookProgressSummary {
  totalCount: number;
  completedCount: number;
  inProgressCount: number;
  percent: number;
  totalDurationSec: number;
  remainingDurationSec: number;
}

/**
 * Determine whether an episode has been completed based on saved playback position.
 * Requires >= 90% completion (or >= 85% for <= 10s tracks), and only applies the
 * final-10s tail shortcut when duration is >= 30s so short 11-20s drills are not
 * marked completed after a few seconds.
 */
export function isEpisodeCompleted(
  ep: PodcastEpisode,
  pos?: PlaybackPosition | null
): boolean {
  if (!pos || pos.positionSec <= 0) return false;
  const refDuration = pos.durationSec > 10 ? pos.durationSec : ep.durationSec;
  if (!refDuration || refDuration <= 0) return false;
  if (refDuration <= 10) {
    return pos.positionSec >= refDuration * 0.85;
  }
  if (pos.positionSec >= refDuration * 0.9) {
    return true;
  }
  return refDuration >= 30 && pos.positionSec >= refDuration - 10;
}

/**
 * Compute aggregate learning progress across a book's episodes.
 */
export function computeBookProgress(
  episodes: PodcastEpisode[],
  savedPositions: Map<string, PlaybackPosition>
): BookProgressSummary {
  const totalCount = episodes.length;
  if (totalCount === 0) {
    return {
      totalCount: 0,
      completedCount: 0,
      inProgressCount: 0,
      percent: 0,
      totalDurationSec: 0,
      remainingDurationSec: 0,
    };
  }

  let completedCount = 0;
  let inProgressCount = 0;
  let totalDurationSec = 0;
  let remainingDurationSec = 0;

  for (const ep of episodes) {
    const pos = savedPositions.get(ep.id);
    const epDuration =
      ep.durationSec > 0
        ? ep.durationSec
        : pos && pos.durationSec > 0
        ? pos.durationSec
        : 0;
    totalDurationSec += epDuration;

    if (isEpisodeCompleted(ep, pos)) {
      completedCount += 1;
    } else {
      if (pos && pos.positionSec > 5) {
        inProgressCount += 1;
      }
      const playedSec = pos ? Math.max(0, pos.positionSec) : 0;
      remainingDurationSec += Math.max(0, epDuration - playedSec);
    }
  }

  return {
    totalCount,
    completedCount,
    inProgressCount,
    percent: Math.round((completedCount / totalCount) * 100),
    totalDurationSec: Math.round(totalDurationSec),
    remainingDurationSec: Math.round(remainingDurationSec),
  };
}
