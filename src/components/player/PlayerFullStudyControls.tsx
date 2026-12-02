import React, { useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  PanResponder,
  LayoutAnimation,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { styles } from '../LoopyPlayerView.styles';
import { usePlayerContext } from './PlayerContext';
import { TransportGestures } from './PlayerControlDeck';
import { ACCENT_COLORS } from '../../theme/tokens';
import {
  DEFAULT_PLAYBACK_SPEED,
  getNextPlaybackSpeed,
  formatPlaybackSpeed,
  isCustomPlaybackSpeed,
  getPlaybackSpeedAccentColor,
} from '../../constants/playbackSpeed';

const SNAP_LAYOUT_ANIMATION = {
  duration: 180,
  create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  update: { type: LayoutAnimation.Types.easeInEaseOut },
  delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
};

export interface PlayerFullStudyControlsProps {
  controlMetrics: any;
  gestures?: TransportGestures;
  squareCrop?: boolean;
}

/**
 * ⭐️ 1단계 풀 어학 모드 컨트롤러 (PlayerFullStudyControls)
 * - 중앙 조작부: [|◀ 이전 구간 / 스마트 다시듣기] ➔ [▶/⏸ 정중앙 재생] ➔ [▶| 다음 구간] (원래 재생 버튼 디자인 100% 일치)
 * - Speater 1.5초 스마트 리플레이 룰:
 *   문장 재생 1.5초 이상 경과 후 [|◀] 탭 시 현재 문장 처음부터 리플레이 (다시듣기)
 *   1.5초 이내 탭 시 이전 문장으로 점프
 * - 좌측: 트랙마크(북마크) 목록 버튼
 * - 우측: 스마트 반복 / A-B 루프 버튼
 */
export const PlayerFullStudyControls: React.FC<PlayerFullStudyControlsProps> = React.memo(({
  controlMetrics,
  gestures,
  squareCrop = false,
}) => {
  const {
    video,
    isPlaying,
    subtitleMode,
    pointA,
    pointB,
    isAbActive,
    quickLoopSeconds,
    onToggleAb,
    onOpenTrackmarkList,
    onPrevSentence,
    onPrevSectionOrStart,
    onNextSentence,
    onTogglePlay,
    playerHandedness = 'right',
    onChangePlayerHandedness,
    showToast,
    controlMode,
    mediaSeekSeconds = 3,
    currentTimeRef,
    duration,
    onSeekToTime,
    onSeekBackward,
    onSeekForward,
    onBack,
    activeQueue,
    onOpenQueueModal,
    playerControlDeckTheme,
    speed,
    onAdjustSpeed,
    onSetSpeed,
  } = usePlayerContext();

  const isAActive = ((pointA !== null && pointA !== undefined) || Boolean(quickLoopSeconds)) && !quickLoopSeconds;
  const isBActive = (isAbActive || (pointB !== null && pointB !== undefined)) && !quickLoopSeconds;

  const isMinimal = playerControlDeckTheme === 'minimal';
  const effectiveSpeed = speed ?? DEFAULT_PLAYBACK_SPEED;
  const formattedSpeed = formatPlaybackSpeed(effectiveSpeed);
  const isCustomSpeed = isCustomPlaybackSpeed(effectiveSpeed);
  const speedAccentColor = getPlaybackSpeedAccentColor(effectiveSpeed);

  const handleCycleSpeed = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    const next = getNextPlaybackSpeed(effectiveSpeed);
    if (onSetSpeed) {
      onSetSpeed(next);
    } else {
      onAdjustSpeed(next - effectiveSpeed);
    }
  }, [effectiveSpeed, onSetSpeed, onAdjustSpeed]);

  const handleResetSpeed = useCallback(() => {
    if (!isCustomSpeed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (onSetSpeed) {
      onSetSpeed(DEFAULT_PLAYBACK_SPEED);
    } else {
      onAdjustSpeed(DEFAULT_PLAYBACK_SPEED - effectiveSpeed);
    }
    showToast?.('1.0x 기본 배속', 1200, 'speedometer-outline');
  }, [isCustomSpeed, effectiveSpeed, onSetSpeed, onAdjustSpeed, showToast]);
  const effectiveControlMode = controlMode ?? 'basic';

  const hasRealSubtitles = Boolean(
    subtitleMode !== 'hidden' &&
    video?.sentences &&
    video.sentences.length > 0 &&
    video.sentences[0].text !== '자막 준비 중...' &&
    video.captionQuality !== 'none' &&
    !video.isVirtualChunk &&
    video.hasRealSubtitles !== false &&
    video.sentences.some((s) => Boolean(s.text && s.text.trim().length > 0))
  );
  const hasSegments = hasRealSubtitles;

  const handlePressPrev = useCallback(() => {
    if (gestures?.onPrevStepPress) {
      gestures.onPrevStepPress();
    } else if (!hasSegments) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (onSeekBackward) {
        onSeekBackward(mediaSeekSeconds);
      } else {
        const cur = currentTimeRef?.current ?? 0;
        const target = Math.max(0, cur - mediaSeekSeconds);
        onSeekToTime?.(target);
      }
    } else if (onPrevSectionOrStart) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onPrevSectionOrStart();
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onPrevSentence?.();
    }
  }, [
    gestures,
    hasSegments,
    onSeekBackward,
    mediaSeekSeconds,
    currentTimeRef,
    onSeekToTime,
    onPrevSectionOrStart,
    onPrevSentence,
  ]);

  const handleTogglePlay = useCallback(() => {
    if (gestures?.onPlayBtnPress) {
      gestures.onPlayBtnPress();
    } else {
      onTogglePlay();
    }
  }, [gestures, onTogglePlay]);

  const handlePressNext = useCallback(() => {
    if (gestures?.onNextStepPress) {
      gestures.onNextStepPress();
    } else if (!hasSegments) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (onSeekForward) {
        onSeekForward(mediaSeekSeconds);
      } else {
        const cur = currentTimeRef?.current ?? 0;
        const maxDur = duration > 0 ? duration : 999999;
        const target = Math.min(maxDur, cur + mediaSeekSeconds);
        onSeekToTime?.(target);
      }
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onNextSentence?.();
    }
  }, [
    gestures,
    hasSegments,
    onSeekForward,
    mediaSeekSeconds,
    currentTimeRef,
    duration,
    onSeekToTime,
    onNextSentence,
  ]);

  const playBtnSize = controlMetrics?.playBtnSize ?? 64;
  const playIconSize = controlMetrics?.playIconSize ?? 30;
  const stepBtnSize = controlMetrics?.stepBtnSize ?? 58;
  const stepIconSize = controlMetrics?.stepIconSize ?? 31;
  const transportGap = controlMetrics?.transportGap ?? 16;

  // ⭐️ 재생/이전/다음 구간 조작 박스 전용 좌우 바깥 스와이프 제스처 (모드 무관 버튼 좌우 반전 토글)
  const handednessRef = useRef(playerHandedness);
  const onChangeHandednessRef = useRef(onChangePlayerHandedness);
  const showToastRef = useRef(showToast);
  const controlsWidthRef = useRef<number>(0);

  useEffect(() => {
    handednessRef.current = playerHandedness;
  }, [playerHandedness]);

  useEffect(() => {
    onChangeHandednessRef.current = onChangePlayerHandedness;
  }, [onChangePlayerHandedness]);

  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  const transportPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return (
          gestureState.numberActiveTouches <= 1 &&
          Math.abs(gestureState.dx) > 18 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
        );
      },
      onMoveShouldSetPanResponderCapture: (_, gestureState) => {
        return (
          gestureState.numberActiveTouches <= 1 &&
          Math.abs(gestureState.dx) > 18 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
        );
      },
      onPanResponderTerminationRequest: () => true,
      onPanResponderRelease: (_, gestureState) => {
        const { dx, x0 } = gestureState;
        const width = controlsWidthRef.current;
        const isOutward =
          width > 0
            ? (x0 <= width * 0.55 && dx < -20) || (x0 >= width * 0.45 && dx > 20)
            : Math.abs(dx) > 20;
        if (!isOutward) return;
        const next = handednessRef.current === 'left' ? 'right' : 'left';
        LayoutAnimation.configureNext(SNAP_LAYOUT_ANIMATION);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        onChangeHandednessRef.current?.(next);
        showToastRef.current?.(
          next === 'left' ? '버튼 좌우 반전' : '버튼 기본 배치',
          1000,
          'swap-horizontal-outline'
        );
      },
      onPanResponderTerminate: () => {},
    })
  ).current;

  return (
    <View
      onLayout={(e) => {
        controlsWidthRef.current = e.nativeEvent.layout.width;
      }}
      {...transportPanResponder.panHandlers}
      style={[
        styles.controlsRow,
        squareCrop && styles.controlsRowSquare,
        controlMetrics?.rowVerticalMargin !== undefined && {
          marginVertical: controlMetrics.rowVerticalMargin,
        },
        playerHandedness === 'left' && { flexDirection: 'row-reverse' },
      ]}
    >
      {/* 좌측(오른손)/우측(왼손): 배속 버튼 & [3단계 슬림 시] 플레이리스트 버튼 */}
      <View
        style={[
          styles.controlsSide,
          isMinimal && {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          },
          playerHandedness === 'left' && {
            alignItems: isMinimal ? 'center' : 'flex-end',
            justifyContent: 'flex-end',
            flexDirection: isMinimal ? 'row-reverse' : undefined,
          },
        ]}
      >
        {/* 1. 배속 토글 버튼 (기존 A-B 위치) */}
        <TouchableOpacity
          style={[
            styles.ctrlTrackmarkBtn,
            {
              width: controlMetrics?.sideBtnSize ?? 50,
              height: controlMetrics?.sideBtnSize ?? 50,
            },
            isCustomSpeed && {
              borderColor: speedAccentColor,
              backgroundColor: 'rgba(255, 255, 255, 0.12)',
            },
          ]}
          onPress={handleCycleSpeed}
          onLongPress={handleResetSpeed}
          delayLongPress={360}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`재생 속도: ${formattedSpeed} (탭하여 변경, 길게 눌러 1.0x 초기화)`}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.abText,
              {
                fontSize: isMinimal ? 13 : Math.max(14, (controlMetrics?.sideAbTextSize ?? 20) - 4),
                color: isCustomSpeed ? speedAccentColor : '#e4e4e7',
              },
            ]}
          >
            {formattedSpeed}
          </Text>
        </TouchableOpacity>

        {/* 2. [3단계 슬림 전용] AB 반복 오른쪽에 플레이리스트 버튼 */}
        {isMinimal && (
          <TouchableOpacity
            style={[
              styles.ctrlTrackmarkBtn,
              {
                width: controlMetrics?.sideBtnSize ?? 40,
                height: controlMetrics?.sideBtnSize ?? 40,
              },
            ]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onOpenQueueModal?.();
            }}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="재생목록 보기"
          >
            <Ionicons
              name="list"
              size={20}
              color={activeQueue && activeQueue.items && activeQueue.items.length > 0 ? '#ffffff' : '#a1a1aa'}
            />
            {activeQueue && activeQueue.items && activeQueue.items.length > 1 && (
              <View style={styles.tmBadge}>
                <Text style={styles.tmBadgeText}>
                  {activeQueue.items.length > 99 ? '99+' : activeQueue.items.length}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        )}
      </View>

      {/* 중앙 조작부: [|◀ 이전 구간 / 스마트 다시듣기] ➔ [▶/⏸ 정중앙 재생] ➔ [▶| 다음 구간] */}
      <View
        style={[
          styles.transportRow,
          effectiveControlMode === 'advanced' && styles.transportRowAdvanced,
          { gap: transportGap, alignItems: 'center' },
        ]}
      >
        {/* 1. [|◀ 이전 구간 / 스마트 다시듣기 / 되감기] */}
        <TouchableOpacity
          style={[
            effectiveControlMode === 'advanced' ? styles.advStepBtn : styles.stepBtn,
            { width: stepBtnSize, height: stepBtnSize },
          ]}
          delayLongPress={gestures?.trackSkipHoldDurationMs ?? 500}
          onLongPress={(gestures?.trackSkipHoldDurationMs ?? 500) > 0 ? gestures?.onPrevStepLongPress : undefined}
          onPressOut={gestures?.onPrevStepPressOut}
          onPress={handlePressPrev}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={hasSegments ? '이전 구간 / 스마트 다시듣기' : `${mediaSeekSeconds}초 뒤로 이동`}
        >
          <Ionicons
            name="play-skip-back"
            size={stepIconSize}
            color="#e4e4e7"
          />
          {!hasSegments && (
            <View style={styles.fixedSecondsBadge}>
              <Text style={styles.fixedSecondsText}>-{mediaSeekSeconds}s</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* 2. 중앙 단일 원형 재생/일시정지 버튼 (다크 글래스 + 화이트 아이콘) */}
        <TouchableOpacity
          style={[
            effectiveControlMode === 'advanced' ? styles.advPlayPauseBtn : styles.playPauseBtn,
            {
              width: playBtnSize,
              height: playBtnSize,
              borderRadius: Math.round(playBtnSize / 2),
            },
          ]}
          delayLongPress={220}
          onLongPress={gestures?.playButtonHoldEnabled !== false ? gestures?.onPlayBtnLongPress : undefined}
          onPressOut={gestures?.onPlayBtnPressOut}
          onPress={handleTogglePlay}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? '일시정지' : '재생'}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={playIconSize}
            color="#ffffff"
            style={
              !isPlaying
                ? { marginLeft: Math.round(2.5 * (controlMetrics?.scale ?? 1)) }
                : undefined
            }
          />
        </TouchableOpacity>

        {/* 3. [▶| 다음 구간 / 건너뛰기] */}
        <TouchableOpacity
          style={[
            effectiveControlMode === 'advanced' ? styles.advStepBtn : styles.stepBtn,
            { width: stepBtnSize, height: stepBtnSize },
          ]}
          delayLongPress={gestures?.trackSkipHoldDurationMs ?? 500}
          onLongPress={(gestures?.trackSkipHoldDurationMs ?? 500) > 0 ? gestures?.onNextStepLongPress : undefined}
          onPressOut={gestures?.onNextStepPressOut}
          onPress={handlePressNext}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={hasSegments ? '다음 구간으로 이동' : `${mediaSeekSeconds}초 앞으로 이동`}
        >
          <Ionicons
            name="play-skip-forward"
            size={stepIconSize}
            color="#e4e4e7"
          />
          {!hasSegments && (
            <View style={styles.fixedSecondsBadge}>
              <Text style={styles.fixedSecondsText}>+{mediaSeekSeconds}s</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* 우측(오른손)/좌측(왼손): 자동반복 모드 버튼 & [3단계 슬림 시] 플레이어앱 뒤로(접기) 버튼 */}
      <View
        style={[
          styles.controlsSide,
          styles.controlsSideRight,
          isMinimal && {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 4,
          },
          playerHandedness === 'left' && {
            alignItems: isMinimal ? 'center' : 'flex-start',
            justifyContent: 'flex-start',
            flexDirection: isMinimal ? 'row-reverse' : undefined,
          },
        ]}
      >
        {/* 1. A·B 구간 반복 버튼 */}
        <TouchableOpacity
          style={[
            styles.loopBtn,
            {
              width: controlMetrics?.sideBtnSize ?? 50,
              height: controlMetrics?.sideBtnSize ?? 50,
            },
          ]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            onToggleAb?.();
          }}
          onLongPress={
            onOpenTrackmarkList
              ? () => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                  onOpenTrackmarkList();
                }
              : undefined
          }
          delayLongPress={360}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={
            isAbActive && !quickLoopSeconds
              ? 'A-B 구간 반복 활성화됨 (탭하여 해제, 길게 눌러 목록)'
              : isAActive
              ? 'A 지점 설정됨 (탭하여 B 지점 설정)'
              : 'A-B 구간 반복 설정 (길게 눌러 목록)'
          }
        >
          <Text
            numberOfLines={1}
            style={[
              styles.abText,
              {
                fontSize: isMinimal ? 16 : Math.max(18, (controlMetrics?.sideAbTextSize ?? 20)),
              },
            ]}
          >
            <Text style={{ color: isAActive ? ACCENT_COLORS.sky.primary : '#e4e4e7' }}>A</Text>
            <Text style={{ color: isAbActive && !quickLoopSeconds ? ACCENT_COLORS.sky.primary : 'rgba(228, 228, 231, 0.45)' }}>·</Text>
            <Text style={{ color: isBActive ? ACCENT_COLORS.sky.primary : '#e4e4e7' }}>B</Text>
          </Text>
        </TouchableOpacity>

        {/* 2. [3단계 슬림 전용] 구간반복 버튼 오른쪽에 플레이어앱 뒤로 버튼 (아래방향 꺾쇠) */}
        {isMinimal && (
          <TouchableOpacity
            style={[
              styles.loopBtn,
              {
                width: controlMetrics?.sideBtnSize ?? 40,
                height: controlMetrics?.sideBtnSize ?? 40,
              },
            ]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onBack?.();
            }}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="플레이어 숨기기 (백그라운드 재생 유지)"
          >
            <Ionicons
              name="chevron-down"
              size={23}
              color="#ffffff"
            />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
});

PlayerFullStudyControls.displayName = 'PlayerFullStudyControls';
