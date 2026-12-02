import React, { useCallback } from 'react';
import { View, Text, TouchableOpacity, Animated } from 'react-native';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { EdgeInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as ScreenOrientation from 'expo-screen-orientation';
import { PlayerLoopMode, PlayerDisplayMode, LandscapeViewMode } from '../../../types';
import { formatTime } from '../../../data/videos';
import { SeekBar } from '../../SeekBar';
import { ACCENT_COLORS } from '../../../theme/tokens';
import { styles } from '../../LoopyPlayerView.styles';
import { usePlayerContext } from '../PlayerContext';
import { getLandscapeNotchSafeInsets } from '../../../core/fullscreenNotchMetrics';
import {
  resolvePlayerDisplayMode,
  getNextPlayerDisplayMode,
  getPlayerDisplayModeToast,
  getPlayerDisplayModeAccessibilityLabel,
} from '../playerDisplayMode';

export interface FullscreenTopPlaybarProps {
  insets: EdgeInsets;
  landscapeOrientation?: ScreenOrientation.Orientation | null;
  isTopBarVisible: boolean;
  hudFadeAnim: Animated.Value;
  displayTime: number;
  duration: number;
  seekingRatio: number | null;
  progressRatio: number;
  onSeek: (r: number) => void;
  onSeeking: (r: number) => void;
  pointA?: number | null;
  pointB?: number | null;
  loopMode?: PlayerLoopMode;
  loopPulseAnim?: Animated.Value;
  onCycleLoopMode?: () => void;
  onResetLoopMode?: () => void;
  onToggleLandscapeViewMode?: (targetMode?: LandscapeViewMode) => void;
  squareCrop?: boolean;
  playerDisplayMode?: PlayerDisplayMode;
  onToggleSquareCrop?: () => void;
  isShorts?: boolean;
  showToast?: (msg: string, durationMs?: number, icon?: any) => void;
  onClose?: () => void;
  onClosePlayer?: () => void;
  onBack?: () => void;
}

export const FullscreenTopPlaybar: React.FC<FullscreenTopPlaybarProps> = React.memo(({
  insets,
  landscapeOrientation,
  isTopBarVisible,
  hudFadeAnim,
  displayTime,
  duration,
  seekingRatio,
  progressRatio,
  onSeek,
  onSeeking,
  pointA,
  pointB,
  loopMode: _loopMode,
  loopPulseAnim: _loopPulseAnim,
  onCycleLoopMode: _onCycleLoopMode,
  onResetLoopMode: _onResetLoopMode,
  onToggleLandscapeViewMode,
  squareCrop,
  playerDisplayMode,
  onToggleSquareCrop,
  isShorts,
  showToast,
  onClose,
  onClosePlayer,
  onBack,
}) => {
  const {
    onClosePlayer: ctxClosePlayer,
    onBack: ctxBack,
    onToggleLandscapeViewMode: ctxToggleLandscapeViewMode,
  } = usePlayerContext();
  const currentMode = resolvePlayerDisplayMode(playerDisplayMode, squareCrop);
  const { leftNotchInset, rightNotchInset } = getLandscapeNotchSafeInsets(
    insets,
    landscapeOrientation
  );

  const handleClose = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (onClose) {
      onClose();
    } else if (onClosePlayer) {
      onClosePlayer();
    } else if (ctxClosePlayer) {
      ctxClosePlayer();
    } else if (onBack) {
      onBack();
    } else if (ctxBack) {
      ctxBack();
    }
  }, [onClose, onClosePlayer, ctxClosePlayer, onBack, ctxBack]);

  const handleToggleMenu = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (onToggleLandscapeViewMode) {
      onToggleLandscapeViewMode();
    } else if (ctxToggleLandscapeViewMode) {
      ctxToggleLandscapeViewMode();
    }
  }, [onToggleLandscapeViewMode, ctxToggleLandscapeViewMode]);

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.fullscreenProgressRow,
        {
          top: insets.top,
          left: Math.max(leftNotchInset + 8, 16),
          right: Math.max(rightNotchInset + 8, 16),
        },
      ]}
    >
      {/* 0. 창닫기 버튼 + 1. 현재 재생 시간 */}
      <Animated.View
        pointerEvents={isTopBarVisible ? 'auto' : 'none'}
        style={[styles.fullscreenProgressLeft, { opacity: hudFadeAnim }]}
      >
        <TouchableOpacity
          style={styles.fullscreenCloseBtn}
          onPress={handleClose}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="플레이어 닫기"
        >
          <Ionicons name="close" size={24} color="#ffffff" />
        </TouchableOpacity>

        <Text style={[styles.fullscreenTimeVal, { color: '#ffffff', fontWeight: '700' }]} numberOfLines={1}>
          {formatTime(displayTime)}
        </Text>
      </Animated.View>

      {/* 2. 시크바 */}
      <Animated.View
        pointerEvents={isTopBarVisible ? 'auto' : 'none'}
        style={[styles.fullscreenTimeSeek, { opacity: hudFadeAnim }]}
      >
        <SeekBar
          style={{ width: '100%' }}
          progress={seekingRatio !== null ? seekingRatio : progressRatio}
          onSeek={onSeek}
          onSeeking={onSeeking}
          trackHeight={3}
          thumbSize={10}
          fillColor="#8e8e93"
          abRange={
            pointA !== null && pointA !== undefined
              ? {
                  startRatio: duration > 0 ? pointA / duration : 0,
                  endRatio:
                    pointB !== null && pointB !== undefined && duration > 0
                      ? pointB / duration
                      : null,
                }
              : null
          }
        />
      </Animated.View>

      {/* 3. 총 영상 길이 */}
      <Animated.Text
        style={[
          styles.fullscreenTimeVal,
          { color: 'rgba(255, 255, 255, 0.45)', opacity: hudFadeAnim },
        ]}
        numberOfLines={1}
      >
        {formatTime(duration)}
      </Animated.Text>

      {/* 4. 메뉴 보이기 / 숨김 토글 버튼 (모든 메뉴가 숨겨진 상태에서도 항상 표시) */}
      <TouchableOpacity
        style={[
          styles.fullscreenMenuBtn,
          !isTopBarVisible && styles.fullscreenMenuBtnImmersive,
        ]}
        onPress={handleToggleMenu}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={isTopBarVisible ? '메뉴 숨기기' : '메뉴 보이기'}
      >
        <Ionicons
          name={isTopBarVisible ? 'eye-off-outline' : 'eye-outline'}
          size={18}
          color={isTopBarVisible ? '#e4e4e7' : '#ffffff'}
        />
      </TouchableOpacity>

      {/* 5. 스마트핏 토글 (최대 화면 ➔ 스마트 여백 ➔ 오디오만 듣기) */}
      <Animated.View
        pointerEvents={isTopBarVisible ? 'auto' : 'none'}
        style={{ opacity: hudFadeAnim }}
      >
        <TouchableOpacity
          style={styles.fullscreenRotateBtn}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            const nextMode = getNextPlayerDisplayMode(currentMode);
            const toast = getPlayerDisplayModeToast(nextMode, {
              isShorts,
              isFullscreen: true,
            });
            showToast?.(toast.message, 1400, toast.icon);
            onToggleSquareCrop?.();
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel={getPlayerDisplayModeAccessibilityLabel(currentMode, true)}
        >
          {currentMode === 'audioOnly' ? (
            <Ionicons
              name="headset"
              size={19}
              color={ACCENT_COLORS.sky.primary}
            />
          ) : (
            <MaterialCommunityIcons
              name={currentMode === 'smartfit' ? 'fit-to-screen' : 'fit-to-screen-outline'}
              size={20}
              color={currentMode === 'smartfit' ? ACCENT_COLORS.emerald.success : '#e4e4e7'}
            />
          )}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
});

FullscreenTopPlaybar.displayName = 'FullscreenTopPlaybar';
