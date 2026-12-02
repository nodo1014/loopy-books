import React, { useRef, useCallback, useEffect } from 'react';
import {
  View,
  StyleSheet,
  PanResponder,
  Platform,
  UIManager,
  LayoutAnimation,
  Animated,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { PlayerControlDeckTheme } from '../../types';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export interface PlayerDeckResizeHandleProps {
  theme: PlayerControlDeckTheme;
  onChangeTheme: (theme: PlayerControlDeckTheme) => void;
  handedness?: 'right' | 'left';
  onChangeHandedness?: (handedness: 'right' | 'left') => void;
  showToast?: (msg: string, durationMs?: number, icon?: any) => void;
}

const getThemeModeDescription = (deckTheme: PlayerControlDeckTheme): string => {
  switch (deckTheme) {
    case 'spacious':
      return '1단계 풀 어학 모드 (웨이브폼 표시)';
    case 'minimal':
      return '3단계 초슬림 모드 (화면 최대화)';
    case 'compact':
    default:
      return '2단계 슬림 모드 (기본)';
  }
};

// ⭐️ 덱 모드 전환 시 부드럽고 빠른(180ms) 애니메이션 설정 (기본 300ms 딜레이 단축)
const SNAP_LAYOUT_ANIMATION = {
  duration: 180,
  create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  update: { type: LayoutAnimation.Types.easeInEaseOut },
  delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
};

export const PlayerDeckResizeHandle: React.FC<PlayerDeckResizeHandleProps> = React.memo(({
  theme,
  onChangeTheme,
  handedness = 'right',
  onChangeHandedness,
  showToast,
}) => {
  const themeRef = useRef(theme);
  const onChangeThemeRef = useRef(onChangeTheme);
  const handednessRef = useRef(handedness);
  const onChangeHandednessRef = useRef(onChangeHandedness);
  const showToastRef = useRef(showToast);

  const initialThemeRef = useRef<PlayerControlDeckTheme>(theme);
  const lockedAxisRef = useRef<'none' | 'vertical' | 'horizontal'>('none');
  const hasChangedDuringDragRef = useRef(false);
  const lastStepTimeRef = useRef<number>(0);

  // ⭐️ 손가락 드래그 시 살짝 따라오는 쫀득한 실시간 물리 탄성
  const [dragTranslateY] = React.useState(() => new Animated.Value(0));

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    onChangeThemeRef.current = onChangeTheme;
  }, [onChangeTheme]);

  useEffect(() => {
    handednessRef.current = handedness;
  }, [handedness]);

  useEffect(() => {
    onChangeHandednessRef.current = onChangeHandedness;
  }, [onChangeHandedness]);

  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  const snapToTheme = useCallback((targetTheme: PlayerControlDeckTheme) => {
    if (themeRef.current === targetTheme) return;
    lastStepTimeRef.current = Date.now();
    hasChangedDuringDragRef.current = true;
    LayoutAnimation.configureNext(SNAP_LAYOUT_ANIMATION);
    // ⭐️ 2단계는 명확한 걸림 턱(Medium), 3단계 슬림은 단단한 바닥(Heavy), 1단계는 경쾌한 복귀(Medium)
    Haptics.impactAsync(
      targetTheme === 'minimal'
        ? Haptics.ImpactFeedbackStyle.Heavy
        : Haptics.ImpactFeedbackStyle.Medium
    );
    onChangeThemeRef.current?.(targetTheme);
  }, []);

  const toggleHandedness = useCallback(() => {
    const nextHandedness: 'right' | 'left' = handednessRef.current === 'left' ? 'right' : 'left';
    hasChangedDuringDragRef.current = true;
    LayoutAnimation.configureNext(SNAP_LAYOUT_ANIMATION);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onChangeHandednessRef.current?.(nextHandedness);
    if (showToastRef.current) {
      showToastRef.current(
        nextHandedness === 'left' ? '버튼 좌우 반전' : '버튼 기본 배치',
        1000,
        'swap-horizontal-outline'
      );
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const cur = themeRef.current;
    // ⭐️ 1단계(spacious) ➔ 2단계(compact) ➔ 3단계(minimal) ➔ 1단계 순환 토글
    let next: PlayerControlDeckTheme = 'compact';
    if (cur === 'spacious') next = 'compact';
    else if (cur === 'compact') next = 'minimal';
    else next = 'spacious';
    snapToTheme(next);
    if (showToastRef.current) {
      const label =
        next === 'spacious'
          ? '🎧 1단계 풀 어학 모드 (웨이브폼)'
          : next === 'minimal'
          ? '📱 3단계 초슬림 모드 (최대 화면)'
          : '🎬 2단계 슬림 모드 (기본)';
      const icon =
        next === 'spacious'
          ? 'headset-outline'
          : next === 'minimal'
          ? 'phone-portrait-outline'
          : 'videocam-outline';
      showToastRef.current(label, 1000, icon);
    }
  }, [snapToTheme]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5 || Math.abs(gestureState.dx) > 6;
      },
      onPanResponderGrant: () => {
        initialThemeRef.current = themeRef.current;
        lockedAxisRef.current = 'none';
        hasChangedDuringDragRef.current = false;
        lastStepTimeRef.current = Date.now();
      },
      onPanResponderMove: (_, gestureState) => {
        const { dx, dy } = gestureState;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        // 1. 축 잠금 결정 (대각선 간섭 방지)
        if (lockedAxisRef.current === 'none') {
          if (absY > 7 && absY > absX) {
            lockedAxisRef.current = 'vertical';
          } else if (absX > 8 && absX > absY) {
            lockedAxisRef.current = 'horizontal';
          }
        }

        // 2. 수직 드래그: 실시간 3단계 스냅
        if (lockedAxisRef.current === 'vertical') {
          const startTheme = initialThemeRef.current;

          const clampedY = Math.max(-12, Math.min(12, dy * 0.25));
          dragTranslateY.setValue(clampedY);

          let targetTheme: PlayerControlDeckTheme = themeRef.current;

          if (startTheme === 'compact') {
            if (dy <= -20) {
              targetTheme = 'spacious';
            } else if (dy >= 22) {
              targetTheme = 'minimal';
            } else if (dy > -12 && dy < 12) {
              targetTheme = 'compact';
            }
          } else if (startTheme === 'spacious') {
            if (dy >= 45) {
              targetTheme = 'minimal';
            } else if (dy >= 20) {
              targetTheme = 'compact';
            } else if (dy < 12) {
              targetTheme = 'spacious';
            }
          } else if (startTheme === 'minimal') {
            if (dy <= -45) {
              targetTheme = 'spacious';
            } else if (dy <= -20) {
              targetTheme = 'compact';
            } else if (dy > -12) {
              targetTheme = 'minimal';
            }
          }

          if (targetTheme !== themeRef.current) {
            snapToTheme(targetTheme);
          }
        }

        // 3. 수평 드래그: 버튼 좌우 반전 토글
        if (lockedAxisRef.current === 'horizontal' && !hasChangedDuringDragRef.current) {
          if (Math.abs(dx) > 24) {
            toggleHandedness();
          }
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        Animated.spring(dragTranslateY, {
          toValue: 0,
          tension: 300,
          friction: 14,
          useNativeDriver: true,
        }).start();

        const { dx, dy } = gestureState;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        const start = initialThemeRef.current;

        // 1. 드래그 중 변경되지 않았으나 손을 뗐을 때 임계값을 넘은 경우 스냅
        if (!hasChangedDuringDragRef.current) {
          if (dy <= -16) {
            snapToTheme(start === 'minimal' ? 'compact' : 'spacious');
            return;
          } else if (dy >= 16) {
            snapToTheme(start === 'spacious' ? 'compact' : 'minimal');
            return;
          }
          if (absX > 18) {
            toggleHandedness();
            return;
          }
          // 2. 미세 탭(클릭)인 경우: 3단계 순환 토글 (spacious -> compact -> minimal -> spacious)
          if (absX <= 8 && absY <= 8) {
            toggleTheme();
            return;
          }
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(dragTranslateY, {
          toValue: 0,
          tension: 240,
          friction: 14,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  return (
    <View
      style={styles.container}
      hitSlop={{ top: 10, bottom: 10, left: 20, right: 20 }}
      {...panResponder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel={`플레이어 덱 높이 조절 (현재: ${getThemeModeDescription(theme)}, ${handedness === 'left' ? '왼손' : '오른손'} 모드)`}
      accessibilityHint="탭 시 3단계 크기 순환 토글, 위아래 드래그 시 크기 조절, 좌우 드래그 시 왼손/오른손 모드 전환"
    >
      <View style={styles.touchArea} pointerEvents="none">
        <Animated.View
          style={[
            styles.pill,
            {
              transform: [{ translateY: dragTranslateY }],
            },
          ]}
        />
      </View>
    </View>
  );
});

PlayerDeckResizeHandle.displayName = 'PlayerDeckResizeHandle';

const styles = StyleSheet.create({
  container: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    zIndex: 20,
    paddingVertical: 4,
  },
  touchArea: {
    height: 22,
    width: 90,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
});
