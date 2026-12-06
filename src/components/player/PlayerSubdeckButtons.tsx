import React, { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { BookOpen, ChevronDown, ListMusic, Lock } from 'lucide-react-native';
import AudioLines from 'lucide-react-native/icons/audio-lines';
import Repeat from 'lucide-react-native/icons/repeat';
import Repeat1 from 'lucide-react-native/icons/repeat-1';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import type { PlaybackRepeatMode } from '../../context/player/playbackOrder';
import { HIT_SLOP_44 } from '../../theme/tokens';
import { RepeatLoopIcon } from '../RepeatLoopIcon';
import { formatRateLabel } from './playerUtils';
import type { ThemeColors } from './types';

export const SUBDOCK_HIT_SLOP = { top: 0, bottom: 8, left: 10, right: 10 };

export const SpeedCapsuleBtn = React.memo(function SpeedCapsuleBtn({
  rate,
  colors,
  isDark,
  onCycleRate,
}: {
  rate: number;
  colors: ThemeColors;
  isDark: boolean;
  onCycleRate: () => void;
}) {
  const isSlowRate = Math.abs(rate - 0.7) < 0.05;
  const effectiveRate = isSlowRate ? 0.7 : 1.0;
  const rateLabel = formatRateLabel(effectiveRate);

  return (
    <Pressable
      onPress={onCycleRate}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityLabel={`집중모드 배속 전환 (현재 ${rateLabel}, 원터치 0.7배 · 1배)`}
    >
      <View style={styles.dockIconSlot}>
        <View
          style={[
            styles.studySpeedPill,
            {
              backgroundColor: isSlowRate
                ? isDark
                  ? 'rgba(56, 189, 248, 0.16)'
                  : 'rgba(14, 165, 233, 0.12)'
                : colors.bgGrouped,
              borderColor: isSlowRate ? colors.accentLoop : colors.borderSubtle,
            },
          ]}
        >
          <Text
            style={[
              styles.studySpeedText,
              {
                color: isSlowRate ? colors.accentLoop : colors.textPrimary,
                fontWeight: isSlowRate ? '800' : '700',
              },
            ]}
            numberOfLines={1}
          >
            {rateLabel}
          </Text>
        </View>
      </View>
    </Pressable>
  );
});

export const SegmentRepeatBtn = React.memo(function SegmentRepeatBtn({
  segmentsCount,
  segmentRepeatEnabled,
  colors,
  onToggleSegmentRepeat,
}: {
  segmentsCount: number;
  segmentRepeatEnabled: boolean;
  colors: ThemeColors;
  onToggleSegmentRepeat: () => void;
}) {
  return (
    <Pressable
      onPress={onToggleSegmentRepeat}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityLabel={
        segmentsCount > 0 ? '현재 구간 자동 반복' : '최근 5초 구간 자동 반복'
      }
    >
      <View
        style={[
          styles.repeatPill,
          {
            backgroundColor: segmentRepeatEnabled
              ? 'rgba(14, 165, 233, 0.16)'
              : colors.bgGrouped,
            borderColor: segmentRepeatEnabled
              ? colors.accentLoop
              : colors.borderSubtle,
          },
        ]}
      >
        <RepeatLoopIcon
          isRepeatOn={segmentRepeatEnabled}
          repeatCount={0}
          size={26}
          inactiveColor={colors.textPrimary}
          activeColor={colors.accentLoop}
        />
      </View>
    </Pressable>
  );
});

export const PlaybackOrderBtn = React.memo(function PlaybackOrderBtn({
  playbackRepeatMode,
  colors,
  isDark = false,
  onTogglePlaybackRepeatMode,
}: {
  playbackRepeatMode: PlaybackRepeatMode;
  colors: ThemeColors;
  isDark?: boolean;
  onTogglePlaybackRepeatMode: () => void;
}) {
  const isRepeatOne = playbackRepeatMode === 'one';
  const label = isRepeatOne ? '1곡' : '전체';

  return (
    <Pressable
      onPress={onTogglePlaybackRepeatMode}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityRole="button"
      accessibilityLabel={
        isRepeatOne
          ? '재생순서: 1곡 반복 (탭하여 전체반복으로 전환)'
          : '재생순서: 전체반복 (탭하여 1곡 반복으로 전환)'
      }
    >
      <View
        style={[
          styles.orderPill,
          {
            backgroundColor: isRepeatOne
              ? isDark
                ? 'rgba(56, 189, 248, 0.16)'
                : 'rgba(14, 165, 233, 0.12)'
              : colors.bgGrouped,
            borderColor: isRepeatOne ? colors.accentLoop : colors.borderSubtle,
          },
        ]}
      >
        {isRepeatOne ? (
          <Repeat1 size={15} color={colors.accentLoop} strokeWidth={2.2} />
        ) : (
          <Repeat size={15} color={colors.textPrimary} strokeWidth={2} />
        )}
        <Text
          style={[
            styles.orderText,
            {
              color: isRepeatOne ? colors.accentLoop : colors.textPrimary,
              fontWeight: isRepeatOne ? '800' : '700',
            },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
});

export const AbLoopBtn = React.memo(function AbLoopBtn({
  abLoop,
  colors,
  onToggleAbLoop,
}: {
  abLoop: { startSec: number; endSec: number; active: boolean } | null;
  colors: ThemeColors;
  onToggleAbLoop: () => void;
}) {
  const isLooping = Boolean(abLoop?.active);
  const isPointSet = Boolean(abLoop && !abLoop.active);

  const [loopPulse] = useState(() => new Animated.Value(0));
  const [bBlink] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!isLooping) {
      loopPulse.stopAnimation();
      loopPulse.setValue(0);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(loopPulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(loopPulse, {
          toValue: 0,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [isLooping, loopPulse]);

  useEffect(() => {
    if (!isPointSet) {
      bBlink.stopAnimation();
      bBlink.setValue(1);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(bBlink, {
          toValue: 0.25,
          duration: 480,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(bBlink, {
          toValue: 1,
          duration: 480,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [isPointSet, bBlink]);

  const pillScale = loopPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  const pillOpacity = loopPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.72],
  });

  return (
    <Pressable
      onPress={onToggleAbLoop}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityLabel={
        abLoop
          ? (abLoop.active ? 'A·B 구간 반복 중 (탭하여 해제)' : 'B 지점 설정 대기 중')
          : 'A·B 구간 반복 설정'
      }
    >
      <Animated.View
        style={[
          styles.abPill,
          isLooping && {
            backgroundColor: 'rgba(56, 189, 248, 0.16)',
            borderColor: colors.accentLoop,
            transform: [{ scale: pillScale }],
            opacity: pillOpacity,
          },
          isPointSet && {
            borderColor: colors.accentLoop,
            backgroundColor: 'rgba(56, 189, 248, 0.08)',
          },
        ]}
      >
        <View style={styles.abLabelRow}>
          <Text
            style={[
              styles.abText,
              {
                color: abLoop ? colors.accentLoop : colors.textPrimary,
                fontWeight: abLoop ? '800' : '700',
              },
            ]}
          >
            A·
          </Text>
          <Animated.Text
            style={[
              styles.abText,
              {
                color: abLoop ? colors.accentLoop : colors.textPrimary,
                fontWeight: abLoop ? '800' : '700',
                opacity: isPointSet ? bBlink : 1,
              },
            ]}
          >
            B
          </Animated.Text>
        </View>
      </Animated.View>
    </Pressable>
  );
});

export const RateSubBtn = React.memo(function RateSubBtn({
  rate,
  colors,
  onCycleRate,
}: {
  rate: number;
  colors: ThemeColors;
  onCycleRate: () => void;
}) {
  const isFastRate = Math.abs(rate - 1.5) < 0.05;
  const effectiveRate = isFastRate ? 1.5 : 1.0;
  const rateLabel = formatRateLabel(effectiveRate);

  return (
    <Pressable
      onPress={onCycleRate}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityLabel={`배속 변경 (현재 ${rateLabel}, 원터치 1배 · 1.5배)`}
    >
      <View style={styles.dockIconSlot}>
        <Text
          style={[
            styles.rateText,
            {
              color: isFastRate ? colors.accentLoop : colors.textPrimary,
              fontWeight: isFastRate ? '800' : '700',
            },
          ]}
          numberOfLines={1}
        >
          {rateLabel}
        </Text>
      </View>
    </Pressable>
  );
});

export const PlaylistBtn = React.memo(function PlaylistBtn({
  isEpisodeListOpen,
  colors,
  onToggleEpisodeList,
}: {
  isEpisodeListOpen: boolean;
  colors: ThemeColors;
  onToggleEpisodeList: () => void;
}) {
  return (
    <Pressable
      onPress={onToggleEpisodeList}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityLabel={isEpisodeListOpen ? '재생 대기열 닫기' : '재생 대기열 열기'}
    >
      <View style={styles.dockIconSlot}>
        <ListMusic
          size={23}
          color={isEpisodeListOpen ? colors.brandAccent : colors.textPrimary}
        />
      </View>
    </Pressable>
  );
});

export const StudyModeSubBtn = React.memo(function StudyModeSubBtn({
  studyModeActive,
  studyModeEnabled,
  isPro,
  colors,
  onToggleStudyMode,
  onOpenVadSettings,
}: {
  studyModeActive?: boolean;
  studyModeEnabled?: boolean;
  isPro?: boolean;
  colors: ThemeColors;
  onToggleStudyMode?: () => void;
  onOpenVadSettings?: () => void;
}) {
  const isActive = Boolean(studyModeActive || studyModeEnabled);

  return (
    <Pressable
      onPress={() => {
        if (isPro === false && onOpenVadSettings) {
          onOpenVadSettings();
          return;
        }
        onToggleStudyMode?.();
      }}
      onLongPress={onOpenVadSettings}
      delayLongPress={380}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityLabel={
        isActive
          ? '집중모드 끄기 (길게 누르면 분석 설정)'
          : '집중모드 켜기 (길게 누르면 분석 설정)'
      }
    >
      <View
        style={[
          styles.studyIconWrap,
          {
            backgroundColor: isActive
              ? 'rgba(14, 165, 233, 0.16)'
              : 'transparent',
            borderColor: isActive ? colors.accentLoop : 'transparent',
          },
        ]}
      >
        <AudioLines
          size={22}
          color={isActive ? colors.accentLoop : colors.textPrimary}
          strokeWidth={isActive ? 2.3 : 1.9}
        />
        {isActive ? (
          <View
            style={[
              styles.activeBadgeDot,
              { backgroundColor: colors.accentLoop, top: 1, right: 1 },
            ]}
          />
        ) : null}
      </View>
    </Pressable>
  );
});

export const EbookSubBtn = React.memo(function EbookSubBtn({
  isPro,
  colors,
  onOpenEbook,
}: {
  isPro?: boolean;
  colors: ThemeColors;
  onOpenEbook?: () => void;
}) {
  return (
    <Pressable
      onPress={onOpenEbook}
      disabled={!onOpenEbook}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={styles.dockItemBtn}
      accessibilityRole="button"
      accessibilityLabel={isPro ? '이북 모드' : '이북 모드 (Pro 기능)'}
    >
      <View style={styles.dockIconSlot}>
        <BookOpen
          size={22}
          color={isPro === false ? colors.textSecondary : colors.textPrimary}
        />
        {isPro === false ? (
          <View style={styles.ebookLockBadge}>
            <Lock size={10} color={colors.brandAccent} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

export const FocusOptionsBtn = React.memo(function FocusOptionsBtn({
  colors,
  onPress,
}: {
  colors: ThemeColors;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={SUBDOCK_HIT_SLOP}
      style={({ pressed }) => [
        styles.dockItemBtn,
        pressed && { opacity: 0.72 },
      ]}
      accessibilityRole="button"
      accessibilityLabel="집중모드 옵션 열기"
    >
      <View
        style={[
          styles.focusOptionsPill,
          {
            backgroundColor: colors.bgGrouped,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <SlidersHorizontal size={15} color={colors.textPrimary} strokeWidth={2.1} />
        <Text
          style={[styles.focusOptionsText, { color: colors.textPrimary }]}
          numberOfLines={1}
        >
          옵션
        </Text>
      </View>
    </Pressable>
  );
});

export const DismissChevronBtn = React.memo(function DismissChevronBtn({
  colors,
  onClose,
}: {
  colors: ThemeColors;
  onClose?: () => void;
}) {
  if (!onClose) return null;
  return (
    <Pressable
      onPress={onClose}
      hitSlop={HIT_SLOP_44}
      style={styles.dockItemBtn}
      accessibilityRole="button"
      accessibilityLabel="플레이어 숨기기"
    >
      <View style={styles.dockIconSlot}>
        <ChevronDown size={24} color={colors.textSecondary} />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  dockItemBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    minHeight: 38,
  },
  dockIconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    height: 28,
  },
  activeBadgeDot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  ebookLockBadge: {
    position: 'absolute',
    top: -2,
    right: -6,
  },
  studyIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
    position: 'relative',
  },
  repeatPill: {
    minWidth: 44,
    height: 38,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  abPill: {
    minWidth: 44,
    height: 38,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  abLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  abText: {
    fontSize: 15,
    lineHeight: 19,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  rateText: {
    fontSize: 14,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  studySpeedPill: {
    minWidth: 42,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studySpeedText: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
  orderPill: {
    minWidth: 56,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  orderText: {
    fontSize: 12,
    lineHeight: 15,
    letterSpacing: -0.2,
  },
  focusOptionsPill: {
    minWidth: 58,
    height: 32,
    paddingHorizontal: 11,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  focusOptionsText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});
