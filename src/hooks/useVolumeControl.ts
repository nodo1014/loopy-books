import { useState, useEffect, useRef, useCallback } from 'react';
import { Platform, NativeModules } from 'react-native';
import * as Haptics from 'expo-haptics';

let SafeVolumeManager: any = null;
try {
  if (Platform.OS !== 'web') {
    if (NativeModules && NativeModules.VolumeManager) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const vm = require('react-native-volume-manager');
      SafeVolumeManager = vm.VolumeManager || vm;
    }
  }
} catch {
  SafeVolumeManager = null;
}

const getSystemVolumeSafe = async (): Promise<number> => {
  if (!SafeVolumeManager) return 0.85;
  try {
    const res = await SafeVolumeManager.getVolume();
    if (typeof res?.volume === 'number' && !isNaN(res.volume)) {
      return res.volume;
    }
  } catch {
    // fallback
  }
  return 0.85;
};

const setSystemVolumeSafe = async (val: number): Promise<void> => {
  if (!SafeVolumeManager) return;
  try {
    await SafeVolumeManager.setVolume(val, { showUI: false });
  } catch {
    // fallback
  }
};

export interface UseVolumeControlProps {
  onVolumeChange?: (volume: number) => void;
  autoCloseTimeoutMs?: number;
}

export function useVolumeControl({
  onVolumeChange,
  autoCloseTimeoutMs = 3000,
}: UseVolumeControlProps = {}) {
  const [volume, setVolumeState] = useState<number>(0.85);
  const [isSliderOpen, setIsSliderOpen] = useState<boolean>(false);
  const volumeRef = useRef<number>(0.85);
  const prevVolumeBeforeMuteRef = useRef<number>(0.85);
  const autoCloseTimerRef = useRef<NodeJS.Timeout | null>(null);
  const onVolumeChangeRef = useRef(onVolumeChange);

  useEffect(() => {
    onVolumeChangeRef.current = onVolumeChange;
  }, [onVolumeChange]);

  const clearAutoCloseTimer = useCallback(() => {
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
  }, []);

  const resetAutoCloseTimer = useCallback(() => {
    clearAutoCloseTimer();
    if (autoCloseTimeoutMs > 0) {
      autoCloseTimerRef.current = setTimeout(() => {
        setIsSliderOpen(false);
      }, autoCloseTimeoutMs);
    }
  }, [autoCloseTimeoutMs, clearAutoCloseTimer]);

  // 시스템 초기 볼륨 로드 및 볼륨 변경 리스너 등록
  useEffect(() => {
    let isMounted = true;

    getSystemVolumeSafe().then((initialVol) => {
      if (isMounted) {
        setVolumeState(initialVol);
        volumeRef.current = initialVol;
        if (initialVol > 0) {
          prevVolumeBeforeMuteRef.current = initialVol;
        }
      }
    });

    let volumeSubscription: any = null;
    if (SafeVolumeManager && typeof SafeVolumeManager.addVolumeListener === 'function') {
      try {
        volumeSubscription = SafeVolumeManager.addVolumeListener((result: any) => {
          if (isMounted && typeof result?.volume === 'number' && !isNaN(result.volume)) {
            setVolumeState(result.volume);
            volumeRef.current = result.volume;
            if (result.volume > 0) {
              prevVolumeBeforeMuteRef.current = result.volume;
            }
            onVolumeChangeRef.current?.(result.volume);
          }
        });
      } catch {
        // 리스너 등록 실패 무시
      }
    }

    return () => {
      isMounted = false;
      clearAutoCloseTimer();
      if (volumeSubscription && typeof volumeSubscription.remove === 'function') {
        volumeSubscription.remove();
      }
    };
  }, [clearAutoCloseTimer]);

  const setVolume = useCallback((val: number, keepOpen: boolean = true) => {
    const clamped = Math.max(0, Math.min(1, val));
    setVolumeState(clamped);
    volumeRef.current = clamped;
    if (clamped > 0) {
      prevVolumeBeforeMuteRef.current = clamped;
    }

    setSystemVolumeSafe(clamped);
    onVolumeChangeRef.current?.(clamped);

    if (keepOpen) {
      resetAutoCloseTimer();
    }
  }, [resetAutoCloseTimer]);

  const toggleSlider = useCallback(() => {
    Haptics.selectionAsync();
    setIsSliderOpen((prev) => {
      const next = !prev;
      if (next) {
        resetAutoCloseTimer();
      } else {
        clearAutoCloseTimer();
      }
      return next;
    });
  }, [resetAutoCloseTimer, clearAutoCloseTimer]);

  const openSlider = useCallback(() => {
    setIsSliderOpen(true);
    resetAutoCloseTimer();
  }, [resetAutoCloseTimer]);

  const closeSlider = useCallback(() => {
    clearAutoCloseTimer();
    setIsSliderOpen(false);
  }, [clearAutoCloseTimer]);

  const toggleMute = useCallback(() => {
    Haptics.selectionAsync();
    if (volumeRef.current > 0) {
      prevVolumeBeforeMuteRef.current = volumeRef.current;
      setVolume(0, true);
    } else {
      const restored = prevVolumeBeforeMuteRef.current > 0 ? prevVolumeBeforeMuteRef.current : 0.5;
      setVolume(restored, true);
    }
  }, [setVolume]);

  return {
    volume,
    isMuted: volume === 0,
    isSliderOpen,
    toggleSlider,
    openSlider,
    closeSlider,
    setVolume,
    toggleMute,
    resetAutoCloseTimer,
    clearAutoCloseTimer,
  };
}
