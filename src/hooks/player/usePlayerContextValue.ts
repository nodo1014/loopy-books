/* eslint-disable react-hooks/refs */
import React, { useMemo } from 'react';
import { LoopyPlayerViewProps } from '../../components/player/types';
import { PlayerContextValue } from '../../components/player/PlayerContext';
import { LandscapeViewMode, PlayerControlDeckTheme, MediaSeekSeconds, RewindThresholdSeconds } from '../../types';

export interface UsePlayerContextValueOptions {
  props: LoopyPlayerViewProps;
  duration: number;
  currentTimeRef: React.MutableRefObject<number>;
  localDeckTheme: PlayerControlDeckTheme;
  localHandedness: 'right' | 'left';
  onChangeHandedness: (handedness: 'right' | 'left') => void;
  mediaSeekSeconds: MediaSeekSeconds;
  rewindThresholdSeconds: RewindThresholdSeconds;
  onReplayCurrent?: () => void;
  onToggleLandscapeViewMode: (targetMode?: LandscapeViewMode) => void;
  onBack: () => void;
  onClosePlayer?: () => void;
  showToast?: (message: string, durationMs?: number, icon?: any) => void;
  playerVolume: number;
  onVolumeChange: (volume: number) => void;
}

/**
 * ⭐️ PlayerContextValue 메모이제이션 전담 훅
 * - props.currentTime을 의도적으로 의존성 배열에서 제외하여 250ms 재생 틱마다 발생하는 고주파 전체 리렌더링을 차단합니다.
 */
export function usePlayerContextValue({
  props,
  duration,
  currentTimeRef,
  localDeckTheme,
  localHandedness,
  onChangeHandedness,
  mediaSeekSeconds,
  rewindThresholdSeconds,
  onReplayCurrent,
  onToggleLandscapeViewMode,
  onBack,
  onClosePlayer,
  showToast,
  playerVolume,
  onVolumeChange,
}: UsePlayerContextValueOptions): PlayerContextValue {
  return useMemo(() => {
    const { currentTime: _ct, duration: _dur, ...restProps } = props;
    return {
      ...restProps,
      currentTime: currentTimeRef.current,
      duration,
      currentTimeRef,
      loopMode: props.loopMode ?? 'all',
      repeatMode: props.repeatMode ?? 'off',
      repeatCount: props.repeatCount ?? 0,
      playerControlDeckTheme: localDeckTheme,
      playerHandedness: localHandedness,
      onChangePlayerHandedness: onChangeHandedness,
      mediaSeekSeconds,
      rewindThresholdSeconds,
      onReplayCurrent,
      onToggleLandscapeViewMode,
      onBack,
      onClosePlayer: onClosePlayer ?? props.onClosePlayer,
      showToast,
      playerVolume,
      onVolumeChange,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- props.currentTime을 의도적으로 제외하여 고주파 리렌더 차단
  }, [
    duration,
    currentTimeRef,
    localDeckTheme,
    localHandedness,
    mediaSeekSeconds,
    rewindThresholdSeconds,
    onReplayCurrent,
    props.video,
    props.isPlaying,
    props.speed,
    props.seekTime,
    props.currentSentenceIndex,
    props.repeatMode,
    props.repeatCount,
    props.loopMode,
    props.remainingLoops,
    props.isAbActive,
    props.abBadge,
    props.pointA,
    props.pointB,
    props.quickLoopSeconds,
    props.subtitleMode,
    props.squareCrop,
    props.playerDisplayMode,
    props.trackmarks,
    props.translationStatus,
    props.isSubtitlesLoading,
    props.isCurrentSentenceBookmarked,
    props.sentenceBookmarks,
    props.isActive,
    props.controlMode,
    props.subtitleFontSize,
    props.subtitleFontFamily,
    props.subtitleBackgroundStyle,
    props.landscapeViewMode,
    props.playerHandedness,
    props.activeQueue,
    props.onOpenQueueModal,
    props.onOpenTrackmarkList,
    props.onOpenScript,
    props.onOpenQuickSettings,
    props.onToggleAb,
    props.onToggleQuickLoop,
    props.onCycleQuickLoop,
    props.onOpenAudioSharePicker,
    props.browserRecorder,
    onToggleLandscapeViewMode,
    onBack,
    onClosePlayer,
    props.onClosePlayer,
    showToast,
    playerVolume,
    props.onToggleRepeat,
    props.onCycleRepeatMode,
    props.onCycleRepeatCount,
    props.onSelectRepeatCount,
    props.onEnableRepeat,
    props.onTogglePlay,
    props.onPrevSentence,
    props.onNextSentence,
    props.onJumpToSentence,
    props.onSeekToTime,
    props.onToggleSquareCrop,
  ]);
}
