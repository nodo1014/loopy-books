import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ChevronRight, MoreHorizontal } from 'lucide-react-native';
import X from 'lucide-react-native/icons/x';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../theme/tokens';
import { decodeHtmlEntities } from '../../utils/cleanHtml';
import { RetryImage } from '../RetryImage';
import type { PlayerHandleBarProps } from './types';

export const PlayerHandleBar = React.memo(function PlayerHandleBar({
  colors,
  onClose,
  translateY,
  channelTitle,
  episodeTitle,
  artworkUrl,
  studyModeActive = false,
  onExitStudyMode,
  onPressChannel,
  onPressMore,
}: PlayerHandleBarProps) {
  const onCloseRef = useRef(onClose);

  const [localTranslateY] = useState(() => new Animated.Value(0));
  const activeTranslateY = translateY ?? localTranslateY;

  const touchStartRef = useRef({ time: 0, x: 0, y: 0 });
  const isClosingRef = useRef(false);

  const dismiss = useCallback(
    (velocityY?: number) => {
      if (isClosingRef.current) return;
      isClosingRef.current = true;
      const screenHeight = Dimensions.get('window').height;

      // 제스처 속도에 맞춘 자연스러운 애니메이션 지속시간 (120ms ~ 220ms)
      const duration =
        velocityY && velocityY > 0.5
          ? Math.max(120, Math.min(220, Math.round(180 / Math.max(1, velocityY))))
          : 200;

      Animated.timing(activeTranslateY, {
        toValue: screenHeight,
        duration,
        useNativeDriver: true,
      }).start(() => {
        isClosingRef.current = false;
        onCloseRef.current();
      });
    },
    [activeTranslateY]
  );

  const springBack = useCallback(() => {
    Animated.spring(activeTranslateY, {
      toValue: 0,
      bounciness: 3,
      speed: 18,
      useNativeDriver: true,
    }).start();
  }, [activeTranslateY]);

  const dismissRef = useRef(dismiss);
  const springBackRef = useRef(springBack);

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
    dismissRef.current = dismiss;
    springBackRef.current = springBack;
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, g) => {
          return Math.abs(g.dy) > 2 || Math.abs(g.dx) > 2;
        },
        onMoveShouldSetPanResponderCapture: () => false,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_, g) => {
          activeTranslateY.stopAnimation();
          touchStartRef.current = {
            time: Date.now(),
            x: g.x0,
            y: g.y0,
          };
        },
        onPanResponderMove: (_, g) => {
          if (isClosingRef.current) return;
          if (g.dy > 0) {
            // 아래로 끌어내릴 때 손가락 1:1 직결 이동
            activeTranslateY.setValue(g.dy);
          } else {
            // 위로 밀 때는 미세한 고무줄 댐핑 저항
            activeTranslateY.setValue(g.dy * 0.15);
          }
        },
        onPanResponderRelease: (_, g) => {
          if (isClosingRef.current) return;
          const elapsed = Date.now() - touchStartRef.current.time;
          const totalDist = Math.hypot(g.dx, g.dy);

          // 1. 단순 탭 판정 (350ms 이내 & 이동거리 12px 미만) -> 즉시 부드럽게 닫기
          if (elapsed < 350 && totalDist < 12) {
            dismissRef.current();
            return;
          }

          // 2. 아래로 스와이프 (플릭) 또는 드래그 다운 -> 닫기
          const isFlickDown = g.dy > 20 && g.vy > 0.35;
          const isDragDown = g.dy > 70;

          if (isFlickDown || isDragDown) {
            dismissRef.current(g.vy);
          } else {
            springBackRef.current();
          }
        },
        onPanResponderTerminate: () => {
          if (!isClosingRef.current) {
            springBackRef.current();
          }
        },
      }),
    [activeTranslateY]
  );

  const displayChannelTitle = decodeHtmlEntities(channelTitle);
  const displayEpisodeTitle = decodeHtmlEntities(episodeTitle);

  return (
    <View style={styles.topRow}>
      <View style={styles.leftSlot}>
        {studyModeActive ? (
          displayEpisodeTitle ? (
            <Text
              style={[styles.focusTrackTitle, { color: colors.textSecondary }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {displayEpisodeTitle}
            </Text>
          ) : null
        ) : displayChannelTitle && onPressChannel ? (
          <Pressable
            onPress={onPressChannel}
            hitSlop={HIT_SLOP_44}
            style={styles.channelBtn}
            accessibilityRole="button"
            accessibilityLabel={`쇼 홈 이동: ${displayChannelTitle}`}
          >
            {artworkUrl ? (
              <RetryImage
                uri={artworkUrl}
                style={[styles.channelThumb, { backgroundColor: colors.bgGrouped }]}
              />
            ) : null}
            <Text
              style={[styles.channelTitle, { color: colors.textSecondary }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {displayChannelTitle}
            </Text>
            <ChevronRight size={14} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <View
        style={styles.handleHitArea}
        {...panResponder.panHandlers}
        accessibilityRole="button"
        accessibilityLabel="플레이어 닫기 (아래로 쓸어내리기 또는 탭)"
      >
        <View
          style={[
            styles.handleBar,
            { backgroundColor: colors.borderSubtle },
          ]}
        />
      </View>

      <View style={styles.rightSlot}>
        {studyModeActive && onExitStudyMode ? (
          <Pressable
            onPress={onExitStudyMode}
            hitSlop={HIT_SLOP_44}
            style={[
              styles.exitFocusPill,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="집중모드 끄기"
          >
            <Text
              style={[styles.exitFocusText, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              집중 끄기
            </Text>
            <X size={13} color={colors.textSecondary} strokeWidth={2.2} />
          </Pressable>
        ) : onPressMore ? (
          <Pressable
            onPress={onPressMore}
            hitSlop={HIT_SLOP_44}
            style={[styles.moreBtn, { backgroundColor: colors.bgGrouped }]}
            accessibilityRole="button"
            accessibilityLabel="에피소드 옵션 열기"
          >
            <MoreHorizontal size={18} color={colors.textPrimary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  topRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 6,
    gap: 4,
  },
  leftSlot: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  channelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    paddingVertical: 4,
  },
  channelThumb: {
    width: 18,
    height: 18,
    borderRadius: 4,
  },
  channelTitle: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '600',
    flexShrink: 1,
  },
  focusTrackTitle: {
    ...TYPOGRAPHY.caption,
    fontWeight: '600',
    flexShrink: 1,
  },
  exitFocusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  exitFocusText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  handleHitArea: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleBar: {
    width: 38,
    height: 4.5,
    borderRadius: 2.25,
  },
  rightSlot: {
    flex: 1,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  moreBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
