/* eslint-disable react-hooks/refs, react-hooks/purity */
import { useRef, useEffect, useCallback, useMemo } from 'react';
import { PanResponder, PanResponderInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  RepeatMode,
  PlayerGestureSettings,
  PlayerGestureAction,
} from '../../types';
import { DEFAULT_GESTURE_SETTINGS } from '../../types/gestures';
import { ACCENT_COLORS } from '../../theme/tokens';
import { ActionPillData, SpeedPillData } from '../../components/player/VideoGesturePill';

// ⭐️ 전역 제스처 피드백(캡슐 Pill & 2.0x 배속 HUD) 이벤트 버스
type PillListener = (pill: ActionPillData | null) => void;
type SpeedListener = (speed: SpeedPillData | null) => void;

const pillListeners = new Set<PillListener>();
const speedListeners = new Set<SpeedListener>();

export function emitGesturePill(pill: ActionPillData | null) {
  pillListeners.forEach((fn) => fn(pill));
}

export function emitGestureSpeedHud(speed: SpeedPillData | null) {
  speedListeners.forEach((fn) => fn(speed));
}

export function useGestureFeedbackListeners(
  onPill: (pill: ActionPillData | null) => void,
  onSpeed: (speed: SpeedPillData | null) => void
) {
  useEffect(() => {
    pillListeners.add(onPill);
    speedListeners.add(onSpeed);
    return () => {
      pillListeners.delete(onPill);
      speedListeners.delete(onSpeed);
    };
  }, [onPill, onSpeed]);
}

// ⭐️ 전역 HUD 토글 & 배속 오버라이드 원격 요청 버스
const hudToggleListeners = new Set<() => void>();
const speedOverrideListeners = new Set<(speed: number | null) => void>();

export function requestTogglePlayerHud() {
  hudToggleListeners.forEach((fn) => fn());
}

export function usePlayerHudToggleListener(onToggle: () => void) {
  useEffect(() => {
    hudToggleListeners.add(onToggle);
    return () => {
      hudToggleListeners.delete(onToggle);
    };
  }, [onToggle]);
}

export function requestPlayerSpeedOverride(speed: number | null) {
  speedOverrideListeners.forEach((fn) => fn(speed));
}

export function usePlayerSpeedOverrideListener(onSpeed: (speed: number | null) => void) {
  useEffect(() => {
    speedOverrideListeners.add(onSpeed);
    return () => {
      speedOverrideListeners.delete(onSpeed);
    };
  }, [onSpeed]);
}

export interface UsePlayerGesturePanResponderOptions {
  isPlaying: boolean;
  isShorts?: boolean;
  hasSubtitles?: boolean;
  repeatMode?: RepeatMode;
  currentTime?: number;
  currentTimeRef?: React.MutableRefObject<number>;
  duration?: number;
  gestureSettings?: PlayerGestureSettings;
  onTogglePlay?: () => void;
  onSingleTap?: () => void;
  onDoubleTap?: () => void;
  onTwoFingerTap?: () => void;
  onPrevSection?: () => void;
  onNextSection?: () => void;
  onToggleRepeat?: () => void;
  onEnableRepeat?: () => void;
  onAddTrackmark?: () => void;
  onSpeedOverrideStart?: (speed: number) => void;
  onSpeedOverrideEnd?: () => void;
  onUserInteraction?: () => void;
  onSeekToTime?: (time: number) => void;
  onCycleSubtitleMode?: () => void;
  onPlayPreviousTrack?: () => void;
  onPlayNextTrack?: () => void;
  onCycleRepeatMode?: () => void;
  onReplayCurrent?: () => void;
  customShowPill?: (icon: any, title: string, accentColor?: string) => void;
  mediaSeekSeconds?: number;
}

const LONG_PRESS_DELAY = 420;
const TAP_MAX_DURATION = 350;
const TAP_MAX_MOVEMENT = 24;
const TWO_FINGER_TAP_MAX_DURATION = 400;
const SWIPE_THRESHOLD = 24;

export function usePlayerGesturePanResponder(options: UsePlayerGesturePanResponderOptions): {
  panResponder: PanResponderInstance;
  executeAction: (action: PlayerGestureAction) => void;
} {
  const {
    isPlaying,
    isShorts = false,
    hasSubtitles = true,
    repeatMode = 'off',
    currentTime = 0,
    currentTimeRef: externalCurrentTimeRef,
    duration = 0,
    gestureSettings,
    onTogglePlay,
    onSingleTap,
    onDoubleTap,
    onTwoFingerTap,
    onPrevSection,
    onNextSection,
    onToggleRepeat,
    onEnableRepeat,
    onAddTrackmark,
    onSpeedOverrideStart,
    onSpeedOverrideEnd,
    onUserInteraction,
    onSeekToTime,
    onCycleSubtitleMode,
    onPlayPreviousTrack,
    onPlayNextTrack,
    onCycleRepeatMode,
    onReplayCurrent,
    customShowPill,
    mediaSeekSeconds,
  } = options;

  const effectiveGestures: PlayerGestureSettings = useMemo(
    () => ({
      ...DEFAULT_GESTURE_SETTINGS,
      ...(gestureSettings ?? {}),
    }),
    [gestureSettings]
  );
  const gesturesRef = useRef<PlayerGestureSettings>(effectiveGestures);
  gesturesRef.current = effectiveGestures;

  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const isShortsRef = useRef<boolean>(isShorts);
  isShortsRef.current = isShorts;
  const hasSubtitlesRef = useRef<boolean>(hasSubtitles);
  hasSubtitlesRef.current = hasSubtitles;
  const repeatModeRef = useRef<RepeatMode>(repeatMode);
  repeatModeRef.current = repeatMode;
  const fallbackCurrentTimeRef = useRef<number>(currentTime);
  fallbackCurrentTimeRef.current = currentTime;
  const externalTimeRefHolder = useRef(externalCurrentTimeRef);
  externalTimeRefHolder.current = externalCurrentTimeRef;
  const durationRef = useRef<number>(duration);
  durationRef.current = duration;
  const mediaSeekSecondsRef = useRef<number>(mediaSeekSeconds ?? 3);
  mediaSeekSecondsRef.current = mediaSeekSeconds ?? 3;

  const callbacksRef = useRef({
    onTogglePlay,
    onSingleTap,
    onDoubleTap,
    onTwoFingerTap,
    onPrevSection,
    onNextSection,
    onToggleRepeat,
    onEnableRepeat,
    onAddTrackmark,
    onSpeedOverrideStart,
    onSpeedOverrideEnd,
    onUserInteraction,
    onSeekToTime,
    onCycleSubtitleMode,
    onPlayPreviousTrack,
    onPlayNextTrack,
    onCycleRepeatMode,
    onReplayCurrent,
  });

  useEffect(() => {
    callbacksRef.current = {
      onTogglePlay,
      onSingleTap,
      onDoubleTap,
      onTwoFingerTap,
      onPrevSection,
      onNextSection,
      onToggleRepeat,
      onEnableRepeat,
      onAddTrackmark,
      onSpeedOverrideStart,
      onSpeedOverrideEnd,
      onUserInteraction,
      onSeekToTime,
      onCycleSubtitleMode,
      onPlayPreviousTrack,
      onPlayNextTrack,
      onCycleRepeatMode,
      onReplayCurrent,
    };
  });

  const showPill = useCallback(
    (icon: any, title: string, accentColor?: string) => {
      if (customShowPill) {
        customShowPill(icon, title, accentColor);
      } else {
        emitGesturePill({ icon, title, accentColor });
      }
    },
    [customShowPill]
  );

  const executeAction = useCallback(
    (action: PlayerGestureAction) => {
      if (!action || action === 'none') return;

      switch (action) {
        case 'togglePlay': {
          const nextPlayState = !isPlayingRef.current;
          callbacksRef.current.onTogglePlay?.();
          showPill(nextPlayState ? 'play' : 'pause', nextPlayState ? '재생' : '일시정지');
          break;
        }
        case 'toggleControls': {
          requestTogglePlayerHud();
          break;
        }
        case 'prevSection': {
          callbacksRef.current.onPrevSection?.();
          showPill('play-skip-back', hasSubtitlesRef.current ? '이전 문장' : '이전 구간');
          break;
        }
        case 'nextSection': {
          callbacksRef.current.onNextSection?.();
          showPill('play-skip-forward', hasSubtitlesRef.current ? '다음 문장' : '다음 구간');
          break;
        }
        case 'replayCurrent': {
          if (callbacksRef.current.onReplayCurrent) {
            callbacksRef.current.onReplayCurrent();
          } else {
            callbacksRef.current.onPrevSection?.();
          }
          showPill('refresh', '다시듣기');
          break;
        }
        case 'toggleRepeat': {
          const isRepeating = (repeatModeRef.current ?? 'off') !== 'off';
          const willRepeat = !isRepeating;
          if (callbacksRef.current.onToggleRepeat) {
            callbacksRef.current.onToggleRepeat();
          } else if (callbacksRef.current.onEnableRepeat) {
            callbacksRef.current.onEnableRepeat();
          }
          showPill(
            'refresh',
            willRepeat ? '-3초 퀵루프 ON' : '퀵루프 OFF',
            willRepeat ? ACCENT_COLORS.sky.primary : undefined
          );
          break;
        }
        case 'cycleRepeatMode': {
          if (callbacksRef.current.onCycleRepeatMode) {
            callbacksRef.current.onCycleRepeatMode();
          } else if (callbacksRef.current.onToggleRepeat) {
            callbacksRef.current.onToggleRepeat();
          }
          showPill('refresh', '퀵루프 전환', ACCENT_COLORS.sky.primary);
          break;
        }
        case 'prevTrack': {
          if (callbacksRef.current.onPlayPreviousTrack) {
            callbacksRef.current.onPlayPreviousTrack();
            showPill('play-skip-back', '이전 파일', ACCENT_COLORS.amber.primary);
          }
          break;
        }
        case 'nextTrack': {
          if (callbacksRef.current.onPlayNextTrack) {
            callbacksRef.current.onPlayNextTrack();
            showPill('play-skip-forward', '다음 파일', ACCENT_COLORS.amber.primary);
          }
          break;
        }
        case 'toggleSubtitles': {
          if (callbacksRef.current.onCycleSubtitleMode) {
            callbacksRef.current.onCycleSubtitleMode();
            showPill('chatbubble-ellipses', '자막 모드 전환', ACCENT_COLORS.sky.primary);
          }
          break;
        }
        case 'addBookmark': {
          callbacksRef.current.onAddTrackmark?.();
          showPill('bookmark', '북마크 추가', ACCENT_COLORS.amber.primary);
          break;
        }
        case 'seekBackward': {
          const cur = externalTimeRefHolder.current?.current ?? fallbackCurrentTimeRef.current;
          const seekDelta = mediaSeekSecondsRef.current ?? 3;
          callbacksRef.current.onSeekToTime?.(Math.max(0, cur - seekDelta));
          showPill('arrow-undo', `-${seekDelta}초`, ACCENT_COLORS.amber.primary);
          break;
        }
        case 'seekForward': {
          const cur = externalTimeRefHolder.current?.current ?? fallbackCurrentTimeRef.current;
          const dur = durationRef.current;
          const seekDelta = mediaSeekSecondsRef.current ?? 3;
          callbacksRef.current.onSeekToTime?.(dur > 0 ? Math.min(dur, cur + seekDelta) : cur + seekDelta);
          showPill('arrow-redo', `+${seekDelta}초`, ACCENT_COLORS.amber.primary);
          break;
        }
        case 'speedHold2x': {
          break;
        }
      }
    },
    [showPill]
  );

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const axisRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const touchStartRef = useRef<{ x: number; y: number; time: number }>({ x: 0, y: 0, time: 0 });
  const hasTriggeredSwipeRef = useRef<boolean>(false);
  const maxTouchesRef = useRef<number>(1);
  const isLongPressActiveRef = useRef<boolean>(false);
  const twoFingerStartCentroidRef = useRef<{ x: number; y: number } | null>(null);

  const getTouchCentroid = (touches: readonly { pageX: number; pageY: number }[] | undefined) => {
    if (!touches || touches.length === 0) return null;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < touches.length; i++) {
      sx += touches[i].pageX;
      sy += touches[i].pageY;
    }
    return { x: sx / touches.length, y: sy / touches.length };
  };

  const startSpeedHold = useCallback(() => {
    isLongPressActiveRef.current = true;
    if (callbacksRef.current.onSpeedOverrideStart) {
      callbacksRef.current.onSpeedOverrideStart(2.0);
    } else {
      requestPlayerSpeedOverride(2.0);
    }
    emitGestureSpeedHud({ label: '2.0x', icon: 'play-forward' });
  }, []);

  const stopSpeedHold = useCallback(() => {
    if (!isLongPressActiveRef.current) return;
    isLongPressActiveRef.current = false;
    if (callbacksRef.current.onSpeedOverrideEnd) {
      callbacksRef.current.onSpeedOverrideEnd();
    } else {
      requestPlayerSpeedOverride(null);
    }
    emitGestureSpeedHud(null);
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => false,
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: (_evt, gs) => Math.abs(gs.dx) > 10 || Math.abs(gs.dy) > 10,
      onMoveShouldSetPanResponder: (_evt, gs) => Math.abs(gs.dx) > 8 || Math.abs(gs.dy) > 8,
      onPanResponderTerminationRequest: () => true,
      onPanResponderGrant: (evt, gestureState) => {
        const now = Date.now();
        const initialTouches = Math.max(
          evt.nativeEvent.touches?.length || 1,
          gestureState.numberActiveTouches || 1
        );
        maxTouchesRef.current = initialTouches;

        const x = evt.nativeEvent.locationX;
        const y = evt.nativeEvent.locationY;
        touchStartRef.current = { x, y, time: now };
        axisRef.current = 'none';
        hasTriggeredSwipeRef.current = false;
        twoFingerStartCentroidRef.current =
          initialTouches >= 2 ? getTouchCentroid(evt.nativeEvent.touches) : null;

        callbacksRef.current.onUserInteraction?.();

        if (initialTouches >= 2) {
          if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
          return;
        }

        if (isLongPressActiveRef.current) {
          stopSpeedHold();
        }

        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = setTimeout(() => {
          if (axisRef.current === 'none' && !hasTriggeredSwipeRef.current && maxTouchesRef.current < 2) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

            const holdAction = gesturesRef.current.longPress;
            if (holdAction === 'speedHold2x') {
              startSpeedHold();
            } else {
              executeAction(holdAction);
            }
          }
        }, LONG_PRESS_DELAY);
      },

      onPanResponderStart: (evt, gestureState) => {
        const activeTouches = Math.max(
          evt.nativeEvent.touches?.length || 0,
          gestureState.numberActiveTouches || 0
        );
        if (activeTouches > maxTouchesRef.current) {
          maxTouchesRef.current = activeTouches;
        }
        if (activeTouches >= 2) {
          if (!twoFingerStartCentroidRef.current) {
            twoFingerStartCentroidRef.current = getTouchCentroid(evt.nativeEvent.touches);
          }
          if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
          if (isLongPressActiveRef.current) {
            stopSpeedHold();
          }
        }
      },

      onPanResponderMove: (_evt, gestureState) => {
        const { dx, dy } = gestureState;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);

        if (absDx > 12 || absDy > 12) {
          if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
          }
        }

        if (hasTriggeredSwipeRef.current) return;

        // ✌️ 두 손가락 스와이프 감지 (양손가락이 모두 닿아 있는 동안의 중심점 이동량만 측정)
        if (maxTouchesRef.current >= 2) {
          const touches = _evt.nativeEvent.touches;
          if (touches && touches.length >= 2 && twoFingerStartCentroidRef.current) {
            const centroid = getTouchCentroid(touches);
            if (centroid) {
              const twoDx = centroid.x - twoFingerStartCentroidRef.current.x;
              const twoDy = centroid.y - twoFingerStartCentroidRef.current.y;
              const absTwoDx = Math.abs(twoDx);
              const absTwoDy = Math.abs(twoDy);

              if (absTwoDx > SWIPE_THRESHOLD && absTwoDx > absTwoDy * 1.1) {
                hasTriggeredSwipeRef.current = true;
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                if (twoDx < 0) {
                  executeAction(gesturesRef.current.twoFingerSwipeLeft);
                } else {
                  executeAction(gesturesRef.current.twoFingerSwipeRight);
                }
              } else if (absTwoDy > SWIPE_THRESHOLD && absTwoDy > absTwoDx * 1.1) {
                hasTriggeredSwipeRef.current = true;
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                if (twoDy < 0) {
                  executeAction(gesturesRef.current.twoFingerSwipeUp);
                } else {
                  executeAction(gesturesRef.current.twoFingerSwipeDown);
                }
              }
            }
          }
          return;
        }

        // ☝️ 한 손가락 스와이프 감지
        if (axisRef.current === 'none') {
          if (absDx < 8 && absDy < 8) return;
          if (absDx > absDy * 1.1 && absDx > 14) {
            axisRef.current = 'horizontal';
          } else if (absDy > absDx * 1.1 && absDy > 14) {
            axisRef.current = 'vertical';
          } else {
            return;
          }
        }

        if (axisRef.current === 'horizontal' && absDx > SWIPE_THRESHOLD) {
          hasTriggeredSwipeRef.current = true;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          if (dx < -SWIPE_THRESHOLD) {
            executeAction(gesturesRef.current.swipeLeft);
          } else if (dx > SWIPE_THRESHOLD) {
            executeAction(gesturesRef.current.swipeRight);
          }
          return;
        }

        if (axisRef.current === 'vertical' && absDy > SWIPE_THRESHOLD) {
          hasTriggeredSwipeRef.current = true;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          if (dy < -SWIPE_THRESHOLD) {
            executeAction(gesturesRef.current.swipeUp);
          } else if (dy > SWIPE_THRESHOLD) {
            executeAction(gesturesRef.current.swipeDown);
          }
        }
      },

      onPanResponderRelease: (_evt, gestureState) => {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        const now = Date.now();

        // ✌️ 두 손가락 탭
        if (maxTouchesRef.current >= 2) {
          const elapsed = Math.max(0, now - touchStartRef.current.time);

          if (
            !hasTriggeredSwipeRef.current &&
            elapsed < TWO_FINGER_TAP_MAX_DURATION
          ) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            executeAction(gesturesRef.current.twoFingerTap);
          }

          maxTouchesRef.current = 1;
          axisRef.current = 'none';
          hasTriggeredSwipeRef.current = false;
          twoFingerStartCentroidRef.current = null;
          return;
        }

        // ⏳ 롱프레스 해제
        if (isLongPressActiveRef.current) {
          stopSpeedHold();
          axisRef.current = 'none';
          hasTriggeredSwipeRef.current = false;
          return;
        }

        const elapsed = Math.max(0, now - touchStartRef.current.time);
        const dist = Math.hypot(gestureState.dx, gestureState.dy);
        const isTap =
          !hasTriggeredSwipeRef.current && elapsed < TAP_MAX_DURATION && dist < TAP_MAX_MOVEMENT;

        if (isTap) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          executeAction(gesturesRef.current.singleTap);
        }

        axisRef.current = 'none';
        hasTriggeredSwipeRef.current = false;
        twoFingerStartCentroidRef.current = null;
      },

      onPanResponderTerminate: () => {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        if (isLongPressActiveRef.current) {
          stopSpeedHold();
        }
        axisRef.current = 'none';
        hasTriggeredSwipeRef.current = false;
        twoFingerStartCentroidRef.current = null;
        maxTouchesRef.current = 1;
      },
    })
  ).current;

  return { panResponder, executeAction };
}
