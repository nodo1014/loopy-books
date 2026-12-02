import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { FONTS } from '../../theme/tokens';
import { EbookTopBar, type EbookViewMode } from './EbookTopBar';
import { getScriptTypography, type TranscriptBlockItem } from './playerUtils';
import { TranscriptInteractiveReader } from './TranscriptInteractiveReader';
import type { PlayerEbookModalProps } from './types';

export const PlayerEbookModal = React.memo(function PlayerEbookModal({
  visible,
  episode,
  cuesLoading,
  translating,
  translateError,
  isScriptAlreadyInTargetLang = false,
  translatedParagraphs,
  scriptBlocks = [],
  scriptParagraphs,
  scriptSmallFont = false,
  scriptLargeFont = false,
  scriptHighlightEnabled = true,
  scriptCopied,
  printing,
  learnerLangOption,
  colors,
  isDark,
  insetsTop,
  insetsBottom,
  onClose,
  onSelectTab,
  onToggleFontSize,
  onPrint,
  onCopy,
  onLoadMoreTranslate,
  onSeekTime,
  onSeek,
}: PlayerEbookModalProps) {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  // Dual-subtitle ('bilingual') is default unless script language matches user's language
  const [viewMode, setViewMode] = useState<EbookViewMode>('bilingual');
  const [selectionMode, setSelectionMode] = useState(false);
  const autoTranslateEpisodeRef = useRef<string | null>(null);
  const lastPrefetchedBatchRef = useRef<{ episodeId: string; len: number } | null>(null);

  const effectiveMode: EbookViewMode = isScriptAlreadyInTargetLang
    ? 'original'
    : viewMode;
  const showBilingual = effectiveMode === 'bilingual';
  const showOriginal = showBilingual || effectiveMode === 'original';
  const showTranslate =
    !isScriptAlreadyInTargetLang &&
    (showBilingual || effectiveMode === 'translate');

  // Auto-trigger translation once per episode when dual or translate view is active
  useEffect(() => {
    if (!visible || isScriptAlreadyInTargetLang || !showTranslate) return;
    if (scriptParagraphs.length === 0 || translatedParagraphs.length > 0) return;
    if (translating || translateError) return;
    if (autoTranslateEpisodeRef.current === episode.id) return;
    autoTranslateEpisodeRef.current = episode.id;
    onLoadMoreTranslate();
  }, [
    visible,
    episode.id,
    isScriptAlreadyInTargetLang,
    showTranslate,
    scriptParagraphs.length,
    translatedParagraphs.length,
    translating,
    translateError,
    onLoadMoreTranslate,
  ]);

  const handleTranslationNearEnd = useCallback(() => {
    if (!visible || isScriptAlreadyInTargetLang || !showTranslate) return;
    if (translating || translateError) return;
    if (translatedParagraphs.length === 0) return;
    if (translatedParagraphs.length >= scriptParagraphs.length) return;
    const prev = lastPrefetchedBatchRef.current;
    if (
      prev &&
      prev.episodeId === episode.id &&
      prev.len === translatedParagraphs.length
    ) {
      return;
    }
    lastPrefetchedBatchRef.current = {
      episodeId: episode.id,
      len: translatedParagraphs.length,
    };
    onLoadMoreTranslate();
  }, [
    visible,
    episode.id,
    isScriptAlreadyInTargetLang,
    showTranslate,
    translating,
    translateError,
    translatedParagraphs.length,
    scriptParagraphs.length,
    onLoadMoreTranslate,
  ]);

  const handleSelectMode = useCallback(
    (nextMode: EbookViewMode) => {
      setViewMode(nextMode);
      if (nextMode === 'translate' || nextMode === 'bilingual') {
        onSelectTab('translate');
        if (
          translatedParagraphs.length === 0 &&
          scriptParagraphs.length > 0 &&
          !translating
        ) {
          onLoadMoreTranslate();
        }
      } else {
        onSelectTab('script');
      }
    },
    [
      onSelectTab,
      onLoadMoreTranslate,
      translatedParagraphs.length,
      scriptParagraphs.length,
      translating,
    ]
  );

  const handleSeek = useCallback(
    (sec: number) => {
      if (onSeekTime) {
        onSeekTime(sec);
      } else if (onSeek) {
        onSeek(sec);
      }
    },
    [onSeekTime, onSeek]
  );

  const originalTypo = useMemo(
    () =>
      getScriptTypography({
        isLarge: scriptLargeFont,
        isSmall: scriptSmallFont,
        text: scriptParagraphs[0],
      }),
    [scriptLargeFont, scriptSmallFont, scriptParagraphs]
  );

  const translatedTypo = useMemo(
    () =>
      getScriptTypography({
        isLarge: scriptLargeFont,
        isSmall: scriptSmallFont,
        text: translatedParagraphs[0] ?? scriptParagraphs[0],
      }),
    [scriptLargeFont, scriptSmallFont, translatedParagraphs, scriptParagraphs]
  );

  const resolvedOriginalBlocks = useMemo<TranscriptBlockItem[]>(() => {
    if (scriptBlocks.length > 0) return scriptBlocks;
    let offset = 0;
    return scriptParagraphs.map((text, idx) => {
      const item: TranscriptBlockItem = {
        id: `raw_${idx}`,
        text,
        startSec: -1,
        endSec: -1,
        charOffset: offset,
        cues: [{ text, startSec: -1, endSec: -1 }],
      };
      offset += text.length + 2;
      return item;
    });
  }, [scriptBlocks, scriptParagraphs]);

  // Translated paragraphs align 1:1 with scriptBlocks for synchronized highlight/auto-scroll
  const translatedBlocks = useMemo<TranscriptBlockItem[]>(
    () =>
      translatedParagraphs.map((text, idx) => {
        const orig = resolvedOriginalBlocks[idx];
        const startSec = orig ? orig.startSec : -1;
        const endSec = orig ? orig.endSec : -1;
        return {
          id: orig ? `${orig.id}_tr` : `tr_${idx}`,
          text,
          startSec,
          endSec,
          charOffset: orig ? orig.charOffset : idx * 60,
          cues: [{ text, startSec, endSec }],
        };
      }),
    [translatedParagraphs, resolvedOriginalBlocks]
  );

  // Palette (Dark Warm Charcoal vs Paper Cream) matching hifi-player comfort
  const readerBg = isDark ? '#141416' : '#FBF9F5';
  const readerBarBg = isDark ? '#1B1B1F' : '#F5F2EC';
  const readerInk = isDark ? '#ECEAE4' : '#111827';
  const readerMuted = isDark ? '#8E8E98' : '#6B7280';
  const readerBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(17, 24, 39, 0.09)';

  const hasRemainingTranslation =
    translatedParagraphs.length < scriptParagraphs.length;

  const translateFooter =
    hasRemainingTranslation || translating || translateError ? (
      <View style={styles.footerWrap}>
        <Pressable
          onPress={onLoadMoreTranslate}
          disabled={translating}
          style={[
            styles.loadMoreBtn,
            {
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(17,24,39,0.06)',
              borderColor: readerBorder,
            },
          ]}
          accessibilityRole="button"
        >
          {translating ? (
            <ActivityIndicator size="small" color={readerInk} />
          ) : null}
          <Text style={[styles.loadMoreText, { color: readerInk }]}>
            {translating
              ? '번역 중...'
              : translateError
                ? '번역 다시 시도'
                : '다음 구간 더 번역하기'}
          </Text>
        </Pressable>
      </View>
    ) : null;

  const renderOriginalPane = () => {
    if (cuesLoading && scriptParagraphs.length === 0) {
      return (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={readerMuted} />
          <Text style={[styles.stateText, { color: readerMuted }]}>
            대본을 불러오는 중...
          </Text>
        </View>
      );
    }
    if (scriptParagraphs.length === 0) {
      return (
        <View style={styles.centerBox}>
          <Text style={[styles.stateText, { color: readerMuted }]}>
            표시할 대본이 없습니다.
          </Text>
        </View>
      );
    }
    return (
      <TranscriptInteractiveReader
        blocks={resolvedOriginalBlocks}
        plainParagraphs={scriptParagraphs}
        selectionMode={selectionMode}
        highlightEnabled={scriptHighlightEnabled}
        lyricsStyle
        typo={originalTypo}
        colors={colors}
        isDark={isDark}
        variant="ebook"
        inkColor={readerInk}
        contentContainerStyle={styles.paneContent}
        onSeekTime={handleSeek}
      />
    );
  };

  const renderTranslatePane = () => {
    if (cuesLoading && scriptParagraphs.length === 0) {
      return (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={readerMuted} />
        </View>
      );
    }
    if (translatedParagraphs.length === 0) {
      return (
        <View style={styles.centerBox}>
          {translating ? (
            <>
              <ActivityIndicator size="small" color={colors.accentLoop} />
              <Text style={[styles.stateText, { color: readerMuted }]}>
                {learnerLangOption.koLabel} 번역 중...
              </Text>
            </>
          ) : translateError ? (
            <>
              <Text style={[styles.stateText, { color: readerMuted }]}>
                번역을 불러오지 못했습니다.
              </Text>
              <Pressable
                onPress={onLoadMoreTranslate}
                style={[styles.retryBtn, { borderColor: readerBorder }]}
                accessibilityRole="button"
              >
                <Text style={[styles.retryBtnText, { color: readerInk }]}>
                  다시 시도
                </Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              onPress={onLoadMoreTranslate}
              style={[styles.retryBtn, { borderColor: readerBorder }]}
              accessibilityRole="button"
            >
              <Text style={[styles.retryBtnText, { color: readerInk }]}>
                {learnerLangOption.koLabel} 번역 시작
              </Text>
            </Pressable>
          )}
        </View>
      );
    }

    return (
      <TranscriptInteractiveReader
        blocks={translatedBlocks}
        plainParagraphs={translatedParagraphs}
        selectionMode={selectionMode}
        highlightEnabled={scriptHighlightEnabled}
        lyricsStyle
        typo={translatedTypo}
        colors={colors}
        isDark={isDark}
        variant="ebook"
        inkColor={readerInk}
        contentContainerStyle={styles.paneContent}
        footerElement={translateFooter}
        onSeekTime={handleSeek}
        onNearEnd={
          hasRemainingTranslation ? handleTranslationNearEnd : undefined
        }
      />
    );
  };

  const renderBody = () => {
    if (showBilingual) {
      return (
        <View
          style={[
            styles.splitContainer,
            isLandscape && styles.splitContainerLandscape,
          ]}
        >
          <View style={styles.splitPane}>
            {isLandscape ? (
              <View
                style={[
                  styles.landscapeColHeader,
                  { borderBottomColor: readerBorder },
                ]}
              >
                <Text style={[styles.colHeaderText, { color: readerMuted }]}>
                  원문
                </Text>
              </View>
            ) : null}
            {renderOriginalPane()}
          </View>

          {isLandscape ? (
            <View
              style={[styles.verticalDivider, { backgroundColor: readerBorder }]}
            />
          ) : (
            <View
              style={[
                styles.splitDivider,
                {
                  backgroundColor: readerBarBg,
                  borderTopColor: readerBorder,
                  borderBottomColor: readerBorder,
                },
              ]}
            >
              <Text style={[styles.splitLabel, { color: readerMuted }]}>
                ↑ 원문
              </Text>
              <View
                style={[styles.splitDot, { backgroundColor: readerMuted }]}
              />
              <Text style={[styles.splitLabel, { color: readerMuted }]}>
                ↓ {learnerLangOption.koLabel} 번역
              </Text>
            </View>
          )}

          <View style={styles.splitPane}>
            {isLandscape ? (
              <View
                style={[
                  styles.landscapeColHeader,
                  { borderBottomColor: readerBorder },
                ]}
              >
                <Text style={[styles.colHeaderText, { color: readerMuted }]}>
                  {learnerLangOption.koLabel} 번역
                </Text>
              </View>
            ) : null}
            {renderTranslatePane()}
          </View>
        </View>
      );
    }

    if (showTranslate) {
      return <View style={styles.singlePane}>{renderTranslatePane()}</View>;
    }

    if (showOriginal) {
      return <View style={styles.singlePane}>{renderOriginalPane()}</View>;
    }

    return null;
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.root,
          {
            backgroundColor: readerBg,
            paddingTop: insetsTop,
            paddingBottom: insetsBottom,
          },
        ]}
      >
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

        <EbookTopBar
          title={episode.title}
          subtitle={episode.channelTitle}
          viewMode={effectiveMode}
          isSameLanguage={isScriptAlreadyInTargetLang}
          translating={translating}
          selectionMode={selectionMode}
          scriptLargeFont={scriptLargeFont}
          scriptCopied={scriptCopied}
          printing={printing}
          readerBarBg={readerBarBg}
          readerBorder={readerBorder}
          readerInk={readerInk}
          readerMuted={readerMuted}
          accentColor={colors.accentLoop}
          isDark={isDark}
          onClose={onClose}
          onSelectMode={handleSelectMode}
          onToggleSelectionMode={() => setSelectionMode((prev) => !prev)}
          onToggleFontSize={onToggleFontSize}
          onPrint={onPrint}
          onCopy={onCopy}
        />

        {renderBody()}
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  singlePane: {
    flex: 1,
  },
  splitContainer: {
    flex: 1,
    flexDirection: 'column',
  },
  splitContainerLandscape: {
    flexDirection: 'row',
  },
  splitPane: {
    flex: 1,
    overflow: 'hidden',
  },
  splitDivider: {
    height: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  splitLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  splitDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    opacity: 0.6,
  },
  verticalDivider: {
    width: StyleSheet.hairlineWidth,
    height: '100%',
  },
  landscapeColHeader: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  colHeaderText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    fontWeight: '600',
  },
  paneContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 24,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 10,
  },
  stateText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  retryBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
  },
  footerWrap: {
    paddingTop: 12,
    paddingBottom: 8,
    alignItems: 'center',
  },
  loadMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  loadMoreText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
  },
});
