import React from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';
import { showActionSheet } from '../settings/actionSheetHelper';
import { ALL_MODAL_ORIENTATIONS } from '../../core/fullscreenNotchMetrics';

export type PlaylistRepeatCount = 1 | 2 | 3 | 5 | 10 | typeof Infinity;

export interface BookmarkPlaylistSetupModalProps {
  visible: boolean;
  itemCount: number;
  itemUnitLabel?: string;
  titleLabel?: string;
  repeatCount: PlaylistRepeatCount;
  pauseSeconds: number;
  onChangeRepeatCount: (count: PlaylistRepeatCount) => void;
  onChangePauseSeconds: (sec: number) => void;
  onStart: () => void;
  onClose: () => void;
}

const REPEAT_STEP_VALUES: PlaylistRepeatCount[] = [1, 2, 3, 5, 10, Infinity];
const PAUSE_STEP_VALUES = [0, 0.5, 1, 1.5, 2, 3, 5];

function formatRepeatLabel(count: PlaylistRepeatCount): string {
  return count === Infinity ? '무한 (∞)' : `${count}회`;
}

function formatPauseLabel(sec: number): string {
  if (sec <= 0) return '없음 (0s)';
  return Number.isInteger(sec) ? `${sec}s` : `${sec.toFixed(1)}s`;
}

export const BookmarkPlaylistSetupModal: React.FC<BookmarkPlaylistSetupModalProps> = React.memo(({
  visible,
  itemCount,
  itemUnitLabel = '문장',
  titleLabel,
  repeatCount,
  pauseSeconds,
  onChangeRepeatCount,
  onChangePauseSeconds,
  onStart,
  onClose,
}) => {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  if (!visible) return null;

  const sheetBg = isDark ? '#1C1C1E' : '#F2F2F7';
  const groupBg = isDark ? '#2C2C2E' : '#FFFFFF';
  const borderColor = isDark ? 'rgba(84, 84, 88, 0.45)' : 'rgba(60, 60, 67, 0.14)';
  const dividerColor = isDark ? 'rgba(84, 84, 88, 0.4)' : 'rgba(60, 60, 67, 0.12)';
  const stepperBg = isDark ? 'rgba(255, 255, 255, 0.08)' : '#F2F2F7';

  const repeatIdx = REPEAT_STEP_VALUES.indexOf(repeatCount);
  const pauseIdx = PAUSE_STEP_VALUES.indexOf(pauseSeconds);

  const stepRepeat = (delta: -1 | 1) => {
    Haptics.selectionAsync().catch(() => {});
    const cur = repeatIdx >= 0 ? repeatIdx : 2;
    const next = Math.max(0, Math.min(REPEAT_STEP_VALUES.length - 1, cur + delta));
    onChangeRepeatCount(REPEAT_STEP_VALUES[next]);
  };

  const stepPause = (delta: -1 | 1) => {
    Haptics.selectionAsync().catch(() => {});
    const cur = pauseIdx >= 0 ? pauseIdx : 2;
    const next = Math.max(0, Math.min(PAUSE_STEP_VALUES.length - 1, cur + delta));
    onChangePauseSeconds(PAUSE_STEP_VALUES[next]);
  };

  const openRepeatSheet = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    showActionSheet<PlaylistRepeatCount>({
      title: `${itemUnitLabel} 반복 횟수`,
      currentValue: repeatCount,
      options: [
        { label: '1회', value: 1 },
        { label: '2회', value: 2 },
        { label: '3회 (기본)', value: 3 },
        { label: '5회', value: 5 },
        { label: '10회', value: 10 },
        { label: '무한 반복 (∞)', value: Infinity },
      ],
      onSelect: onChangeRepeatCount,
    });
  };

  const openPauseSheet = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    showActionSheet<number>({
      title: '반복당 시간 정지',
      message: `각 ${itemUnitLabel} 재생이 끝난 후 대기하는 시간입니다.`,
      currentValue: pauseSeconds,
      options: [
        { label: '정지 없음 (0s)', value: 0 },
        { label: '0.5초 (0.5s)', value: 0.5 },
        { label: '1초 (1s · 기본)', value: 1 },
        { label: '1.5초 (1.5s)', value: 1.5 },
        { label: '2초 (2s)', value: 2 },
        { label: '3초 (3s)', value: 3 },
        { label: '5초 (5s)', value: 5 },
      ],
      onSelect: onChangePauseSeconds,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      supportedOrientations={ALL_MODAL_ORIENTATIONS}
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: sheetBg,
              paddingBottom: Math.max(insets.bottom, 20),
            },
          ]}
        >
          {/* iOS Grabber */}
          <View style={styles.grabberWrap}>
            <View
              style={[
                styles.grabber,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(60,60,67,0.25)' },
              ]}
            />
          </View>

          {/* Header */}
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.headerSideBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.cancelText, { color: colors.textSecondary }]}>취소</Text>
            </TouchableOpacity>

            <View style={styles.headerCenter}>
              <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
                {`${itemUnitLabel} 모아듣기`}
              </Text>
              <Text style={[styles.headerSub, { color: colors.textMuted }]} numberOfLines={1}>
                {titleLabel ? `${titleLabel} · ` : ''}
                {`${itemCount}개 ${itemUnitLabel}`}
              </Text>
            </View>

            <View style={styles.headerSideBtn} />
          </View>

          {/* Inset Grouped Settings Card */}
          <Text
            style={[
              styles.sectionLabel,
              { color: isDark ? 'rgba(235,235,245,0.55)' : 'rgba(60,60,67,0.6)' },
            ]}
          >
            재생 설정
          </Text>

          <View style={[styles.groupCard, { backgroundColor: groupBg, borderColor }]}>
            {/* Row 1: 반복 횟수 */}
            <View style={styles.settingRow}>
              <View style={styles.rowLeft}>
                <View style={[styles.iconSquare, { backgroundColor: ACCENT_COLORS.sky.primary }]}>
                  <Ionicons name="repeat" size={17} color="#FFFFFF" />
                </View>
                <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>반복 횟수</Text>
              </View>

              <View style={styles.stepperWrap}>
                <TouchableOpacity
                  style={[
                    styles.stepBtn,
                    { backgroundColor: stepperBg },
                    repeatIdx <= 0 && styles.stepBtnDisabled,
                  ]}
                  disabled={repeatIdx <= 0}
                  onPress={() => stepRepeat(-1)}
                  accessibilityLabel="반복 횟수 줄이기"
                >
                  <Ionicons name="remove" size={17} color={colors.textPrimary} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.valueBtn}
                  onPress={openRepeatSheet}
                  accessibilityLabel="반복 횟수 선택"
                >
                  <Text style={[styles.valueText, { color: colors.textPrimary }]}>
                    {formatRepeatLabel(repeatCount)}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.stepBtn,
                    { backgroundColor: stepperBg },
                    repeatIdx >= REPEAT_STEP_VALUES.length - 1 && styles.stepBtnDisabled,
                  ]}
                  disabled={repeatIdx >= REPEAT_STEP_VALUES.length - 1}
                  onPress={() => stepRepeat(1)}
                  accessibilityLabel="반복 횟수 늘리기"
                >
                  <Ionicons name="add" size={17} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={[styles.insetDivider, { backgroundColor: dividerColor }]} />

            {/* Row 2: 반복당 시간 정지 */}
            <View style={styles.settingRow}>
              <View style={styles.rowLeft}>
                <View style={[styles.iconSquare, { backgroundColor: ACCENT_COLORS.amber.primary }]}>
                  <Ionicons name="pause" size={16} color="#FFFFFF" />
                </View>
                <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>반복당 정지</Text>
              </View>

              <View style={styles.stepperWrap}>
                <TouchableOpacity
                  style={[
                    styles.stepBtn,
                    { backgroundColor: stepperBg },
                    pauseIdx <= 0 && styles.stepBtnDisabled,
                  ]}
                  disabled={pauseIdx <= 0}
                  onPress={() => stepPause(-1)}
                  accessibilityLabel="정지 시간 줄이기"
                >
                  <Ionicons name="remove" size={17} color={colors.textPrimary} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.valueBtn}
                  onPress={openPauseSheet}
                  accessibilityLabel="정지 시간 선택"
                >
                  <Text style={[styles.valueText, { color: colors.textPrimary }]}>
                    {formatPauseLabel(pauseSeconds)}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.stepBtn,
                    { backgroundColor: stepperBg },
                    pauseIdx >= PAUSE_STEP_VALUES.length - 1 && styles.stepBtnDisabled,
                  ]}
                  disabled={pauseIdx >= PAUSE_STEP_VALUES.length - 1}
                  onPress={() => stepPause(1)}
                  accessibilityLabel="정지 시간 늘리기"
                >
                  <Ionicons name="add" size={17} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <Text
            style={[
              styles.footerNote,
              { color: isDark ? 'rgba(235,235,245,0.5)' : 'rgba(60,60,67,0.6)' },
            ]}
          >
            {`각 ${itemUnitLabel} 재생이 끝날 때마다 설정한 시간만큼 정지한 뒤 다음 반복 또는 다음 ${itemUnitLabel}으로 넘어갑니다.`}
          </Text>

          {/* Primary Start Button */}
          <TouchableOpacity
            style={styles.startBtn}
            activeOpacity={0.85}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onStart();
            }}
          >
            <Ionicons name="play" size={17} color="#000000" style={{ marginRight: 6 }} />
            <Text style={styles.startBtnText}>
              {`${itemCount}개 ${itemUnitLabel} 모아듣기 시작`}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
});

BookmarkPlaylistSetupModal.displayName = 'BookmarkPlaylistSetupModal';

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingBottom: 8,
  },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  headerSideBtn: {
    minWidth: 56,
    minHeight: 36,
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '500',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '400',
    marginLeft: 20,
    marginBottom: 6,
  },
  groupCard: {
    marginHorizontal: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    minHeight: 54,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconSquare: {
    width: 30,
    height: 30,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    fontSize: 17,
    fontWeight: '400',
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    opacity: 0.35,
  },
  valueBtn: {
    minWidth: 66,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  valueText: {
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 56,
  },
  footerNote: {
    fontSize: 13,
    lineHeight: 18,
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 20,
  },
  startBtn: {
    marginHorizontal: 16,
    height: 50,
    borderRadius: 14,
    backgroundColor: ACCENT_COLORS.sky.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startBtnText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#000000',
  },
});
