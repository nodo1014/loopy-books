import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Lock from 'lucide-react-native/icons/lock';
import AudioLines from 'lucide-react-native/icons/audio-lines';
import { showPlatformActionSheet } from '../utils/platformAlert';

import { usePlayer } from '../context/PlayerContext';
import { usePro } from '../context/ProContext';
import { useTheme } from '../context/ThemeContext';
import { useI18n } from '../i18n';
import {
  REPEAT_PAUSE_OPTIONS,
  SENSITIVITY_OPTIONS,
  TARGET_INTERVAL_OPTIONS,
  WAVEFORM_WINDOW_OPTIONS,
  getRepeatPauseLabel,
  getSensitivityLabel,
  getTargetIntervalLabel,
  getWaveformWindowLabel,
} from '../services/vadService';
import { SPACING, TYPOGRAPHY } from '../theme/tokens';
import { useFocusScreenDimmingPref } from './player/focusPrefs';

function pickOption<T>(
  title: string,
  message: string,
  options: { value: T; label: string }[],
  onSelect: (value: T) => void
) {
  showPlatformActionSheet({
    title,
    message,
    options: options.map((o) => ({
      label: o.label,
      onPress: () => onSelect(o.value),
    })),
  });
}

export function ProVadSettingsGroup() {
  const { colors, isDark } = useTheme();
  const { t } = useI18n();
  const { waveformVisible, setWaveformVisible } = usePlayer();
  const [screenDimmingEnabled, setScreenDimmingEnabled] =
    useFocusScreenDimmingPref();
  const {
    isPro,
    openProGate,
    vadSensitivity,
    setVadSensitivity,
    vadTargetInterval,
    setVadTargetInterval,
    vadRepeatPause,
    setVadRepeatPause,
    waveformWindow,
    setWaveformWindow,
  } = usePro();

  const accent = colors.accentLoop;

  const requirePro = (action: () => void) => {
    if (!isPro) {
      openProGate(
        'Podcast Books Pro 집중모드',
        '파형 표시 시간 및 문장 구간 분석 설정은 Pro 멤버십에서 사용할 수 있습니다.'
      );
      return;
    }
    action();
  };

  const optionRows = [
    {
      key: 'waveformWindow',
      title: '파형 표시 시간',
      subtitle: waveformVisible
        ? '화면 폭 기준 시간'
        : '웨이브폼 표시가 꺼져 있어 숨겨집니다',
      valueLabel: getWaveformWindowLabel(waveformWindow),
      onPress: () =>
        requirePro(() =>
          pickOption(
            '파형 표시 시간',
            '화면에 표시할 음성 파형의 시간 폭을 선택하세요',
            WAVEFORM_WINDOW_OPTIONS,
            setWaveformWindow
          )
        ),
    },
    {
      key: 'sensitivity',
      title: '소리 검출 감도',
      subtitle: '발화 시작/종료 감지 감도',
      valueLabel: getSensitivityLabel(vadSensitivity),
      onPress: () =>
        requirePro(() =>
          pickOption(
            '소리 검출 감도',
            '문장 구간 분할 기준 감도를 선택하세요',
            SENSITIVITY_OPTIONS,
            setVadSensitivity
          )
        ),
    },
    {
      key: 'targetInterval',
      title: '문장 분할 목표 길이',
      subtitle: '긴 문장 나눔 기준',
      valueLabel: getTargetIntervalLabel(vadTargetInterval),
      onPress: () =>
        requirePro(() =>
          pickOption(
            '문장 분할 목표 길이',
            '긴 발화를 나눌 때 목표 구간 길이를 선택하세요',
            TARGET_INTERVAL_OPTIONS,
            setVadTargetInterval
          )
        ),
    },
    {
      key: 'repeatPause',
      title: '자동 반복 시 멈춤 시간',
      subtitle: '구간 반복 시 따라 말하기 대기 시간',
      valueLabel: getRepeatPauseLabel(vadRepeatPause),
      onPress: () =>
        requirePro(() =>
          pickOption(
            '자동 반복 시 멈춤 시간',
            '구간 반복 시 다음 재생 전 대기 시간을 선택하세요',
            REPEAT_PAUSE_OPTIONS,
            setVadRepeatPause
          )
        ),
    },
  ];

  return (
    <View style={styles.sectionBlock}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionTitleWrap}>
          <AudioLines size={14} color={accent} />
          <Text
            style={[
              TYPOGRAPHY.caption,
              styles.sectionTitle,
              { color: accent },
            ]}
          >
            집중모드 설정
          </Text>
        </View>
        <View
          style={[
            styles.modeBadge,
            {
              backgroundColor: isDark
                ? 'rgba(56, 189, 248, 0.16)'
                : 'rgba(14, 165, 233, 0.12)',
            },
          ]}
        >
          <Text style={[styles.modeBadgeText, { color: accent }]}>
            {isPro ? '집중모드 전용' : 'PRO · 집중모드'}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.group,
          {
            backgroundColor: colors.bgElevated,
            borderColor: `${accent}45`,
          },
        ]}
      >
        <View
          style={[
            styles.bannerRow,
            {
              backgroundColor: isDark
                ? 'rgba(56, 189, 248, 0.10)'
                : 'rgba(14, 165, 233, 0.08)',
              borderBottomColor: `${accent}25`,
            },
          ]}
        >
          <AudioLines size={15} color={accent} />
          <Text
            style={[TYPOGRAPHY.caption, styles.bannerText, { color: accent }]}
            numberOfLines={2}
          >
            집중모드 활성화 시 다크 절전 화면 · 제스처 모드 · 문장 구간 분석 · 0.7x/1x 배속이 적용됩니다
          </Text>
        </View>

        <View
          style={[
            styles.row,
            styles.rowBorder,
            { borderBottomColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.rowTextWrap}>
            <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
              {t('settings.waveformVisible')}
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              집중모드 재생 시 하단에 음성 파형 타임라인 표시
            </Text>
          </View>
          <Switch
            value={waveformVisible}
            onValueChange={setWaveformVisible}
            trackColor={{ false: colors.borderSubtle, true: accent }}
          />
        </View>

        {Platform.OS !== 'web' ? (
          <View
            style={[
              styles.row,
              styles.rowBorder,
              { borderBottomColor: colors.borderSubtle },
            ]}
          >
            <View style={styles.rowTextWrap}>
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                화면 밝기 절전
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                제스처 위주 집중모드에서 화면 밝기를 낮춰 배터리 절약
              </Text>
            </View>
            <Switch
              value={screenDimmingEnabled}
              onValueChange={setScreenDimmingEnabled}
              trackColor={{ false: colors.borderSubtle, true: accent }}
            />
          </View>
        ) : null}

        {optionRows.map((item, idx) => {
          const isLast = idx === optionRows.length - 1;
          return (
            <Pressable
              key={item.key}
              onPress={item.onPress}
              style={[
                styles.row,
                !isLast && styles.rowBorder,
                !isLast && { borderBottomColor: colors.borderSubtle },
                !isPro && styles.lockedRow,
              ]}
            >
              <View style={styles.rowTextWrap}>
                <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary }]}>
                  {item.title}
                </Text>
                <Text
                  style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {item.subtitle}
                </Text>
              </View>
              <View style={styles.rowRight}>
                {!isPro ? <Lock size={13} color={colors.textSecondary} /> : null}
                <Text
                  style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {item.valueLabel}
                </Text>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionBlock: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontWeight: '700',
  },
  modeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  modeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  group: {
    borderRadius: SPACING.cardRadius,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bannerText: {
    flex: 1,
    lineHeight: 16,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  lockedRow: {
    opacity: 0.72,
  },
  rowTextWrap: {
    flex: 1,
    gap: 2,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '58%',
  },
});
