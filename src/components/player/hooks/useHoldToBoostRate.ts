import { useEffect, useLayoutEffect, useRef } from 'react';
import type { PlayPressHandlers } from '../types';

export interface UseHoldToBoostRateOptions {
  rate: number;
  isPlaying: boolean;
  togglePlayPause: () => Promise<void>;
  setPlaybackRate: (rate: number) => Promise<void>;
  boostRate?: number; // default 2.0
  holdDelayMs?: number; // default 280
  onBoostStart?: (preRate: number) => void;
  onBoostEnd?: () => void;
}

export function useHoldToBoostRate({
  rate,
  isPlaying,
  togglePlayPause,
  setPlaybackRate,
  boostRate = 2.0,
  holdDelayMs = 280,
  onBoostStart,
  onBoostEnd,
}: UseHoldToBoostRateOptions): PlayPressHandlers {
  const isHoldingBoostRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const preHoldRateRef = useRef(1.0);
  const didHoldTriggerRef = useRef(false);

  const rateRef = useRef(rate);
  const isPlayingRef = useRef(isPlaying);
  const togglePlayPauseRef = useRef(togglePlayPause);
  const setPlaybackRateRef = useRef(setPlaybackRate);
  const onBoostStartRef = useRef(onBoostStart);
  const onBoostEndRef = useRef(onBoostEnd);

  useLayoutEffect(() => {
    rateRef.current = rate;
    isPlayingRef.current = isPlaying;
    togglePlayPauseRef.current = togglePlayPause;
    setPlaybackRateRef.current = setPlaybackRate;
    onBoostStartRef.current = onBoostStart;
    onBoostEndRef.current = onBoostEnd;
  });

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const handlePlayPressIn = () => {
    didHoldTriggerRef.current = false;
    isHoldingBoostRef.current = false;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      didHoldTriggerRef.current = true;
      isHoldingBoostRef.current = true;
      preHoldRateRef.current = rateRef.current;
      if (!isPlayingRef.current) {
        void togglePlayPauseRef.current();
      }
      void setPlaybackRateRef.current(boostRate);
      onBoostStartRef.current?.(preHoldRateRef.current);
    }, holdDelayMs);
  };

  const handlePlayPressOut = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (isHoldingBoostRef.current) {
      isHoldingBoostRef.current = false;
      void setPlaybackRateRef.current(preHoldRateRef.current);
      onBoostEndRef.current?.();
    }
  };

  const handlePlayPress = () => {
    if (didHoldTriggerRef.current) {
      didHoldTriggerRef.current = false;
      return;
    }
    void togglePlayPauseRef.current();
  };

  return {
    handlePlayPress,
    handlePlayPressIn,
    handlePlayPressOut,
  };
}
