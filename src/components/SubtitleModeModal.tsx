import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { SubtitleMode, SubtitleFontSize, SubtitleFontFamily, Sentence, SUBTITLE_FONT_SIZES } from '../types';
import { TranslationStatus, detectLanguage } from '../services/translation';
import { validateTranslation } from '../core/subtitleValidator';
import { getSubtitleDisplayStates, setSubtitleDisplayState } from '../core/subtitleDisplayMode';
import type { SubtitleDisplayState, SubtitleLanguage } from '../types';
import { useTheme } from '../theme';
import { ACCENT_COLORS } from '../theme/tokens';

interface Props {
  visible: boolean;
  currentMode: SubtitleMode;
  /** 읽기 전용 — 미리보기 박스에만 반영됩니다. */
  currentFontSize?: SubtitleFontSize;
  /** 읽기 전용 — 미리보기 박스에만 반영됩니다. */
  currentFontFamily?: SubtitleFontFamily;
  sentences?: Sentence[];
  translationStatus?: TranslationStatus;
  onClose: () => void;
  onSelectMode: (mode: SubtitleMode) => void;
  onResumeTranslation?: () => void;
  onRetranslateAll?: () => void;
  onRegenerateSubtitles?: () => void;
  onOpenSettings?: () => void;
}

const PREVIEW_FONT_SIZES = SUBTITLE_FONT_SIZES;

export const SubtitleModeModal: React.FC<Props> = React.memo(({
  visible,
  currentMode,
  currentFontSize = 'medium',
  sentences,
  translationStatus,
  onClose,
  onSelectMode,
  onResumeTranslation,
  onRetranslateAll,
  onRegenerateSubtitles,
  onOpenSettings,
}) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const selectedSizeConfig = PREVIEW_FONT_SIZES.find((s) => s.key === currentFontSize) || PREVIEW_FONT_SIZES[1];
  const rawDisplayStates = getSubtitleDisplayStates(currentMode);
  const displayStates = useMemo(() => ({
    original: (rawDisplayStates.original === 'blur' ? 'on' : rawDisplayStates.original) as SubtitleDisplayState,
    translation: (rawDisplayStates.translation === 'blur' ? 'on' : rawDisplayStates.translation) as SubtitleDisplayState,
  }), [rawDisplayStates]);

  const originalLanguageLabel = useMemo(() => {
    if (sentences && sentences.length > 0) {
      const sample = sentences.find((s) => s.text && s.text.trim().length > 0)?.text;
      if (sample) {
        const detected = detectLanguage(sample);
        if (detected === 'ja') return '일본어';
        if (detected === 'ko') return '한국어';
        if (detected === 'en') return '영어';
      }
    }
    return '원문';
  }, [sentences]);

  const previewSample = useMemo(() => {
    if (originalLanguageLabel === '일본어') {
      return {
        original: '夢を見ることができれば、それは実現できる。',
        translation: '꿈을 꿀 수 있다면, 그것을 실현할 수 있다.',
      };
    }
    if (originalLanguageLabel === '한국어') {
      return {
        original: '우리의 모든 꿈은 이루어질 수 있다.',
        translation: 'All our dreams can come true.',
      };
    }
    return {
      original: 'All our dreams can come true.',
      translation: '우리의 모든 꿈은 이루어질 수 있다.',
    };
  }, [originalLanguageLabel]);

  const validation = useMemo(() => {
    if (!visible) return { isComplete: true, percent: 100, total: 0, translated: 0, missing: 0 };
    return validateTranslation(sentences, translationStatus?.isTranslating ?? false);
  }, [visible, sentences, translationStatus?.isTranslating]);

  if (!visible) return null;

  const handleToggleLanguage = (lang: SubtitleLanguage, enabled: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const nextState: SubtitleDisplayState = enabled ? 'on' : 'off';
    onSelectMode(setSubtitleDisplayState(currentMode, lang, nextState));
  };

  const cardBg = isDark ? '#1a1b1e' : colors.surface;
  const sectionBg = isDark ? '#222428' : 'rgba(0, 0, 0, 0.03)';
  const borderColor = isDark ? 'rgba(255, 255, 255, 0.08)' : colors.border;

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

        <View style={[styles.card, { backgroundColor: cardBg, borderColor, paddingBottom: Math.max(insets.bottom, 16) + 4 }]}>
          {/* iOS Grabber */}
          <View style={styles.dragPillWrap}>
            <View style={[styles.dragPill, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.15)' }]} />
          </View>

          {/* Header */}
          <View style={[styles.headerRow, { borderBottomColor: borderColor }]}>
            <View style={styles.headerTitleLeft}>
              <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>자막 설정</Text>
              <View style={[styles.badge, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)' }]}>
                <Text style={[styles.badgeText, { color: colors.textSecondary }]}>{originalLanguageLabel}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 14, right: 14 }}>
              <Text style={[styles.doneBtnText, { color: ACCENT_COLORS.sky.primary }]}>완료</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={styles.scrollContent}>
            {/* 실시간 미리보기 박스 */}
            <View style={[styles.previewCard, { backgroundColor: isDark ? '#121315' : 'rgba(0, 0, 0, 0.03)', borderColor }]}>
              {displayStates.original === 'off' && displayStates.translation === 'off' ? (
                <Text style={[styles.previewOffText, { color: colors.textMuted }]}>자막이 꺼져 있습니다 (Off)</Text>
              ) : (
                <View style={styles.previewSubBox}>
                  {displayStates.original !== 'off' && (
                    <Text
                      style={[
                        styles.previewEnText,
                        { fontSize: Math.max(selectedSizeConfig.enPt, 14), color: colors.textPrimary },
                      ]}
                      numberOfLines={2}
                    >
                      {previewSample.original}
                    </Text>
                  )}
                  {displayStates.translation !== 'off' && (
                    <Text
                      style={[
                        styles.previewKoText,
                        { fontSize: Math.max(selectedSizeConfig.koPt, 13), color: colors.textSecondary },
                      ]}
                      numberOfLines={2}
                    >
                      {previewSample.translation}
                    </Text>
                  )}
                </View>
              )}
            </View>

            {/* 표시할 자막 (iOS Inset Grouped Switch List) */}
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>표시할 자막</Text>
            <View style={[styles.cardGroup, { backgroundColor: sectionBg, borderColor }]}>
              <View style={styles.settingRow}>
                <View style={styles.rowLabelGroup}>
                  <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>{`1자막 : ${originalLanguageLabel}`}</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>영상 원본 자막 표시</Text>
                </View>
                <Switch
                  value={displayStates.original === 'on'}
                  onValueChange={(val) => handleToggleLanguage('original', val)}
                  trackColor={{ false: isDark ? '#39393d' : '#e5e7eb', true: '#34c759' }}
                  thumbColor="#ffffff"
                />
              </View>

              <View style={[styles.rowDivider, { backgroundColor: borderColor }]} />

              <View style={styles.settingRow}>
                <View style={styles.rowLabelGroup}>
                  <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>2자막 : 한글 번역</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]}>한국어 AI 번역 자막 동시 표시</Text>
                </View>
                <Switch
                  value={displayStates.translation === 'on'}
                  onValueChange={(val) => handleToggleLanguage('translation', val)}
                  trackColor={{ false: isDark ? '#39393d' : '#e5e7eb', true: '#34c759' }}
                  thumbColor="#ffffff"
                />
              </View>
            </View>

            {/* 번역 상태 및 관리 */}
            {Boolean(onRetranslateAll || onRegenerateSubtitles || (sentences && sentences.length > 0)) && (
              <View style={styles.sectionWrap}>
                <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>번역 관리</Text>
                <View style={[styles.cardGroup, { backgroundColor: sectionBg, borderColor }]}>
                  {Boolean(sentences && sentences.length > 0) && (
                    <View style={styles.statusRow}>
                      {validation.missing > 0 ? (
                        <>
                          <Ionicons name="alert-circle" size={17} color={ACCENT_COLORS.amber.primary} style={{ marginRight: 6 }} />
                          <Text style={[styles.statusText, { color: ACCENT_COLORS.amber.primary }]}>
                            {`미번역 문장 ${validation.missing}개 (${validation.percent}% 완료)`}
                          </Text>
                        </>
                      ) : (
                        <>
                          <Ionicons name="checkmark-circle" size={17} color={ACCENT_COLORS.emerald.primary} style={{ marginRight: 6 }} />
                          <Text style={[styles.statusText, { color: ACCENT_COLORS.emerald.primary }]}>
                            {`전체 번역 완료 (${validation.total}문장)`}
                          </Text>
                        </>
                      )}
                    </View>
                  )}

                  {onResumeTranslation && !translationStatus?.isTranslating && validation.missing > 0 && (
                    <TouchableOpacity
                      style={[styles.actionBtnPrimary, { backgroundColor: isDark ? '#ffffff' : '#111827' }]}
                      activeOpacity={0.8}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                        onResumeTranslation();
                        onClose();
                      }}
                    >
                      <Ionicons name="play" size={14} color={isDark ? '#111827' : '#ffffff'} style={{ marginRight: 6 }} />
                      <Text style={[styles.actionBtnPrimaryText, { color: isDark ? '#111827' : '#ffffff' }]}>
                        {`이어서 번역하기 (${validation.missing}문장)`}
                      </Text>
                    </TouchableOpacity>
                  )}

                  <View style={styles.actionBtnRow}>
                    {onRetranslateAll && (
                      <TouchableOpacity
                        style={[styles.actionBtnSecondary, { borderColor }]}
                        activeOpacity={0.7}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                          onRetranslateAll();
                          onClose();
                        }}
                      >
                        <Ionicons name="refresh-outline" size={15} color={colors.textPrimary} style={{ marginRight: 6 }} />
                        <Text style={[styles.actionBtnText, { color: colors.textPrimary }]}>다시 번역</Text>
                      </TouchableOpacity>
                    )}

                    {onRegenerateSubtitles && (
                      <TouchableOpacity
                        style={[styles.actionBtnSecondary, { borderColor: 'rgba(239, 68, 68, 0.35)', backgroundColor: 'rgba(239, 68, 68, 0.08)' }]}
                        activeOpacity={0.7}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                          Alert.alert(
                            '자막 다시 받기',
                            '기존 저장된 자막 캐시를 초기화하고 원본 영상에서 자막을 다시 추출합니다.',
                            [
                              { text: '취소', style: 'cancel' },
                              {
                                text: '다시 받기',
                                style: 'destructive',
                                onPress: () => {
                                  onRegenerateSubtitles();
                                  onClose();
                                },
                              },
                            ]
                          );
                        }}
                      >
                        <Ionicons name="trash-outline" size={15} color={ACCENT_COLORS.rose.primary} style={{ marginRight: 6 }} />
                        <Text style={[styles.actionBtnText, { color: ACCENT_COLORS.rose.primary }]}>자막 다시 받기</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            )}

            {/* 글자 크기 · 글꼴 등 전체 환경설정 링크 */}
            <TouchableOpacity
              style={[styles.settingsLinkRow, { backgroundColor: sectionBg, borderColor }]}
              onPress={() => {
                Haptics.selectionAsync();
                onClose();
                onOpenSettings?.();
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="settings-outline" size={17} color={colors.textSecondary} style={{ marginRight: 8 }} />
              <View style={styles.linkTextGroup}>
                <Text style={[styles.linkTitle, { color: colors.textPrimary }]}>글자 크기 · 글꼴 상세 설정</Text>
                <Text style={[styles.linkSubtitle, { color: colors.textSecondary }]}>자막 타이포그래피 및 레이아웃 옵션</Text>
              </View>
              <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
});

SubtitleModeModal.displayName = 'SubtitleModeModal';

const styles = StyleSheet.create({
  backdropContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '84%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 24,
  },
  dragPillWrap: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  dragPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    marginBottom: 10,
  },
  headerTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  doneBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
  scrollContent: {
    paddingBottom: 8,
    gap: 12,
  },
  previewCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 64,
    justifyContent: 'center',
  },
  previewSubBox: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  previewEnText: {
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  previewKoText: {
    fontWeight: '500',
    textAlign: 'center',
  },
  previewOffText: {
    fontSize: 13,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  sectionWrap: {
    gap: 6,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginLeft: 4,
  },
  cardGroup: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 8,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    minHeight: 44,
  },
  rowLabelGroup: {
    flex: 1,
    paddingRight: 12,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  rowSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  rowDivider: {
    height: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingVertical: 9,
    minHeight: 40,
  },
  actionBtnPrimaryText: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionBtnRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 2,
    paddingBottom: 4,
  },
  actionBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 38,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  settingsLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52,
  },
  linkTextGroup: {
    flex: 1,
    gap: 2,
  },
  linkTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  linkSubtitle: {
    fontSize: 12,
  },
});
