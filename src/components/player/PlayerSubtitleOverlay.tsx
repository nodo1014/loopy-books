import React, { useRef, useCallback } from 'react';
import {
  View,
  Text,
  Animated,
  LayoutChangeEvent,
  StyleSheet,
} from 'react-native';
import { usePlayerContext } from './PlayerContext';
import { PlayerSubtitleSentenceView } from './PlayerSubtitleSentenceView';
import { playerPanelPanY, usePlayerPanelPanResponder } from '../../hooks/player/usePlayerPanelOffset';
import { getSubtitleDisplayStates } from '../../core/subtitleDisplayMode';
import { cleanSubtitleText, areSubtitleTextsEquivalent } from '../../core/sentenceSplitter';

export interface PlayerSubtitleOverlayProps {
  stageHeight: number;
  subtitleBottom: number;
  isShorts: boolean;
  isShortsView: boolean;
  dynamicEnFontSize?: number;
  dynamicEnLineHeight?: number;
  dynamicKoFontSize?: number;
  dynamicKoLineHeight?: number;
  dynamicFontFamily?: string;
}

/**
 * ⭐️ 세로 모드 자막 컨테이너 및 자막 전용 드래그 핸들 (하단 독 세트와 독립)
 */
export const PlayerSubtitleOverlay: React.FC<PlayerSubtitleOverlayProps> = React.memo(({
  stageHeight,
  subtitleBottom,
  isShorts,
  isShortsView,
  dynamicEnFontSize = 17,
  dynamicEnLineHeight = 24,
  dynamicKoFontSize = 17,
  dynamicKoLineHeight = 24,
  dynamicFontFamily,
}) => {
  const {
    video,
    currentSentenceIndex,
    squareCrop,
    subtitleMode,
    onPrevSentence,
    onPrevSectionOrStart,
    onNextSentence,
  } = usePlayerContext();

  const currentSentence = video.sentences?.[currentSentenceIndex] || null;
  const cleanText = cleanSubtitleText(currentSentence ? currentSentence.text : '');
  const cleanTranslation = cleanSubtitleText(currentSentence?.ko || '');
  const subtitleDisplayStates = getSubtitleDisplayStates(subtitleMode);

  const hasOriginalText = Boolean(
    subtitleDisplayStates.original !== 'off' &&
    cleanText.trim().length > 0
  );
  const hasTranslationText = Boolean(
    subtitleDisplayStates.translation !== 'off' &&
    cleanTranslation.trim().length > 0 &&
    (subtitleDisplayStates.original === 'off' || !areSubtitleTextsEquivalent(cleanText, cleanTranslation))
  );
  const hasVisibleSubtitleText = hasOriginalText || hasTranslationText;

  const hasPlainTextLyrics = Boolean(
    !hasVisibleSubtitleText &&
    video.mediaType === 'audio' &&
    video.lyricsText &&
    video.lyricsText.trim().length > 0
  );

  // ⭐️ 자막 블럭 전용 제스처 (수직 위치 조절 + 수평 스와이프로 이전/다음 문장 넘김)
  const {
    panResponder: subtitlePanResponder,
    isDraggingRef: isDraggingSubtitle,
  } = usePlayerPanelPanResponder({
    onSwipeLeft: onNextSentence,
    onSwipeRight: onPrevSectionOrStart || onPrevSentence,
  });

  const subtitleHeightRef = useRef<number>(0);

  const handleSubtitleLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 0) {
      subtitleHeightRef.current = h;
    }
  }, []);

  // 표시할 자막이나 가사 내용이 없을 때는 아무것도 렌더링하지 않음
  if (!hasVisibleSubtitleText && !hasPlainTextLyrics) {
    return null;
  }

  return (
    <Animated.View
      style={[
        styles.subtitleHero,
        (squareCrop || isShorts) && styles.subtitleHeroSquare,
        isShortsView && !squareCrop && styles.subtitleHeroShortsOverlay,
        isShorts && styles.subtitleHeroShorts,
        {
          bottom: subtitleBottom,
          transform: [{ translateY: playerPanelPanY }],
        },
      ]}
      pointerEvents="box-none"
      onLayout={handleSubtitleLayout}
    >
      <View
        {...(subtitlePanResponder?.panHandlers ?? {})}
        style={[
          styles.subtitleCardWrapper,
          isShorts && styles.subtitleCardWrapperShorts,
        ]}
      >
        {hasVisibleSubtitleText ? (
          <PlayerSubtitleSentenceView
            isShorts={isShorts}
            isDraggingSubtitle={isDraggingSubtitle}
            dynamicEnFontSize={dynamicEnFontSize}
            dynamicEnLineHeight={dynamicEnLineHeight}
            dynamicKoFontSize={dynamicKoFontSize}
            dynamicKoLineHeight={dynamicKoLineHeight}
            dynamicFontFamily={dynamicFontFamily}
          />
        ) : hasPlainTextLyrics ? (
          <View style={styles.plainLyricsBox}>
            <Text
              style={[
                styles.plainLyricsText,
                {
                  fontSize: dynamicEnFontSize,
                  lineHeight: dynamicEnLineHeight,
                  fontFamily: dynamicFontFamily,
                },
              ]}
              numberOfLines={6}
            >
              {video.lyricsText}
            </Text>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
});

PlayerSubtitleOverlay.displayName = 'PlayerSubtitleOverlay';

const styles = StyleSheet.create({
  plainLyricsBox: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignSelf: 'stretch',
  },
  plainLyricsText: {
    color: '#ffffff',
    textAlign: 'center',
    fontWeight: '500',
  },
  subtitleHero: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    zIndex: 45,
  },
  subtitleHeroSquare: {
    bottom: 8,
  },
  subtitleHeroShortsOverlay: {
    bottom: 24,
  },
  subtitleHeroShorts: {
    bottom: 16,
  },
  subtitleCardWrapper: {
    borderRadius: 14,
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 6,
    alignItems: 'center',
    maxWidth: '96%',
  },
  subtitleCardWrapperShorts: {
    marginHorizontal: 4,
    paddingVertical: 6,
  },
});
