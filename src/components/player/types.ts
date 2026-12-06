import React from 'react';
import type { Animated, GestureResponderHandlers } from 'react-native';
import type { LearnerLanguageOption } from '../../i18n/languages';
import type { ColorPalette } from '../../theme/tokens';
import type { AbLoop, PodcastChannel, PodcastEpisode, SavedAbLoop, TranscriptCue } from '../../types/podcast';
import type { STTEligibility } from '../../services/sttService';
import type { LiveTranslateFallbackReason } from './hooks/useLiveOnDeviceTranslation';
import type { TranscriptBlockItem } from './playerUtils';
import type { PlaybackRepeatMode } from '../../context/player/playbackOrder';

export type ThemeColors = ColorPalette;

export type PlayerStageTab = 'shownotes' | 'toc' | 'trackmarks' | 'script' | 'translate';

export type TranscriptSyncIssue = 'stream_vs_local' | 'audio_changed' | null;

export interface MiniPlayerProps {
  onExpand: () => void;
}

export interface FullPlayerModalProps {
  visible: boolean;
  onClose: () => void;
}

export interface PlayPressHandlers {
  handlePlayPress: () => void;
  handlePlayPressIn: () => void;
  handlePlayPressOut: () => void;
}

export interface MiniPlayerMetaProps {
  episode: PodcastEpisode;
  studyModeActive: boolean;
  segmentRepeatEnabled: boolean;
  colors: ThemeColors;
}

export interface MiniPlayerControlsProps {
  isPlaying: boolean;
  studyModeActive: boolean;
  hasVadSegments: boolean;
  quickLoopSec: number;
  skipForwardSec: number;
  prevAction: () => Promise<void>;
  quickLoop: (seconds?: number) => Promise<void>;
  skipForward: (seconds?: number) => Promise<void>;
  playPressHandlers: PlayPressHandlers;
  colors: ThemeColors;
}

export interface MiniPlayerProgressBarProps {
  durationSec: number;
  studyModeActive: boolean;
  colors: ThemeColors;
  isDark: boolean;
}

export interface PlayerHandleBarProps {
  colors: ThemeColors;
  onClose: () => void;
  translateY?: Animated.Value;
  channelTitle?: string;
  episodeTitle?: string;
  artworkUrl?: string;
  studyModeActive?: boolean;
  onExitStudyMode?: () => void;
  onPressChannel?: () => void;
  onPressMore?: () => void;
}

export interface PlayerArtworkViewProps {
  episode: PodcastEpisode;
  durationSec: number;
  colors: ThemeColors;
  onDismissLargeArt: () => void;
  children?: React.ReactNode;
}

export interface PlayerCompactHeaderProps {
  episode: PodcastEpisode;
  durationSec: number;
  colors: ThemeColors;
  onExpandLargeArt: () => void;
}

export interface PlayerTranscriptViewProps {
  stageTab: PlayerStageTab;
  cues: TranscriptCue[];
  cuesLoading: boolean;
  translatedParagraphs: string[];
  scriptBlocks?: TranscriptBlockItem[];
  scriptParagraphs: string[];
  translating: boolean;
  translateError: boolean;
  isScriptAlreadyInTargetLang?: boolean;
  scriptCopied: boolean;
  scriptSmallFont?: boolean;
  scriptLargeFont?: boolean;
  scriptHighlightEnabled?: boolean;
  printing: boolean;
  learnerLang: string;
  learnerLangOption: LearnerLanguageOption;
  colors: ThemeColors;
  isDark?: boolean;
  isTranscribing?: boolean;
  transcribeProgress?: number;
  transcribeStatusText?: string;
  transcribeError?: string | null;
  liveTranslateFallbackReason?: LiveTranslateFallbackReason;
  sttEligibility?: STTEligibility | null;
  transcriptSyncIssue?: TranscriptSyncIssue;
  transcriptDriftSec?: number;
  onSwitchToLocalAudio?: () => void;
  onToggleFontSize: () => void;
  onToggleHighlight?: () => void;
  onPrint: () => void;
  onCopy: () => void;
  onLoadMoreTranslate: () => void;
  onSeekTime?: (sec: number) => void;
  onGenerateTranscript?: () => void;
  onCancelTranscribe?: () => void;
  onClearTranscript?: () => void;
  onRegenerateTranscript?: () => void;
  onClose?: () => void;
}

export interface PlayerStageTabsProps {
  stageTab: PlayerStageTab;
  colors: ThemeColors;
  onSelectTab: (tab: PlayerStageTab) => void;
}

export interface PlayerActionPillsProps {
  isPro: boolean;
  studyModeEnabled: boolean;
  isDownloading: boolean;
  isDownloaded: boolean;
  includeScriptJump?: boolean;
  transcriptUrl?: string;
  colors: ThemeColors;
  onJumpToScript?: () => void;
  onToggleStudyMode: () => void;
  onOpenVadSettings: () => void;
  onToggleDownload: () => void;
}

export interface PlayerProgressBarProps {
  durationSec: number;
  abLoop: AbLoop | null;
  colors: ThemeColors;
  onSeek: (sec: number) => void;
  bookmarks?: number[];
}

export interface PlayerVolumeSliderProps {
  volume: number;
  colors: ThemeColors;
  onChangeVolume: (vol: number) => void;
}

export interface PlayerControllerBarProps {
  studyModeActive: boolean;
  hasVadSegments: boolean;
  isLeftHanded: boolean;
  isPlaying: boolean;
  rate: number;
  playbackRepeatMode: PlaybackRepeatMode;
  quickLoopSec: number;
  skipForwardSec: number;
  sleepTimerMinutes?: number | null;
  abLoop: AbLoop | null;
  isEpisodeListOpen: boolean;
  studyModeEnabled?: boolean;
  isPro?: boolean;
  segmentsCount: number;
  segmentRepeatEnabled: boolean;
  dockHint: string | null;
  colors: ThemeColors;
  isDark: boolean;
  dockRef: React.RefObject<any>;
  dockPanHandlers: GestureResponderHandlers;
  onLayout: (e: any) => void;
  onPrev: () => void;
  onNext: () => void;
  onQuickLoop: () => void;
  onSkipForward: () => void;
  onFastSkip?: () => void;
  playPressHandlers: PlayPressHandlers;
  onCycleRate: () => void;
  onTogglePlaybackRepeatMode: () => void;
  onToggleSegmentRepeat: () => void;
  onPickTimer?: () => void;
  onToggleAbLoop: () => void;
  onToggleEpisodeList: () => void;
  onToggleStudyMode?: () => void;
  onOpenVadSettings?: () => void;
  onOpenFocusOptions?: () => void;
  onOpenEbook?: () => void;
  onClose?: () => void;
  canPlayPreviousEpisode?: boolean;
  canPlayNextEpisode?: boolean;
  onPlayPreviousEpisode?: () => void;
  onPlayNextEpisode?: () => void;
  middleSlot?: React.ReactNode;
}

export interface PlayerQueueOverlayProps {
  visible: boolean;
  currentEpisode: PodcastEpisode;
  queue: PodcastEpisode[];
  queueIndex: number;
  isPlaying: boolean;
  dockHeight?: number;
  bottomControlsHeight?: number;
  insetsTop: number;
  insetsBottom: number;
  colors: ThemeColors;
  isDark: boolean;
  onClose: () => void;
  onPlayQueueItem: (index: number) => void;
  onRemoveFromQueue: (episodeId: string) => void;
  onClearQueue: () => void;
  onTogglePlayPause: () => void;
}

export interface PlayerEpisodeListOverlayProps {
  isEpisodeListOpen: boolean;
  currentEpisode: PodcastEpisode;
  channelEpisodes: PodcastEpisode[];
  channelEpisodesLoading: boolean;
  isPlaying: boolean;
  dockHeight?: number;
  bottomControlsHeight?: number;
  insetsTop: number;
  insetsBottom: number;
  colors: ThemeColors;
  isDark: boolean;
  onToggleEpisodeList: () => void;
  onSelectEpisode: (ep: PodcastEpisode) => void;
  onTogglePlayPause: () => void;
}

export interface PlayerEbookModalProps {
  visible: boolean;
  episode: PodcastEpisode;
  stageTab: 'script' | 'translate';
  cuesLoading: boolean;
  translating: boolean;
  translateError: boolean;
  isScriptAlreadyInTargetLang?: boolean;
  translatedParagraphs: string[];
  scriptBlocks?: TranscriptBlockItem[];
  scriptParagraphs: string[];
  scriptSmallFont?: boolean;
  scriptLargeFont?: boolean;
  scriptHighlightEnabled?: boolean;
  scriptCopied: boolean;
  printing: boolean;
  learnerLang: string;
  learnerLangOption: LearnerLanguageOption;
  colors: ThemeColors;
  isDark: boolean;
  insetsTop: number;
  insetsBottom: number;
  onClose: () => void;
  onSelectTab: (t: 'script' | 'translate') => void;
  onToggleFontSize: () => void;
  onToggleHighlight?: () => void;
  onPrint: () => void;
  onCopy: () => void;
  onLoadMoreTranslate: () => void;
  onSeekTime?: (sec: number) => void;
  onSeek?: (sec: number) => void;
}

export interface PlayerOptionsViewProps {
  episode: PodcastEpisode;
  colors: ThemeColors;
  isDark: boolean;
  isDownloading?: boolean;
  isDownloaded?: boolean;
  isFollowingShow?: boolean;
  trackmarksCount?: number;
  onOpenChannelHome: () => void;
  onToggleFollowShow: () => void;
  onPlayNext: () => void;
  onToggleDownload: () => void;
  onAddTrackmark?: () => void;
  onEditTrackmarks?: () => void;
  onSelectTrackmarksTab?: () => void;
}

export interface PlayerTrackmarksViewProps {
  durationSec: number;
  channelSkipIntroSec?: number | null;
  channelSkipEndingSec?: number | null;
  colors: ThemeColors;
  isDark: boolean;
  onSeek: (sec: number) => void;
  onSetSkipIntro: (sec: number) => void;
  onRemoveSkipIntro: () => void;
  onSetSkipEnding: (sec: number) => void;
  onRemoveSkipEnding: () => void;
  studyModeActive?: boolean;
  abLoop?: AbLoop | null;
  savedAbLoops?: SavedAbLoop[];
  onToggleAbLoopPoint?: () => void;
  onSaveCurrentAbLoop?: () => void;
  onActivateSavedAbLoop?: (loop: SavedAbLoop) => void;
  onDeleteSavedAbLoop?: (id: string) => void;
  onClearCurrentAbLoop?: () => void;
}

export interface PlayerShowNotesViewProps {
  episode: PodcastEpisode;
  channel?: PodcastChannel | null;
  colors: ThemeColors;
  isDark: boolean;
  onOpenChannelHome?: () => void;
}

export interface PlayerTableOfContentsViewProps {
  episode: PodcastEpisode;
  channel?: PodcastChannel | null;
  colors: ThemeColors;
  isDark: boolean;
  onOpenChannelHome?: () => void;
}
