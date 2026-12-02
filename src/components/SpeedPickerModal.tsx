import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { MIN_PLAYBACK_SPEED, MAX_PLAYBACK_SPEED, PLAYBACK_SPEED_PRESETS } from '../constants/playbackSpeed';

interface Props {
  visible: boolean;
  currentSpeed: number;
  onClose: () => void;
  onSelectSpeed: (speed: number) => void;
  onAdjustSpeed?: (delta: number) => void;
}

interface SpeedChipProps {
  rate: number;
  isSelected: boolean;
  label?: string;
  colors: any;
  isDark: boolean;
  onPress: () => void;
}

const SpeedChip: React.FC<SpeedChipProps> = ({ rate, isSelected, label, colors, isDark, onPress }) => (
  <TouchableOpacity
    style={[
      styles.speedChip,
      {
        backgroundColor: isSelected
          ? (isDark ? 'rgba(56, 189, 248, 0.18)' : '#e0f2fe')
          : (isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)'),
        borderColor: isSelected ? '#38bdf8' : colors.border
      }
    ]}
    activeOpacity={0.7}
    onPress={onPress}
  >
    <Text style={[
      styles.speedChipText,
      { color: isSelected ? (isDark ? '#38bdf8' : '#0284c7') : colors.textPrimary },
      isSelected && styles.speedChipTextActive
    ]}>
      {label || `${rate.toFixed(1)}x`}
    </Text>
    {isSelected && (
      <View style={[styles.chipCheckDot, { backgroundColor: isDark ? '#38bdf8' : '#0284c7' }]}>
        <Ionicons name="checkmark" size={11} color="#ffffff" />
      </View>
    )}
  </TouchableOpacity>
);

export const SpeedPickerModal: React.FC<Props> = React.memo(({
  visible,
  currentSpeed,
  onClose,
  onSelectSpeed,
  onAdjustSpeed
}) => {
  const { colors, isDark } = useTheme();
  if (!visible) return null;
  const isDefault = Math.abs(currentSpeed - 1.0) < 0.05;

  const handleSelect = (speed: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSelectSpeed(speed);
    onClose();
  };

  const handleStepDown = () => {
    if (currentSpeed <= MIN_PLAYBACK_SPEED + 0.001) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onAdjustSpeed) {
      onAdjustSpeed(-0.1);
    } else {
      const next = Math.max(MIN_PLAYBACK_SPEED, Number((currentSpeed - 0.1).toFixed(1)));
      onSelectSpeed(next);
    }
  };

  const handleStepUp = () => {
    if (currentSpeed >= MAX_PLAYBACK_SPEED - 0.001) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onAdjustSpeed) {
      onAdjustSpeed(0.1);
    } else {
      const next = Math.min(MAX_PLAYBACK_SPEED, Number((currentSpeed + 0.1).toFixed(1)));
      onSelectSpeed(next);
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
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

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
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>재생 속도 설정</Text>
              <View style={[styles.countBadge, { backgroundColor: isDefault ? (isDark ? 'rgba(34, 197, 94, 0.18)' : '#dcfce7') : (isDark ? 'rgba(56, 189, 248, 0.18)' : '#e0f2fe') }]}>
                <Text style={[styles.countBadgeText, { color: isDefault ? '#22c55e' : (isDark ? '#38bdf8' : '#0284c7') }]}>
                  {currentSpeed.toFixed(1)}x
                </Text>
              </View>
            </View>
            <Text style={[styles.subHintText, { color: colors.textSecondary }]}>{`${MIN_PLAYBACK_SPEED.toFixed(1)}x ~ ${MAX_PLAYBACK_SPEED.toFixed(1)}x 피치 보존 배속`}</Text>
          </View>

          {/* Stepper Card for Fine Tuning */}
          <View style={[styles.stepperCard, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)', borderColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.stepperBtn, currentSpeed <= MIN_PLAYBACK_SPEED + 0.001 && styles.stepperBtnDisabled]}
              onPress={handleStepDown}
              disabled={currentSpeed <= MIN_PLAYBACK_SPEED + 0.001}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel="0.1 배속 느리게"
            >
              <Ionicons
                name="remove"
                size={18}
                color={currentSpeed <= MIN_PLAYBACK_SPEED + 0.001 ? colors.textTertiary : '#38bdf8'}
              />
              <Text style={[styles.stepperBtnLabel, currentSpeed <= MIN_PLAYBACK_SPEED + 0.001 && { color: colors.textTertiary }]}>
                -0.1x
              </Text>
            </TouchableOpacity>

            <View style={styles.stepperCenter}>
              <Text style={[styles.stepperValue, { color: colors.textPrimary }]}>{currentSpeed.toFixed(1)}x</Text>
              <View
                style={[
                  styles.statusBadge,
                  isDefault ? styles.statusBadgeNormal : currentSpeed < 1.0 ? styles.statusBadgeSlow : styles.statusBadgeFast
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    isDefault ? styles.statusBadgeTextNormal : currentSpeed < 1.0 ? styles.statusBadgeTextSlow : styles.statusBadgeTextFast
                  ]}
                >
                  {isDefault ? '표준 속도' : currentSpeed < 1.0 ? '느린 배속' : '빠른 배속'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.stepperBtn, currentSpeed >= MAX_PLAYBACK_SPEED - 0.001 && styles.stepperBtnDisabled]}
              onPress={handleStepUp}
              disabled={currentSpeed >= MAX_PLAYBACK_SPEED - 0.001}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel="0.1 배속 빠르게"
            >
              <Ionicons
                name="add"
                size={18}
                color={currentSpeed >= MAX_PLAYBACK_SPEED - 0.001 ? colors.textTertiary : '#38bdf8'}
              />
              <Text style={[styles.stepperBtnLabel, currentSpeed >= MAX_PLAYBACK_SPEED - 0.001 && { color: colors.textTertiary }]}>
                +0.1x
              </Text>
            </TouchableOpacity>
          </View>

          {/* Section: 어학 집중 배속 (0.7x ~ 1.3x) */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>어학 집중 배속</Text>
            {!isDefault && (
              <TouchableOpacity
                style={[styles.resetPill, { backgroundColor: isDark ? 'rgba(56, 189, 248, 0.12)' : '#e0f2fe' }]}
                onPress={() => handleSelect(1.0)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Ionicons name="refresh" size={11} color={isDark ? '#38bdf8' : '#0284c7'} />
                <Text style={[styles.resetPillText, { color: isDark ? '#38bdf8' : '#0284c7' }]}>1.0x 기본 복원</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Slow Speeds: 0.7x, 0.8x, 0.9x */}
          <View style={styles.chipsRow}>
            {PLAYBACK_SPEED_PRESETS.slow.map((rate) => (
              <SpeedChip
                key={rate}
                rate={rate}
                isSelected={Math.abs(currentSpeed - rate) < 0.05}
                colors={colors}
                isDark={isDark}
                onPress={() => handleSelect(rate)}
              />
            ))}
          </View>

          {/* Standard 1.0x Full-width Button */}
          <TouchableOpacity
            style={[
              styles.standardBtn,
              { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)', borderColor: colors.border },
              isDefault && [styles.standardBtnActive, { borderColor: '#22c55e', backgroundColor: isDark ? 'rgba(34, 197, 94, 0.12)' : '#dcfce7' }]
            ]}
            activeOpacity={0.75}
            onPress={() => handleSelect(1.0)}
          >
            <View style={styles.standardBtnContent}>
              <Ionicons
                name="play-circle"
                size={20}
                color={isDefault ? '#22c55e' : colors.textSecondary}
              />
              <Text style={[styles.standardBtnText, { color: isDefault ? '#22c55e' : colors.textPrimary }, isDefault && styles.standardBtnTextActive]}>
                1.0x (표준 원본 속도)
              </Text>
            </View>
            {isDefault ? (
              <Ionicons name="checkmark-circle" size={20} color="#22c55e" />
            ) : (
              <Ionicons name="ellipse-outline" size={18} color={colors.textTertiary} />
            )}
          </TouchableOpacity>

          {/* Fast Speeds: 1.1x, 1.2x, 1.3x */}
          <View style={styles.chipsRow}>
            {PLAYBACK_SPEED_PRESETS.fastStudy.map((rate) => (
              <SpeedChip
                key={rate}
                rate={rate}
                isSelected={Math.abs(currentSpeed - rate) < 0.05}
                colors={colors}
                isDark={isDark}
                onPress={() => handleSelect(rate)}
              />
            ))}
          </View>

          {/* Section: 기타 배속 */}
          <View style={[styles.sectionHeaderRow, { marginTop: 12 }]}>
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>기타 배속</Text>
          </View>
          <View style={styles.chipsRow}>
            {PLAYBACK_SPEED_PRESETS.extra.map((rate) => (
              <SpeedChip
                key={rate}
                rate={rate}
                isSelected={Math.abs(currentSpeed - rate) < 0.05}
                colors={colors}
                isDark={isDark}
                onPress={() => handleSelect(rate)}
              />
            ))}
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
    marginBottom: 12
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
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    marginBottom: 12
  },
  stepperBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8
  },
  stepperBtnDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(255, 255, 255, 0.06)'
  },
  stepperBtnLabel: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '700'
  },
  stepperBtnLabelDisabled: {
    color: '#4b5563'
  },
  stepperCenter: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepperValue: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums']
  },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginTop: 2 },
  statusBadgeNormal: { backgroundColor: 'rgba(34, 197, 94, 0.18)' },
  statusBadgeSlow: { backgroundColor: 'rgba(245, 158, 11, 0.18)' },
  statusBadgeFast: { backgroundColor: 'rgba(56, 189, 248, 0.18)' },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  statusBadgeTextNormal: { color: '#4ade80' },
  statusBadgeTextSlow: { color: '#fbbf24' },
  statusBadgeTextFast: { color: '#38bdf8' },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  sectionLabel: { color: '#9ca3af', fontSize: 12, fontWeight: '700', letterSpacing: 0.2 },
  resetPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(56, 189, 248, 0.12)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  resetPillText: { color: '#38bdf8', fontSize: 11, fontWeight: '700' },
  chipsRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  speedChip: { flex: 1, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  speedChipActive: { borderColor: '#38bdf8' },
  speedChipText: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  speedChipTextActive: { fontWeight: '800' },
  chipCheckDot: { position: 'absolute', top: 4, right: 5, width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  standardBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 11, marginBottom: 8 },
  standardBtnActive: { backgroundColor: 'rgba(34, 197, 94, 0.14)', borderColor: '#22c55e' },
  standardBtnContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  standardBtnText: { color: '#d1d5db', fontSize: 14, fontWeight: '700' },
  standardBtnTextActive: { color: '#ffffff', fontWeight: '800' }
});

SpeedPickerModal.displayName = 'SpeedPickerModal';
