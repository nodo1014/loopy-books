import React, { useCallback, useRef } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useVolumeControl } from '../../hooks/useVolumeControl';
import { emitGesturePill } from '../../hooks/player/usePlayerGesturePanResponder';

export interface PlayerBottomVolumeStepperProps {
  onVolumeChange?: (volume: number) => void;
  style?: StyleProp<ViewStyle>;
}

// ⭐️ 볼륨 스텝 단위:
// - 10 이하: 2단계 미세 조정 (0, 2, 4, 6, 8, 10)
// - 10 ~ 50: 5단위 조정 (15, 20, 25, 30, 35, 40, 45, 50)
// - 50 초과: 10단위 조정 (60, 70, 80, 90, 100)
const VOLUME_STEPS = [0, 2, 4, 6, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100] as const;

const getVolumeIcon = (percent: number): any => {
  if (percent <= 0) return 'volume-mute';
  if (percent <= 30) return 'volume-low';
  if (percent <= 70) return 'volume-medium';
  return 'volume-high';
};

const getVolumeTitle = (percent: number): string => {
  if (percent <= 0) return '음소거 (0%)';
  if (percent >= 100) return '볼륨 100% (최대)';
  return `볼륨 ${percent}%`;
};

/**
 * ⭐️ 플레이어 하단 2분할 볼륨 스테퍼 (- / +)
 * - 중간 숫자를 제거하여 손가락 터치 시 가림 현상을 방지
 * - -/+ 아이콘 및 터치 영역을 대폭 확장
 * - 조작 시 플레이어 최상단 헤더 중앙 배너(VideoGesturePill)에 직관적인 피드백 즉시 표시
 */
export const PlayerBottomVolumeStepper: React.FC<PlayerBottomVolumeStepperProps> = React.memo(({
  onVolumeChange,
  style,
}) => {
  const {
    volume,
    setVolume,
  } = useVolumeControl({
    onVolumeChange,
  });

  const stepTimerRef = useRef<NodeJS.Timeout | null>(null);

  const stopAutoStep = useCallback(() => {
    if (stepTimerRef.current) {
      clearInterval(stepTimerRef.current);
      stepTimerRef.current = null;
    }
  }, []);

  const handleStepDown = useCallback(() => {
    const cur = Math.round(volume * 100);
    if (cur <= 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      emitGesturePill({ icon: 'volume-mute', title: '음소거 (0%)' });
      return;
    }
    let next = 0;
    for (let i = VOLUME_STEPS.length - 1; i >= 0; i--) {
      if (VOLUME_STEPS[i] < cur) {
        next = VOLUME_STEPS[i];
        break;
      }
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setVolume(next / 100, true);
    emitGesturePill({ icon: getVolumeIcon(next), title: getVolumeTitle(next) });
  }, [volume, setVolume]);

  const handleStepUp = useCallback(() => {
    const cur = Math.round(volume * 100);
    if (cur >= 100) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      emitGesturePill({ icon: 'volume-high', title: '볼륨 100% (최대)' });
      return;
    }
    let next = 100;
    for (let i = 0; i < VOLUME_STEPS.length; i++) {
      if (VOLUME_STEPS[i] > cur) {
        next = VOLUME_STEPS[i];
        break;
      }
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setVolume(next / 100, true);
    emitGesturePill({ icon: getVolumeIcon(next), title: getVolumeTitle(next) });
  }, [volume, setVolume]);

  const handleLongPressDown = useCallback(() => {
    handleStepDown();
    stopAutoStep();
    stepTimerRef.current = setInterval(handleStepDown, 130);
  }, [handleStepDown, stopAutoStep]);

  const handleLongPressUp = useCallback(() => {
    handleStepUp();
    stopAutoStep();
    stepTimerRef.current = setInterval(handleStepUp, 130);
  }, [handleStepUp, stopAutoStep]);

  return (
    <View style={[styles.capsule, style]}>
      {/* 1. 볼륨 감소 (-) 버튼 */}
      <TouchableOpacity
        style={styles.stepBtn}
        onPress={handleStepDown}
        onLongPress={handleLongPressDown}
        onPressOut={stopAutoStep}
        delayLongPress={250}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel="볼륨 줄이기"
      >
        <Ionicons name="remove" size={20} color="#f4f4f5" />
      </TouchableOpacity>

      {/* 중앙 미세 구분선 */}
      <View style={styles.divider} />

      {/* 2. 볼륨 증가 (+) 버튼 */}
      <TouchableOpacity
        style={styles.stepBtn}
        onPress={handleStepUp}
        onLongPress={handleLongPressUp}
        onPressOut={stopAutoStep}
        delayLongPress={250}
        hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel="볼륨 키우기"
      >
        <Ionicons name="add" size={20} color="#f4f4f5" />
      </TouchableOpacity>
    </View>
  );
});

PlayerBottomVolumeStepper.displayName = 'PlayerBottomVolumeStepper';

const styles = StyleSheet.create({
  capsule: {
    height: 32,
    borderRadius: 9999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 2,
    minWidth: 72,
  },
  stepBtn: {
    flex: 1,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 34,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
});
