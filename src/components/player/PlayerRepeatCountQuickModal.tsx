import React, { useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme';

export interface PlayerRepeatCountQuickModalProps {
  visible: boolean;
  onClose: () => void;
  currentCount: number;
  onSelectCount?: (count: number) => void;
  playerHandedness?: 'left' | 'right';
  isRepeatOn?: boolean;
  onToggleRepeat?: () => void;
  bottomOffset?: number;
}

const REPEAT_OPTIONS = [
  { label: '2회', value: 2 },
  { label: '5회', value: 5 },
  { label: '10회', value: 10 },
  { label: '무한 (∞)', value: 0 },
] as const;

export const PlayerRepeatCountQuickModal: React.FC<PlayerRepeatCountQuickModalProps> = React.memo(({
  visible,
  onClose,
  currentCount,
  onSelectCount,
  playerHandedness = 'right',
  isRepeatOn = false,
  onToggleRepeat,
  bottomOffset = 84,
}) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const handleSelect = useCallback((value: number) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onSelectCount?.(value);
    if (!isRepeatOn && onToggleRepeat) {
      onToggleRepeat();
    }
    // 시각 피드백 직후 닫기
    setTimeout(() => {
      onClose();
    }, 120);
  }, [onSelectCount, isRepeatOn, onToggleRepeat, onClose]);

  if (!visible) return null;

  const isLeftHanded = playerHandedness === 'left';
  const calculatedBottom = Math.max(insets.bottom, 12) + bottomOffset;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        {/* 바깥 배경 탭 시 닫힘 */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        {/* ⭐️ 엄지손가락 친화적 퀵 팝오버 카드 */}
        <View
          style={[
            styles.popoverContainer,
            {
              bottom: calculatedBottom,
              backgroundColor: isDark ? colors.playerSurfaceElevated : colors.surface,
              borderColor: isDark ? colors.border : colors.borderSubtle,
            },
            isLeftHanded ? styles.alignLeft : styles.alignRight,
          ]}
          accessibilityRole="dialog"
          accessibilityLabel="구간 반복 횟수 빠른 설정"
        >
          {/* 헤더 행: 타이틀 & 닫기 버튼 */}
          <View style={styles.headerRow}>
            <View style={styles.titleWrap}>
              <Ionicons
                name="repeat"
                size={16}
                color={colors.textPrimary}
                style={styles.headerIcon}
              />
              <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
                구간 반복 횟수
              </Text>
            </View>

            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="닫기"
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* 옵션 칩 버튼 행 (44×44pt 보장 터치 타겟) */}
          <View style={styles.optionsRow}>
            {REPEAT_OPTIONS.map((opt) => {
              const isSelected = currentCount === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[
                    styles.optionChip,
                    {
                      backgroundColor: isSelected
                        ? colors.textPrimary
                        : (isDark ? colors.playerSurfaceSubtle : colors.surfaceSubtle),
                      borderColor: isSelected
                        ? colors.textPrimary
                        : (isDark ? colors.borderSubtle : colors.border),
                    },
                  ]}
                  onPress={() => handleSelect(opt.value)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={`${opt.label}${isSelected ? ', 선택됨' : ''}`}
                >
                  <Text
                    style={[
                      styles.optionText,
                      {
                        color: isSelected ? (isDark ? '#000000' : '#ffffff') : colors.textPrimary,
                        fontWeight: isSelected ? '700' : '500',
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 안내 보조 텍스트 */}
          <Text style={[styles.helperText, { color: colors.textTertiary }]}>
            {isRepeatOn
              ? `현재 ${currentCount === 0 ? '무한(∞)' : `${currentCount}회`} 반복 중`
              : '선택 시 구간 반복이 자동으로 켜집니다'}
          </Text>

          {/* 말풍선 꼬리 인디케이터 (왼손/오른손 버튼 위치 가리킴) */}
          <View
            style={[
              styles.pointerTriangle,
              {
                borderTopColor: isDark ? colors.playerSurfaceElevated : colors.surface,
              },
              isLeftHanded ? styles.pointerLeft : styles.pointerRight,
            ]}
          />
        </View>
      </View>
    </Modal>
  );
});

PlayerRepeatCountQuickModal.displayName = 'PlayerRepeatCountQuickModal';

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  popoverContainer: {
    position: 'absolute',
    minWidth: 260,
    maxWidth: 320,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  alignLeft: {
    left: 16,
  },
  alignRight: {
    right: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIcon: {
    marginRight: 6,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  closeBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 8,
  },
  optionChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  optionText: {
    fontSize: 13,
    letterSpacing: -0.2,
  },
  helperText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 2,
  },
  pointerTriangle: {
    position: 'absolute',
    bottom: -8,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  pointerLeft: {
    left: 28,
  },
  pointerRight: {
    right: 28,
  },
});
