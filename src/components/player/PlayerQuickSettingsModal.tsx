import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { AppSettings, CaptionTrackInfo, Sentence, SubtitleFontSize, SubtitleMode } from '../../types';
import { TranslationStatus, detectLanguage } from '../../services/translation';
import { getSubtitleDisplayStates, setSubtitleDisplayState, getLanguageDisplayInfo } from '../../core/subtitleDisplayMode';
import { SettingsTab } from '../settings/types';
import { showActionSheet } from '../settings/actionSheetHelper';
import {
  PLAYER_SUBTITLE_FONT_OPTIONS,
  PlayerSubtitleSizeTier,
  getPlayerSubtitleBaseSizes,
  normalizePlayerSubtitleFontSize,
} from '../../core/subtitleStyle';

export interface PlayerQuickSettingsModalProps {
  visible: boolean;
  onClose: () => void;
  speed: number;
  onSelectSpeed: (speed: number) => void;
  repeatCount: number;
  onSelectRepeatCount: (count: number) => void;
  subtitleMode: SubtitleMode;
  onSelectSubtitleMode: (mode: SubtitleMode) => void;
  sentences?: Sentence[];
  sourceLanguage?: string;
  translationStatus?: TranslationStatus;
  onResumeTranslation?: () => void;
  onRetranslateAll?: () => void;
  onRegenerateSubtitles?: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenMainSettings?: (tab?: SettingsTab) => void;
  availableTracks?: CaptionTrackInfo[];
  onSelectOriginalTrack?: (langCode: string) => void;
}

/**
 * ⭐️ 플레이어 퀵 설정 플로팅 HUD (PlayerQuickSettingsModal)
 * - OLED True Black (#000000) 배경 위 반투명 블러 다크 카드 (뒤 비침)
 * - 좌우 패딩 축소 & 선택 단순화 & 설명 최소화:
 *   1행: [ 기본 자막 ] (Blue)  |  원어 ⌵ (ActionSheet)  |  ↻ (재추출)
 *   2행: [ 보조 자막 ] (Blue)  |  자막 없음 ⌵ (ActionSheet)  |  ↻ (AI번역)
 *   3행: [ 자막 크기 ] (Gray)  |  보통 ⌵ (ActionSheet)  |  🔤 (크기 순환)
 *   4행: [ 반복 ] (Fill)     |  [-] 3 [+] (Stepper)   |  [ ∞ 무한 ] (Fill)
 *   5행: [ ⚙️ 상세 설정 > ]   |  [ 왼손 | 오른손 ] 모드 전환
 */
export const PlayerQuickSettingsModal: React.FC<PlayerQuickSettingsModalProps> = React.memo(({
  visible,
  onClose,
  repeatCount,
  onSelectRepeatCount,
  subtitleMode,
  onSelectSubtitleMode,
  sentences,
  sourceLanguage,
  translationStatus,
  onResumeTranslation,
  onRetranslateAll,
  onRegenerateSubtitles,
  settings,
  onUpdateSettings,
  onOpenMainSettings,
  availableTracks = [],
  onSelectOriginalTrack,
}) => {
  const insets = useSafeAreaInsets();

  const rawDisplayStates = getSubtitleDisplayStates(subtitleMode);
  const displayStates = useMemo(() => ({
    original: rawDisplayStates.original === 'blur' ? 'on' : rawDisplayStates.original,
    translation: rawDisplayStates.translation === 'blur' ? 'on' : rawDisplayStates.translation,
  }), [rawDisplayStates]);

  const isOriginalOn = displayStates.original === 'on';
  const isTranslationOn = displayStates.translation === 'on';

  // 원문 언어 감지 레이블 (원어 original)
  const originalLanguageLabel = useMemo(() => {
    let lang = sourceLanguage;
    if (!lang && sentences && sentences.length > 0) {
      const sample = sentences.find((s) => s.text && s.text.trim().length > 0)?.text;
      if (sample) {
        lang = detectLanguage(sample);
      }
    }
    if (lang) {
      const lower = lang.toLowerCase();
      if (lower.startsWith('en')) return '원어 (영어)';
      if (lower.startsWith('ja')) return '원어 (일본어)';
      if (lower.startsWith('ko')) return '원어 (한국어)';
      if (lower.startsWith('zh')) return '원어 (중국어)';
      if (lower.startsWith('es')) return '원어 (스페인어)';
      if (lower.startsWith('fr')) return '원어 (프랑스어)';
      if (lower.startsWith('de')) return '원어 (독일어)';
    }
    return '원어 (original)';
  }, [sentences, sourceLanguage]);

  // 자막 크기 라벨 (플레이어 2단계: 보통 100% ↔ 크게)
  const normalizedFontSize = normalizePlayerSubtitleFontSize(settings.subtitleFontSize);

  const fontSizeLabel = useMemo(
    () => getPlayerSubtitleBaseSizes(normalizedFontSize).label,
    [normalizedFontSize]
  );

  if (!visible) return null;

  // 1. 기본 자막 On/Off 토글
  const handleToggleOriginal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = isOriginalOn ? 'off' : 'on';
    onSelectSubtitleMode(setSubtitleDisplayState(subtitleMode, 'original', next));
    if (next === 'on' && (!sentences || sentences.length === 0)) {
      onRegenerateSubtitles?.();
    }
  };

  // 2. 보조 자막 On/Off 토글
  const handleToggleTranslation = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = isTranslationOn ? 'off' : 'on';
    onSelectSubtitleMode(setSubtitleDisplayState(subtitleMode, 'translation', next));
    if (next === 'on' && (!sentences || sentences.length === 0)) {
      onRegenerateSubtitles?.();
    }
  };

  // 3. 기본 자막 언어 액션시트 (실제 트랙 변경 연동)
  const handleOpenOriginalLanguageSheet = () => {
    Haptics.selectionAsync();
    const detectedBase = (
      sourceLanguage ||
      (sentences && sentences.length > 0 ? detectLanguage(sentences.slice(0, 5).map((s) => s.text).join(' ')) : 'en')
    )
      .toLowerCase()
      .split(/[-_.]/)[0];

    const fallbackCodes = ['en', 'ja', 'ko', 'zh', 'es'];
    const trackOptions =
      availableTracks.length > 0
        ? availableTracks.map((t) => {
            const info = getLanguageDisplayInfo(t.languageCode);
            const asrSuffix = t.isAsr ? ' (자동)' : '';
            const isCurrent = t.languageCode.toLowerCase().startsWith(detectedBase);
            return {
              label: `${info.label}${asrSuffix}${isCurrent ? '  ✓' : ''}`,
              value: t.languageCode,
            };
          })
        : fallbackCodes.map((code) => {
            const info = getLanguageDisplayInfo(code);
            return {
              label: `${info.label}${detectedBase === code ? '  ✓' : ''}`,
              value: code,
            };
          });

    showActionSheet({
      title: '기본 자막 (원문 트랙 선택)',
      options: [
        ...trackOptions,
        { label: '자막 끄기', value: 'off', destructive: true },
      ],
      onSelect: (val) => {
        if (val === 'off') {
          onSelectSubtitleMode(setSubtitleDisplayState(subtitleMode, 'original', 'off'));
          return;
        }
        onSelectSubtitleMode(setSubtitleDisplayState(subtitleMode, 'original', 'on'));
        if (onSelectOriginalTrack) {
          onClose();
          void onSelectOriginalTrack(val);
        }
      },
    });
  };

  // 4. 보조 자막 언어 액션시트
  const handleOpenTranslationLanguageSheet = () => {
    Haptics.selectionAsync();
    showActionSheet({
      title: '보조 자막 언어',
      options: [
        { label: '한국어 번역', value: 'ko' }, { label: '영어 번역', value: 'en' },
        { label: '일본어 번역', value: 'ja' }, { label: '보조 자막 끄기', value: 'off', destructive: true },
      ],
      onSelect: (val) => onSelectSubtitleMode(setSubtitleDisplayState(subtitleMode, 'translation', val === 'off' ? 'off' : 'on')),
    });
  };

  // 5. 자막 글자 크기 (2단계: 보통 100% / 크게)
  const handleOpenFontSizeSheet = () => {
    Haptics.selectionAsync();
    showActionSheet<PlayerSubtitleSizeTier>({
      title: '자막 글자 크기',
      options: [...PLAYER_SUBTITLE_FONT_OPTIONS],
      currentValue: normalizedFontSize,
      onSelect: (val) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onUpdateSettings({ subtitleFontSize: val });
      },
    });
  };

  const handleCycleFontSize = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const nextSize: SubtitleFontSize = normalizedFontSize === 'large' ? 'medium' : 'large';
    onUpdateSettings({ subtitleFontSize: nextSize });
  };

  // 5. 새로고침
  const handleRefreshOriginal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onRegenerateSubtitles?.();
  };

  const handleRefreshTranslation = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (translationStatus?.isStalled && (translationStatus?.missingCount ?? 0) > 0) {
      onResumeTranslation?.();
    } else {
      onRetranslateAll?.();
    }
  };

  // 6. 반복 토글 & 스테퍼 & 무한 반복
  const isRepeatActive = repeatCount === 0 || repeatCount > 1;
  const isInfinite = repeatCount === 0;

  const handleToggleRepeat = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (isRepeatActive) {
      onSelectRepeatCount(1); // 1회 재생 (반복 끔)
    } else {
      onSelectRepeatCount(3); // 기본 3회 반복
    }
  };

  const handleSetInfinite = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSelectRepeatCount(0); // 0 = 무한 반복
  };

  const handleStepMinus = () => {
    Haptics.selectionAsync();
    if (repeatCount === 0) {
      onSelectRepeatCount(10);
    } else if (repeatCount > 1) {
      onSelectRepeatCount(repeatCount - 1);
    } else {
      onSelectRepeatCount(0); // 1 -> 무한(∞)
    }
  };

  const handleStepPlus = () => {
    Haptics.selectionAsync();
    if (repeatCount === 0) {
      onSelectRepeatCount(1);
    } else {
      onSelectRepeatCount(repeatCount + 1);
    }
  };

  // 7. 상세 설정 이동
  const handleOpenSettings = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose();
    onOpenMainSettings?.('subtitles');
  };

  // 8. 왼손 / 오른손 모드 전환
  const isLeftHanded = (settings.playerHandedness ?? 'right') === 'left';
  const handleSetHandedness = (handedness: 'left' | 'right') => {
    Haptics.selectionAsync();
    onUpdateSettings({ playerHandedness: handedness });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      <View style={styles.backdropContainer}>
        {/* 외부 탭 시 닫힘 */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={[styles.sheetWrap, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          {/* ⭐️ 반투명 블러 다크 카드 (뒤가 약간 비침) */}
          <View style={styles.card}>
            <BlurView
              intensity={75}
              tint="systemChromeMaterialDark"
              style={StyleSheet.absoluteFill}
            />

            {/* [1행] 기본 자막 */}
            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.primaryActionBtn, isOriginalOn ? styles.primaryActionActive : styles.primaryActionInactive]}
                onPress={handleToggleOriginal}
                activeOpacity={0.8}
              >
                <Text style={[styles.primaryActionText, !isOriginalOn && styles.primaryActionTextInactive]}>
                  기본 자막
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.languageSelector}
                onPress={handleOpenOriginalLanguageSheet}
                activeOpacity={0.7}
              >
                <Text style={[styles.languageText, !isOriginalOn && styles.languageTextMuted]}>
                  {isOriginalOn ? originalLanguageLabel : '자막 없음'}
                </Text>
                <Ionicons name="swap-vertical" size={13} color="rgba(235, 235, 245, 0.45)" />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={handleRefreshOriginal}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                activeOpacity={0.65}
              >
                <Ionicons name="sync" size={18} color="#30D158" />
              </TouchableOpacity>
            </View>

            {/* [2행] 보조 자막 */}
            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.primaryActionBtn, isTranslationOn ? styles.primaryActionActive : styles.primaryActionInactive]}
                onPress={handleToggleTranslation}
                activeOpacity={0.8}
              >
                <Text style={[styles.primaryActionText, !isTranslationOn && styles.primaryActionTextInactive]}>
                  보조 자막
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.languageSelector}
                onPress={handleOpenTranslationLanguageSheet}
                activeOpacity={0.7}
              >
                <Text style={[styles.languageText, !isTranslationOn && styles.languageTextMuted]}>
                  {isTranslationOn ? '한국어' : '자막 없음'}
                </Text>
                <Ionicons name="swap-vertical" size={13} color="rgba(235, 235, 245, 0.45)" />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={handleRefreshTranslation}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                activeOpacity={0.65}
              >
                <Ionicons name="sync" size={18} color="#30D158" />
              </TouchableOpacity>
            </View>

            {/* [3행] 자막 글자 크기 */}
            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.primaryActionBtn, styles.primaryActionInactive]}
                onPress={handleOpenFontSizeSheet}
                activeOpacity={0.8}
              >
                <Text style={styles.primaryActionText}>
                  자막 크기
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.languageSelector}
                onPress={handleOpenFontSizeSheet}
                activeOpacity={0.7}
              >
                <Text style={styles.languageText}>
                  {fontSizeLabel}
                </Text>
                <Ionicons name="swap-vertical" size={13} color="rgba(235, 235, 245, 0.45)" />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={handleCycleFontSize}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                activeOpacity={0.65}
              >
                <Ionicons name="text-outline" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {/* [4행] 반복 & 스테퍼 & ∞ 무한 */}
            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.grayPillBtn, isRepeatActive && styles.grayPillBtnActive]}
                onPress={handleToggleRepeat}
                activeOpacity={0.75}
              >
                <Text style={[styles.grayPillText, isRepeatActive && styles.grayPillTextActive]}>
                  반복
                </Text>
              </TouchableOpacity>

              {/* iOS 표준 Stepper */}
              <View style={styles.stepperContainer}>
                <TouchableOpacity
                  style={styles.stepperIconBtn}
                  onPress={handleStepMinus}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  activeOpacity={0.6}
                >
                  <Ionicons name="remove" size={15} color="#FFFFFF" />
                </TouchableOpacity>

                <Text style={styles.stepperValueText}>
                  {repeatCount === 0 ? '∞' : repeatCount}
                </Text>

                <TouchableOpacity
                  style={styles.stepperIconBtn}
                  onPress={handleStepPlus}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  activeOpacity={0.6}
                >
                  <Ionicons name="add" size={15} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.grayPillBtn, isInfinite && styles.grayPillBtnActive]}
                onPress={handleSetInfinite}
                activeOpacity={0.75}
              >
                <Text style={[styles.grayPillText, isInfinite && styles.grayPillTextActive]}>
                  ∞ 무한
                </Text>
              </TouchableOpacity>
            </View>

            {/* [5행] 상세 설정 가기 & 왼손/오른손 모드 */}
            <View style={styles.bottomSettingsRow}>
              <TouchableOpacity
                style={styles.detailSettingsBtn}
                onPress={handleOpenSettings}
                activeOpacity={0.7}
              >
                <Ionicons name="settings-outline" size={16} color="#FFFFFF" />
                <Text style={styles.detailSettingsText}>상세 설정</Text>
                <Ionicons name="chevron-forward" size={13} color="rgba(235, 235, 245, 0.45)" />
              </TouchableOpacity>

              <View style={styles.handednessSegment}>
                <TouchableOpacity
                  style={[styles.handednessBtn, !isLeftHanded && styles.handednessBtnActive]}
                  onPress={() => handleSetHandedness('right')}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.handednessBtnText, !isLeftHanded && styles.handednessBtnTextActive]}>
                    기본
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.handednessBtn, isLeftHanded && styles.handednessBtnActive]}
                  onPress={() => handleSetHandedness('left')}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.handednessBtnText, isLeftHanded && styles.handednessBtnTextActive]}>
                    반전
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* 닫기 / 축소 아이콘 (하단 좌측) */}
          <View style={styles.bottomBarRow}>
            <TouchableOpacity
              style={styles.closeContractBtn}
              onPress={onClose}
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
              activeOpacity={0.7}
            >
              <Ionicons name="contract-outline" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
});

PlayerQuickSettingsModal.displayName = 'PlayerQuickSettingsModal';

const styles = StyleSheet.create({
  backdropContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)', // 옅은 백드롭으로 뒷배경 은은하게 투과
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheetWrap: {
    width: '100%',
    maxWidth: 480,
    paddingHorizontal: 8, // ⭐️ 모달 좌우 여백 축소 (화면 채움성 향상)
    gap: 8,
  },
  card: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: 'rgba(28, 28, 30, 0.78)', // ⭐️ 반투명 블러 다크 카드 (뒤 비침)
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 12, // ⭐️ 카드 내부 좌우 패딩 축소
    paddingVertical: 14,
    gap: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 38,
  },
  primaryActionBtn: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionActive: {
    backgroundColor: '#0A84FF', // iOS System Blue
  },
  primaryActionInactive: {
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  primaryActionText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  primaryActionTextInactive: {
    color: 'rgba(235, 235, 245, 0.45)',
  },
  languageSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  languageText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  languageTextMuted: {
    color: 'rgba(235, 235, 245, 0.45)',
  },
  refreshBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grayPillBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grayPillBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  grayPillText: {
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(235, 235, 245, 0.65)',
  },
  grayPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 8,
  },
  stepperIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValueText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    minWidth: 24,
    textAlign: 'center',
  },
  // ⭐️ 4행: 상세 설정 가기 & 왼손/오른손 모드 전환
  bottomSettingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    paddingTop: 12,
    marginTop: 2,
    gap: 10,
  },
  detailSettingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
  },
  detailSettingsText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  handednessSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  handednessBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 30,
  },
  handednessBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  handednessBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(235, 235, 245, 0.55)',
  },
  handednessBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  bottomBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  closeContractBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
