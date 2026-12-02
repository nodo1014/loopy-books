import React, { createContext, useContext, useState, useEffect, useRef, useSyncExternalStore } from 'react';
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
} from '../../types';
import { TranslationStatus } from '../../services/translation';

export interface PlayerTimeContextValue {
  currentTime: number;
  duration: number;
  currentTimeRef?: React.MutableRefObject<number>;
}

export interface PlayerContextValue {
  // Video & Meta
  video: VideoData;
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
  onBack: () => void;
  onClosePlayer?: () => void;
  onMinimizePlayer?: () => void;
  onOpenInBrowser?: () => void;

  // Playback & Timing (고주파 변경값은 usePlayerTime 구독 권장)
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  speed: number;
  seekTime?: number | null;
  currentTimeRef?: React.MutableRefObject<number>;
  onTogglePlay: () => void;
  onSeekToTime?: (time: number) => void;
  onSeekBackward?: (seconds: number) => void;
  onSeekForward?: (seconds: number) => void;
  onLoopLast3Seconds?: () => void;
  playerVolume?: number;
  onVolumeChange?: (volume: number) => void;
  onAdjustSpeed: (delta: number) => void;
  onSetSpeed?: (speed: number) => void;
  onTimeUpdate?: (time: number) => void;
  onDurationChange?: (dur: number) => void;
  onStateChange?: (state: 'playing' | 'paused' | 'ended') => void;

  // Loop & Playlist Queue
  loopMode: PlayerLoopMode;
  remainingLoops?: number;
  onCycleLoopMode?: () => void;
  onResetLoopMode?: () => void;
  activeQueue?: PlayerQueueState | null;
  onOpenQueueModal?: () => void;
  onSkipUnplayableQueueItem?: (index?: number) => boolean;

  // AB Repeat & Sentence Loop
  repeatMode: RepeatMode;
  repeatCount: number;
  isAbActive: boolean;
  abBadge: string | null;
  pointA?: number | null;
  pointB?: number | null;
  quickLoopSeconds?: 3 | 5 | null;
  onToggleAb: () => void;
  onToggleQuickLoop?: (seconds: 3 | 5) => void;
  onCycleQuickLoop?: () => void;
  onToggleRepeat?: () => void;
  onCycleRepeatMode?: () => void;
  onCycleRepeatCount?: () => void;
  onSelectRepeatCount?: (count: number) => void;
  onEnableRepeat?: () => void;

  // Subtitles & Sentence Navigation
  currentSentenceIndex: number;
  subtitleMode: SubtitleMode;
  timelineSpan?: 'auto' | number;
  subtitleFontSize?: SubtitleFontSize;
  subtitleFontFamily?: SubtitleFontFamily;
  subtitleBackgroundStyle?: SubtitleBackgroundStyle;
  isSubtitlesLoading?: boolean;
  sentenceBookmarks?: SentenceBookmark[];
  isCurrentSentenceBookmarked?: boolean;
  onCycleSubtitleMode: () => void;
  onSelectSubtitleMode?: (mode: SubtitleMode) => void;
  onJumpToSentence: (idx: number) => void;
  onPrevSentence: () => void;
  onPrevSectionOrStart?: () => void;
  onNextSentence: () => void;
  onReplayCurrent?: () => void;
  onBookmarkSentence: (sentence: Sentence) => Promise<boolean>;

  // Trackmarks
  trackmarks: Trackmark[];
  onAddTrackmark: () => void;
  onDeleteCurrentTrackmark?: () => void;
  onOpenTrackmarkList: () => void;

  // View & Layout Modes
  squareCrop?: boolean;
  playerDisplayMode?: PlayerDisplayMode;
  onToggleSquareCrop?: () => void;
  landscapeViewMode?: LandscapeViewMode;
  onChangeLandscapeViewMode?: (mode: LandscapeViewMode) => void;
  onToggleLandscapeViewMode?: (targetMode?: LandscapeViewMode) => void;
  controlMode?: ControlMode;
  playerHandedness?: 'right' | 'left';
  onChangePlayerHandedness?: (handedness: 'right' | 'left') => void;
  playerControlDeckTheme?: PlayerControlDeckTheme;
  mediaSeekSeconds: MediaSeekSeconds;
  rewindThresholdSeconds: RewindThresholdSeconds;
  onChangeControlMode?: (mode: ControlMode) => void;
  forceOriginalAudio?: boolean;
  preferredAudioLanguage?: PreferredAudioLanguage;
  isActive?: boolean;
  entryHintNonce?: number;
  browserRecorder?: any;

  // Aux & Modals
  onOpenScript?: () => void;
  onOpenExport?: () => void;
  onOpenSettings?: () => void;
  onOpenQuickSettings?: () => void;
  onOpenSubtitleSettings?: () => void;
  /** ⭐️ 웨이브폼(구간 타임라인) 길게 누르기 → 파형·루프 전용 퀵설정 */
  onOpenWaveformQuickSettings?: () => void;
  /** ⭐️ 앱 화면 공유 및 오디오 녹음 피커 시트 (xpeater 방식) */
  onOpenAudioSharePicker?: () => void;
  onPipModeChange?: (isPip: boolean, meta?: { isPaused?: boolean }) => void;
  translationStatus?: TranslationStatus;
  onRetryTranslation?: () => void;
  onRetryFetchSubtitles?: () => void;
  onRetranslateAll?: () => void;
  onRegenerateSubtitles?: () => void;
  isGeneratingSubtitles?: boolean;
  generatingSubtitlesStatus?: string;
  onGenerateSubtitles?: () => void;
  onToggleShadowing?: () => void;
  isSmartShadowing?: boolean;
  onToggleSmartShadowing?: () => void;
  showToast?: (message: string, durationMs?: number, icon?: any) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);
const PlayerTimeContext = createContext<PlayerTimeContextValue | null>(null);

// ⭐️ 고주파 재생 시간(250ms) 전용 경량 이벤트 버스: 루트(App.tsx/LoopyPlayerView) 리렌더 없이 구독자만 갱신
type PlayerTimeListener = (time: number) => void;
const playerTimeListeners = new Set<PlayerTimeListener>();
let latestEmittedPlayerTime = 0;

export function emitPlayerTime(time: number): void {
  latestEmittedPlayerTime = time;
  playerTimeListeners.forEach((fn) => fn(time));
}

function subscribeImmediatePlayerTime(listener: () => void): () => void {
  playerTimeListeners.add(listener);
  return () => {
    playerTimeListeners.delete(listener);
  };
}

function getLatestPlayerTimeSnapshot(): number {
  return latestEmittedPlayerTime;
}

export function useSubscribedPlayerTime(
  enabled: boolean = true,
  throttleMs: number = 0
): number {
  const immediateTime = useSyncExternalStore(
    enabled && throttleMs === 0 ? subscribeImmediatePlayerTime : noopSubscribe,
    enabled && throttleMs === 0 ? getLatestPlayerTimeSnapshot : getZeroSnapshot,
    getZeroSnapshot
  );

  const [throttledTime, setThrottledTime] = useState<number>(() =>
    enabled ? latestEmittedPlayerTime : 0
  );
  const lastUpdateRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled || throttleMs <= 0) return;
    const listener: PlayerTimeListener = (nextTime) => {
      const now = Date.now();
      if (now - lastUpdateRef.current < throttleMs) return;
      lastUpdateRef.current = now;
      setThrottledTime(nextTime);
    };
    playerTimeListeners.add(listener);
    return () => {
      playerTimeListeners.delete(listener);
    };
  }, [enabled, throttleMs]);

  if (!enabled) return 0;
  return throttleMs === 0 ? immediateTime : throttledTime;
}

function noopSubscribe(): () => void {
  return () => {};
}

function getZeroSnapshot(): number {
  return 0;
}

const PlayerTimeProvider: React.FC<{
  duration: number;
  currentTimeRef?: React.MutableRefObject<number>;
  fallbackTime: number;
  children: React.ReactNode;
}> = ({ duration, currentTimeRef, fallbackTime, children }) => {
  const liveTime = useSubscribedPlayerTime(true, 0);
  const effectiveTime = liveTime > 0 || fallbackTime === 0 ? liveTime : fallbackTime;

  const timeCtxValue = React.useMemo<PlayerTimeContextValue>(
    () => ({
      currentTime: effectiveTime,
      duration,
      currentTimeRef,
    }),
    [effectiveTime, duration, currentTimeRef]
  );

  return (
    <PlayerTimeContext.Provider value={timeCtxValue}>
      {children}
    </PlayerTimeContext.Provider>
  );
};

export interface PlayerProviderProps {
  value: PlayerContextValue;
  timeValue?: PlayerTimeContextValue;
  children: React.ReactNode;
}

export const PlayerProvider: React.FC<PlayerProviderProps> = ({ value, timeValue, children }) => {
  const effectiveValue = React.useMemo<PlayerContextValue>(() => ({
    ...value,
    mediaSeekSeconds: value.mediaSeekSeconds ?? 3,
    rewindThresholdSeconds: value.rewindThresholdSeconds ?? 0.8,
    onPrevSectionOrStart: value.onPrevSectionOrStart,
    onReplayCurrent: value.onReplayCurrent,
  }), [value]);

  if (timeValue) {
    return (
      <PlayerContext.Provider value={effectiveValue}>
        <PlayerTimeContext.Provider value={timeValue}>
          {children}
        </PlayerTimeContext.Provider>
      </PlayerContext.Provider>
    );
  }

  return (
    <PlayerContext.Provider value={effectiveValue}>
      <PlayerTimeProvider
        duration={value.duration ?? 0}
        currentTimeRef={value.currentTimeRef}
        fallbackTime={value.currentTime ?? 0}
      >
        {children}
      </PlayerTimeProvider>
    </PlayerContext.Provider>
  );
};

const EMPTY_PLAYER_CONTEXT = {} as PlayerContextValue;

const EMPTY_PLAYER_TIME: PlayerTimeContextValue = {
  currentTime: 0,
  duration: 0,
  currentTimeRef: { current: 0 },
};

export function usePlayerContext(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  return ctx || EMPTY_PLAYER_CONTEXT;
}

export function usePlayerTime(): PlayerTimeContextValue {
  const ctx = useContext(PlayerTimeContext);
  return ctx || EMPTY_PLAYER_TIME;
}
