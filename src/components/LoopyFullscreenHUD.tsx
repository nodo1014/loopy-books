import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { Animated } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import {
  Sentence,
  Trackmark,
  SubtitleMode,
  ControlMode,
  RepeatMode,
  LandscapeViewMode,
  PlayerLoopMode,
  PlayerDisplayMode,
} from '../types';
import { cleanSubtitleText } from '../core/sentenceSplitter';
import { getSubtitleDisplayStates } from '../core/subtitleDisplayMode';
import {
  getNextPlaybackSpeed,
  formatPlaybackSpeed,
  isCustomPlaybackSpeed,
  getPlaybackSpeedAccentColor,
} from '../constants/playbackSpeed';
import { usePlayerContext } from './player/PlayerContext';
import { FullscreenSubtitleView } from './player/fullscreen/FullscreenSubtitleView';
import { FullscreenSideDecks } from './player/fullscreen/FullscreenSideDecks';
import { FullscreenTopPlaybar } from './player/fullscreen/FullscreenTopPlaybar';
import { FullscreenMoreModal } from './player/fullscreen/FullscreenMoreModal';
import { useLandscapeOrientationSide } from '../core/fullscreenNotchMetrics';

export interface LoopyFullscreenHUDProps {
  insets: EdgeInsets;
  toggleFullscreen?: () => void;
  dynamicFsEnFontSize: number;
  dynamicFsEnLineHeight: number;
  dynamicFsKoFontSize: number;
  dynamicFsKoLineHeight: number;
  dynamicFontFamily?: string;
  hudPeekTrigger?: number;
  onSpeedOverrideStart?: (speed: number) => void;
  onSpeedOverrideEnd?: () => void;
  canReadScript?: boolean;
  scriptDisabledMessage?: string;
  setPipTrigger?: React.Dispatch<React.SetStateAction<number>>;
  toastData?: { message: string; icon?: string } | null;
  toastAnim?: Animated.Value;
  onDismissToast?: () => void;
  dismissToast?: () => void;
  onClosePlayer?: () => void;
  onBack?: () => void;
  landscapeViewMode?: LandscapeViewMode;
  onToggleLandscapeViewMode?: (targetMode?: LandscapeViewMode) => void;
  playerHandedness?: 'right' | 'left';
  onChangePlayerHandedness?: (handedness: 'right' | 'left') => void;
  decksSwapped?: boolean;
  setDecksSwapped?: React.Dispatch<React.SetStateAction<boolean>>;
  landscapeMoreVisible?: boolean;
  setLandscapeMoreVisible?: React.Dispatch<React.SetStateAction<boolean>>;
  // Optional overrides (fallback to PlayerContext)
  subtitleMode?: SubtitleMode;
  currentSentence?: Sentence;
  cleanText?: string;
  hasSubtitles?: boolean;
  isCurrentSentenceBookmarked?: boolean;
  onBookmarkSentence?: (sentence: Sentence) => Promise<boolean>;
  showToast?: (msg: string, durationMs?: number, icon?: string) => void;
  onCycleSubtitleMode?: () => void;
  onOpenSubtitleSettings?: () => void;
  isAbActive?: boolean;
  pointA?: number | null;
  pointB?: number | null;
  abBadge?: string | null;
  onToggleAb?: () => void;
  trackmarks?: Trackmark[];
  onAddTrackmark?: () => void;
  onOpenTrackmarkList?: () => void;
  handlePrevTrackmark?: () => void;
  handleNextTrackmark?: () => void;
  loopMode?: PlayerLoopMode;
  remainingLoops?: number;
  onCycleLoopMode?: () => void;
  onResetLoopMode?: () => void;
  isRepeatOn?: boolean;
  repeatMode?: RepeatMode;
  repeatCount?: number;
  onToggleRepeat?: () => void;
  onEnableRepeat?: () => void;
  onCycleRepeatMode?: () => void;
  onSelectRepeatCount?: (count: number) => void;
  onCycleRepeatCount?: () => void;
  speed?: number;
  onAdjustSpeed?: (delta: number) => void;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onPrevSentence?: () => void;
  onNextSentence?: () => void;
  seekingRatio?: number | null;
  setSeekingRatio?: (r: number | null) => void;
  currentTime?: number;
  duration?: number;
  onSeekToTime?: (time: number) => void;
  progressRatio?: number;
  handleSeekRatio?: (r: number) => void;
  trackmarkRatios?: number[];
  videoSentencesLength?: number;
  onOpenScript?: () => void;
  onOpenExport?: () => void;
  squareCrop?: boolean;
  playerDisplayMode?: PlayerDisplayMode;
  onToggleSquareCrop?: () => void;
  isShorts?: boolean;
  onPipModeChange?: (active: boolean) => void;
  onOpenSettings?: () => void;
  onOpenInBrowser?: () => void;
  rawControlMode?: ControlMode;
  setLocalControlMode?: React.Dispatch<React.SetStateAction<ControlMode>>;
  onChangeControlMode?: (mode: ControlMode) => void;
}

export const LoopyFullscreenHUD: React.FC<LoopyFullscreenHUDProps> = (props) => {
  const ctx = usePlayerContext();

  const {
    insets,
    landscapeViewMode = ctx.landscapeViewMode || 'immersive',
    dynamicFsEnFontSize,
    dynamicFsEnLineHeight,
    dynamicFsKoFontSize,
    dynamicFsKoLineHeight,
    dynamicFontFamily,
    onSpeedOverrideStart,
    onSpeedOverrideEnd,
    dismissToast,
    playerHandedness: propPlayerHandedness,
    onChangePlayerHandedness: propOnChangePlayerHandedness,
    decksSwapped: propDecksSwapped,
    setDecksSwapped: propSetDecksSwapped,
  } = props;

  const {
    playerHandedness: ctxPlayerHandedness,
    onChangePlayerHandedness: ctxOnChangePlayerHandedness,
  } = ctx;

  // Resolve values from props or PlayerContext
  const video = ctx.video;
  const currentSentenceIndex = ctx.currentSentenceIndex;
  const currentSentence = props.currentSentence ?? (video.sentences?.[currentSentenceIndex] || undefined);
  const cleanText = props.cleanText ?? cleanSubtitleText(currentSentence ? currentSentence.text : '');
  const hasSubtitles = props.hasSubtitles ?? Boolean(video.sentences && video.sentences.length > 0);
  const subtitleMode = props.subtitleMode ?? ctx.subtitleMode;
  const isCurrentSentenceBookmarked = props.isCurrentSentenceBookmarked ?? ctx.isCurrentSentenceBookmarked ?? false;
  const onBookmarkSentence = props.onBookmarkSentence ?? ctx.onBookmarkSentence;
  const onCycleSubtitleMode = props.onCycleSubtitleMode ?? ctx.onCycleSubtitleMode;
  const onOpenSubtitleSettings = props.onOpenSubtitleSettings ?? ctx.onOpenSubtitleSettings;
  const isAbActive = props.isAbActive ?? ctx.isAbActive;
  const pointA = props.pointA !== undefined ? props.pointA : (ctx.pointA ?? null);
  const pointB = props.pointB !== undefined ? props.pointB : (ctx.pointB ?? null);
  const onToggleAb = props.onToggleAb ?? ctx.onToggleAb;
  const trackmarks = useMemo(() => props.trackmarks ?? ctx.trackmarks ?? [], [props.trackmarks, ctx.trackmarks]);
  const onAddTrackmark = props.onAddTrackmark ?? ctx.onAddTrackmark;
  const onOpenTrackmarkList = props.onOpenTrackmarkList ?? ctx.onOpenTrackmarkList;
  const loopMode = props.loopMode ?? ctx.loopMode ?? 'all';
  const remainingLoops = props.remainingLoops ?? ctx.remainingLoops;
  const onCycleLoopMode = props.onCycleLoopMode ?? ctx.onCycleLoopMode;
  const onResetLoopMode = props.onResetLoopMode ?? ctx.onResetLoopMode;
  const repeatMode = props.repeatMode ?? ctx.repeatMode ?? 'off';
  const repeatCount = props.repeatCount ?? ctx.repeatCount ?? 0;
  const isRepeatOn = props.isRepeatOn ?? (repeatMode === 'all');
  const onToggleRepeat = props.onToggleRepeat ?? ctx.onToggleRepeat;
  const onEnableRepeat = props.onEnableRepeat ?? ctx.onEnableRepeat;
  const onToggleLandscapeViewMode = props.onToggleLandscapeViewMode ?? ctx.onToggleLandscapeViewMode;
  const onCycleRepeatMode = props.onCycleRepeatMode ?? ctx.onCycleRepeatMode;
  const onCycleRepeatCount = props.onCycleRepeatCount ?? ctx.onCycleRepeatCount;
  const speed = props.speed ?? ctx.speed;
  const onAdjustSpeed = props.onAdjustSpeed ?? ctx.onAdjustSpeed;
  const isPlaying = props.isPlaying ?? ctx.isPlaying;
  const onTogglePlay = props.onTogglePlay ?? ctx.onTogglePlay;
  const onPrevSentence = props.onPrevSentence ?? ctx.onPrevSentence;
  const onNextSentence = props.onNextSentence ?? ctx.onNextSentence;
  const currentTime = props.currentTime ?? ctx.currentTime ?? 0;
  const duration = props.duration ?? ctx.duration ?? 0;
  const onSeekToTime = props.onSeekToTime ?? ctx.onSeekToTime;
  const squareCrop = props.squareCrop ?? ctx.squareCrop;
  const playerDisplayMode = props.playerDisplayMode ?? ctx.playerDisplayMode;
  const onToggleSquareCrop = props.onToggleSquareCrop ?? ctx.onToggleSquareCrop;
  const showToast = props.showToast ?? ctx.showToast;
  const onClosePlayer = props.onClosePlayer ?? ctx.onClosePlayer;
  const onBack = props.onBack ?? ctx.onBack;

  // Local state for HUD components
  const [localDecksSwapped, setLocalDecksSwapped] = useState(false);
  const decksSwapped = propDecksSwapped ?? localDecksSwapped;
  const setDecksSwapped = propSetDecksSwapped ?? setLocalDecksSwapped;

  const playerHandedness = propPlayerHandedness ?? ctxPlayerHandedness ?? (decksSwapped ? 'left' : 'right');
  const isLeftHanded = playerHandedness === 'left';
  const handleChangeHandedness = useCallback((handedness: 'left' | 'right') => {
    propOnChangePlayerHandedness?.(handedness);
    ctxOnChangePlayerHandedness?.(handedness);
    setDecksSwapped(handedness === 'left');
  }, [propOnChangePlayerHandedness, ctxOnChangePlayerHandedness, setDecksSwapped]);

  const [localMoreVisible, setLocalMoreVisible] = useState(false);
  const landscapeMoreVisible = props.landscapeMoreVisible ?? localMoreVisible;
  const setLandscapeMoreVisible = props.setLandscapeMoreVisible ?? setLocalMoreVisible;

  const [localSeekingRatio, setLocalSeekingRatio] = useState<number | null>(null);
  const isSeekingActiveRef = useRef<boolean>(false);
  const seekingRatio = props.seekingRatio !== undefined ? props.seekingRatio : localSeekingRatio;
  const setSeekingRatio = props.setSeekingRatio ?? setLocalSeekingRatio;

  const progressRatio = duration > 0 ? currentTime / duration : 0;

  // Snap-to-0 defense
  useEffect(() => {
    if (seekingRatio !== null && !isSeekingActiveRef.current) {
      if (Math.abs(progressRatio - seekingRatio) < 0.02) {
        setSeekingRatio(null);
      }
    }
  }, [progressRatio, seekingRatio, setSeekingRatio]);

  useEffect(() => {
    if (seekingRatio !== null && !isSeekingActiveRef.current) {
      const timer = setTimeout(() => {
        setSeekingRatio(null);
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [seekingRatio, setSeekingRatio]);

  const handleSeekRatio = useCallback((r: number) => {
    onSeekToTime?.(r * duration);
  }, [duration, onSeekToTime]);

  const handlePrevTrackmark = useCallback(() => {
    if (!trackmarks || trackmarks.length === 0) return;
    const sorted = [...trackmarks].sort((a, b) => a.time - b.time);
    const prev = [...sorted].reverse().find((tm) => tm.time < currentTime - 0.5);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (prev) {
      onSeekToTime?.(prev.time);
    } else {
      onSeekToTime?.(sorted[0].time);
    }
  }, [trackmarks, currentTime, onSeekToTime]);

  const handleNextTrackmark = useCallback(() => {
    if (!trackmarks || trackmarks.length === 0) return;
    const sorted = [...trackmarks].sort((a, b) => a.time - b.time);
    const next = sorted.find((tm) => tm.time > currentTime + 0.5);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (next) {
      onSeekToTime?.(next.time);
    } else {
      onSeekToTime?.(sorted[sorted.length - 1].time);
    }
  }, [trackmarks, currentTime, onSeekToTime]);

  const isAActive = (pointA !== null && pointA !== undefined) || Boolean(ctx.quickLoopSeconds);
  const isBActive = isAbActive || (pointB !== null && pointB !== undefined);
  const quickLoopSeconds = ctx.quickLoopSeconds ?? null;
  const onToggleQuickLoop = ctx.onToggleQuickLoop;
  const subtitleDisplayStates = getSubtitleDisplayStates(subtitleMode);
  const cleanTranslation = cleanSubtitleText(currentSentence?.ko || '');
  const isSubtitleActive = subtitleDisplayStates.original !== 'off' || subtitleDisplayStates.translation !== 'off';

  // Toggle Repeat Mode (OFF -> ALL -> OFF)
  const handleToggleRepeatMode = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (onToggleRepeat) {
      onToggleRepeat();
    } else if (onCycleRepeatMode) {
      onCycleRepeatMode();
    } else if (onEnableRepeat) {
      onEnableRepeat();
    }
  }, [onToggleRepeat, onCycleRepeatMode, onEnableRepeat]);

  // Previous Step button
  const isPrevStepLongPressRef = useRef<boolean>(false);
  const handlePrevStepLongPress = useCallback(() => {
    isPrevStepLongPressRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSpeedOverrideStart?.(0.7);
  }, [onSpeedOverrideStart]);

  const handlePrevStepPressOut = useCallback(() => {
    if (isPrevStepLongPressRef.current) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onSpeedOverrideEnd?.();
      dismissToast?.();
      setTimeout(() => {
        isPrevStepLongPressRef.current = false;
      }, 120);
    }
  }, [onSpeedOverrideEnd, dismissToast]);

  const handlePrevStepPress = useCallback(() => {
    if (isPrevStepLongPressRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPrevSentence();
  }, [onPrevSentence]);

  // Play/Pause button
  const isPlayBtnLongPressRef = useRef<boolean>(false);
  const handlePlayBtnLongPress = useCallback(() => {
    isPlayBtnLongPressRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSpeedOverrideStart?.(1.5);
  }, [onSpeedOverrideStart]);

  const handlePlayBtnPressOut = useCallback(() => {
    if (isPlayBtnLongPressRef.current) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onSpeedOverrideEnd?.();
      dismissToast?.();
      setTimeout(() => {
        isPlayBtnLongPressRef.current = false;
      }, 120);
    }
  }, [onSpeedOverrideEnd, dismissToast]);

  const handlePlayBtnPress = useCallback(() => {
    if (isPlayBtnLongPressRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onTogglePlay();
  }, [onTogglePlay]);

  // Next Step button
  const isNextStepLongPressRef = useRef<boolean>(false);
  const handleNextStepLongPress = useCallback(() => {
    isNextStepLongPressRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSpeedOverrideStart?.(2.0);
  }, [onSpeedOverrideStart]);

  const handleNextStepPressOut = useCallback(() => {
    if (isNextStepLongPressRef.current) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onSpeedOverrideEnd?.();
      dismissToast?.();
      setTimeout(() => {
        isNextStepLongPressRef.current = false;
      }, 120);
    }
  }, [onSpeedOverrideEnd, dismissToast]);

  const handleNextStepPress = useCallback(() => {
    if (isNextStepLongPressRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onNextSentence();
  }, [onNextSentence]);

  // Speed Cycle (0.7x ↔ 1.0x, SSOT 기반)
  const handleCycleSpeed = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const nextSpeed = getNextPlaybackSpeed(speed);
    const delta = nextSpeed - speed;
    onAdjustSpeed?.(delta);
  }, [speed, onAdjustSpeed]);

  const formattedSpeed = formatPlaybackSpeed(speed);
  const isCustomSpeed = isCustomPlaybackSpeed(speed);
  const speedColor = getPlaybackSpeedAccentColor(speed);

  const viewMode: LandscapeViewMode = landscapeViewMode === 'immersive' ? 'immersive' : 'all';

  // HUD Fade Animation
  const [hudFadeAnim] = useState(() => new Animated.Value(landscapeViewMode === 'all' ? 1 : 0));
  useEffect(() => {
    Animated.timing(hudFadeAnim, {
      toValue: viewMode === 'all' ? 1 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [viewMode, hudFadeAnim]);

  // Loop Pulse Animation
  const [loopPulseAnim] = useState(() => new Animated.Value(1));
  const prevRemainingRef = useRef<number | undefined>(remainingLoops);
  useEffect(() => {
    if (
      typeof remainingLoops === 'number' &&
      remainingLoops > 0 &&
      prevRemainingRef.current !== undefined &&
      prevRemainingRef.current !== remainingLoops
    ) {
      Animated.sequence([
        Animated.timing(loopPulseAnim, {
          toValue: 1.18,
          duration: 90,
          useNativeDriver: true,
        }),
        Animated.spring(loopPulseAnim, {
          toValue: 1,
          tension: 180,
          friction: 10,
          useNativeDriver: true,
        }),
      ]).start();
    }
    prevRemainingRef.current = remainingLoops;
  }, [remainingLoops, loopPulseAnim]);

  const isTopBarVisible = viewMode === 'all';
  const isDecksVisible = viewMode === 'all';
  const displayTime = seekingRatio !== null ? seekingRatio * duration : currentTime;
  const landscapeOrientation = useLandscapeOrientationSide(true);

  return (
    <>
      {/* 1. 자막 표시 오버레이 (화면 가로 공간 최대 활용) */}
      <FullscreenSubtitleView
        insets={insets}
        landscapeOrientation={landscapeOrientation}
        isLeftHanded={isLeftHanded}
        isShorts={video?.isShorts}
        hasSubtitles={hasSubtitles}
        cleanText={cleanText}
        cleanTranslation={cleanTranslation}
        subtitleDisplayStates={subtitleDisplayStates}
        currentSentence={currentSentence}
        isCurrentSentenceBookmarked={isCurrentSentenceBookmarked}
        dynamicFsEnFontSize={dynamicFsEnFontSize}
        dynamicFsEnLineHeight={dynamicFsEnLineHeight}
        dynamicFsKoFontSize={dynamicFsKoFontSize}
        dynamicFsKoLineHeight={dynamicFsKoLineHeight}
        dynamicFontFamily={dynamicFontFamily}
        subtitleBackgroundStyle={ctx.subtitleBackgroundStyle}
        onBookmarkSentence={onBookmarkSentence}
        onOpenSubtitleSettings={onOpenSubtitleSettings}
      />

      {/* 2. yarome 스타일 2열 통합 컨트롤 덱 */}
      <FullscreenSideDecks
        insets={insets}
        landscapeOrientation={landscapeOrientation}
        isDecksVisible={isDecksVisible}
        isLeftHanded={isLeftHanded}
        onChangeHandedness={handleChangeHandedness}
        showToast={showToast}
        hudFadeAnim={hudFadeAnim}
        formattedSpeed={formattedSpeed}
        isCustomSpeed={isCustomSpeed}
        speedColor={speedColor}
        onCycleSpeed={handleCycleSpeed}
        trackmarks={trackmarks}
        onAddTrackmark={onAddTrackmark}
        onOpenTrackmarkList={onOpenTrackmarkList}
        isAbActive={isAbActive}
        isAActive={isAActive}
        isBActive={isBActive}
        onToggleAb={onToggleAb}
        isSubtitleActive={isSubtitleActive}
        onCycleSubtitleMode={onCycleSubtitleMode}
        onOpenSubtitleSettings={onOpenSubtitleSettings}
        repeatCount={repeatCount}
        isRepeatOn={isRepeatOn}
        repeatMode={repeatMode}
        onCycleRepeatCount={onCycleRepeatCount}
        onToggleRepeatMode={handleToggleRepeatMode}
        quickLoopSeconds={quickLoopSeconds}
        onToggleQuickLoop={onToggleQuickLoop}
        mediaSeekSeconds={ctx.mediaSeekSeconds ?? 3}
        isPlaying={isPlaying}
        handlePlayBtnPress={handlePlayBtnPress}
        handlePlayBtnLongPress={handlePlayBtnLongPress}
        handlePlayBtnPressOut={handlePlayBtnPressOut}
        handlePrevStepPress={handlePrevStepPress}
        handlePrevStepLongPress={handlePrevStepLongPress}
        handlePrevStepPressOut={handlePrevStepPressOut}
        handleNextStepPress={handleNextStepPress}
        handleNextStepLongPress={handleNextStepLongPress}
        handleNextStepPressOut={handleNextStepPressOut}
        isMoreActive={landscapeMoreVisible}
        onToggleMore={() => setLandscapeMoreVisible((prev) => !prev)}
      />

      {/* 3. 최상단 재생바 (시간, 시크바, 메뉴 보이기/숨김, 스마트핏) */}
      <FullscreenTopPlaybar
        insets={insets}
        landscapeOrientation={landscapeOrientation}
        isTopBarVisible={isTopBarVisible}
        hudFadeAnim={hudFadeAnim}
        onToggleLandscapeViewMode={onToggleLandscapeViewMode}
        displayTime={displayTime}
        duration={duration}
        seekingRatio={seekingRatio}
        progressRatio={progressRatio}
        onSeek={(r) => {
          isSeekingActiveRef.current = false;
          setSeekingRatio(r);
          handleSeekRatio(r);
        }}
        onSeeking={(r) => {
          isSeekingActiveRef.current = true;
          setSeekingRatio(r);
        }}
        pointA={pointA}
        pointB={pointB}
        loopMode={loopMode}
        loopPulseAnim={loopPulseAnim}
        onCycleLoopMode={onCycleLoopMode}
        onResetLoopMode={onResetLoopMode}
        squareCrop={squareCrop}
        playerDisplayMode={playerDisplayMode}
        onToggleSquareCrop={onToggleSquareCrop}
        isShorts={video?.isShorts}
        showToast={showToast}
        onClosePlayer={onClosePlayer}
        onBack={onBack}
      />

      {/* 4. 가로모드 더보기 미니 팝업 (트랙마크 이동, 버튼 좌우변경) */}
      <FullscreenMoreModal
        insets={insets}
        landscapeOrientation={landscapeOrientation}
        isTopBarVisible={isTopBarVisible}
        landscapeMoreVisible={landscapeMoreVisible}
        setLandscapeMoreVisible={setLandscapeMoreVisible}
        isLeftHanded={isLeftHanded}
        onChangeHandedness={handleChangeHandedness}
        decksSwapped={isLeftHanded}
        setDecksSwapped={setDecksSwapped}
        handlePrevTrackmark={handlePrevTrackmark}
        handleNextTrackmark={handleNextTrackmark}
        onOpenTrackmarkList={onOpenTrackmarkList}
      />
    </>
  );
};

LoopyFullscreenHUD.displayName = 'LoopyFullscreenHUD';
