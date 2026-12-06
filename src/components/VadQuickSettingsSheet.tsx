import React from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Check from 'lucide-react-native/icons/check';
import Lock from 'lucide-react-native/icons/lock';
import Sparkles from 'lucide-react-native/icons/sparkles';
import X from 'lucide-react-native/icons/x';

import { usePlayer } from '../context/PlayerContext';
import { usePro } from '../context/ProContext';
import { useTheme } from '../context/ThemeContext';
import {
  REPEAT_PAUSE_OPTIONS,
  SENSITIVITY_OPTIONS,
  TARGET_INTERVAL_OPTIONS,
  WAVEFORM_WINDOW_OPTIONS,
  getAutoWaveformDurationInfo,
} from '../services/vadService';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../theme/tokens';
import { useFocusScreenDimmingPref } from './player/focusPrefs';
import type { ThemeColors } from './player/types';

interface VadQuickSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  colors?: ThemeColors;
  isDark?: boolean;
}

export function VadQuickSettingsSheet({
  visible,
  onClose,
  colors: colorsProp,
  isDark: isDarkProp,
}: VadQuickSettingsSheetProps) {
  const theme = useTheme();
  const colors = colorsProp ?? theme.colors;
  const isDark = isDarkProp ?? theme.isDark;
  const [screenDimmingEnabled, setScreenDimmingEnabled] =
    useFocusScreenDimmingPref();
  const { width, height } = useWindowDimensions();
  const {
    isPro,
    setIsPro,
    vadSensitivity,
    setVadSensitivity,
    vadTargetInterval,
    setVadTargetInterval,
    vadRepeatPause,
    setVadRepeatPause,
    waveformWindow,
    setWaveformWindow,
  } = usePro();
  const {
    studyModeEnabled,
    toggleStudyMode,
    segments,
    vadStatus,
  } = usePlayer();

  const isWide = width >= 600;
  const autoInfo = getAutoWaveformDurationInfo(width, height);

  const surface = colors.bgElevated;
  const cardBg = isDark ? '#1C1C1E' : '#F4F4F6';
  const accent = colors.accentLoop;

  if (!visible) {
    return null;
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.backdrop]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={[styles.sheet, isWide && styles.sheetWide, { backgroundColor: surface }]}>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Sparkles size={18} color={accent} />
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
              {isPro ? '집중모드 & 구간 분석 설정' : 'Podcast Books Pro 스마트 리스닝'}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={HIT_SLOP_44}
            accessibilityLabel="닫기"
          >
            <X size={20} color={colors.textSecondary} />
          </Pressable>
        </View>

        {!isPro ? (
          <View style={styles.proGateBox}>
            <View style={[styles.proBadge, { backgroundColor: cardBg }]}>
              <Lock size={22} color={accent} />
            </View>
            <Text style={[TYPOGRAPHY.bodyMedium, styles.proHeadline, { color: colors.textPrimary }]}>
              음성 파형 · 문장 단위 이동 · 구간 반복
            </Text>
            <Text style={[TYPOGRAPHY.subhead, styles.proDesc, { color: colors.textSecondary }]}>
              집중모드를 켜면 백그라운드에서 MP3 오디오를 분석해 반복 문장 파형과 제스처 학습 모드를 제공합니다.
              일반 청취 시에는 꺼 두고 가볍게 재생할 수 있습니다.
            </Text>
            <Pressable
              onPress={() => {
                setIsPro(true);
                onClose();
              }}
              style={[styles.primaryBtn, { backgroundColor: accent }]}
            >
              <Text style={styles.primaryBtnText}>
                Pro 체험 활성화 (테스트)
              </Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={[styles.groupCard, { backgroundColor: cardBg }]}>
              <View style={styles.switchRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                    이 채널 집중모드
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {studyModeEnabled
                      ? vadStatus === 'ready'
                        ? `구간 ${segments.length}개 분석 완료`
                        : '자동 다운로드 및 파형 분석 활성'
                      : '끔 (일반 교재 청취 모드)'}
                  </Text>
                </View>
                <Switch
                  value={studyModeEnabled}
                  onValueChange={() => {
                    toggleStudyMode();
                  }}
                  trackColor={{ false: colors.borderSubtle, true: accent }}
                />
              </View>

              {Platform.OS !== 'web' ? (
                <View
                  style={[
                    styles.switchRow,
                    styles.dividerTop,
                    { borderTopColor: colors.borderSubtle },
                  ]}
                >
                  <View style={styles.switchTextWrap}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                      화면 밝기 절전
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      다크 화면 + 대기 시 밝기를 낮춰 배터리 절약
                    </Text>
                  </View>
                  <Switch
                    value={screenDimmingEnabled}
                    onValueChange={setScreenDimmingEnabled}
                    trackColor={{ false: colors.borderSubtle, true: accent }}
                  />
                </View>
              ) : null}
            </View>

            <View style={styles.sectionHeaderRow}>
              <Text style={[TYPOGRAPHY.caption, styles.sectionLabel, { color: colors.textSecondary }]}>
                파형 표시 시간
              </Text>
              {waveformWindow === 'auto' && (
                <Text style={[TYPOGRAPHY.caption, styles.autoActiveBadge, { color: accent }]}>
                  현재: {autoInfo.description}
                </Text>
              )}
            </View>
            <View style={styles.pillGrid}>
              {WAVEFORM_WINDOW_OPTIONS.map((opt) => {
                const selected = waveformWindow === opt.value;
                return (
                  <Pressable
                    key={String(opt.value)}
                    onPress={() => setWaveformWindow(opt.value)}
                    style={[
                      styles.intervalChip,
                      {
                        backgroundColor: selected ? accent : cardBg,
                        borderColor: selected ? accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color: selected ? '#FFFFFF' : colors.textPrimary,
                          fontWeight: '600',
                        },
                      ]}
                    >
                      {opt.shortLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {waveformWindow === 'auto' && (
              <Text style={[TYPOGRAPHY.caption, styles.autoHint, { color: colors.textSecondary }]}>
                스마트폰(세로 10s / 가로 30s), 태블릿(세로 40s / 가로 60s)으로 화면 폭에 맞춰 파형 속도와 밀도를 일정하게 유지합니다.
              </Text>
            )}

            <Text style={[TYPOGRAPHY.caption, styles.sectionLabel, { color: colors.textSecondary }]}>
              소리 검출 감도 (즉시 재분할)
            </Text>
            <View style={[styles.groupCard, { backgroundColor: cardBg }]}>
              {SENSITIVITY_OPTIONS.map((opt, idx) => {
                const selected = vadSensitivity === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setVadSensitivity(opt.value)}
                    style={[
                      styles.optionRow,
                      idx > 0 && [styles.dividerTop, { borderTopColor: colors.borderSubtle }],
                    ]}
                  >
                    <View style={styles.optionTextWrap}>
                      <Text
                        style={[
                          TYPOGRAPHY.subhead,
                          {
                            color: selected ? accent : colors.textPrimary,
                            fontWeight: selected ? '600' : '400',
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        {opt.description}
                      </Text>
                    </View>
                    {selected && <Check size={18} color={accent} />}
                  </Pressable>
                );
              })}
            </View>

            <Text style={[TYPOGRAPHY.caption, styles.sectionLabel, { color: colors.textSecondary }]}>
              문장 분할 목표 길이 (Valley 탐색)
            </Text>
            <View style={styles.pillGrid}>
              {TARGET_INTERVAL_OPTIONS.map((opt) => {
                const selected = vadTargetInterval === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setVadTargetInterval(opt.value)}
                    style={[
                      styles.intervalChip,
                      {
                        backgroundColor: selected ? accent : cardBg,
                        borderColor: selected ? accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color: selected ? '#FFFFFF' : colors.textPrimary,
                          fontWeight: '600',
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[TYPOGRAPHY.caption, styles.sectionLabel, { color: colors.textSecondary }]}>
              자동 반복 시 멈춤 시간
            </Text>
            <View style={styles.pillGrid}>
              {REPEAT_PAUSE_OPTIONS.map((opt) => {
                const selected = vadRepeatPause === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setVadRepeatPause(opt.value)}
                    style={[
                      styles.intervalChip,
                      {
                        backgroundColor: selected ? accent : cardBg,
                        borderColor: selected ? accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color: selected ? '#FFFFFF' : colors.textPrimary,
                          fontWeight: '600',
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[TYPOGRAPHY.caption, styles.hintFooter, { color: colors.textSecondary }]}>
              팁: 집중모드에서는 화면 탭(재생) · ←→ 스와이프(문장 이동) · ↑(다시 듣기) · ↓(문장 반복)으로 조작합니다.
            </Text>
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    zIndex: 50,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: SPACING.sheetRadius,
    borderTopRightRadius: SPACING.sheetRadius,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: 18,
    paddingBottom: 30,
    maxHeight: '82%',
  },
  sheetWide: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scrollContent: {
    paddingBottom: 10,
    gap: 10,
  },
  groupCard: {
    borderRadius: SPACING.cardRadius,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: 4,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: 12,
  },
  switchTextWrap: {
    flex: 1,
    gap: 2,
  },
  dividerTop: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginRight: 4,
  },
  sectionLabel: {
    marginTop: 6,
    marginLeft: 4,
    fontWeight: '600',
  },
  autoActiveBadge: {
    fontWeight: '600',
  },
  autoHint: {
    fontSize: 12,
    lineHeight: 16,
    marginLeft: 4,
    marginTop: -2,
    marginBottom: 4,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: 10,
  },
  optionTextWrap: {
    flex: 1,
    gap: 2,
  },
  pillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  intervalChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  hintFooter: {
    marginTop: 8,
    textAlign: 'center',
  },
  proGateBox: {
    alignItems: 'center',
    paddingVertical: 16,
    gap: 12,
  },
  proBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proHeadline: {
    textAlign: 'center',
  },
  proDesc: {
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  primaryBtn: {
    marginTop: 4,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
