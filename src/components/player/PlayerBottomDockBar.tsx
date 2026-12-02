import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ACCENT_COLORS } from '../../theme/tokens';
import { usePlayerContext } from './PlayerContext';

export interface PlayerBottomDockBarProps {
  visible?: boolean;
  controlMetrics?: {
    scale?: number;
    sideBtnSize?: number;
  };
}

/**
 * 세로모드 플레이어 최하단 전용 학습 바 (1·2단계 덱 테마에서 표시).
 * - 좌측(오른손 기준): 퀵 설정(...)
 * - 중앙: [↺ 3초] [↺ 5초] 퀵루프 · [PLAYLIST] (재생목록·트랙마크·AB루프)
 * - 우측(오른손 기준): 현재 시점 트랙마크(북마크) 추가
 */
export const PlayerBottomDockBar: React.FC<PlayerBottomDockBarProps> = React.memo(({
  visible = true,
  controlMetrics,
}) => {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const {
    playerHandedness = 'right',
    isAbActive = false,
    quickLoopSeconds = null,
    onToggleQuickLoop,
    onOpenQueueModal,
    onAddTrackmark,
    onOpenQuickSettings,
  } = usePlayerContext();

  if (!visible) return null;

  const isNarrowBar = windowWidth <= 385;
  const isCompactBar = windowWidth <= 350;
  const isSmartphone = Math.min(windowWidth, windowHeight) < 500;
  const isTabletOrDesktop = !isSmartphone;
  const playerScale =
    controlMetrics?.scale ??
    (isTabletOrDesktop
      ? Math.min(Math.max(windowWidth / 480, 1.25), 1.55)
      : Math.min(Math.max(windowWidth / 375, 0.88), 1.15));

  const edgeBtnWidth = controlMetrics?.sideBtnSize ?? Math.round((isTabletOrDesktop ? 52 : 50) * playerScale);
  const edgeBarHeight = Math.max(44, Math.round(44 * playerScale));
  const settingsIconSize = Math.round(30 * playerScale);

  const isQuick3Active = isAbActive && quickLoopSeconds === 3;
  const isQuick5Active = isAbActive && quickLoopSeconds === 5;

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.playerDedicatedBar,
          { height: edgeBarHeight },
          playerHandedness === 'left' && { flexDirection: 'row-reverse' },
        ]}
      >
        {/* 1. 퀵 설정 버튼 */}
        <View style={[styles.playerBarGroup, { width: edgeBtnWidth }]}>
          <TouchableOpacity
            style={[styles.playerEdgeIconBtn, { width: edgeBtnWidth, height: edgeBarHeight }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onOpenQuickSettings?.();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="플레이어 환경설정"
          >
            <Ionicons
              name="ellipsis-horizontal"
              size={settingsIconSize}
              color="#e4e4e7"
            />
          </TouchableOpacity>
        </View>

        {/* 2. 중앙 그룹: -3초 퀵루프 · -5초 퀵루프 · PLAYLIST */}
        <View
          style={[
            styles.playerCenterControlsGroup,
            isNarrowBar && styles.playerCenterControlsGroupNarrow,
            isCompactBar && styles.playerCenterControlsGroupCompact,
          ]}
        >
          <TouchableOpacity
            style={[
              styles.playerPlaylistCapsuleBtn,
              isNarrowBar && styles.playerPlaylistCapsuleBtnNarrow,
              isCompactBar && styles.playerPlaylistCapsuleBtnCompact,
              isQuick3Active && styles.quickLoopCapsuleActive,
            ]}
            onPress={() => onToggleQuickLoop?.(3)}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 4 }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={isQuick3Active ? '이전 3초 퀵루프 끄기' : '이전 3초 퀵루프 시작'}
            accessibilityState={{ selected: isQuick3Active }}
          >
            <Ionicons
              name="refresh"
              size={isCompactBar ? 11 : 12}
              color={isQuick3Active ? ACCENT_COLORS.sky.primary : '#e4e4e7'}
              style={{ marginRight: 3 }}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.playerPlaylistCapsuleText,
                isNarrowBar && styles.playerPlaylistCapsuleTextNarrow,
                isCompactBar && styles.playerPlaylistCapsuleTextCompact,
                isQuick3Active && { color: ACCENT_COLORS.sky.primary },
              ]}
            >
              3초 루프
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.playerPlaylistCapsuleBtn,
              isNarrowBar && styles.playerPlaylistCapsuleBtnNarrow,
              isCompactBar && styles.playerPlaylistCapsuleBtnCompact,
              isQuick5Active && styles.quickLoopCapsuleActive,
            ]}
            onPress={() => onToggleQuickLoop?.(5)}
            hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={isQuick5Active ? '이전 5초 퀵루프 끄기' : '이전 5초 퀵루프 시작'}
            accessibilityState={{ selected: isQuick5Active }}
          >
            <Ionicons
              name="refresh"
              size={isCompactBar ? 11 : 12}
              color={isQuick5Active ? ACCENT_COLORS.sky.primary : '#e4e4e7'}
              style={{ marginRight: 3 }}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.playerPlaylistCapsuleText,
                isNarrowBar && styles.playerPlaylistCapsuleTextNarrow,
                isCompactBar && styles.playerPlaylistCapsuleTextCompact,
                isQuick5Active && { color: ACCENT_COLORS.sky.primary },
              ]}
            >
              5초 루프
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.playerPlaylistCapsuleBtn,
              isNarrowBar && styles.playerPlaylistCapsuleBtnNarrow,
              isCompactBar && styles.playerPlaylistCapsuleBtnCompact,
            ]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onOpenQueueModal?.();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 4, right: 8 }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="재생목록 및 AB 루프 보기"
          >
            <Text
              numberOfLines={1}
              style={[
                styles.playerPlaylistCapsuleText,
                isNarrowBar && styles.playerPlaylistCapsuleTextNarrow,
                isCompactBar && styles.playerPlaylistCapsuleTextCompact,
              ]}
            >
              LIST
            </Text>
          </TouchableOpacity>
        </View>

        {/* 3. 우측: 현재 시점 구간 북마크(트랙마크) 추가 */}
        <View style={[styles.playerBarGroup, { width: edgeBtnWidth }]}>
          <TouchableOpacity
            style={[styles.playerEdgeIconBtn, { width: edgeBtnWidth, height: edgeBarHeight }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onAddTrackmark?.();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="현재 시점 구간 북마크 추가"
          >
            <Ionicons
              name="bookmark-outline"
              size={22}
              color="#e4e4e7"
            />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

PlayerBottomDockBar.displayName = 'PlayerBottomDockBar';

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 4,
    paddingTop: 8,
  },
  playerDedicatedBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: 'transparent',
  },
  playerBarGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: 50,
    flexShrink: 0,
  },
  playerEdgeIconBtn: {
    width: 50,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerAbBtnText: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  playerCenterControlsGroup: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 0,
  },
  playerCenterControlsGroupNarrow: {
    gap: 5,
  },
  playerCenterControlsGroupCompact: {
    gap: 4,
  },
  playerPlaylistCapsuleBtn: {
    height: 30,
    flexDirection: 'row',
    paddingHorizontal: 12,
    borderRadius: 9999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
  },
  quickLoopCapsuleActive: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderColor: 'rgba(56, 189, 248, 0.5)',
  },
  playerPlaylistCapsuleBtnNarrow: {
    paddingHorizontal: 10,
  },
  playerPlaylistCapsuleBtnCompact: {
    paddingHorizontal: 8,
  },
  playerPlaylistCapsuleText: {
    color: '#e4e4e7',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  playerPlaylistCapsuleTextNarrow: {
    fontSize: 11,
    letterSpacing: 0.6,
  },
  playerPlaylistCapsuleTextCompact: {
    fontSize: 10.5,
    letterSpacing: 0.3,
  },
});
