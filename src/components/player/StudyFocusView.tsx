import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import BookOpen from 'lucide-react-native/icons/book-open';
import Lock from 'lucide-react-native/icons/lock';
import { usePlayer } from '../../context/PlayerContext';
import {
  getSettingBool,
  getSettingString,
  setSettingBool,
  setSettingString,
} from '../../db/settings';
import { FONTS } from '../../theme/tokens';
import type { TranscriptCue } from '../../types/podcast';
import { useStudyFocusGestures, type StudyGestureFeedback } from './hooks/useStudyFocusGestures';
import {
  StudyChunkSubtitle,
  type ActiveStudyTarget,
} from './StudyChunkSubtitle';
import { fireStudyHaptic } from './studyHaptics';
import type { ThemeColors } from './types';

const ONBOARDING_SETTING_KEY = 'study_focus_onboarded';
const SYNC_STEP_SEC = 0.5;
const MAX_SYNC_OFFSET_SEC = 30;

function readSubtitleOffset(episodeId: string): number {
  const raw = getSettingString(`study_subtitle_offset:${episodeId}`, '0');
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(-MAX_SYNC_OFFSET_SEC, Math.min(MAX_SYNC_OFFSET_SEC, parsed));
}

function formatOffsetLabel(offsetSec: number): string {
  if (Math.abs(offsetSec) < 0.05) return '싱크';
  const sign = offsetSec > 0 ? '+' : '';
  return `${sign}${offsetSec.toFixed(1)}s`;
}

export interface StudyFocusViewProps {
  episodeId: string;
  cues: TranscriptCue[];
  cuesLoading?: boolean;
  isTranscribing?: boolean;
  learnerLang: string;
  sourceLangHint?: string | null;
  skipTranslation?: boolean;
  showOriginalSubtitle?: boolean;
  showTranslationSubtitle?: boolean;
  isPro?: boolean;
  isDark?: boolean;
  colors: ThemeColors;
  onOpenEbook?: () => void;
}

/**
 * 집중모드 포커스 캔버스.
 *
 * 화면 전체를 제스처 표면으로 유지하면서, 여러 문장 맥락과 현재 문장
 * 하이라이트(원문 + 번역)를 넓게 표시한다.
 */
export function StudyFocusView({
  episodeId,
  cues,
  cuesLoading = false,
  isTranscribing = false,
  learnerLang,
  sourceLangHint,
  skipTranslation = false,
  showOriginalSubtitle = true,
  showTranslationSubtitle = true,
  isPro = true,
  isDark = false,
  colors,
  onOpenEbook,
}: StudyFocusViewProps) {
  const {
    segments,
    isPlaying,
    segmentRepeatEnabled,
    isRepeatPauseWaiting,
    vadStatus,
    togglePlayPause,
    prevAction,
    nextAction,
    seekTo,
    toggleSegmentRepeat,
  } = usePlayer();

  const activeTargetRef = useRef<ActiveStudyTarget | null>(null);
  const [offsetState, setOffsetState] = useState<{
    episodeId: string;
    offsetSec: number;
  }>(() => ({
    episodeId,
    offsetSec: readSubtitleOffset(episodeId),
  }));

  const offsetSec =
    offsetState.episodeId === episodeId
      ? offsetState.offsetSec
      : readSubtitleOffset(episodeId);

  const updateOffset = useCallback(
    (nextRaw: number) => {
      const clamped = Math.max(
        -MAX_SYNC_OFFSET_SEC,
        Math.min(MAX_SYNC_OFFSET_SEC, Math.round(nextRaw * 10) / 10)
      );
      setSettingString(`study_subtitle_offset:${episodeId}`, String(clamped));
      setOffsetState({ episodeId, offsetSec: clamped });
      fireStudyHaptic('light');
    },
    [episodeId]
  );

  const [showOnboarding, setShowOnboarding] = useState(
    () => !getSettingBool(ONBOARDING_SETTING_KEY, false)
  );

  const dismissOnboarding = useCallback(() => {
    setSettingBool(ONBOARDING_SETTING_KEY, true);
    setShowOnboarding(false);
  }, []);

  const handleTargetChange = useCallback((target: ActiveStudyTarget | null) => {
    activeTargetRef.current = target;
  }, []);

  const handleReplayChunk = useCallback(
    async (isPlayingNow: boolean) => {
      const target = activeTargetRef.current;
      if (!target) return;
      await seekTo(target.startSec);
      if (!isPlayingNow) {
        await togglePlayPause();
      }
    },
    [seekTo, togglePlayPause]
  );

  const { panHandlers, feedback } = useStudyFocusGestures({
    isPlaying,
    segmentRepeatEnabled,
    hasSegments: segments.length > 0,
    onTogglePlayPause: () => {
      void togglePlayPause();
    },
    onNext: () => {
      void nextAction();
    },
    onPrev: () => {
      void prevAction();
    },
    onReplayChunk: (isPlayingNow: boolean) => {
      void handleReplayChunk(isPlayingNow);
    },
    onToggleRepeat: toggleSegmentRepeat,
  });

  // Eyes-free cue for shadowing: a short haptic when the chunk repeat pause
  // begins so the learner knows it is their turn to speak.
  const prevRepeatPauseRef = useRef(isRepeatPauseWaiting);
  useEffect(() => {
    if (isRepeatPauseWaiting && !prevRepeatPauseRef.current) {
      fireStudyHaptic('medium');
    }
    prevRepeatPauseRef.current = isRepeatPauseWaiting;
  }, [isRepeatPauseWaiting]);

  const statusLabel = useMemo(() => {
    if (segments.length > 0) return null;
    if (vadStatus === 'downloading') return '구간 준비 중';
    if (vadStatus === 'analyzing') return '구간 분석 중';
    if (vadStatus === 'error') return '구간 분석 실패';
    return null;
  }, [segments.length, vadStatus]);

  const showAnySubtitle = showOriginalSubtitle || showTranslationSubtitle;

  const hasTimedCues = useMemo(
    () => cues.some((c) => c.startSec >= 0),
    [cues]
  );

  const emptySubtitleHint = useMemo(() => {
    if (!showAnySubtitle) return null;
    if (cues.length > 0) return null;
    if (isTranscribing) return '음성 인식 받아쓰기 진행 중…';
    if (cuesLoading) return '자막 불러오는 중…';
    return null;
  }, [showAnySubtitle, cues.length, isTranscribing, cuesLoading]);

  return (
    <View
      style={[styles.container, { backgroundColor: colors.bgPrimary }]}
      {...(showOnboarding ? {} : panHandlers)}
    >
      {/* Background gesture watermark & centered gesture feedback */}
      <View style={styles.backgroundLayer} pointerEvents="none">
        <View style={styles.padWatermark}>
          <SwipeDirectionPad color={colors.textSecondary} />
        </View>
        <View style={styles.feedbackLayer}>
          <GestureFeedback feedback={feedback} colors={colors} />
        </View>
      </View>

      {/* Top utility row: status / shadowing pill on left, subtitle sync stepper on right */}
      <View style={styles.topUtilityRow} pointerEvents="box-none">
        <View style={styles.topLeftGroup} pointerEvents="none">
          {isRepeatPauseWaiting ? (
            <View
              style={[
                styles.repeatPausePill,
                {
                  backgroundColor: colors.bgGrouped,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              <Text style={[styles.repeatPauseText, { color: colors.accentLoop }]}>
                따라 말하기
              </Text>
            </View>
          ) : statusLabel ? (
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: colors.bgGrouped,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[styles.statusText, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {statusLabel}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.topRightGroup} pointerEvents="box-none">
          {hasTimedCues && showAnySubtitle ? (
            <View
              style={[
                styles.syncControlPill,
                {
                  backgroundColor: colors.bgGrouped,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              <Pressable
                onPress={() => updateOffset(offsetSec - SYNC_STEP_SEC)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                style={styles.syncStepBtn}
                accessibilityRole="button"
                accessibilityLabel="자막 싱크 0.5초 느리게"
              >
                <Text style={[styles.syncStepGlyph, { color: colors.textSecondary }]}>
                  −
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (Math.abs(offsetSec) >= 0.05) updateOffset(0);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
                style={styles.syncLabelBtn}
                accessibilityRole="button"
                accessibilityLabel="자막 싱크 오프셋 초기화"
              >
                <Text
                  style={[
                    styles.syncLabelText,
                    {
                      color:
                        Math.abs(offsetSec) >= 0.05
                          ? colors.brandAccent
                          : colors.textSecondary,
                    },
                  ]}
                >
                  {formatOffsetLabel(offsetSec)}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => updateOffset(offsetSec + SYNC_STEP_SEC)}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                style={styles.syncStepBtn}
                accessibilityRole="button"
                accessibilityLabel="자막 싱크 0.5초 빠르게"
              >
                <Text style={[styles.syncStepGlyph, { color: colors.textSecondary }]}>
                  +
                </Text>
              </Pressable>
            </View>
          ) : null}

          {onOpenEbook ? (
            <Pressable
              onPress={onOpenEbook}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              style={({ pressed }) => [
                styles.floatingEbookBtn,
                {
                  backgroundColor: colors.bgElevated,
                  borderColor: colors.borderSubtle,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={isPro ? '이북 모드 열기' : '이북 모드 (Pro 기능)'}
            >
              <BookOpen
                size={17}
                color={isPro === false ? colors.textSecondary : colors.textPrimary}
              />
              {isPro === false ? (
                <View style={styles.floatingEbookLock}>
                  <Lock size={9} color={colors.brandAccent} />
                </View>
              ) : null}
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Main multi-sentence subtitle stream */}
      <View style={styles.subtitleArea} pointerEvents="none">
        {emptySubtitleHint ? (
          <Text
            style={[styles.emptyHintText, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {emptySubtitleHint}
          </Text>
        ) : (
          <StudyChunkSubtitle
            episodeId={episodeId}
            cues={cues}
            segments={segments}
            learnerLang={learnerLang}
            sourceLangHint={sourceLangHint}
            skipTranslation={skipTranslation}
            showOriginal={showOriginalSubtitle}
            showTranslation={showTranslationSubtitle}
            offsetSec={offsetSec}
            segmentRepeatEnabled={segmentRepeatEnabled}
            isDark={isDark}
            colors={colors}
            onTargetChange={handleTargetChange}
          />
        )}
      </View>

      <View style={styles.hintArea} pointerEvents="none">
        <Text
          style={[styles.hintText, { color: colors.textSecondary }]}
          numberOfLines={1}
        >
          탭 재생 · ←→ 이동 · ↑ 다시 · ↓ 반복
        </Text>
      </View>

      {showOnboarding ? (
        <OnboardingOverlay colors={colors} onDismiss={dismissOnboarding} />
      ) : null}
    </View>
  );
}

type SwipeDirection = 'up' | 'down' | 'left' | 'right';

const CHEVRON_SPEC: Record<
  SwipeDirection,
  { width: number; height: number; paths: [string, string, string] }
> = {
  up: {
    width: 28,
    height: 42,
    paths: [
      'M5 36 L14 27 L23 36',
      'M5 25 L14 16 L23 25',
      'M5 14 L14 5 L23 14',
    ],
  },
  down: {
    width: 28,
    height: 42,
    paths: [
      'M5 6 L14 15 L23 6',
      'M5 17 L14 26 L23 17',
      'M5 28 L14 37 L23 28',
    ],
  },
  left: {
    width: 42,
    height: 28,
    paths: [
      'M36 5 L27 14 L36 23',
      'M25 5 L16 14 L25 23',
      'M14 5 L5 14 L14 23',
    ],
  },
  right: {
    width: 42,
    height: 28,
    paths: [
      'M6 5 L15 14 L6 23',
      'M17 5 L26 14 L17 23',
      'M28 5 L37 14 L28 23',
    ],
  },
};

const CHEVRON_OPACITIES = [0.12, 0.20, 0.30] as const;

function SwipeChevronGroup({
  direction,
  color,
}: {
  direction: SwipeDirection;
  color: string;
}) {
  const { width, height, paths } = CHEVRON_SPEC[direction];
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {paths.map((d, idx) => (
        <Path
          key={idx}
          d={d}
          stroke={color}
          strokeOpacity={CHEVRON_OPACITIES[idx]}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
    </Svg>
  );
}

const SwipeDirectionPad = React.memo(function SwipeDirectionPad({
  color,
}: {
  color: string;
}) {
  return (
    <View style={styles.directionPad}>
      <SwipeChevronGroup direction="up" color={color} />
      <View style={styles.directionMiddleRow}>
        <SwipeChevronGroup direction="left" color={color} />
        <SwipeChevronGroup direction="right" color={color} />
      </View>
      <SwipeChevronGroup direction="down" color={color} />
    </View>
  );
});

interface GestureFeedbackProps {
  feedback: StudyGestureFeedback | null;
  colors: ThemeColors;
}

const GestureFeedback = React.memo(function GestureFeedback({
  feedback,
  colors,
}: GestureFeedbackProps) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [label, setLabel] = useState('');
  const lastIdRef = useRef(0);

  useEffect(() => {
    if (!feedback || feedback.id === lastIdRef.current) return;
    lastIdRef.current = feedback.id;
    setLabel(feedback.label);
    opacity.stopAnimation();
    opacity.setValue(0);
    Animated.sequence([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 80,
        useNativeDriver: true,
      }),
      Animated.delay(420),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [feedback, opacity]);

  if (!label) return null;

  return (
    <Animated.View
      style={[
        styles.feedbackPill,
        {
          backgroundColor: colors.bgGrouped,
          borderColor: colors.borderSubtle,
          opacity,
        },
      ]}
    >
      <Text style={[styles.feedbackText, { color: colors.textPrimary }]}>
        {label}
      </Text>
    </Animated.View>
  );
});

interface OnboardingOverlayProps {
  colors: ThemeColors;
  onDismiss: () => void;
}

const OnboardingOverlay = React.memo(function OnboardingOverlay({
  colors,
  onDismiss,
}: OnboardingOverlayProps) {
  return (
    <View style={styles.onboardingBackdrop}>
      <View
        style={[
          styles.onboardingCard,
          {
            backgroundColor: colors.bgElevated,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <Text style={[styles.onboardingTitle, { color: colors.textPrimary }]}>
          집중모드 제스처
        </Text>
        <Text
          style={[styles.onboardingSubtitle, { color: colors.textSecondary }]}
        >
          화면을 보지 않아도 햅틱으로 확인할 수 있어요.
        </Text>

        <View style={styles.onboardingRows}>
          <OnboardingRow glyph="탭" label="재생 · 일시정지" colors={colors} />
          <OnboardingRow
            glyph="← →"
            label="이전 · 다음 문장"
            colors={colors}
          />
          <OnboardingRow
            glyph="↑"
            label="현재 문장 다시 듣기"
            colors={colors}
          />
          <OnboardingRow
            glyph="↓"
            label="연속 반복 켜기 · 끄기"
            colors={colors}
          />
        </View>

        <Pressable
          onPress={onDismiss}
          style={({ pressed }) => [
            styles.onboardingButton,
            {
              backgroundColor: colors.accentLoop,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="제스처 안내 닫기"
        >
          <Text style={styles.onboardingButtonText}>알겠어요</Text>
        </Pressable>
      </View>
    </View>
  );
});

interface OnboardingRowProps {
  glyph: string;
  label: string;
  colors: ThemeColors;
}

function OnboardingRow({ glyph, label, colors }: OnboardingRowProps) {
  return (
    <View style={styles.onboardingRow}>
      <View
        style={[styles.onboardingGlyph, { backgroundColor: colors.bgGrouped }]}
      >
        <Text
          style={[styles.onboardingGlyphText, { color: colors.accentLoop }]}
        >
          {glyph}
        </Text>
      </View>
      <Text style={[styles.onboardingRowText, { color: colors.textPrimary }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  backgroundLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  padWatermark: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.14,
  },
  topUtilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 6,
    minHeight: 34,
    zIndex: 3,
  },
  topLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  floatingEbookBtn: {
    position: 'relative',
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 3,
  },
  floatingEbookLock: {
    position: 'absolute',
    top: 3,
    right: 3,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  syncControlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    height: 26,
    paddingHorizontal: 4,
  },
  syncStepBtn: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncStepGlyph: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 16,
  },
  syncLabelBtn: {
    paddingHorizontal: 4,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncLabelText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: -0.1,
    fontVariant: ['tabular-nums'],
  },
  directionPad: {
    flex: 1,
    width: '100%',
    maxWidth: 280,
    maxHeight: 200,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  directionMiddleRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  feedbackLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  feedbackPill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  feedbackText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  subtitleArea: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 6,
    zIndex: 2,
  },
  emptyHintText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.1,
    opacity: 0.75,
  },
  repeatPausePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  repeatPauseText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  hintArea: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingBottom: 10,
    zIndex: 2,
  },
  hintText: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    fontWeight: '500',
    lineHeight: 14,
    textAlign: 'center',
    letterSpacing: -0.1,
    opacity: 0.45,
  },
  onboardingBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
    zIndex: 20,
  },
  onboardingCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  onboardingTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  onboardingSubtitle: {
    marginTop: 5,
    fontFamily: FONTS.regular,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 17,
    textAlign: 'center',
    letterSpacing: -0.1,
  },
  onboardingRows: {
    marginTop: 14,
    gap: 8,
  },
  onboardingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  onboardingGlyph: {
    minWidth: 46,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onboardingGlyphText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  onboardingRowText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  onboardingButton: {
    marginTop: 16,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onboardingButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.1,
  },
});
