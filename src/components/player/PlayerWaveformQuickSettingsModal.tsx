import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { AppSettings, RewindThresholdSeconds, TimelineSpanOption } from '../../types';
import { SettingsTab } from '../settings/types';
import { showActionSheet } from '../settings/actionSheetHelper';
import { useTheme } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';

export interface PlayerWaveformQuickSettingsModalProps {
  visible: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  repeatCount: number;
  onSelectRepeatCount: (count: number) => void;
  onOpenMainSettings?: (tab?: SettingsTab) => void;
}

const TIMELINE_SPAN_OPTIONS: readonly { value: TimelineSpanOption; label: string }[] = [
  { value: 'auto', label: '자동' },
  { value: 20, label: '20초' },
  { value: 30, label: '30초' },
  { value: 60, label: '60초' },
];

const POST_WAIT_OPTIONS = [
  { label: '대기 없음 (0초)', value: 0 },
  { label: '1초', value: 1 },
  { label: '2초', value: 2 },
  { label: '3초', value: 3 },
  { label: '5초', value: 5 },
] as const;

const REWIND_THRESHOLD_OPTIONS = [
  { label: '0.3초 (빠른 반응)', value: 0.3 as RewindThresholdSeconds },
  { label: '0.5초 (쉐도잉 · 딕테이션)', value: 0.5 as RewindThresholdSeconds },
  { label: '0.8초 (표준 권장)', value: 0.8 as RewindThresholdSeconds },
  { label: '1.5초 (강의 · 팟캐스트)', value: 1.5 as RewindThresholdSeconds },
  { label: '3.0초 (음악 재생)', value: 3.0 as RewindThresholdSeconds },
] as const;

export const PlayerWaveformQuickSettingsModal: React.FC<PlayerWaveformQuickSettingsModalProps> = React.memo(({
  visible,
  onClose,
  settings,
  onUpdateSettings,
  repeatCount,
  onSelectRepeatCount,
  onOpenMainSettings,
}) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const timelineSpan = settings.timelineSpan ?? 'auto';
  const postWaitSec = settings.loopPostWaitSeconds ?? 0;
  const rewindThreshold = settings.rewindThresholdSeconds ?? 0.8;

  if (!visible) return null;

  // iOS 순정 Grouped 시트 색상 체계
  const sheetBg = isDark ? '#1C1C1E' : '#F2F2F7';
  const cardBg = isDark ? '#2C2C2E' : '#FFFFFF';
  const borderColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(60, 60, 67, 0.12)';
  const labelSecondary = isDark ? '#8E8E93' : '#6C6C70';
  const chevronColor = isDark ? '#48484A' : '#C7C7CC';

  const handleStep = (delta: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (repeatCount === 0) {
      if (delta > 0) onSelectRepeatCount(delta === 10 ? 10 : 1);
      return;
    }
    const next = repeatCount + delta;
    onSelectRepeatCount(next <= 0 ? 0 : next);
  };

  const handleOpenPostWaitSheet = () => {
    Haptics.selectionAsync();
    showActionSheet({
      title: '반복 후 대기 시간',
      message: '구간 반복 재생 사이에 둘 일시정지 시간입니다.',
      options: POST_WAIT_OPTIONS,
      currentValue: postWaitSec,
      onSelect: (val) => onUpdateSettings({ loopPostWaitSeconds: val }),
    });
  };

  const handleOpenRewindSheet = () => {
    Haptics.selectionAsync();
    showActionSheet({
      title: '되감기 분기 시간',
      message: '[|◀] 버튼을 탭했을 때 현재 구간 처음으로 되감는 기준 시간입니다. 이 시간 이전에는 이전 구간으로 점프합니다.',
      options: REWIND_THRESHOLD_OPTIONS,
      currentValue: rewindThreshold,
      onSelect: (val) => onUpdateSettings({ rewindThresholdSeconds: val }),
    });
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
        <View
          style={[
            styles.card,
            {
              backgroundColor: sheetBg,
              borderColor,
              paddingBottom: Math.max(insets.bottom, 14) + 6,
            },
          ]}
        >
          {/* iOS Grabber */}
          <View style={styles.dragIndicatorWrap}>
            <View
              style={[
                styles.dragPill,
                { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.18)' },
              ]}
            />
          </View>

          {/* Navigation Bar Header */}
          <View style={[styles.headerRow, { borderBottomColor: borderColor }]}>
            <View style={styles.headerSide} />
            <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>구간 및 반복</Text>
            <View style={[styles.headerSide, { justifyContent: 'flex-end' }]}>
              <TouchableOpacity
                onPress={onClose}
                hitSlop={{ top: 12, bottom: 12, left: 16, right: 16 }}
                activeOpacity={0.65}
              >
                <Text style={[styles.doneBtnText, { color: ACCENT_COLORS.sky.primary }]}>완료</Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces
            contentContainerStyle={styles.scrollContent}
          >
            {/* Section 1: 타임라인 표시 범위 (iOS Segmented Control) */}
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: labelSecondary }]}>타임라인 표시 범위</Text>
                <Text style={[styles.sectionBadgeText, { color: labelSecondary }]}>
                  {timelineSpan === 'auto' ? '자동' : `${timelineSpan}초`}
                </Text>
              </View>

              <View style={[styles.cardGroup, { backgroundColor: cardBg, borderColor }]}>
                <View
                  style={[
                    styles.segmentedWrap,
                    {
                      backgroundColor: isDark
                        ? 'rgba(255, 255, 255, 0.08)'
                        : 'rgba(118, 118, 128, 0.12)',
                    },
                  ]}
                >
                  {TIMELINE_SPAN_OPTIONS.map((opt) => {
                    const isSelected = timelineSpan === opt.value;
                    return (
                      <TouchableOpacity
                        key={`span-${String(opt.value)}`}
                        style={[
                          styles.segmentBtn,
                          isSelected && [
                            styles.segmentBtnActive,
                            { backgroundColor: isDark ? '#636366' : '#ffffff' },
                          ],
                        ]}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          onUpdateSettings({ timelineSpan: opt.value });
                        }}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            {
                              color: isSelected ? colors.textPrimary : colors.textSecondary,
                              fontWeight: isSelected ? '600' : '400',
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <Text style={[styles.helperText, { color: labelSecondary }]}>
                현재 재생 위치를 중심으로 화면에 표시할 시간 폭입니다.
              </Text>
            </View>

            {/* Section 2: 구간 반복 및 되감기 */}
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: labelSecondary }]}>구간 반복</Text>
                <Text style={[styles.sectionBadgeText, { color: labelSecondary }]}>
                  {repeatCount === 0 ? '무한 (∞)' : `${repeatCount}회`}
                </Text>
              </View>

              <View style={[styles.cardGroup, { backgroundColor: cardBg, borderColor }]}>
                <View style={styles.actionSheetRow}>
                  <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>반복 횟수</Text>
                  <Text style={[styles.actionSheetValueText, { color: labelSecondary }]}>
                    {repeatCount === 0 ? '무한 (∞)' : `${repeatCount}회`}
                  </Text>
                </View>

                <View style={[styles.rowDivider, { backgroundColor: borderColor }]} />

                <View style={styles.stepperContainer}>
                  <View style={styles.stepperRow}>
                    {[-10, -1].map((delta) => (
                      <TouchableOpacity
                        key={delta}
                        style={[
                          styles.stepBtn,
                          {
                            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.04)',
                            borderColor,
                            opacity: delta < 0 && repeatCount === 0 ? 0.35 : 1,
                          },
                        ]}
                        disabled={delta < 0 && repeatCount === 0}
                        onPress={() => handleStep(delta)}
                        activeOpacity={0.65}
                      >
                        <Text style={[styles.stepBtnText, { color: colors.textPrimary }]}>{delta}</Text>
                      </TouchableOpacity>
                    ))}
                    {[1, 10].map((delta) => (
                      <TouchableOpacity
                        key={delta}
                        style={[
                          styles.stepBtn,
                          {
                            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.04)',
                            borderColor,
                          },
                        ]}
                        onPress={() => handleStep(delta)}
                        activeOpacity={0.65}
                      >
                        <Text style={[styles.stepBtnText, { color: colors.textPrimary }]}>{`+${delta}`}</Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                      style={[
                        styles.stepBtn,
                        {
                          backgroundColor: repeatCount === 0
                            ? (isDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.1)')
                            : (isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.04)'),
                          borderColor: repeatCount === 0 ? colors.textPrimary : borderColor,
                        },
                      ]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        onSelectRepeatCount(0);
                      }}
                      activeOpacity={0.65}
                    >
                      <Text
                        style={[
                          styles.stepBtnText,
                          {
                            color: repeatCount === 0 ? colors.textPrimary : colors.textSecondary,
                            fontWeight: repeatCount === 0 ? '700' : '600',
                          },
                        ]}
                      >
                        ∞ 무한
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </View>

            {/* Section 3: 반복 후 대기 & 되감기 동작 */}
            <View style={styles.sectionWrap}>
              <Text style={[styles.sectionTitle, { color: labelSecondary, paddingHorizontal: 20 }]}>
                재생 및 되감기 동작
              </Text>

              <View style={[styles.cardGroup, { backgroundColor: cardBg, borderColor }]}>
                <TouchableOpacity style={styles.actionSheetRow} onPress={handleOpenPostWaitSheet} activeOpacity={0.65}>
                  <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>반복 후 대기 시간</Text>
                  <View style={styles.actionSheetValueWrap}>
                    <Text style={[styles.actionSheetValueText, { color: labelSecondary }]}>
                      {postWaitSec === 0 ? '대기 없음' : `${postWaitSec}초`}
                    </Text>
                    <Ionicons name="chevron-forward" size={14} color={chevronColor} />
                  </View>
                </TouchableOpacity>

                <View style={[styles.rowDivider, { backgroundColor: borderColor }]} />

                <TouchableOpacity style={styles.actionSheetRow} onPress={handleOpenRewindSheet} activeOpacity={0.65}>
                  <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>되감기 분기 시간</Text>
                  <View style={styles.actionSheetValueWrap}>
                    <Text style={[styles.actionSheetValueText, { color: labelSecondary }]}>
                      {`${rewindThreshold}초`}
                    </Text>
                    <Ionicons name="chevron-forward" size={14} color={chevronColor} />
                  </View>
                </TouchableOpacity>
              </View>

              <Text style={[styles.helperText, { color: labelSecondary }]}>
                구간 재생 후 대기 시간과 [|◀] 되감기 버튼의 분기 기준을 설정합니다.
              </Text>
            </View>

            {/* Section 4: 전체 환경설정 바로가기 */}
            <TouchableOpacity
              style={[styles.mainSettingsLink, { backgroundColor: cardBg, borderColor }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onClose();
                onOpenMainSettings?.('playback');
              }}
              activeOpacity={0.65}
            >
              <View
                style={[
                  styles.mainSettingsIconWrap,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)' },
                ]}
              >
                <Ionicons name="settings-outline" size={17} color={colors.textPrimary} />
              </View>
              <View style={styles.mainSettingsTextWrap}>
                <Text style={[styles.mainSettingsTitle, { color: colors.textPrimary }]}>
                  재생 및 구간 전체 설정
                </Text>
                <Text style={[styles.mainSettingsSubtitle, { color: labelSecondary }]}>
                  기본값 복원 및 제스처 동작 설정
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={14}
                color={chevronColor}
              />
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
});

PlayerWaveformQuickSettingsModal.displayName = 'PlayerWaveformQuickSettingsModal';

const styles = StyleSheet.create({
  backdropContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 540,
    maxHeight: '88%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 24,
  },
  dragIndicatorWrap: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
  },
  dragPill: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerSide: {
    width: 60,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  doneBtnText: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
    textAlign: 'right',
  },
  scrollContent: {
    paddingTop: 10,
    paddingBottom: 24,
    gap: 16,
  },
  sectionWrap: {
    gap: 6,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.1,
    textTransform: 'uppercase',
  },
  sectionBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cardGroup: {
    marginHorizontal: 16,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  actionSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 48,
  },
  rowTitle: {
    fontSize: 17,
    fontWeight: '400',
    letterSpacing: -0.3,
  },
  actionSheetValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionSheetValueText: {
    fontSize: 17,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  segmentedWrap: {
    flexDirection: 'row',
    borderRadius: 9,
    padding: 2,
    margin: 10,
  },
  segmentBtn: {
    flex: 1,
    height: 32,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentText: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  stepperContainer: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  mainSettingsLink: {
    marginHorizontal: 16,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 52,
  },
  mainSettingsIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  mainSettingsTextWrap: {
    flex: 1,
    gap: 2,
  },
  mainSettingsTitle: {
    fontSize: 17,
    fontWeight: '400',
    letterSpacing: -0.3,
  },
  mainSettingsSubtitle: {
    fontSize: 13,
    lineHeight: 17,
  },
  helperText: {
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 20,
    marginTop: 2,
  },
});
