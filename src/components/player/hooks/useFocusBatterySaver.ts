import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Brightness from 'expo-brightness';

const ACTIVE_CAP_BRIGHTNESS = 0.18;
const SHEET_ACTIVE_BRIGHTNESS = 0.24;
const IDLE_DIM_BRIGHTNESS = 0.05;
const IDLE_DIM_DELAY_MS = 6000;

interface UseFocusBatterySaverArgs {
  active: boolean;
  enabled: boolean;
  pausedForReading?: boolean;
  sheetOpen?: boolean;
}

/**
 * 집중모드(제스처 위주) 실행 중 화면 밝기를 낮춰 배터리를 절약하고,
 * 터치 시 일시적으로 복구했다가 유휴 후 다시 어둡게 전환한다.
 * 집중모드 종료·모달 닫힘·백그라운드 전환 시 원래 밝기로 복원한다.
 */
export function useFocusBatterySaver({
  active,
  enabled,
  pausedForReading = false,
  sheetOpen = false,
}: UseFocusBatterySaverArgs) {
  const baselineBrightnessRef = useRef<number | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAppliedRef = useRef(false);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const latestArgsRef = useRef({ active, enabled, pausedForReading, sheetOpen });
  useLayoutEffect(() => {
    latestArgsRef.current = { active, enabled, pausedForReading, sheetOpen };
  });

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const restoreBrightness = useCallback(async () => {
    clearIdleTimer();
    if (Platform.OS === 'web' || !isAppliedRef.current) {
      baselineBrightnessRef.current = null;
      return;
    }
    const saved = baselineBrightnessRef.current;
    baselineBrightnessRef.current = null;
    isAppliedRef.current = false;

    try {
      if (Platform.OS === 'android') {
        await Brightness.restoreSystemBrightnessAsync();
      } else if (saved !== null && Number.isFinite(saved) && saved >= 0) {
        await Brightness.setBrightnessAsync(Math.min(1, Math.max(0.05, saved)));
      }
    } catch {
      // Ignore brightness restoration errors on unsupported environments.
    }
  }, [clearIdleTimer]);

  const applyTargetBrightness = useCallback(async (cap: number) => {
    if (Platform.OS === 'web') return;
    try {
      const available = await Brightness.isAvailableAsync();
      if (!available) return;

      if (baselineBrightnessRef.current === null) {
        const current = await Brightness.getBrightnessAsync();
        if (Number.isFinite(current) && current >= 0) {
          baselineBrightnessRef.current = current;
        }
      }

      const baseline = baselineBrightnessRef.current ?? 1;
      const target = Math.max(0.03, Math.min(baseline, cap));
      await Brightness.setBrightnessAsync(target);
      isAppliedRef.current = true;
    } catch {
      // Ignore on devices/simulators without brightness control.
    }
  }, []);

  const scheduleIdleDim = useCallback(() => {
    clearIdleTimer();
    const { active: isActive, enabled: isEnabled, pausedForReading: paused, sheetOpen: isSheetOpen } =
      latestArgsRef.current;
    if (
      Platform.OS === 'web' ||
      !isActive ||
      !isEnabled ||
      paused ||
      isSheetOpen ||
      appStateRef.current !== 'active'
    ) {
      return;
    }
    idleTimerRef.current = setTimeout(() => {
      idleTimerRef.current = null;
      const curr = latestArgsRef.current;
      if (
        curr.active &&
        curr.enabled &&
        !curr.pausedForReading &&
        !curr.sheetOpen &&
        appStateRef.current === 'active'
      ) {
        void applyTargetBrightness(IDLE_DIM_BRIGHTNESS);
      }
    }, IDLE_DIM_DELAY_MS);
  }, [applyTargetBrightness, clearIdleTimer]);

  const notifyInteraction = useCallback(() => {
    const { active: isActive, enabled: isEnabled, pausedForReading: paused, sheetOpen: isSheetOpen } =
      latestArgsRef.current;
    if (Platform.OS === 'web' || !isActive || !isEnabled || paused) {
      return;
    }
    const wakeCap = isSheetOpen ? SHEET_ACTIVE_BRIGHTNESS : ACTIVE_CAP_BRIGHTNESS;
    void applyTargetBrightness(wakeCap);
    scheduleIdleDim();
  }, [applyTargetBrightness, scheduleIdleDim]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const shouldDim =
      active && enabled && !pausedForReading && appStateRef.current === 'active';

    if (!shouldDim) {
      void restoreBrightness();
      return;
    }

    const cap = sheetOpen ? SHEET_ACTIVE_BRIGHTNESS : ACTIVE_CAP_BRIGHTNESS;
    void applyTargetBrightness(cap);
    scheduleIdleDim();
  }, [
    active,
    enabled,
    pausedForReading,
    sheetOpen,
    applyTargetBrightness,
    restoreBrightness,
    scheduleIdleDim,
  ]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const sub = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState;
      const curr = latestArgsRef.current;
      if (nextState !== 'active') {
        void restoreBrightness();
      } else if (curr.active && curr.enabled && !curr.pausedForReading) {
        const cap = curr.sheetOpen ? SHEET_ACTIVE_BRIGHTNESS : ACTIVE_CAP_BRIGHTNESS;
        void applyTargetBrightness(cap);
        scheduleIdleDim();
      }
    });

    return () => {
      sub.remove();
    };
  }, [applyTargetBrightness, restoreBrightness, scheduleIdleDim]);

  useEffect(() => {
    return () => {
      void restoreBrightness();
    };
  }, [restoreBrightness]);

  return { notifyInteraction };
}
