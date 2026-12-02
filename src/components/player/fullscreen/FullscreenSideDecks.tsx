import React, { useMemo, useRef } from 'react';
import { View, Text, TouchableOpacity, Animated, PanResponder } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EdgeInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Trackmark, RepeatMode } from '../../../types';
import { ACCENT_COLORS } from '../../../theme/tokens';
import { styles } from '../../LoopyPlayerView.styles';
import { getLandscapeNotchSafeInsets } from '../../../core/fullscreenNotchMetrics';

export interface FullscreenSideDecksProps {
  insets: EdgeInsets;
  landscapeOrientation?: ScreenOrientation.Orientation | null;
  isDecksVisible: boolean;
  isLeftHanded?: boolean;
  onChangeHandedness?: (handedness: 'left' | 'right') => void;
  showToast?: (message: string, durationMs?: number, icon?: any) => void;
  hudFadeAnim: Animated.Value;
  // Row 1: 더보기(설정) & 루프 목록
  isMoreActive?: boolean;
  onToggleMore?: () => void;
  trackmarks: Trackmark[];
  onAddTrackmark: () => void;
  onOpenTrackmarkList: () => void;
  // Row 2: 배속 & CC
  formattedSpeed: string;
  isCustomSpeed: boolean;
  speedColor: string;
  onCycleSpeed: () => void;
  isSubtitleActive: boolean;
  onCycleSubtitleMode: () => void;
  onOpenSubtitleSettings?: () => void;
  // Row 3: 재생
  isPlaying: boolean;
  handlePlayBtnPress: () => void;
  handlePlayBtnLongPress: () => void;
  handlePlayBtnPressOut: () => void;
  // Row 4: 이전 & 다음
  handlePrevStepPress: () => void;
  handlePrevStepLongPress: () => void;
  handlePrevStepPressOut: () => void;
  handleNextStepPress: () => void;
  handleNextStepLongPress: () => void;
  handleNextStepPressOut: () => void;
  // Row 5: Quick Loop (-3s / -5s)
  repeatCount: number;
  isRepeatOn: boolean;
  repeatMode: RepeatMode;
  onCycleRepeatCount?: () => void;
  onToggleRepeatMode: () => void;
  quickLoopSeconds?: 3 | 5 | null;
  onToggleQuickLoop?: (seconds: 3 | 5) => void;
  mediaSeekSeconds?: number;
  isAbActive: boolean;
  isAActive: boolean;
  isBActive: boolean;
  onToggleAb: () => void;
  // Legacy 호환
  decksSwapped?: boolean;
}

/**
 * ⭐️ yarome 1:1 완벽 대응 가로 전체화면 2열 통합 컨트롤 덱 (Two-Column Control Deck)
 * - Row 1: [더보기/설정 메뉴] - [루프/목록 열기]
 * - Row 2: [배속 토글] - [CC 자막]
 * - Row 3: [재생 / 일시정지] (2열 가로 중앙 단독 원형 버튼)
 * - Row 4: [이전 구간] - [다음 구간]
 * - Row 5: [반복 횟수/모드] - [A·B 구간반복]
 * - 좌우 스와이프 제스처로 왼손 ↔ 오른손 손잡이 모드 즉시 전환
 */
export const FullscreenSideDecks: React.FC<FullscreenSideDecksProps> = React.memo(({
  insets,
  landscapeOrientation,
  isDecksVisible,
  isLeftHanded = false,
  onChangeHandedness,
  showToast,
  hudFadeAnim,
  formattedSpeed,
  isCustomSpeed,
  speedColor,
  onCycleSpeed,
  trackmarks: _trackmarks,
  onAddTrackmark: _onAddTrackmark,
  onOpenTrackmarkList,
  repeatCount,
  isRepeatOn,
  repeatMode,
  onCycleRepeatCount: _onCycleRepeatCount,
  onToggleRepeatMode: _onToggleRepeatMode,
  quickLoopSeconds = null,
  onToggleQuickLoop,
  mediaSeekSeconds = 3,
  isAbActive,
  isAActive,
  isBActive,
  onToggleAb,
  isPlaying,
  handlePlayBtnPress,
  handlePlayBtnLongPress,
  handlePlayBtnPressOut,
  handlePrevStepPress,
  handlePrevStepLongPress,
  handlePrevStepPressOut,
  handleNextStepPress,
  handleNextStepLongPress,
  handleNextStepPressOut,
  isMoreActive = false,
  onToggleMore,
  isSubtitleActive: _isSubtitleActive,
  onCycleSubtitleMode: _onCycleSubtitleMode,
  onOpenSubtitleSettings: _onOpenSubtitleSettings,
}) => {
  const { isNotchOnLeft, leftNotchInset, rightNotchInset } = getLandscapeNotchSafeInsets(
    insets,
    landscapeOrientation
  );

  // Safe Area 기준 덱 위치 (노치 회피)
  const deckPositionStyle = {
    top: insets.top + 36,
    ...(isLeftHanded
      ? { left: isNotchOnLeft ? Math.max(leftNotchInset + 4, 8) : 8 }
      : { right: !isNotchOnLeft ? Math.max(rightNotchInset + 4, 8) : 8 }),
  };

  const isLeftHandedRef = useRef(isLeftHanded);
  isLeftHandedRef.current = isLeftHanded;
  const onChangeHandednessRef = useRef(onChangeHandedness);
  onChangeHandednessRef.current = onChangeHandedness;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  // 덱 영역 수평 스와이프 제스처 (버튼 위에서 스와이프해도 캡처하여 왼손 ↔ 오른손 토글)
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponderCapture: (_, gestureState) => {
          return (
            gestureState.numberActiveTouches <= 1 &&
            Math.abs(gestureState.dx) > 14 &&
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.2
          );
        },
        onMoveShouldSetPanResponder: (_, gestureState) => {
          return (
            gestureState.numberActiveTouches <= 1 &&
            Math.abs(gestureState.dx) > 14 &&
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.2
          );
        },
        onPanResponderTerminationRequest: () => true,
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dx < -25 && isLeftHandedRef.current) {
            // 왼쪽(화면 바깥쪽) 스와이프: 좌측 버튼을 우측으로 이동
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onChangeHandednessRef.current?.('right');
            showToastRef.current?.('버튼 기본 배치 (우측)', 1500);
          } else if (gestureState.dx > 25 && !isLeftHandedRef.current) {
            // 오른쪽(화면 바깥쪽) 스와이프: 우측 버튼을 좌측으로 이동
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onChangeHandednessRef.current?.('left');
            showToastRef.current?.('버튼 좌우 반전 (좌측)', 1500);
          }
        },
        onPanResponderTerminate: () => {},
      }),
    []
  );

  // 왼손(좌측) 기준 1·2열 배치를 오른손(우측) 이동 시 좌우 반전 (Row 4 이전/다음 구간은 고정)
  const mirroredRowStyle = !isLeftHanded ? ({ flexDirection: 'row-reverse' } as const) : undefined;

  return (
    <Animated.View
      pointerEvents={isDecksVisible ? 'box-none' : 'none'}
      style={[
        styles.fullscreenTwoColumnDeck,
        deckPositionStyle,
        { opacity: hudFadeAnim },
      ]}
      {...panResponder.panHandlers}
    >
      <View style={styles.twoColumnCard}>
        {/* Row 1: [더보기/설정 메뉴] - [AB 루프 목록] (우측 이동 시 1·2열 반전) */}
        <View style={[styles.twoColumnRow, mirroredRowStyle]}>
          <TouchableOpacity
            style={styles.deckCompactBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onToggleMore?.();
            }}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel="더보기 메뉴"
          >
            <View style={styles.deckCompactCircle}>
              <Ionicons
                name="ellipsis-horizontal"
                size={20}
                color={isMoreActive ? '#ffffff' : '#e4e4e7'}
              />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deckCompactBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onOpenTrackmarkList();
            }}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel="AB 루프 목록 보기"
          >
            <View style={styles.deckCompactCircle}>
              <Ionicons
                name="list"
                size={22}
                color={isAbActive ? ACCENT_COLORS.sky.primary : '#e4e4e7'}
              />
            </View>
          </TouchableOpacity>
        </View>

        {/* Row 2: [배속 토글] - [A·B 구간 반복] (우측 이동 시 1·2열 반전) */}
        <View style={[styles.twoColumnRow, mirroredRowStyle]}>
          <TouchableOpacity
            style={styles.deckCompactBtn}
            onPress={onCycleSpeed}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel={`재생 배속 변경 (현재 ${formattedSpeed})`}
          >
            <View style={styles.deckCompactCircle}>
              <Text style={[styles.deckSpeedText, isCustomSpeed && { color: speedColor }]}>
                {formattedSpeed}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deckCompactBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onToggleAb();
            }}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel={
              isAbActive
                ? 'A-B 구간 반복 활성화됨 (누르면 해제)'
                : isAActive
                ? 'A 지점 설정됨 (누르면 B 지점 설정)'
                : 'A-B 구간 반복 설정'
            }
          >
            <View
              style={[
                styles.deckCompactCircle,
                isAActive && !quickLoopSeconds && {
                  borderColor: ACCENT_COLORS.sky.primary,
                  borderWidth: 1.5,
                },
              ]}
            >
              <Text style={[styles.deckAbText, { fontSize: 15 }]}>
                <Text style={isAActive && !quickLoopSeconds ? styles.abTextActiveWhite : styles.abTextInactiveWhite}>A</Text>
                <Text style={isAbActive && !quickLoopSeconds ? styles.abTextActiveWhite : styles.abTextDotWhite}>·</Text>
                <Text style={isBActive && !quickLoopSeconds ? styles.abTextActiveWhite : styles.abTextInactiveWhite}>B</Text>
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Row 3: [재생 / 일시정지] (2열 가로 중앙 배치) */}
        <View style={styles.twoColumnCenterRow}>
          <TouchableOpacity
            style={styles.deckCompactBtn}
            delayLongPress={220}
            onLongPress={handlePlayBtnLongPress}
            onPressOut={handlePlayBtnPressOut}
            onPress={handlePlayBtnPress}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={isPlaying ? '일시정지 (길게 누르면 1.5배속)' : '재생 (길게 누르면 1.5배속)'}
          >
            <View style={styles.deckPlayCircle}>
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={26}
                color="#ffffff"
                style={!isPlaying ? { marginLeft: 2 } : undefined}
              />
            </View>
          </TouchableOpacity>
        </View>

        {/* Row 4: [이전 구간 (-Ns)] - [다음 구간 (+Ns)] */}
        <View style={styles.twoColumnRow}>
          <TouchableOpacity
            style={styles.deckCompactBtn}
            delayLongPress={220}
            onLongPress={handlePrevStepLongPress}
            onPressOut={handlePrevStepPressOut}
            onPress={handlePrevStepPress}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel={`${mediaSeekSeconds}초 뒤로 이동 (길게 누르면 0.8배속)`}
          >
            <View style={styles.deckCompactCircle}>
              <Ionicons name="play-skip-back" size={20} color="#e4e4e7" />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deckCompactBtn}
            delayLongPress={220}
            onLongPress={handleNextStepLongPress}
            onPressOut={handleNextStepPressOut}
            onPress={handleNextStepPress}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel={`${mediaSeekSeconds}초 앞으로 이동 (길게 누르면 2.0배속)`}
          >
            <View style={styles.deckCompactCircle}>
              <Ionicons name="play-skip-forward" size={20} color="#e4e4e7" />
            </View>
          </TouchableOpacity>
        </View>

        {/* Row 5: [-3초 퀵루프] - [-5초 퀵루프] */}
        <View style={[styles.twoColumnRow, mirroredRowStyle]}>
          <TouchableOpacity
            style={styles.deckCompactBtn}
            onPress={() => onToggleQuickLoop?.(3)}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel={quickLoopSeconds === 3 && isAbActive ? '이전 3초 퀵루프 끄기' : '이전 3초 퀵루프'}
          >
            <View
              style={[
                styles.deckCompactCircle,
                quickLoopSeconds === 3 && isAbActive && {
                  borderColor: ACCENT_COLORS.sky.primary,
                  borderWidth: 1.5,
                  backgroundColor: 'rgba(56, 189, 248, 0.18)',
                },
              ]}
            >
              <Text
                style={[
                  styles.deckSpeedText,
                  quickLoopSeconds === 3 && isAbActive && { color: ACCENT_COLORS.sky.primary },
                ]}
              >
                -3s
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deckCompactBtn}
            onPress={() => onToggleQuickLoop?.(5)}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel={quickLoopSeconds === 5 && isAbActive ? '이전 5초 퀵루프 끄기' : '이전 5초 퀵루프'}
          >
            <View
              style={[
                styles.deckCompactCircle,
                quickLoopSeconds === 5 && isAbActive && {
                  borderColor: ACCENT_COLORS.sky.primary,
                  borderWidth: 1.5,
                  backgroundColor: 'rgba(56, 189, 248, 0.18)',
                },
              ]}
            >
              <Text
                style={[
                  styles.deckSpeedText,
                  quickLoopSeconds === 5 && isAbActive && { color: ACCENT_COLORS.sky.primary },
                ]}
              >
                -5s
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
});

FullscreenSideDecks.displayName = 'FullscreenSideDecks';
