/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useEffect, useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { AppSettings } from '../types';

interface UseTimerWorkflowProps {
  settings?: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  setStatus: (status: any) => void;
  onSleepTimerExpire: () => void;
}

export function useTimerWorkflow({
  settings,
  setSettings,
  setStatus,
  onSleepTimerExpire,
}: UseTimerWorkflowProps) {
  // 🌙 취침 예약 타이머 (Sleep Timer: 15분 / 30분 / 45분 / 60분)
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | null>(null);
  const [sleepTimerRemainingSeconds, setSleepTimerRemainingSeconds] = useState<number | null>(null);
  const onSleepTimerExpireRef = useRef(onSleepTimerExpire);
  useEffect(() => {
    onSleepTimerExpireRef.current = onSleepTimerExpire;
  }, [onSleepTimerExpire]);

  useEffect(() => {
    if (!sleepTimerMinutes) {
      setSleepTimerRemainingSeconds(null);
      return;
    }

    setSleepTimerRemainingSeconds(sleepTimerMinutes * 60);

    const timer = setInterval(() => {
      setSleepTimerRemainingSeconds((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(timer);
          setTimeout(() => {
            onSleepTimerExpireRef.current?.();
            setSleepTimerMinutes(null);
            setStatus({
              text: '🌙 취침 타이머 완료: 재생이 종료되었습니다. 편안한 밤 되세요.',
              level: 'info',
              autoDismissMs: 5000,
            });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }, 0);
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [sleepTimerMinutes, setStatus]);

  const handleSetSleepTimer = useCallback(
    (minutes: number | null) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setSleepTimerMinutes(minutes);
      if (minutes) {
        setStatus({
          text: `🌙 ${minutes}분 취침 타이머가 설정되었습니다`,
          level: 'info',
          autoDismissMs: 2500,
        });
      } else {
        setStatus({ text: '취침 타이머가 해제되었습니다', level: 'info', autoDismissMs: 2000 });
      }
    },
    [setStatus]
  );

  return {
    sleepTimerMinutes,
    sleepTimerRemainingSeconds,
    handleSetSleepTimer,
  };
}
