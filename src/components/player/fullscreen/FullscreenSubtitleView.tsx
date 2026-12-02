import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { EdgeInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Sentence, SubtitleBackgroundStyle } from '../../../types';
import { areSubtitleTextsEquivalent } from '../../../core/sentenceSplitter';
import { SubtitleDisplayStates } from '../../../core/subtitleDisplayMode';
import { getLandscapeNotchSafeInsets } from '../../../core/fullscreenNotchMetrics';
import { MovieOutlineText } from '../MovieOutlineText';
import { styles } from '../../LoopyPlayerView.styles';

export interface FullscreenSubtitleViewProps {
  insets: EdgeInsets;
  landscapeOrientation?: ScreenOrientation.Orientation | null;
  isLeftHanded?: boolean;
  isShorts?: boolean;
  hasSubtitles: boolean;
  cleanText?: string;
  cleanTranslation?: string;
  subtitleDisplayStates: SubtitleDisplayStates;
  currentSentence?: Sentence;
  isCurrentSentenceBookmarked?: boolean;
  dynamicFsEnFontSize: number;
  dynamicFsEnLineHeight: number;
  dynamicFsKoFontSize: number;
  dynamicFsKoLineHeight: number;
  dynamicFontFamily?: string;
  subtitleBackgroundStyle?: SubtitleBackgroundStyle;
  onBookmarkSentence?: (sentence: Sentence) => Promise<boolean>;
  onOpenSubtitleSettings?: () => void;
}

export const FullscreenSubtitleView: React.FC<FullscreenSubtitleViewProps> = React.memo(({
  insets,
  landscapeOrientation,
  isLeftHanded = false,
  isShorts = false,
  hasSubtitles,
  cleanText,
  cleanTranslation,
  subtitleDisplayStates,
  currentSentence,
  isCurrentSentenceBookmarked,
  dynamicFsEnFontSize,
  dynamicFsEnLineHeight,
  dynamicFsKoFontSize,
  dynamicFsKoLineHeight,
  dynamicFontFamily,
  subtitleBackgroundStyle = 'outline',
  onBookmarkSentence,
  onOpenSubtitleSettings,
}) => {
  const isBoxStyle = subtitleBackgroundStyle === 'box';
  const hasEn = Boolean(
    hasSubtitles &&
    cleanText &&
    cleanText.trim().length > 0 &&
    subtitleDisplayStates.original !== 'off'
  );
  const hasKo = Boolean(
    hasSubtitles &&
    cleanTranslation &&
    cleanTranslation.trim().length > 0 &&
    subtitleDisplayStates.translation !== 'off' &&
    (subtitleDisplayStates.original === 'off' || !areSubtitleTextsEquivalent(cleanText || '', cleanTranslation))
  );

  const isOnlyTranslation = !hasEn && hasKo;
  const effectiveFsKoFontSize = isOnlyTranslation ? dynamicFsEnFontSize : dynamicFsKoFontSize;
  const effectiveFsKoLineHeight = isOnlyTranslation ? dynamicFsEnLineHeight : dynamicFsKoLineHeight;

  if (!hasEn && !hasKo) return null;

  const { isNotchOnLeft, leftNotchInset, rightNotchInset } = getLandscapeNotchSafeInsets(
    insets,
    landscapeOrientation
  );
  const safeLeft = isNotchOnLeft ? leftNotchInset : 0;
  const safeRightMargin = isNotchOnLeft ? 0 : rightNotchInset;

  // ⭐️ yarome 규격 자막 Safe Area 패딩:
  // - 버튼 덱(~104pt)이 위치한 사이드에는 116pt 패딩을 주어 덱과 절대 겹치지 않도록 보호
  // - 반대편 사이드는 12~16pt 최소 여백으로 자막 가로폭을 최대한 넓게 활용
  // - 쇼츠 세로영상은 양쪽 모두 116pt 패딩
  const leftPadding = isShorts
    ? Math.max(leftNotchInset + 116, 120)
    : isLeftHanded
    ? Math.max(safeLeft + 116, 120)
    : Math.max(safeLeft + 12, 16);

  const rightPadding = isShorts
    ? Math.max(rightNotchInset + 116, 120)
    : isLeftHanded
    ? Math.max(safeRightMargin + 12, 16)
    : Math.max(safeRightMargin + 116, 120);

  return (
    <View
      style={[
        styles.fullscreenSubtitleContainer,
        {
          left: leftPadding,
          right: rightPadding,
          bottom: Math.max(insets.bottom, 8),
        },
      ]}
      pointerEvents="box-none"
    >
      <TouchableOpacity
        activeOpacity={0.75}
        delayLongPress={260}
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          onOpenSubtitleSettings?.();
        }}
        onPress={async () => {
          if (!currentSentence || !onBookmarkSentence) return;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          try {
            await onBookmarkSentence(currentSentence);
          } catch {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          }
        }}
        style={styles.fullscreenSubtitlePressable}
        accessibilityLabel="현재 문장 북마크 토글 (길게 눌러 자막 설정)"
      >
        {hasEn && (
          <View style={[
            styles.fullscreenSubtitleRow,
            !isBoxStyle && { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 6, paddingVertical: 2 },
            isBoxStyle && {
              backgroundColor: isCurrentSentenceBookmarked ? 'rgba(28, 22, 12, 0.88)' : 'rgba(0, 0, 0, 0.75)',
              borderRadius: 6,
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderWidth: isCurrentSentenceBookmarked ? 1 : 0,
              borderColor: 'rgba(251, 191, 36, 0.5)',
            }
          ]}>
            {isCurrentSentenceBookmarked && (
              <Ionicons
                name="bookmark"
                size={17}
                color="#fbbf24"
                style={{
                  marginRight: 6,
                  textShadowColor: 'rgba(0, 0, 0, 0.95)',
                  textShadowOffset: { width: 0, height: 1.5 },
                  textShadowRadius: 3,
                }}
              />
            )}
            <MovieOutlineText
              isOutline={!isBoxStyle}
              style={[
                styles.fullscreenSubtitleEn,
                isCurrentSentenceBookmarked && styles.fullscreenSubtitleBookmarked,
                {
                  fontSize: dynamicFsEnFontSize,
                  lineHeight: dynamicFsEnLineHeight,
                  fontFamily: dynamicFontFamily,
                },
                subtitleDisplayStates.original === 'blur' && styles.blurredText,
              ]}
              numberOfLines={6}
            >
              {cleanText}
            </MovieOutlineText>
          </View>
        )}
        {hasKo && (
          <View style={[
            styles.fullscreenSubtitleKoBox,
            !isBoxStyle && { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 6, paddingVertical: 2 },
            isBoxStyle && {
              backgroundColor: isCurrentSentenceBookmarked ? 'rgba(28, 22, 12, 0.82)' : 'rgba(0, 0, 0, 0.75)',
              borderRadius: 6,
              borderWidth: isCurrentSentenceBookmarked ? 1 : 0,
              borderColor: 'rgba(251, 191, 36, 0.4)',
              paddingHorizontal: 10,
              paddingVertical: 4,
            }
          ]}>
            <MovieOutlineText
              isOutline={!isBoxStyle}
              style={[
                styles.fullscreenSubtitleKo,
                isCurrentSentenceBookmarked && styles.fullscreenSubtitleKoBookmarked,
                {
                  fontSize: effectiveFsKoFontSize,
                  lineHeight: effectiveFsKoLineHeight,
                  fontFamily: dynamicFontFamily,
                },
                subtitleDisplayStates.translation === 'blur' && styles.blurredText,
              ]}
              numberOfLines={5}
            >
              {cleanTranslation}
            </MovieOutlineText>
          </View>
        )}
      </TouchableOpacity>
    </View>
  );
});

FullscreenSubtitleView.displayName = 'FullscreenSubtitleView';
