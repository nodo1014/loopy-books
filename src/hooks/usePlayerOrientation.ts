import { useEffect, useCallback } from 'react';
import { StatusBar as RNStatusBar } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Haptics from 'expo-haptics';

export interface UsePlayerOrientationOptions {
  isActive: boolean;
  isFullscreen: boolean;
  onBack: () => void;
  handleDismissToast: () => void;
}

/**
 * ⭐️ 플레이어 화면 회전(ScreenOrientation) 및 전체화면(StatusBar) 동기화 전담 훅
 */
export function usePlayerOrientation({
  isActive,
  isFullscreen,
  onBack,
  handleDismissToast,
}: UsePlayerOrientationOptions) {
  const exitFullscreen = useCallback(async () => {
    RNStatusBar.setHidden(false, 'fade');
    try {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      // 복귀 후 사용자가 기기를 물리적으로 다시 회전할 수 있도록 잠금 해제
      setTimeout(() => {
        ScreenOrientation.unlockAsync().catch(() => {});
      }, 400);
    } catch (error) {
      console.warn('[Player] Portrait lock failed:', error);
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (isFullscreen) {
      exitFullscreen();
    } else {
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT);
        setTimeout(() => {
          ScreenOrientation.unlockAsync().catch(() => {});
        }, 400);
      } catch (error) {
        console.warn('[Player] Landscape lock failed:', error);
      }
    }
  }, [exitFullscreen, isFullscreen]);

  const handleBack = useCallback(() => {
    handleDismissToast();
    // ⭐️ lockAsync를 백그라운드로 처리하여 뒤로가기 시 300~500ms 동안 화면 전환이 멈추는 지연 병목 제거
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    RNStatusBar.setHidden(false, 'fade');
    onBack();
  }, [handleDismissToast, onBack]);

  useEffect(() => {
    if (!isActive) return;

    // 플레이어 활성화 시 기기 물리적 가로/세로 회전(Auto-rotate) 허용
    ScreenOrientation.unlockAsync().catch(() => {});

    const sub = ScreenOrientation.addOrientationChangeListener((evt) => {
      const o = evt.orientationInfo.orientation;
      const isLand =
        o === ScreenOrientation.Orientation.LANDSCAPE_LEFT ||
        o === ScreenOrientation.Orientation.LANDSCAPE_RIGHT;
      RNStatusBar.setHidden(isLand, 'fade');
    });

    return () => {
      sub.remove();
      // 플레이어 이탈 시 세로로 복귀 고정
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      RNStatusBar.setHidden(false, 'fade');
      handleDismissToast();
    };
  }, [handleDismissToast, isActive]);

  // 화면 회전(가로/세로) 감지 시 StatusBar 동기화
  useEffect(() => {
    RNStatusBar.setHidden(isFullscreen, 'fade');
  }, [isFullscreen]);

  return {
    exitFullscreen,
    toggleFullscreen,
    handleBack,
  };
}
