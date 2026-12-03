import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
} from 'lucide-react-native';
import { usePlayerBuffering } from '../../context/PlayerContext';
import type { PlayPressHandlers, ThemeColors } from './types';

export const ROW1_ACTION_HIT_SLOP = { top: 10, bottom: 2, left: 10, right: 10 };

export const IosSkipBackwardIcon = React.memo(function IosSkipBackwardIcon({
  seconds,
  size = 36,
  color,
}: {
  seconds: number;
  size?: number;
  color: string;
}) {
  const numberSize = size >= 42 ? (seconds > 99 ? 11 : 13) : (seconds > 99 ? 9 : 11);
  return (
    <View style={[styles.iosSkipContainer, { width: size, height: size }]}>
      <RotateCcw size={size} color={color} strokeWidth={1.9} />
      <View style={styles.iosSkipNumberWrapper}>
        <Text
          style={[
            styles.iosSkipNumber,
            {
              color,
              fontSize: numberSize,
            },
          ]}
          numberOfLines={1}
        >
          {seconds}
        </Text>
      </View>
    </View>
  );
});

export const IosSkipForwardIcon = React.memo(function IosSkipForwardIcon({
  seconds,
  size = 36,
  color,
}: {
  seconds: number;
  size?: number;
  color: string;
}) {
  const numberSize = size >= 42 ? (seconds > 99 ? 11 : 13) : (seconds > 99 ? 9 : 11);
  return (
    <View style={[styles.iosSkipContainer, { width: size, height: size }]}>
      <RotateCw size={size} color={color} strokeWidth={1.9} />
      <View style={styles.iosSkipNumberWrapper}>
        <Text
          style={[
            styles.iosSkipNumber,
            {
              color,
              fontSize: numberSize,
            },
          ]}
          numberOfLines={1}
        >
          {seconds}
        </Text>
      </View>
    </View>
  );
});

export const PlayCircleBtn = React.memo(function PlayCircleBtn({
  isPlaying,
  size = 64,
  colors,
  playPressHandlers,
}: {
  isPlaying: boolean;
  size?: number;
  colors: ThemeColors;
  playPressHandlers: PlayPressHandlers;
}) {
  const isBuffering = usePlayerBuffering();
  const iconSize = Math.round(size * 0.44);

  return (
    <Pressable
      onPress={playPressHandlers.handlePlayPress}
      onPressIn={playPressHandlers.handlePlayPressIn}
      onPressOut={playPressHandlers.handlePlayPressOut}
      style={({ pressed }) => [
        styles.ringBtnWrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: colors.textPrimary,
          backgroundColor: pressed ? `${colors.textPrimary}18` : 'transparent',
        },
        pressed && styles.ringBtnPressed,
      ]}
      accessibilityLabel={
        isBuffering
          ? '오디오 불러오는 중 (탭하여 중지)'
          : isPlaying
          ? '일시정지 (길게 누르면 2배속 재생)'
          : '재생 (길게 누르면 2배속 재생)'
      }
    >
      {isBuffering ? (
        <ActivityIndicator size="large" color={colors.textPrimary} />
      ) : isPlaying ? (
        <Pause
          size={iconSize}
          color={colors.textPrimary}
          fill={colors.textPrimary}
        />
      ) : (
        <Play
          size={iconSize + 1}
          color={colors.textPrimary}
          fill={colors.textPrimary}
          style={styles.playGlyphOffset}
        />
      )}
    </Pressable>
  );
});

export const PrevActionBtn = React.memo(function PrevActionBtn({
  hasVadSegments,
  quickLoopSec,
  skipIconSize = 36,
  colors,
  onPrev,
  onQuickLoop,
}: {
  hasVadSegments: boolean;
  quickLoopSec: number;
  skipIconSize?: number;
  colors: ThemeColors;
  onPrev: () => void;
  onQuickLoop: () => void;
}) {
  return (
    <Pressable
      onPress={onPrev}
      onLongPress={hasVadSegments ? onQuickLoop : undefined}
      delayLongPress={380}
      hitSlop={ROW1_ACTION_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityLabel={
        hasVadSegments
          ? `이전 구간 (길게 누르면 ${quickLoopSec}초 되감기)`
          : `${quickLoopSec}초 되감기`
      }
    >
      <View style={styles.dockIconSlot}>
        {hasVadSegments ? (
          <SkipBack size={skipIconSize - 6} color={colors.textPrimary} />
        ) : (
          <IosSkipBackwardIcon
            seconds={quickLoopSec}
            size={skipIconSize}
            color={colors.textPrimary}
          />
        )}
      </View>
    </Pressable>
  );
});

export const NextActionBtn = React.memo(function NextActionBtn({
  hasVadSegments,
  skipForwardSec,
  skipIconSize = 36,
  colors,
  onNext,
  onSkipForward,
  onFastSkip,
}: {
  hasVadSegments: boolean;
  skipForwardSec: number;
  skipIconSize?: number;
  colors: ThemeColors;
  onNext: () => void;
  onSkipForward: () => void;
  onFastSkip?: () => void;
}) {
  return (
    <Pressable
      onPress={onNext}
      onLongPress={hasVadSegments ? onSkipForward : onFastSkip}
      delayLongPress={350}
      hitSlop={ROW1_ACTION_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityLabel={
        hasVadSegments
          ? `다음 구간 (길게 누르면 ${skipForwardSec}초 앞으로)`
          : `${skipForwardSec}초 앞으로 (길게 누르면 고속 스킵)`
      }
    >
      <View style={styles.dockIconSlot}>
        {hasVadSegments ? (
          <SkipForward size={skipIconSize - 6} color={colors.textPrimary} />
        ) : (
          <IosSkipForwardIcon
            seconds={skipForwardSec}
            size={skipIconSize}
            color={colors.textPrimary}
          />
        )}
      </View>
    </Pressable>
  );
});

export const PrevEpisodeBtn = React.memo(function PrevEpisodeBtn({
  canPlay = true,
  size = 19,
  colors,
  onPress,
}: {
  canPlay?: boolean;
  size?: number;
  colors: ThemeColors;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={canPlay ? onPress : undefined}
      disabled={!canPlay || !onPress}
      hitSlop={ROW1_ACTION_HIT_SLOP}
      style={({ pressed }) => [
        styles.episodeStepBtn,
        !canPlay && styles.disabledBtn,
        pressed && canPlay && { opacity: 0.72 },
      ]}
      accessibilityLabel="이전 트랙 재생"
    >
      <View
        style={[
          styles.episodeStepPill,
          {
            backgroundColor: colors.bgGrouped,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <SkipBack
          size={size}
          color={canPlay ? colors.textPrimary : colors.textSecondary}
          fill={canPlay ? colors.textPrimary : 'transparent'}
        />
      </View>
    </Pressable>
  );
});

export const NextEpisodeBtn = React.memo(function NextEpisodeBtn({
  canPlay = true,
  size = 19,
  colors,
  onPress,
}: {
  canPlay?: boolean;
  size?: number;
  colors: ThemeColors;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={canPlay ? onPress : undefined}
      disabled={!canPlay || !onPress}
      hitSlop={ROW1_ACTION_HIT_SLOP}
      style={({ pressed }) => [
        styles.episodeStepBtn,
        !canPlay && styles.disabledBtn,
        pressed && canPlay && { opacity: 0.72 },
      ]}
      accessibilityLabel="다음 트랙 재생"
    >
      <View
        style={[
          styles.episodeStepPill,
          {
            backgroundColor: colors.bgGrouped,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <SkipForward
          size={size}
          color={canPlay ? colors.textPrimary : colors.textSecondary}
          fill={canPlay ? colors.textPrimary : 'transparent'}
        />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  dockItemBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 52,
    minHeight: 52,
  },
  episodeStepBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    minHeight: 52,
  },
  episodeStepPill: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.3,
  },
  dockIconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iosSkipContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  iosSkipNumberWrapper: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 1.5,
  },
  iosSkipNumber: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  ringBtnWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringBtnPressed: {
    transform: [{ scale: 0.94 }],
  },
  playGlyphOffset: {
    marginLeft: 3,
  },
});
