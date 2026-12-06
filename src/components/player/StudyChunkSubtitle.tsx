import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { VadSegment } from '../../../modules/speater-vad/src';
import { usePlayerPosition } from '../../context/PlayerContext';
import { translateTranscriptParagraphs } from '../../services/translationService';
import { FONTS } from '../../theme/tokens';
import type { TranscriptCue } from '../../types/podcast';
import { formatTime } from '../../utils/formatTime';
import { needsTranslation } from '../../utils/language';
import {
  buildStudySentences,
  resolveActiveStudyTarget,
  resolveStudySubtitleWindow,
  type StudySentence,
} from './studyChunkUtils';
import type { ThemeColors } from './types';

const translationCache = new Map<string, string>();
const inFlightTranslationKeys = new Set<string>();
const MAX_CACHE_ENTRIES = 600;
const PREFETCH_AHEAD_COUNT = 4;

function readCachedTranslation(key: string): string | null {
  return translationCache.get(key) ?? null;
}

function writeCachedTranslation(key: string, value: string): void {
  if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value;
    if (oldestKey) translationCache.delete(oldestKey);
  }
  translationCache.set(key, value);
}

export interface ActiveStudyTarget {
  startSec: number;
  endSec: number;
  source: 'segment' | 'sentence';
}

export interface StudyChunkSubtitleProps {
  episodeId: string;
  cues: TranscriptCue[];
  segments: VadSegment[];
  learnerLang: string;
  sourceLangHint?: string | null;
  skipTranslation?: boolean;
  showOriginal?: boolean;
  showTranslation?: boolean;
  offsetSec?: number;
  segmentRepeatEnabled?: boolean;
  isDark?: boolean;
  colors: ThemeColors;
  onTargetChange: (target: ActiveStudyTarget | null) => void;
}

/**
 * Position bridge: subscribes at 10Hz, resolves the sentence window and passes
 * only stable indices/primitives to the memoized multi-line subtitle stream.
 */
export function StudyChunkSubtitle({
  episodeId,
  cues,
  segments,
  learnerLang,
  sourceLangHint,
  skipTranslation = false,
  showOriginal = true,
  showTranslation = true,
  offsetSec = 0,
  segmentRepeatEnabled = false,
  isDark = false,
  colors,
  onTargetChange,
}: StudyChunkSubtitleProps) {
  const positionSec = usePlayerPosition();
  const allSentences = useMemo(() => buildStudySentences(cues), [cues]);

  const activeTarget = resolveActiveStudyTarget(
    segments,
    allSentences,
    positionSec,
    offsetSec
  );
  const lastTargetKeyRef = useRef<string>('');
  const targetKey = activeTarget
    ? `${activeTarget.source}:${activeTarget.startSec.toFixed(3)}:${activeTarget.endSec.toFixed(3)}`
    : '';

  useEffect(() => {
    if (lastTargetKeyRef.current !== targetKey) {
      lastTargetKeyRef.current = targetKey;
      onTargetChange(activeTarget);
    }
  });

  if (!showOriginal && !showTranslation) {
    return null;
  }

  const windowInfo = resolveStudySubtitleWindow(
    allSentences,
    segments,
    positionSec,
    offsetSec,
    2,
    3
  );

  if (!windowInfo) {
    if (!activeTarget) return null;
    return (
      <View style={styles.emptyFallbackBox}>
        <Text
          style={[styles.timeText, { color: colors.textSecondary }]}
          numberOfLines={1}
        >
          {`${formatTime(activeTarget.startSec)} – ${formatTime(activeTarget.endSec)}`}
        </Text>
      </View>
    );
  }

  const firstIndex = windowInfo.sentences[0]?.index ?? 0;
  const lastIndex =
    windowInfo.sentences[windowInfo.sentences.length - 1]?.index ?? 0;
  const segmentMaskKey = windowInfo.segmentLocalIndices.join(',');

  return (
    <SubtitleWindowStream
      episodeId={episodeId}
      allSentences={allSentences}
      windowStart={firstIndex}
      windowEnd={lastIndex}
      anchorIndex={windowInfo.anchorIndex}
      isActivelySpeaking={windowInfo.isActivelySpeaking}
      hasTimedSentences={windowInfo.hasTimedSentences}
      segmentMaskKey={segmentMaskKey}
      learnerLang={learnerLang}
      sourceLangHint={sourceLangHint}
      skipTranslation={skipTranslation}
      showOriginal={showOriginal}
      showTranslation={showTranslation}
      offsetSec={offsetSec}
      segmentRepeatEnabled={segmentRepeatEnabled}
      isDark={isDark}
      colors={colors}
    />
  );
}

interface SubtitleWindowStreamProps {
  episodeId: string;
  allSentences: StudySentence[];
  windowStart: number;
  windowEnd: number;
  anchorIndex: number;
  isActivelySpeaking: boolean;
  hasTimedSentences: boolean;
  segmentMaskKey: string;
  learnerLang: string;
  sourceLangHint?: string | null;
  skipTranslation: boolean;
  showOriginal: boolean;
  showTranslation: boolean;
  offsetSec: number;
  segmentRepeatEnabled: boolean;
  isDark: boolean;
  colors: ThemeColors;
}

const SubtitleWindowStream = React.memo(function SubtitleWindowStream({
  episodeId,
  allSentences,
  windowStart,
  windowEnd,
  anchorIndex,
  isActivelySpeaking,
  hasTimedSentences,
  segmentMaskKey,
  learnerLang,
  sourceLangHint,
  skipTranslation,
  showOriginal,
  showTranslation,
  offsetSec,
  segmentRepeatEnabled,
  isDark,
  colors,
}: SubtitleWindowStreamProps) {
  const [, setCacheVersion] = useState(0);

  // Batch prefetch translations for the active sentence and upcoming lines
  useEffect(() => {
    if (!showTranslation || skipTranslation || allSentences.length === 0) return;

    const prefetchEnd = Math.min(
      allSentences.length - 1,
      anchorIndex + PREFETCH_AHEAD_COUNT
    );
    const pendingTexts: string[] = [];
    const pendingKeys: string[] = [];

    for (let i = Math.max(0, anchorIndex); i <= prefetchEnd; i += 1) {
      const text = allSentences[i]?.text.trim();
      if (!text) continue;
      const cacheKey = `${learnerLang}::${text}`;
      if (
        readCachedTranslation(cacheKey) ||
        inFlightTranslationKeys.has(cacheKey)
      ) {
        continue;
      }
      if (
        !needsTranslation(
          text,
          learnerLang,
          sourceLangHint ?? undefined,
          true
        )
      ) {
        continue;
      }
      pendingTexts.push(text);
      pendingKeys.push(cacheKey);
    }

    if (pendingTexts.length === 0) return;

    for (const key of pendingKeys) {
      inFlightTranslationKeys.add(key);
    }

    let cancelled = false;
    void translateTranscriptParagraphs(
      pendingTexts,
      learnerLang,
      sourceLangHint ?? undefined
    )
      .then((translatedList) => {
        let updated = false;
        for (let i = 0; i < pendingTexts.length; i += 1) {
          const orig = pendingTexts[i];
          const key = pendingKeys[i];
          const value = (translatedList[i] ?? '').trim();
          if (value && value !== orig) {
            writeCachedTranslation(key, value);
            updated = true;
          }
        }
        if (!cancelled && updated) {
          setCacheVersion((v) => v + 1);
        }
      })
      .catch(() => {
        // Best-effort dual subtitle: keep original lines on failure.
      })
      .finally(() => {
        for (const key of pendingKeys) {
          inFlightTranslationKeys.delete(key);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    episodeId,
    allSentences,
    anchorIndex,
    learnerLang,
    sourceLangHint,
    skipTranslation,
    showTranslation,
  ]);

  const segmentSet = useMemo(() => {
    const set = new Set<number>();
    if (!segmentMaskKey) return set;
    for (const part of segmentMaskKey.split(',')) {
      const n = Number(part);
      if (Number.isInteger(n)) set.add(n);
    }
    return set;
  }, [segmentMaskKey]);

  const visibleSentences = useMemo(
    () => allSentences.slice(windowStart, windowEnd + 1),
    [allSentences, windowStart, windowEnd]
  );

  const activeCardBg = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(17, 24, 39, 0.045)';
  const activeCardBorder = isDark
    ? 'rgba(255, 255, 255, 0.12)'
    : 'rgba(17, 24, 39, 0.08)';
  const accentColor = segmentRepeatEnabled
    ? colors.accentLoop
    : colors.brandAccent;

  return (
    <View style={styles.streamContainer}>
      {!hasTimedSentences ? (
        <View
          style={[
            styles.untimedBadge,
            {
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.06)'
                : 'rgba(17,24,39,0.05)',
            },
          ]}
        >
          <Text style={[styles.untimedBadgeText, { color: colors.textSecondary }]}>
            타임스탬프 없는 대본
          </Text>
        </View>
      ) : null}

      {visibleSentences.map((sentence, localIdx) => {
        const isAnchor = sentence.index === anchorIndex;
        const isPast = sentence.index < anchorIndex;
        const isInActiveSegment = segmentSet.has(localIdx);

        if (isAnchor) {
          const translationKey = `${learnerLang}::${sentence.text}`;
          const shouldShowTranslation =
            showTranslation &&
            !skipTranslation &&
            needsTranslation(
              sentence.text,
              learnerLang,
              sourceLangHint ?? undefined,
              true
            );
          const translation = shouldShowTranslation
            ? readCachedTranslation(translationKey)
            : null;

          return (
            <View
              key={sentence.id}
              style={[
                styles.activeCard,
                {
                  backgroundColor: activeCardBg,
                  borderColor: activeCardBorder,
                  borderLeftColor: accentColor,
                },
              ]}
            >
              {showOriginal ? (
                sentence.timed ? (
                  <ActiveSentenceOriginalText
                    sentence={sentence}
                    offsetSec={offsetSec}
                    isActivelySpeaking={isActivelySpeaking}
                    isDark={isDark}
                    colors={colors}
                  />
                ) : (
                  <Text
                    style={[styles.activeOriginalText, { color: colors.textPrimary }]}
                    maxFontSizeMultiplier={1.4}
                  >
                    {sentence.text}
                  </Text>
                )
              ) : null}

              {showTranslation ? (
                translation ? (
                  <Text
                    style={[
                      styles.activeTranslationText,
                      !showOriginal && styles.activeTranslationOnlyText,
                      {
                        color: showOriginal
                          ? colors.textSecondary
                          : colors.textPrimary,
                      },
                    ]}
                    numberOfLines={showOriginal ? 4 : 6}
                    maxFontSizeMultiplier={1.4}
                  >
                    {translation}
                  </Text>
                ) : !showOriginal ? (
                  <Text
                    style={[
                      styles.activeTranslationPlaceholder,
                      { color: colors.textSecondary },
                    ]}
                    numberOfLines={2}
                  >
                    {shouldShowTranslation
                      ? '번역 준비 중…'
                      : '원어와 동일한 언어입니다'}
                  </Text>
                ) : null
              ) : null}

              {sentence.timed ? (
                <ActiveSentenceProgressBar
                  startSec={sentence.startSec}
                  endSec={sentence.endSec}
                  offsetSec={offsetSec}
                  accentColor={accentColor}
                  trackColor={
                    isDark
                      ? 'rgba(255, 255, 255, 0.12)'
                      : 'rgba(17, 24, 39, 0.08)'
                  }
                />
              ) : null}
            </View>
          );
        }

        if (!showOriginal) {
          return null;
        }

        return (
          <View
            key={sentence.id}
            style={[
              styles.contextRow,
              isInActiveSegment && segmentRepeatEnabled
                ? {
                    borderLeftWidth: 2,
                    borderLeftColor: colors.accentLoop,
                    paddingLeft: 8,
                  }
                : null,
            ]}
          >
            <Text
              style={[
                isPast ? styles.pastText : styles.upcomingText,
                {
                  color: isPast ? colors.textSecondary : colors.textPrimary,
                },
              ]}
              numberOfLines={2}
              maxFontSizeMultiplier={1.35}
            >
              {sentence.text}
            </Text>
          </View>
        );
      })}
    </View>
  );
});

interface ActiveSentenceOriginalTextProps {
  sentence: StudySentence;
  offsetSec: number;
  isActivelySpeaking: boolean;
  isDark: boolean;
  colors: ThemeColors;
}

/**
 * Isolated 10Hz reader for word-level highlighting inside the active sentence.
 */
function ActiveSentenceOriginalText({
  sentence,
  offsetSec,
  isActivelySpeaking,
  isDark,
  colors,
}: ActiveSentenceOriginalTextProps) {
  const positionSec = usePlayerPosition();
  const words = sentence.words;

  if (!words || words.length === 0) {
    return (
      <Text
        style={[
          styles.activeOriginalText,
          {
            color: colors.textPrimary,
            opacity: isActivelySpeaking ? 1 : 0.84,
          },
        ]}
        maxFontSizeMultiplier={1.4}
      >
        {sentence.text}
      </Text>
    );
  }

  const adjustedPos = Math.max(0, positionSec + offsetSec);
  const wordHighlightBg = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(17, 24, 39, 0.1)';

  return (
    <Text
      style={[
        styles.activeOriginalText,
        {
          color: colors.textPrimary,
          opacity: isActivelySpeaking ? 1 : 0.84,
        },
      ]}
      maxFontSizeMultiplier={1.4}
    >
      {words.map((word, idx) => {
        const isActiveWord =
          adjustedPos >= word.startSec - 0.03 &&
          adjustedPos <= word.endSec + 0.08;
        const isPastWord = adjustedPos > word.endSec + 0.08;
        const prefix = idx > 0 ? ' ' : '';

        return (
          <React.Fragment key={`${sentence.id}:w:${idx}`}>
            {prefix}
            <Text
              style={
                isActiveWord
                  ? {
                      color: colors.textPrimary,
                      backgroundColor: wordHighlightBg,
                    }
                  : isPastWord
                    ? { color: colors.textPrimary, opacity: 0.78 }
                    : { color: colors.textSecondary, opacity: 0.85 }
              }
            >
              {word.text}
            </Text>
          </React.Fragment>
        );
      })}
    </Text>
  );
}

interface ActiveSentenceProgressBarProps {
  startSec: number;
  endSec: number;
  offsetSec: number;
  accentColor: string;
  trackColor: string;
}

function ActiveSentenceProgressBar({
  startSec,
  endSec,
  offsetSec,
  accentColor,
  trackColor,
}: ActiveSentenceProgressBarProps) {
  const positionSec = usePlayerPosition();
  const adjustedPos = Math.max(0, positionSec + offsetSec);
  const duration = Math.max(0.15, endSec - startSec);
  const ratio = Math.min(1, Math.max(0, (adjustedPos - startSec) / duration));
  const widthPct = `${Math.round(ratio * 100)}%` as const;

  return (
    <View style={[styles.progressTrack, { backgroundColor: trackColor }]}>
      <View
        style={[
          styles.progressFill,
          { backgroundColor: accentColor, width: widthPct },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  streamContainer: {
    width: '100%',
    justifyContent: 'center',
    gap: 8,
  },
  emptyFallbackBox: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  untimedBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 2,
  },
  untimedBadgeText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  contextRow: {
    width: '100%',
    paddingHorizontal: 8,
  },
  pastText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
    letterSpacing: -0.15,
    opacity: 0.52,
  },
  upcomingText: {
    fontFamily: FONTS.medium,
    fontSize: 14.5,
    fontWeight: '500',
    lineHeight: 21,
    letterSpacing: -0.15,
    opacity: 0.64,
  },
  activeCard: {
    width: '100%',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3.5,
    paddingHorizontal: 15,
    paddingTop: 12,
    paddingBottom: 11,
    marginVertical: 2,
  },
  activeOriginalText: {
    fontFamily: FONTS.semiBold,
    fontSize: 19.5,
    fontWeight: '600',
    lineHeight: 27,
    letterSpacing: -0.3,
  },
  activeTranslationText: {
    marginTop: 7,
    fontFamily: FONTS.regular,
    fontSize: 14.5,
    fontWeight: '400',
    lineHeight: 21,
    letterSpacing: -0.15,
    opacity: 0.94,
  },
  activeTranslationOnlyText: {
    marginTop: 0,
    fontFamily: FONTS.semiBold,
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 25,
    letterSpacing: -0.25,
    opacity: 1,
  },
  activeTranslationPlaceholder: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
    opacity: 0.72,
  },
  progressTrack: {
    marginTop: 10,
    height: 2,
    width: '100%',
    borderRadius: 1,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 1,
  },
  timeText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    letterSpacing: -0.1,
  },
});
