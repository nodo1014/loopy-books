import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';

interface Props {
  visible: boolean;
  currentCount: number;
  onClose: () => void;
  onSelectCount: (count: number) => void;
}

interface CountChipProps {
  count: number;
  isSelected: boolean;
  label?: string;
  iconName?: string;
  colors: any;
  isDark: boolean;
  onPress: () => void;
}

const CountChip: React.FC<CountChipProps> = ({ count, isSelected, label, iconName, colors, isDark, onPress }) => (
  <TouchableOpacity
    style={[
      styles.countChip,
      {
        backgroundColor: isSelected
          ? (isDark ? 'rgba(34, 197, 94, 0.18)' : '#dcfce7')
          : (isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)'),
        borderColor: isSelected ? '#22c55e' : colors.border
      }
    ]}
    activeOpacity={0.7}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={count === 0 ? "무한 반복" : `${count}회 반복`}
  >
    {iconName ? (
      <Ionicons
        name={iconName as any}
        size={20}
        color={isSelected ? '#22c55e' : colors.textPrimary}
      />
    ) : (
      <Text style={[
        styles.countChipText,
        { color: isSelected ? '#22c55e' : colors.textPrimary },
        isSelected && styles.countChipTextActive
      ]}>
        {label || `${count}`}
      </Text>
    )}
  </TouchableOpacity>
);

export const RepeatCountPickerModal: React.FC<Props> = React.memo(({
  visible,
  currentCount,
  onClose,
  onSelectCount
}) => {
  const { colors, isDark } = useTheme();
  if (!visible) return null;
  const isInfinite = currentCount === 0;

  const handleSelect = (count: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSelectCount(count);
    onClose();
  };

  const handleStepDown = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (currentCount === 0) {
      onSelectCount(10);
    } else if (currentCount > 1) {
      onSelectCount(currentCount - 1);
    }
  };

  const handleStepUp = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (currentCount === 0) {
      onSelectCount(1);
    } else if (currentCount < 100) {
      onSelectCount(currentCount + 1);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      <View style={styles.backdropContainer}>
        {/* Backdrop Pressable: 바깥 탭 시 닫힘 */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        {/* Modal Card */}
        <View style={[styles.card, { backgroundColor: isDark ? '#1a1b1e' : colors.surface, borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : colors.border, shadowOpacity: isDark ? 0.6 : 0.15 }]}>
          {/* Top Drag Handle & Close Button */}
          <View style={styles.header}>
            <View style={[styles.dragPill, { backgroundColor: colors.border }]} />
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="닫기"
            >
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Header Row */}
          <View style={[styles.titleRow, { borderColor: colors.border }]}>
            <View style={styles.titleLeft}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>구간 반복 횟수</Text>
              <View style={[styles.countBadge, { backgroundColor: isDark ? 'rgba(34, 197, 94, 0.18)' : 'rgba(34, 197, 94, 0.12)' }]}>
                <Text style={[styles.countBadgeText, { color: '#22c55e' }]}>
                  {isInfinite ? '무한' : `${currentCount}회`}
                </Text>
              </View>
            </View>
            <Text style={[styles.subHintText, { color: colors.textSecondary }]}>반복 횟수 지정 또는 무한</Text>
          </View>

          {/* Stepper Card for Fine Tuning */}
          <View style={[styles.stepperCard, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)', borderColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.stepperBtn, currentCount === 1 && styles.stepperBtnDisabled]}
              onPress={handleStepDown}
              disabled={currentCount === 1}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="반복 횟수 감소"
            >
              <Ionicons
                name="remove"
                size={24}
                color={currentCount === 1 ? colors.textTertiary : '#22c55e'}
              />
            </TouchableOpacity>

            <View style={styles.stepperCenter}>
              <Text style={[styles.stepperValue, { color: colors.textPrimary }]}>
                {isInfinite ? '무한 (∞)' : `${currentCount}회`}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.stepperBtn, currentCount >= 100 && styles.stepperBtnDisabled]}
              onPress={handleStepUp}
              disabled={currentCount >= 100}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="반복 횟수 증가"
            >
              <Ionicons
                name="add"
                size={24}
                color={currentCount >= 100 ? colors.textTertiary : '#22c55e'}
              />
            </TouchableOpacity>
          </View>

          {/* Presets: 10, 20, 50, 100, 무한반복 (아이콘만) 1줄 표시 */}
          <View style={styles.chipsRow}>
            {[10, 20, 50, 100].map((count) => (
              <CountChip
                key={count}
                count={count}
                label={`${count}`}
                isSelected={currentCount === count}
                colors={colors}
                isDark={isDark}
                onPress={() => handleSelect(count)}
              />
            ))}
            <CountChip
              count={0}
              iconName="repeat"
              isSelected={isInfinite}
              colors={colors}
              isDark={isDark}
              onPress={() => handleSelect(0)}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdropContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  card: {
    width: '100%',
    maxWidth: 540,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 20,
  },
  header: {
    height: 28,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center'
  },
  dragPill: {
    width: 44,
    height: 5,
    borderRadius: 3
  },
  closeBtn: {
    position: 'absolute',
    right: 0,
    top: 0
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    marginBottom: 14
  },
  titleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800'
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '700'
  },
  subHintText: {
    fontSize: 12
  },
  stepperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    marginBottom: 12
  },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.3)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepperBtnDisabled: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    opacity: 0.35
  },
  stepperCenter: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepperValue: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums']
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4
  },
  countChip: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  countChipText: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums']
  },
  countChipTextActive: {
    fontWeight: '800'
  }
});

RepeatCountPickerModal.displayName = 'RepeatCountPickerModal';
