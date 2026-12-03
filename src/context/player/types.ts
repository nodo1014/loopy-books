import type { VadSegment } from '../../services/vadService';
import type { VadStatus } from '../../hooks/useVadStudyController';
import type { AbLoop, PodcastChannel, PodcastEpisode, SavedAbLoop } from '../../types/podcast';
import type { SttLanguageCode } from '../../services/sttLanguageConfig';
import type {
  EarphoneRemoteMode,
  KeyboardArrowsMode,
  KeyboardSecondaryMode,
} from '../../services/remoteControlConfig';
import type { PlaybackRepeatMode } from './playbackOrder';

export type { PlaybackRepeatMode };

export const DEFAULT_QUICK_LOOP_SEC = 3;
export const DEFAULT_SKIP_FORWARD_SEC = 3;
export const AB_SEEK_DEBOUNCE_MS = 450;

export interface SeekSnap {
  time: number;
  seq: number;
}

export interface PlayQueueOptions {
  ignoreChannelContinuousSetting?: boolean;
}

export interface PlayerContextValue {
  currentEpisode: PodcastEpisode | null;
  currentChannel: PodcastChannel | null;
  requestedChannel: PodcastChannel | null;
  isPlayerExpanded: boolean;
  isPlaying: boolean;
  durationSec: number;
  loadedAudioDurationSec: number;
  isPlayingLocalAudio: boolean;
  hasLocalAudioAvailable: boolean;
  switchToLocalAudio: (targetSeekSec?: number, autoPlay?: boolean) => Promise<boolean>;
  rate: number;
  playbackRepeatMode: PlaybackRepeatMode;
  quickLoopSec: number;
  skipForwardSec: number;
  waveformVisible: boolean;
  volumeSliderVisible: boolean;
  autoTranscribeEnabled: boolean;
  autoSaveTranscribedAudio: boolean;
  sttLanguage: SttLanguageCode;
  earphoneRemoteMode: EarphoneRemoteMode;
  keyboardShortcutsEnabled: boolean;
  keyboardArrowsMode: KeyboardArrowsMode;
  keyboardSecondaryMode: KeyboardSecondaryMode;
  volume: number;
  abLoop: AbLoop | null;
  savedAbLoops: SavedAbLoop[];
  sleepTimerMinutes: number | null;
  setPlaybackRepeatMode: (mode: PlaybackRepeatMode) => void;
  togglePlaybackRepeatMode: () => void;
  setQuickLoopSec: (sec: number) => void;
  setSkipForwardSec: (sec: number) => void;
  setWaveformVisible: (visible: boolean) => void;
  setVolumeSliderVisible: (visible: boolean) => void;
  setAutoTranscribeEnabled: (enabled: boolean) => void;
  setAutoSaveTranscribedAudio: (enabled: boolean) => void;
  setSttLanguage: (lang: SttLanguageCode) => void;
  setEarphoneRemoteMode: (mode: EarphoneRemoteMode) => void;
  setKeyboardShortcutsEnabled: (enabled: boolean) => void;
  setKeyboardArrowsMode: (mode: KeyboardArrowsMode) => void;
  setKeyboardSecondaryMode: (mode: KeyboardSecondaryMode) => void;
  setVolume: (vol: number) => void;
  playEpisode: (
    episode: PodcastEpisode,
    startAtSec?: number,
    channel?: PodcastChannel
  ) => Promise<void>;
  playQueue: (
    episodes: PodcastEpisode[],
    startIndex?: number,
    channel?: PodcastChannel,
    options?: PlayQueueOptions
  ) => Promise<void>;
  setPlayerExpanded: (expanded: boolean) => void;
  requestOpenChannel: (channel: PodcastChannel | null) => void;
  togglePlayPause: () => Promise<void>;
  pausePlayback: () => void;
  dismissPlayer: () => void;
  quickLoop: (seconds?: number) => Promise<void>;
  skipForward: (seconds?: number) => Promise<void>;
  prevAction: () => Promise<void>;
  nextAction: () => Promise<void>;
  replayCurrentSegment: () => Promise<void>;
  stepPreviousSegment: () => Promise<void>;
  stepNextSegment: () => Promise<void>;
  playNextEpisode: () => Promise<boolean>;
  playPreviousEpisode: () => Promise<boolean>;
  queue: PodcastEpisode[];
  queueIndex: number;
  addToPlayNext: (episode: PodcastEpisode) => void;
  addToQueueEnd: (episode: PodcastEpisode) => void;
  removeFromQueue: (episodeId: string) => void;
  clearQueue: () => void;
  playQueueItem: (index: number) => Promise<void>;
  seekTo: (sec: number) => Promise<void>;
  scrubTo: (sec: number) => Promise<void>;
  setPlaybackRate: (rate: number) => Promise<void>;
  syncChannelPlaybackRate: (channel: PodcastChannel) => void;
  toggleAbLoopPoint: () => void;
  saveCurrentAbLoop: () => void;
  activateSavedAbLoop: (loop: SavedAbLoop) => void;
  deleteSavedAbLoop: (id: string) => void;
  clearCurrentAbLoop: () => void;
  setSleepTimer: (minutes: number | null) => void;
  studyModeEnabled: boolean;
  studyModeActive: boolean;
  toggleStudyMode: () => boolean;
  vadStatus: VadStatus;
  vadProgress: number;
  vadError: string | null;
  vadMediaKey: string;
  segments: VadSegment[];
  segmentRepeatEnabled: boolean;
  isRepeatPauseWaiting: boolean;
  toggleSegmentRepeat: () => void;
}
