import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { usePlayerContext } from './PlayerContext';
import { ACCENT_COLORS } from '../../theme/tokens';
import {
  resolvePlayerDisplayMode,
  getNextPlayerDisplayMode,
  getPlayerDisplayModeToast,
  getPlayerDisplayModeAccessibilityLabel,
} from './playerDisplayMode';

export interface PlayerTopBarProps {
  onToggleViewMode?: () => void;
}

export const PlayerTopBar: React.FC<PlayerTopBarProps> = () => {
  const {
    video,
    squareCrop,
    playerDisplayMode,
    onToggleSquareCrop,
    onClosePlayer,
    onBack,
    showToast,
  } = usePlayerContext();

  const currentMode = resolvePlayerDisplayMode(playerDisplayMode, squareCrop);

  return (
    <View style={styles.topBar}>
      {/* ⭐️ 좌측 최상단: 플레이어 완전 창닫기 (가로모드와 동일) */}
      <Pressable
        style={({ pressed }) => [styles.topIconBtn, pressed && styles.topIconBtnPressed]}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          if (onClosePlayer) {
            onClosePlayer();
          } else {
            onBack?.();
          }
        }}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel="플레이어 닫기"
      >
        <Ionicons name="close" size={24} color="#e4e4e7" />
      </Pressable>

      {/* ⭐️ 중앙: 빈 영역 */}
      <View style={styles.topCenterArea} />

      <View style={styles.topRightActions}>
        {/* 화면 최적화 맞춤: 스마트핏 ➔ 원본비율 ➔ 오디오만 듣기 (3단계 순환 토글) */}
        <Pressable
          style={({ pressed }) => [styles.topIconBtn, pressed && styles.topIconBtnPressed]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            const nextMode = getNextPlayerDisplayMode(currentMode);
            const toast = getPlayerDisplayModeToast(nextMode, {
              isShorts: video?.isShorts,
              isFullscreen: false,
            });
            showToast?.(toast.message, 1400, toast.icon);
            onToggleSquareCrop?.();
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel={getPlayerDisplayModeAccessibilityLabel(currentMode, false)}
        >
          {currentMode === 'audioOnly' ? (
            <Ionicons
              name="headset"
              size={20}
              color={ACCENT_COLORS.sky.primary}
            />
          ) : (
            <MaterialCommunityIcons
              name={currentMode === 'smartfit' ? 'fit-to-screen' : 'fit-to-screen-outline'}
              size={21}
              color={currentMode === 'smartfit' ? ACCENT_COLORS.emerald.success : '#ffffff'}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  topBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    gap: 8,
  },
  topCenterArea: {
    flex: 1,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topIconBtnPressed: {
    opacity: 0.65,
  },
});
