import type { VadSegment } from '../../../modules/speater-vad/src';
import type {
  RepeatPauseMode,
  SoundDetectionSensitivity,
} from '../../services/vadService';
import type { PodcastChannel, PodcastEpisode } from '../../types/podcast';

export type VadStatus =
  | 'idle'
  | 'downloading'
  | 'analyzing'
  | 'ready'
  | 'error';

export const REWIND_THRESHOLD_SEC = 0.8;
export const RESTART_ANCHOR_TTL_MS = 1000;
export const SEGMENT_LOOP_DEBOUNCE_MS = 450;
export const EMPTY_SEGMENTS: VadSegment[] = [];

export interface UseVadStudyControllerArgs {
  currentEpisode: PodcastEpisode | null;
  currentChannel: PodcastChannel | null;
  durationSec: number;
  currentTimeSec: number;
  isPlaying: boolean;
  isBuffering: boolean;
  playbackRate: number;
  isPro: boolean;
  vadSensitivity: SoundDetectionSensitivity;
  vadTargetInterval: number;
  vadRepeatPause: RepeatPauseMode;
  getLivePositionSec: () => number;
  seekExact: (sec: number) => Promise<void>;
  onSeekSnap: (sec: number) => void;
  pausePlayback: () => void;
  resumePlayback: () => void;
  onClearAbLoopForSegmentRepeat: () => void;
}

export interface VadStudyControllerResult {
  studyModeEnabled: boolean;
  studyModeActive: boolean;
  vadStatus: VadStatus;
  vadProgress: number;
  vadError: string | null;
  vadMediaKey: string;
  segments: VadSegment[];
  segmentRepeatEnabled: boolean;
  isRepeatPauseWaiting: boolean;
  cancelRepeatPause: () => void;
  toggleStudyMode: () => boolean;
  toggleSegmentRepeat: () => void;
  disableSegmentRepeat: () => void;
  syncLockAfterExternalSeek: (targetSec: number) => void;
  stepPreviousOrRestartSegment: () => Promise<void>;
  stepNextSegment: () => Promise<void>;
}
