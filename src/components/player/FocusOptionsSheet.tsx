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
import Captions from 'lucide-react-native/icons/captions';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Languages from 'lucide-react-native/icons/languages';
import LayoutList from 'lucide-react-native/icons/layout-list';
import SkipBack from 'lucide-react-native/icons/skip-back';
import SkipForward from 'lucide-react-native/icons/skip-forward';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import SunDim from 'lucide-react-native/icons/sun-dim';
import X from 'lucide-react-native/icons/x';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { decodeHtmlEntities } from '../../utils/cleanHtml';
import type { ThemeColors } from './types';

export interface FocusOptionsSheetProps {
  visible: boolean;
  episodeTitle: string;
  colors: ThemeColors;
  isDark: boolean;
  subtitlesEnabled: boolean;
  originalSubtitleEnabled: boolean;
  translationSubtitleEnabled: boolean;
  isSameLanguage?: boolean;
  screenDimmingEnabled: boolean;
  canPlayPreviousEpisode: boolean;
  canPlayNextEpisode: boolean;
  onClose: () => void;
  onToggleSubtitles: (next: boolean) => void;
  onToggleOriginalSubtitle: (next: boolean) => void;
  onToggleTranslationSubtitle: (next: boolean) => void;
  onToggleScreenDimming: (next: boolean) => void;
  onPlayPreviousEpisode: () => void;
  onPlayNextEpisode: () => void;
  onSwitchToNormalMode: () => void;
}

export const FocusOptionsSheet = React.memo(function FocusOptionsSheet({
  visible,
  episodeTitle,
  colors,
  isDark,
  subtitlesEnabled,
  originalSubtitleEnabled,
  translationSubtitleEnabled,
  isSameLanguage = false,
  screenDimmingEnabled,
  canPlayPreviousEpisode,
  canPlayNextEpisode,
  onClose,
  onToggleSubtitles,
  onToggleOriginalSubtitle,
  onToggleTranslationSubtitle,
  onToggleScreenDimming,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
  onSwitchToNormalMode,
}: FocusOptionsSheetProps) {
  const { width } = useWindowDimensions();
  const isWide = width >= 600;

  if (!visible) {
    return null;
  }

  const surface = colors.bgElevated;
  const cardBg = isDark ? '#121214' : '#F4F4F6';
  const accent = colors.accentLoop;
  const displayTitle = decodeHtmlEntities(episodeTitle);

  return (
    <View style={[StyleSheet.absoluteFill, styles.backdrop]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel="집중모드 옵션 닫기"
      />
      <View
        style={[
          styles.sheet,
          isWide && styles.sheetWide,
          { backgroundColor: surface, borderColor: colors.borderSubtle },
        ]}
      >
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <SlidersHorizontal size={18} color={accent} />
            <Text style={[TYPOGRAPHY.title3, { color: colors.textPrimary }]}>
              집중모드 옵션
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={HIT_SLOP_44}
            accessibilityRole="button"
            accessibilityLabel="닫기"
          >
            <X size={20} color={colors.textSecondary} />
          </Pressable>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* 1. 자막 설정 (전체 + 원어/번역어 개별 토글) */}
          <Text
            style={[
              TYPOGRAPHY.caption,
              styles.sectionLabel,
              { color: colors.textSecondary },
            ]}
          >
            자막
          </Text>
          <View style={[styles.groupCard, { backgroundColor: cardBg }]}>
            <View style={styles.switchRow}>
              <View style={styles.rowIconWrap}>
                <Captions size={18} color={colors.textPrimary} />
              </View>
              <View style={styles.switchTextWrap}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                  자막 표시
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  {subtitlesEnabled
                    ? '제스처 화면에 자막을 표시합니다'
                    : '자막 숨김 (청취 집중 · 배터리 절약)'}
                </Text>
              </View>
              <Switch
                value={subtitlesEnabled}
                onValueChange={onToggleSubtitles}
                trackColor={{ false: colors.borderSubtle, true: accent }}
              />
            </View>

            <View
              style={[
                styles.switchRow,
                styles.dividerTop,
                { borderTopColor: colors.borderSubtle },
              ]}
            >
              <View style={styles.rowIconWrap}>
                <Text style={[styles.langBadge, { color: colors.textSecondary }]}>
                  A
                </Text>
              </View>
              <View style={styles.switchTextWrap}>
                <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary }]}>
                  원어 자막
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  원문 문장 및 단어 하이라이트
                </Text>
              </View>
              <Switch
                value={subtitlesEnabled && originalSubtitleEnabled}
                onValueChange={onToggleOriginalSubtitle}
                trackColor={{ false: colors.borderSubtle, true: accent }}
              />
            </View>

            <View
              style={[
                styles.switchRow,
                styles.dividerTop,
                { borderTopColor: colors.borderSubtle },
              ]}
            >
              <View style={styles.rowIconWrap}>
                <Languages size={17} color={colors.textSecondary} />
              </View>
              <View style={styles.switchTextWrap}>
                <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary }]}>
                  번역어 자막
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  {isSameLanguage
                    ? '원어와 동일한 언어입니다'
                    : '학습 언어로 번역된 자막 표시'}
                </Text>
              </View>
              <Switch
                value={subtitlesEnabled && translationSubtitleEnabled}
                onValueChange={onToggleTranslationSubtitle}
                trackColor={{ false: colors.borderSubtle, true: accent }}
              />
            </View>
          </View>

          {/* 2. 화면 · 배터리 절약 설정 */}
          <Text
            style={[
              TYPOGRAPHY.caption,
              styles.sectionLabel,
              { color: colors.textSecondary },
            ]}
          >
            화면 · 배터리 절약
          </Text>
          <View style={[styles.groupCard, { backgroundColor: cardBg }]}>
            {Platform.OS === 'web' ? (
              <View style={styles.switchRow}>
                <View style={styles.rowIconWrap}>
                  <SunDim size={18} color={accent} />
                </View>
                <View style={styles.switchTextWrap}>
                  <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary }]}>
                    다크 절전 화면 적용 중
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    라이트 테마에서도 제스처 화면은 다크로 동작합니다
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.switchRow}>
                <View style={styles.rowIconWrap}>
                  <SunDim size={18} color={screenDimmingEnabled ? accent : colors.textSecondary} />
                </View>
                <View style={styles.switchTextWrap}>
                  <Text style={[TYPOGRAPHY.subhead, { color: colors.textPrimary }]}>
                    화면 밝기 절전
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    다크 화면 + 대기 시 밝기를 낮춰 배터리를 절약합니다
                  </Text>
                </View>
                <Switch
                  value={screenDimmingEnabled}
                  onValueChange={onToggleScreenDimming}
                  trackColor={{ false: colors.borderSubtle, true: accent }}
                />
              </View>
            )}
          </View>

          {/* 3. 이전 곡 / 다음 곡 재생 버튼 */}
          <Text
            style={[
              TYPOGRAPHY.caption,
              styles.sectionLabel,
              { color: colors.textSecondary },
            ]}
          >
            트랙 이동
          </Text>
          <View style={[styles.groupCard, styles.trackSectionCard, { backgroundColor: cardBg }]}>
            {displayTitle ? (
              <Text
                style={[styles.trackTitleLabel, { color: colors.textSecondary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {displayTitle}
              </Text>
            ) : null}
            <View style={styles.trackBtnRow}>
              <Pressable
                onPress={onPlayPreviousEpisode}
                disabled={!canPlayPreviousEpisode}
                style={({ pressed }) => [
                  styles.trackStepBtn,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderSubtle,
                    opacity: !canPlayPreviousEpisode ? 0.35 : pressed ? 0.72 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="이전 곡 재생"
              >
                <SkipBack
                  size={17}
                  color={colors.textPrimary}
                  fill={canPlayPreviousEpisode ? colors.textPrimary : 'transparent'}
                />
                <Text style={[styles.trackStepText, { color: colors.textPrimary }]}>
                  이전 곡
                </Text>
              </Pressable>

              <Pressable
                onPress={onPlayNextEpisode}
                disabled={!canPlayNextEpisode}
                style={({ pressed }) => [
                  styles.trackStepBtn,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderSubtle,
                    opacity: !canPlayNextEpisode ? 0.35 : pressed ? 0.72 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="다음 곡 재생"
              >
                <Text style={[styles.trackStepText, { color: colors.textPrimary }]}>
                  다음 곡
                </Text>
                <SkipForward
                  size={17}
                  color={colors.textPrimary}
                  fill={canPlayNextEpisode ? colors.textPrimary : 'transparent'}
                />
              </Pressable>
            </View>
          </View>

          {/* 4. 일반 모드 전환 메뉴 */}
          <Pressable
            onPress={() => {
              onClose();
              onSwitchToNormalMode();
            }}
            style={({ pressed }) => [
              styles.modeSwitchRow,
              {
                backgroundColor: cardBg,
                borderColor: colors.borderSubtle,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="일반 모드로 전환"
          >
            <View style={styles.rowIconWrap}>
              <LayoutList size={18} color={colors.textPrimary} />
            </View>
            <View style={styles.switchTextWrap}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                일반 모드로 전환
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                전체 재생 컨트롤 · 대본 · 책 정보 보기
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textSecondary} />
          </Pressable>
        </ScrollView>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    zIndex: 60,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: SPACING.sheetRadius,
    borderTopRightRadius: SPACING.sheetRadius,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: 18,
    paddingBottom: 28,
    maxHeight: '86%',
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
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scrollContent: {
    paddingBottom: 8,
    gap: 10,
  },
  sectionLabel: {
    marginTop: 2,
    marginLeft: 4,
    fontWeight: '600',
  },
  groupCard: {
    borderRadius: SPACING.cardRadius,
    paddingHorizontal: 14,
    paddingVertical: 2,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  rowIconWrap: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langBadge: {
    fontSize: 14,
    fontWeight: '700',
  },
  switchTextWrap: {
    flex: 1,
    gap: 2,
  },
  dividerTop: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  trackSectionCard: {
    paddingVertical: 12,
    gap: 10,
  },
  trackTitleLabel: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  trackBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  trackStepBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  trackStepText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  modeSwitchRow: {
    marginTop: 4,
    borderRadius: SPACING.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
