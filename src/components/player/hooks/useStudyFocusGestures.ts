import { useCallback, useEffect, useRef, useState } from 'react';
import { PanResponder } from 'react-native';
import { fireStudyHaptic } from '../studyHaptics';

export interface StudyGestureFeedback {
  id: number;
  label: string;
}

interface UseStudyFocusGesturesArgs {
  isPlaying: boolean;
  segmentRepeatEnabled: boolean;
  hasSegments: boolean;
  onTogglePlayPause: () => void;
  onNext: () => void;
  onPrev: () => void;
  onReplayChunk: (isPlayingNow: boolean) => void;
  onToggleRepeat: () => void;
}

const TAP_MAX_DISTANCE = 12;
const TAP_MAX_MS = 500;
const SWIPE_MIN_DISTANCE = 28;
const SWIPE_AXIS_RATIO = 1.25;

/**
 * Full-canvas study gestures:
 * - tap: play / pause
 * - swipe left: previous chunk, swipe right: next chunk
 * - swipe up: replay current chunk
 * - swipe down: toggle continuous chunk repeat
 *
 * No double-tap or long-press is used, so play/pause has no artificial delay.
 */
export function useStudyFocusGestures({
  isPlaying,
  segmentRepeatEnabled,
  hasSegments,
  onTogglePlayPause,
  onNext,
  onPrev,
  onReplayChunk,
  onToggleRepeat,
}: UseStudyFocusGesturesArgs) {
  const [feedback, setFeedback] = useState<StudyGestureFeedback | null>(null);
  const feedbackIdRef = useRef(0);
  const gestureStartedAtRef = useRef(0);

  const callbacksRef = useRef({
    isPlaying,
    segmentRepeatEnabled,
    hasSegments,
    onTogglePlayPause,
    onNext,
    onPrev,
    onReplayChunk,
    onToggleRepeat,
  });
  useEffect(() => {
    callbacksRef.current = {
      isPlaying,
      segmentRepeatEnabled,
      hasSegments,
      onTogglePlayPause,
      onNext,
      onPrev,
      onReplayChunk,
      onToggleRepeat,
    };
  }, [
    isPlaying,
    segmentRepeatEnabled,
    hasSegments,
    onTogglePlayPause,
    onNext,
    onPrev,
    onReplayChunk,
    onToggleRepeat,
  ]);

  const emitFeedback = useCallback((label: string) => {
    feedbackIdRef.current += 1;
    setFeedback({ id: feedbackIdRef.current, label });
  }, []);

  const handleRelease = useCallback(
    (dx: number, dy: number, elapsedMs: number) => {
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (
        absX < TAP_MAX_DISTANCE &&
        absY < TAP_MAX_DISTANCE &&
        elapsedMs <= TAP_MAX_MS
      ) {
        const { isPlaying: playingNow, onTogglePlayPause: toggle } =
          callbacksRef.current;
        emitFeedback(playingNow ? '일시정지' : '재생');
        fireStudyHaptic('medium');
        toggle();
        return;
      }

      if (absX >= SWIPE_MIN_DISTANCE && absX > absY * SWIPE_AXIS_RATIO) {
        const { onNext: next, onPrev: prev } = callbacksRef.current;
        if (dx < 0) {
          emitFeedback('이전 문장');
          fireStudyHaptic('light');
          prev();
        } else {
          emitFeedback('다음 문장');
          fireStudyHaptic('light');
          next();
        }
        return;
      }

      if (absY >= SWIPE_MIN_DISTANCE && absY > absX * SWIPE_AXIS_RATIO) {
        const {
          isPlaying: playingNow,
          segmentRepeatEnabled: repeatOn,
          hasSegments: segmentsReady,
          onReplayChunk: replay,
          onToggleRepeat: toggleRepeat,
        } = callbacksRef.current;

        if (dy < 0) {
          emitFeedback('다시 듣기');
          fireStudyHaptic('light');
          replay(playingNow);
        } else {
          const onLabel = segmentsReady ? '연속 반복 켬' : '5초 구간 반복 켬';
          const offLabel = segmentsReady ? '연속 반복 끔' : '5초 구간 반복 끔';
          emitFeedback(repeatOn ? offLabel : onLabel);
          fireStudyHaptic(repeatOn ? 'warning' : 'success');
          toggleRepeat();
        }
      }
    },
    [emitFeedback]
  );

  // eslint-disable-next-line react-hooks/refs
  const [panResponder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        gestureStartedAtRef.current = Date.now();
      },
      onPanResponderRelease: (_event, gestureState) => {
        handleRelease(
          gestureState.dx,
          gestureState.dy,
          Date.now() - gestureStartedAtRef.current
        );
      },
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
    })
  );

  return {
    panHandlers: panResponder.panHandlers,
    feedback,
  };
}
