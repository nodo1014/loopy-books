import React from 'react';
import {
  View,
  StyleSheet,
  Animated,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Trackmark, SubtitleMode, RepeatMode, PlayerGestureSettings } from '../types';
import {
  usePlayerGesturePanResponder,
} from '../hooks/player/usePlayerGesturePanResponder';

export interface VideoGestureControllerProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  isPlaying: boolean;
  isLandscape?: boolean;
  overrideSpeed?: number | null;
  toastData?: { message: string; icon?: string } | null;
  toastAnim?: Animated.Value;
  hasSubtitles?: boolean;
  repeatMode?: RepeatMode;
  onTogglePlay: () => void;
  onSingleTap?: () => void;
  onDoubleTap?: () => void;
  onTwoFingerTap?: () => void;
  onPrevSection: () => void;
  onNextSection: () => void;
  onToggleRepeat?: () => void;
  onEnableRepeat?: () => void;
  onAddTrackmark?: () => void;
  onVolumeChange?: (volume: number) => void;
  onSpeedOverrideStart?: (speed: number) => void;
  onSpeedOverrideEnd?: () => void;
  onFastForwardStart?: () => void;
  onFastForwardEnd?: () => void;
  onUserInteraction?: () => void;
  safeAreaTop?: number;
  currentTime?: number;
  currentTimeRef?: React.MutableRefObject<number>;
  duration?: number;
  trackmarks?: Trackmark[];
  onSeekToTime?: (time: number) => void;
  subtitleMode?: SubtitleMode;
  onCycleSubtitleMode?: () => void;
  onPlayPreviousTrack?: () => void;
  onPlayNextTrack?: () => void;
  onCycleRepeatMode?: () => void;
  onReplayCurrent?: () => void;
  gestureSettings?: PlayerGestureSettings;
  mediaSeekSeconds?: number;
  isShorts?: boolean;
}

export const VideoGestureController: React.FC<VideoGestureControllerProps> = ({
  children,
  style,
  isPlaying,
  isShorts = false,
  hasSubtitles = true,
  repeatMode = 'off',
  currentTime = 0,
  currentTimeRef,
  duration = 0,
  gestureSettings,
  onTogglePlay,
  onSingleTap,
  onDoubleTap,
  onTwoFingerTap,
  onPrevSection,
  onNextSection,
  onToggleRepeat,
  onEnableRepeat,
  onAddTrackmark,
  onSpeedOverrideStart,
  onSpeedOverrideEnd,
  onUserInteraction,
  onSeekToTime,
  onCycleSubtitleMode,
  onPlayPreviousTrack,
  onPlayNextTrack,
  onCycleRepeatMode,
  onReplayCurrent,
  mediaSeekSeconds = 3,
}) => {
  // ⭐️ 제스처 이벤트 발생 시 usePlayerGesturePanResponder가
  // 전역 이벤트 버스(emitGesturePill, emitGestureSpeedHud)를 통해
  // 최상단 헤더 배너(VideoGesturePill)로 자동 전달합니다.
  const { panResponder } = usePlayerGesturePanResponder({
    isPlaying,
    isShorts,
    hasSubtitles,
    repeatMode,
    currentTime,
    currentTimeRef,
    duration,
    gestureSettings,
    mediaSeekSeconds,
    onTogglePlay,
    onSingleTap,
    onDoubleTap,
    onTwoFingerTap,
    onPrevSection,
    onNextSection,
    onToggleRepeat,
    onEnableRepeat,
    onAddTrackmark,
    onSpeedOverrideStart,
    onSpeedOverrideEnd,
    onUserInteraction,
    onSeekToTime,
    onCycleSubtitleMode,
    onPlayPreviousTrack,
    onPlayNextTrack,
    onCycleRepeatMode,
    onReplayCurrent,
  });

  return (
    <View style={[styles.container, style]} {...panResponder.panHandlers}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
});
