import React, { useState, useEffect } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { usePlayerContext } from './PlayerContext';
import { MovieOutlineText } from './MovieOutlineText';
import { cleanSubtitleText, areSubtitleTextsEquivalent } from '../../core/sentenceSplitter';
import { getSubtitleDisplayStates } from '../../core/subtitleDisplayMode';

export interface PlayerSubtitleSentenceViewProps {
  isShorts: boolean;
  isDraggingSubtitle: React.MutableRefObject<boolean>;
  dynamicEnFontSize?: number;
  dynamicEnLineHeight?: number;
  dynamicKoFontSize?: number;
  dynamicKoLineHeight?: number;
  dynamicFontFamily?: string;
}

/**
 * ⭐️ 자막 문장 표시 영역 (원문 텍스트, 한국어 번역 박스, 단어/문장 북마크)
 */
export const PlayerSubtitleSentenceView: React.FC<PlayerSubtitleSentenceViewProps> = React.memo(({
  isShorts,
  isDraggingSubtitle,
  dynamicEnFontSize = 17,
  dynamicEnLineHeight = 24,
  dynamicKoFontSize = 15,
  dynamicKoLineHeight = 21,
  dynamicFontFamily,
}) => {
  const {
    video,
    currentSentenceIndex,
    subtitleMode,
    subtitleBackgroundStyle = 'outline',
    isCurrentSentenceBookmarked,
    onBookmarkSentence,
    onOpenSubtitleSettings,
  } = usePlayerContext();

  const isBoxStyle = subtitleBackgroundStyle === 'box';

  const currentSentence = video.sentences?.[currentSentenceIndex] || null;
  const cleanText = cleanSubtitleText(currentSentence ? currentSentence.text : '');
  const cleanTranslation = cleanSubtitleText(currentSentence?.ko || '');
  const subtitleDisplayStates = getSubtitleDisplayStates(subtitleMode);

  const isOriginalBlurred = subtitleDisplayStates.original === 'blur';
  const isTranslationBlurred = subtitleDisplayStates.translation === 'blur';
  const [isOriginalPeeked, setIsOriginalPeeked] = useState(false);
  const [isTranslationPeeked, setIsTranslationPeeked] = useState(false);

  useEffect(() => {
    setIsOriginalPeeked(false);
    setIsTranslationPeeked(false);
  }, [currentSentenceIndex]);

  const isOnlyTranslation = subtitleDisplayStates.original === 'off';
  const effectiveKoFontSize = isOnlyTranslation ? dynamicEnFontSize : dynamicKoFontSize;
  const effectiveKoLineHeight = isOnlyTranslation ? dynamicEnLineHeight : dynamicKoLineHeight;

  const shouldShowTranslationBox = Boolean(
    cleanTranslation.trim().length > 0 &&
      (subtitleDisplayStates.original === 'off' ||
        !areSubtitleTextsEquivalent(cleanText, cleanTranslation))
  );

  return (
    <>
      {/* ⭐️ 원문 자막 (북마크 토글 및 블러 지원) */}
      {subtitleDisplayStates.original !== 'off' && currentSentence && cleanText.trim().length > 0 && (
        <TouchableOpacity
          style={[
            styles.sentenceBookmarkPressable,
            isBoxStyle ? styles.sentenceBoxStyle : styles.sentenceOutlineStyle,
            isCurrentSentenceBookmarked && (isBoxStyle ? styles.sentenceBoxBookmarked : styles.sentenceOutlineBookmarked),
          ]}
          activeOpacity={0.75}
          delayLongPress={260}
          onLongPress={() => {
            if (isDraggingSubtitle.current) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onOpenSubtitleSettings?.();
          }}
          onPress={async () => {
            if (isDraggingSubtitle.current) return;
            if (isOriginalBlurred && !isOriginalPeeked) {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setIsOriginalPeeked(true);
              return;
            }
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            try {
              await onBookmarkSentence(currentSentence);
            } catch {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            }
          }}
          accessibilityLabel="현재 문장과 구간을 리뷰에 북마크 (길게 눌러 자막 설정)"
        >
          <View style={styles.textRow}>
            {isCurrentSentenceBookmarked && (
              <Ionicons
                name="bookmark"
                size={16}
                color="#fbbf24"
                style={{
                  marginRight: 5,
                  marginTop: 1,
                  textShadowColor: 'rgba(0, 0, 0, 0.95)',
                  textShadowOffset: { width: 0, height: 1.5 },
                  textShadowRadius: 3,
                }}
              />
            )}
            <MovieOutlineText
              isOutline={!isBoxStyle}
              style={[
                styles.wordToken,
                isCurrentSentenceBookmarked && styles.wordTokenBookmarked,
                {
                  fontSize: dynamicEnFontSize,
                  lineHeight: dynamicEnLineHeight,
                  fontFamily: dynamicFontFamily,
                },
                isOriginalBlurred && !isOriginalPeeked && styles.blurredText,
              ]}
              numberOfLines={6}
            >
              {cleanText}
            </MovieOutlineText>
          </View>
        </TouchableOpacity>
      )}

      {/* ⭐️ 번역 자막 (번역 박스 및 대기/진행 상태) */}
      {subtitleDisplayStates.translation !== 'off' ? (
        shouldShowTranslationBox ? (
          <TouchableOpacity
            activeOpacity={0.8}
            delayLongPress={260}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            onLongPress={() => {
              if (isDraggingSubtitle.current) return;
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onOpenSubtitleSettings?.();
            }}
            onPress={() => {
              if (isDraggingSubtitle.current) return;
              if (isTranslationBlurred && !isTranslationPeeked) {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setIsTranslationPeeked(true);
                return;
              }
            }}
            style={[
              styles.translationBox,
              isBoxStyle ? styles.translationBoxStyle : styles.translationOutlineStyle,
              isCurrentSentenceBookmarked && (isBoxStyle ? styles.translationBoxBookmarked : styles.translationOutlineBookmarked),
            ]}
            accessibilityLabel="번역 자막 (길게 눌러 자막 설정)"
          >
            <MovieOutlineText
              isOutline={!isBoxStyle}
              style={[
                styles.translationText,
                isCurrentSentenceBookmarked && styles.translationTextBookmarked,
                {
                  fontSize: effectiveKoFontSize,
                  lineHeight: effectiveKoLineHeight,
                  fontFamily: dynamicFontFamily,
                },
                isTranslationBlurred && !isTranslationPeeked && styles.blurredText,
              ]}
              numberOfLines={5}
            >
              {cleanTranslation}
            </MovieOutlineText>
          </TouchableOpacity>
        ) : null
      ) : null}
    </>
  );
});

PlayerSubtitleSentenceView.displayName = 'PlayerSubtitleSentenceView';

const styles = StyleSheet.create({
  sentenceBookmarkPressable: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    maxWidth: '100%',
  },
  sentenceOutlineStyle: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  sentenceOutlineBookmarked: {
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  sentenceBoxStyle: {
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    borderRadius: 6,
    borderWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sentenceBoxBookmarked: {
    backgroundColor: 'rgba(28, 22, 12, 0.88)',
    borderColor: 'rgba(251, 191, 36, 0.5)',
    borderWidth: 1,
    borderRadius: 6,
  },
  textRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
  },
  wordToken: {
    color: '#ffffff',
    fontWeight: '800',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 4,
  },
  wordTokenBookmarked: {
    color: '#fbbf24',
    fontWeight: '800',
  },
  blurredText: {
    opacity: 0.15,
  },
  translationBox: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    maxWidth: '100%',
  },
  translationOutlineStyle: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 6,
  },
  translationOutlineBookmarked: {
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  translationBoxStyle: {
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    borderRadius: 6,
    borderWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 8,
  },
  translationBoxBookmarked: {
    backgroundColor: 'rgba(28, 22, 12, 0.82)',
    borderColor: 'rgba(251, 191, 36, 0.4)',
    borderWidth: 1,
    borderRadius: 6,
  },
  translationText: {
    color: '#ffffff',
    fontWeight: '700',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 3.5,
  },
  translationTextBookmarked: {
    color: '#fcd34d',
    fontWeight: '800',
  },
});
