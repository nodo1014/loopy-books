import {
  VideoData,
  Sentence,
  RepeatMode,
  SubtitleMode,
  Trackmark,
  ControlMode,
  SentenceBookmark,
  SubtitleFontSize,
  SubtitleFontFamily,
  SubtitleBackgroundStyle,
  LandscapeViewMode,
  PlayerLoopMode,
  PlayerDisplayMode,
  PlayerQueueState,
  PlayerControlDeckTheme,
  MediaSeekSeconds,
  RewindThresholdSeconds,
  PreferredAudioLanguage,
  AudioLanguageCode,
  PlayerGestureSettings,
} from '../../types';
import { TranslationStatus } from '../../services/translation';

export interface LoopyPlayerViewProps {
  video: VideoData;
  currentTime?: number;
  currentTimeRef?: React.MutableRefObject<number>;
  duration: number;
  isPlaying: boolean;
  currentSentenceIndex: number;
  repeatMode: RepeatMode;
  repeatCount: number;
  subtitleMode: SubtitleMode;
  speed: number;
  isAbActive: boolean;
  abBadge: string | null;
  pointA?: number | null;
  pointB?: number | null;
  quickLoopSeconds?: 3 | 5 | null;
  trackmarks: Trackmark[];
  seekTime?: number | null;
  squareCrop?: boolean;
  playerDisplayMode?: PlayerDisplayMode;
  onToggleSquareCrop?: () => void;
  isSubtitlesLoading?: boolean;
  onPipModeChange?: (isPip: boolean, meta?: { isPaused?: boolean }) => void;
  timelineSpan?: 'auto' | number;
  /** ⭐️ 웨이브폼(구간 타임라인) 길게 누르기 → 파형·루프 전용 퀵설정 */
  onOpenWaveformQuickSettings?: () => void;
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
  onTimeUpdate?: (time: number) => void;
  onDurationChange?: (dur: number) => void;
  onBack: () => void;
  onClosePlayer?: () => void;
  onMinimizePlayer?: () => void;
  onOpenInBrowser?: () => void;
  onTogglePlay: () => void;
  onPrevSentence: () => void;
  onPrevSectionOrStart?: () => void;
  onNextSentence: () => void;
  onReplayCurrent?: () => void;
  onEnableRepeat?: () => void;
  onJumpToSentence: (idx: number) => void;
  onSeekToTime?: (time: number) => void;
  onSeekBackward?: (seconds: number) => void;
  onSeekForward?: (seconds: number) => void;
  onLoopLast3Seconds?: () => void;
  playerVolume?: number;
  onVolumeChange?: (volume: number) => void;
  onToggleAb: () => void;
  onToggleQuickLoop?: (seconds: 3 | 5) => void;
  onCycleQuickLoop?: () => void;
  onToggleRepeat?: () => void;
  onCycleRepeatMode?: () => void;
  onCycleRepeatCount?: () => void;
  onSelectRepeatCount?: (count: number) => void;
  onCycleSubtitleMode: () => void;
  onSelectSubtitleMode?: (mode: SubtitleMode) => void;
  onAdjustSpeed: (delta: number) => void;
  onSetSpeed?: (speed: number) => void;
  onBookmarkSentence: (sentence: Sentence) => Promise<boolean>;
  isCurrentSentenceBookmarked?: boolean;
  sentenceBookmarks?: SentenceBookmark[];
  onOpenScript?: () => void;
  onOpenExport?: () => void;
  onAddTrackmark: () => void;
  onDeleteCurrentTrackmark?: () => void;
  onOpenTrackmarkList: () => void;
  onToggleShadowing: () => void;
  controlMode?: ControlMode;
  onChangeControlMode?: (mode: ControlMode) => void;
  playerControlDeckTheme?: PlayerControlDeckTheme;
  onChangePlayerControlDeckTheme?: (theme: PlayerControlDeckTheme) => void;
  mediaSeekSeconds?: MediaSeekSeconds;
  rewindThresholdSeconds?: RewindThresholdSeconds;
  isSmartShadowing?: boolean;
  onToggleSmartShadowing?: () => void;
  translationStatus?: TranslationStatus;
  onRetryTranslation?: () => void;
  onRetryFetchSubtitles?: () => void;
  subtitleFontSize?: SubtitleFontSize;
  subtitleFontFamily?: SubtitleFontFamily;
  subtitleBackgroundStyle?: SubtitleBackgroundStyle;
  onRetranslateAll?: () => void;
  onRegenerateSubtitles?: () => void;
  isGeneratingSubtitles?: boolean;
  generatingSubtitlesStatus?: string;
  onGenerateSubtitles?: () => void;
  onOpenSettings?: () => void;
  onOpenQuickSettings?: () => void;
  onOpenSubtitleSettings?: () => void;
  forceOriginalAudio?: boolean;
  preferredAudioLanguage?: PreferredAudioLanguage;
  audioLanguageOrder?: AudioLanguageCode[];
  backgroundAudio?: boolean;
  isActive?: boolean;
  /** 플레이어 좌우 조작 손 방향 ('right' | 'left') */
  playerHandedness?: 'right' | 'left';
  onChangePlayerHandedness?: (handedness: 'right' | 'left') => void;
  landscapeViewMode?: LandscapeViewMode;
  onChangeLandscapeViewMode?: (mode: LandscapeViewMode) => void;
  loopMode?: PlayerLoopMode;
  activeQueue?: PlayerQueueState | null;
  onJumpToQueueItem?: (index: number) => void;
  onPlayPreviousTrack?: () => void;
  onPlayNextTrack?: () => void;
  playButtonHoldSpeed?: number;
  trackSkipHoldDuration?: number;
  onOpenQueueModal?: () => void;
  onSkipUnplayableQueueItem?: (index?: number) => boolean;
  remainingLoops?: number;
  onCycleLoopMode?: () => void;
  onResetLoopMode?: () => void;
  onStateChange?: (state: 'playing' | 'paused' | 'ended') => void;
  entryHintNonce?: number;
  browserRecorder?: any;
  onOpenAudioSharePicker?: () => void;
  gestureSettings?: PlayerGestureSettings;
}
