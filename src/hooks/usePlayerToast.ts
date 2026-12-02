import { useState, useCallback, useRef, useEffect } from 'react';
import { Animated } from 'react-native';

export interface UsePlayerToastOptions {
  isActive?: boolean;
}

export interface ToastItem {
  id: number;
  message: string;
  icon?: string;
  durationMs: number;
  expiresAt: number;
}

export interface UsePlayerToastReturn {
  toastData: ToastItem | null;
  toastAnim: Animated.Value;
  showToast: (msg: string, durationMs?: number, icon?: string) => void;
  handleDismissToast: () => void;
}

/**
 * ⭐️ 플레이어 HUD 토스트 관리 훅
 * - 유튜브 스타일 심플 미니 캡슐 알약에 공급되는 가벼운 일시적 알림 관리
 * - 상태(toastData) + 타임스탬프(expiresAt) 2중 만료 안전장치
 * - 화면 비활성화(isActive=false) 시 즉각 폐기하여 유령 잔류 100% 방지
 */
export function usePlayerToast(options?: UsePlayerToastOptions): UsePlayerToastReturn {
  const isActive = options?.isActive ?? true;
  const [toastData, setToastData] = useState<ToastItem | null>(null);
  const [toastAnim] = useState(() => new Animated.Value(0));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idCounterRef = useRef(0);

  const handleDismissToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    toastAnim.stopAnimation();
    Animated.timing(toastAnim, {
      toValue: 0,
      duration: 150,
      useNativeDriver: true,
    }).start(() => {
      setToastData(null);
    });
  }, [toastAnim]);

  const showToast = useCallback((msg: string, durationMs: number = 1300, icon?: string) => {
    if (!msg || !msg.trim()) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    idCounterRef.current += 1;
    const item: ToastItem = {
      id: idCounterRef.current,
      message: msg,
      icon,
      durationMs,
      expiresAt: Date.now() + durationMs,
    };

    setToastData(item);
    toastAnim.stopAnimation();
    Animated.timing(toastAnim, {
      toValue: 1,
      duration: 120,
      useNativeDriver: true,
    }).start();

    timerRef.current = setTimeout(() => {
      handleDismissToast();
    }, durationMs);
  }, [toastAnim, handleDismissToast]);

  useEffect(() => {
    if (!isActive) {
      handleDismissToast();
    }
  }, [isActive, handleDismissToast]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return {
    toastData,
    toastAnim,
    showToast,
    handleDismissToast,
  };
}
