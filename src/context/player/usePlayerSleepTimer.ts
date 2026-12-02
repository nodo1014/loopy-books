import { useCallback, useEffect, useRef, useState } from 'react';
import type { useAudioPlayer } from 'expo-audio';

interface UsePlayerSleepTimerArgs {
  player: ReturnType<typeof useAudioPlayer>;
}

export function usePlayerSleepTimer({ player }: UsePlayerSleepTimerArgs) {
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | null>(null);
  const sleepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sleepEndTimeRef = useRef<number | null>(null);

  // Clean up sleep timer on unmount
  useEffect(() => {
    return () => {
      if (sleepIntervalRef.current) {
        clearInterval(sleepIntervalRef.current);
        sleepIntervalRef.current = null;
      }
    };
  }, []);

  const setSleepTimer = useCallback(
    (minutes: number | null) => {
      if (sleepIntervalRef.current) {
        clearInterval(sleepIntervalRef.current);
        sleepIntervalRef.current = null;
      }

      if (minutes === null || minutes <= 0) {
        sleepEndTimeRef.current = null;
        setSleepTimerMinutes(null);
        return;
      }

      sleepEndTimeRef.current = Date.now() + minutes * 60_000;
      setSleepTimerMinutes(minutes);

      sleepIntervalRef.current = setInterval(() => {
        if (sleepEndTimeRef.current === null) return;
        const remainingMs = sleepEndTimeRef.current - Date.now();
        if (remainingMs <= 0) {
          if (sleepIntervalRef.current) {
            clearInterval(sleepIntervalRef.current);
            sleepIntervalRef.current = null;
          }
          sleepEndTimeRef.current = null;
          setSleepTimerMinutes(null);
          player.pause();
        } else {
          setSleepTimerMinutes(Math.ceil(remainingMs / 60_000));
        }
      }, 15_000);
    },
    [player]
  );

  return {
    sleepTimerMinutes,
    setSleepTimer,
  };
}
