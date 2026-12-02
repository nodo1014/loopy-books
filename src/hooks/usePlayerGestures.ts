import { useCallback, useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { LandscapeViewMode, VideoData } from '../types';
import { PlayerGestureSettings, DEFAULT_GESTURE_SETTINGS } from '../types/gestures';

interface UsePlayerGesturesParams {
  video: VideoData;
  currentTime: number;
  duration: number;
  speed: number;
  isPlaying: boolean;
  isLandscape: boolean;
  isFullscreen: boolean;
  internalLandscapeViewMode: LandscapeViewMode;
  onTogglePlay: () => void;
  onPrevSentence: () => void;
  onPrevSectionOrStart?: () => void;
  onNextSentence: () => void;
  onSeekToTime?: (time: number) => void;
  onJumpToSentence: (index: number) => void;
  onToggleLandscapeViewMode: () => void;
  showToast: (message: string, durationMs?: number, icon?: string) => void;
  dismissToast?: () => void;
  onPlayPreviousTrack?: () => void;
  onPlayNextTrack?: () => void;
  playButtonHoldSpeed?: number;
  gestureSettings?: PlayerGestureSettings;
  trackSkipHoldDuration?: number;
}

export function usePlayerGestures({
  video,
  currentTime,
  duration,
  speed,
  isPlaying,
  isLandscape,
  isFullscreen,
  internalLandscapeViewMode,
  onTogglePlay,
  onPrevSentence,
  onPrevSectionOrStart,
  onNextSentence,
  onSeekToTime,
  onJumpToSentence,
  onToggleLandscapeViewMode,
  showToast,
  dismissToast,
  onPlayPreviousTrack,
  onPlayNextTrack,
  playButtonHoldSpeed = 0.7,
  gestureSettings,
  trackSkipHoldDuration = 0.5,
}: UsePlayerGesturesParams) {
  const [seekingRatio, setSeekingRatio] = useState<number | null>(null);
  const [overrideSpeed, setOverrideSpeed] = useState<number | null>(null);
  const wasPlayingBeforeSpeedOverrideRef = useRef(false);
  const speedOverrideSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSpeedOverrideStart = useCallback((targetSpeed: number) => {
    wasPlayingBeforeSpeedOverrideRef.current = isPlaying;
    setOverrideSpeed(targetSpeed);
    if (!isPlaying) {
      onTogglePlay();
    }
    if (speedOverrideSafetyTimerRef.current) clearTimeout(speedOverrideSafetyTimerRef.current);
    speedOverrideSafetyTimerRef.current = setTimeout(() => {
      setOverrideSpeed(null);
    }, 15000);
  }, [isPlaying, onTogglePlay]);

  const handleSpeedOverrideEnd = useCallback(() => {
    if (speedOverrideSafetyTimerRef.current) {
      clearTimeout(speedOverrideSafetyTimerRef.current);
      speedOverrideSafetyTimerRef.current = null;
    }
    setOverrideSpeed(null);
    if (!wasPlayingBeforeSpeedOverrideRef.current && isPlaying) {
      onTogglePlay();
    }
  }, [isPlaying, onTogglePlay]);

  useEffect(() => {
    // A mode/rotation transition must clear any active temporary speed.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOverrideSpeed(null);
    return () => {
      if (speedOverrideSafetyTimerRef.current) {
        clearTimeout(speedOverrideSafetyTimerRef.current);
      }
    };
  }, [isLandscape, isFullscreen, internalLandscapeViewMode]);

  const effectivePlayerSpeed = overrideSpeed !== null ? overrideSpeed : speed;

  const handleSingleTap = useCallback(() => {
    setOverrideSpeed(null);
    onToggleLandscapeViewMode();
  }, [onToggleLandscapeViewMode]);

  const isPlayButtonLongPressingRef = useRef(false);
  const isPlaySpeedHold2x = (gestureSettings?.longPress ?? DEFAULT_GESTURE_SETTINGS.longPress) === 'speedHold2x';
  const handlePlayBtnLongPress = useCallback(() => {
    if (!isPlaySpeedHold2x) return;
    isPlayButtonLongPressingRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    handleSpeedOverrideStart(2.0);
  }, [isPlaySpeedHold2x, handleSpeedOverrideStart]);

  const handlePlayBtnPressOut = useCallback(() => {
    if (isPlayButtonLongPressingRef.current) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      handleSpeedOverrideEnd();
      setTimeout(() => {
        isPlayButtonLongPressingRef.current = false;
      }, 120);
    }
  }, [handleSpeedOverrideEnd]);

  const handlePlayBtnPress = useCallback(() => {
    if (isPlayButtonLongPressingRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    onTogglePlay();
  }, [onTogglePlay]);

  const isPrevStepLongPressRef = useRef(false);
  const handlePrevStepLongPress = useCallback(() => {
    if ((trackSkipHoldDuration ?? 0.5) <= 0) return;
    isPrevStepLongPressRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (onPlayPreviousTrack) {
      onPlayPreviousTrack();
    } else {
      showToast('⚠️ 이전 곡이 없습니다', 1500);
    }
  }, [trackSkipHoldDuration, onPlayPreviousTrack, showToast]);

  const handlePrevStepPressOut = useCallback(() => {
    if (isPrevStepLongPressRef.current) {
      setTimeout(() => {
        isPrevStepLongPressRef.current = false;
      }, 120);
    }
  }, []);

  const handlePrevStepPress = useCallback(() => {
    if (isPrevStepLongPressRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onPrevSectionOrStart) {
      onPrevSectionOrStart();
    } else {
      onPrevSentence();
    }
  }, [onPrevSectionOrStart, onPrevSentence]);

  const isNextStepLongPressRef = useRef(false);

  const handleNextStepLongPress = useCallback(() => {
    if ((trackSkipHoldDuration ?? 0.5) <= 0) return;
    isNextStepLongPressRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (onPlayNextTrack) {
      onPlayNextTrack();
    } else {
      showToast('⚠️ 다음 곡이 없습니다', 1500);
    }
  }, [trackSkipHoldDuration, onPlayNextTrack, showToast]);

  const handleNextStepPressOut = useCallback(() => {
    if (isNextStepLongPressRef.current) {
      setTimeout(() => {
        isNextStepLongPressRef.current = false;
      }, 120);
    }
  }, []);

  const handleNextStepPress = useCallback(() => {
    if (isNextStepLongPressRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onNextSentence();
  }, [onNextSentence]);

  const handleSeekRatio = useCallback((ratio: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;

    const targetTime = Math.max(0, Math.min(duration, ratio * duration));
    if (onSeekToTime) {
      onSeekToTime(targetTime);
      return;
    }

    let index = video.sentences.findIndex(
      sentence => targetTime >= sentence.start && targetTime <= sentence.end
    );
    if (index === -1) {
      for (let i = video.sentences.length - 1; i >= 0; i--) {
        if (video.sentences[i].start <= targetTime) {
          index = i;
          break;
        }
      }
    }
    if (index !== -1) onJumpToSentence(index);
  }, [duration, onSeekToTime, video.sentences, onJumpToSentence]);

  return {
    overrideSpeed,
    seekingRatio,
    setSeekingRatio,
    effectivePlayerSpeed,
    handleSpeedOverrideStart,
    handleSpeedOverrideEnd,
    handleSingleTap,
    handlePlayBtnLongPress,
    handlePlayBtnPressOut,
    handlePlayBtnPress,
    handlePrevStepLongPress,
    handlePrevStepPressOut,
    handlePrevStepPress,
    handleNextStepLongPress,
    handleNextStepPressOut,
    handleNextStepPress,
    handleSeekRatio,
  };
}
