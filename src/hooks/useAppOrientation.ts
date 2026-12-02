import { useState, useRef, useEffect, useCallback } from 'react';
import { Animated, Dimensions, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Haptics from 'expo-haptics';
import { AppScreen, AppSettings } from '../types';

export interface BrowserOrientationControllerRef {
  exitFullscreenAndPiP?: () => void;
  armRotationGuard?: () => void;
  pause?: () => void;
}

interface UseAppOrientationProps {
  isLandscape: boolean;
  activeScreen: AppScreen;
  activeScreenRef: React.MutableRefObject<AppScreen>;
  settings: AppSettings;
  browserRef?: React.RefObject<BrowserOrientationControllerRef | null>;
  isBrowserScrollHidden: boolean;
  suppressBrowserScrollHide: (durationMs?: number) => void;
  handleResetBottomBar: () => void;
  isPlayerFullscreen: boolean;
  setIsPlayerFullscreen: (fullscreen: boolean) => void;
  setIsBrowserVideoPlaying: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useAppOrientation({
  isLandscape,
  activeScreen,
  activeScreenRef,
  settings,
  browserRef,
  isBrowserScrollHidden,
  suppressBrowserScrollHide,
  handleResetBottomBar,
  isPlayerFullscreen,
  setIsPlayerFullscreen,
  setIsBrowserVideoPlaying,
}: UseAppOrientationProps) {
  const [rootLayoutLandscape, setRootLayoutLandscape] = useState<boolean | null>(null);
  const isAnyLandscape = rootLayoutLandscape !== null ? rootLayoutLandscape : isLandscape;
  const isLandscapeView = isAnyLandscape;
  const isAnyLandscapeRef = useRef<boolean>(isAnyLandscape);
  useEffect(() => {
    isAnyLandscapeRef.current = isAnyLandscape;
  }, [isAnyLandscape]);

  // ⭐️ 화면별 오리엔테이션 잠금 정책 (태블릿은 전 화면 회전 허용, 폰은 player/browser만 회전 허용)
  useEffect(() => {
    activeScreenRef.current = activeScreen;
    const { width, height } = Dimensions.get('window');
    const isTablet = (Platform.OS === 'ios' && Platform.isPad) || Math.min(width, height) >= 600;
    if (isTablet || activeScreen === 'player' || activeScreen === 'browser') {
      ScreenOrientation.unlockAsync().catch(() => {});
    } else {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
  }, [activeScreen, activeScreenRef]);

  const landscapeSourceScreenRef = useRef<AppScreen | null>(null);
  const prevIsLandscapeRef = useRef<boolean>(isLandscape);

  // ⭐️ 브라우저 미디어독 기본 상태: 펼침(false)으로 표시, 사용자가 필요 시 접어서 사용
  const [isBrowserChromeCollapsed, setIsBrowserChromeCollapsed] = useState(false);
  const [browserChromeCollapseAnim] = useState(() => new Animated.Value(0));
  const chromeCollapseOffsetRef = useRef(0);
  const lastRotationAtRef = useRef(0);

  // ⭐️ 브라우저 전체화면 토글 핸들러
  const handleToggleBrowserFullscreen = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (isLandscape) {
      suppressBrowserScrollHide(1800);
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      setTimeout(() => {
        ScreenOrientation.unlockAsync().catch(() => {});
      }, 350);
    } else {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT).catch(() => {});
      setTimeout(() => {
        ScreenOrientation.unlockAsync().catch(() => {});
      }, 350);
    }
  }, [isLandscape, suppressBrowserScrollHide]);

  // ⭐️ 전체화면/PIP/회전 복귀 시 브라우저 UI(주소창·2단 독·플레이바·확대 모드)를 일괄 복원.
  const restoreBrowserUi = useCallback(() => {
    setIsBrowserChromeCollapsed(false);
    Animated.spring(browserChromeCollapseAnim, {
      toValue: 0,
      useNativeDriver: true,
      tension: 85,
      friction: 10,
    }).start();
    suppressBrowserScrollHide(1500);
  }, [browserChromeCollapseAnim, suppressBrowserScrollHide]);

  useEffect(() => {
    const tracker = browserChromeCollapseAnim.addListener(({ value }) => {
      chromeCollapseOffsetRef.current = value;
    });
    return () => browserChromeCollapseAnim.removeListener(tracker);
  }, [browserChromeCollapseAnim]);

  // ⭐️ 화면 오리엔테이션 변화 실시간 감지
  useEffect(() => {
    const sub = ScreenOrientation.addOrientationChangeListener((evt) => {
      const o = evt.orientationInfo.orientation;
      const isLand =
        o === ScreenOrientation.Orientation.LANDSCAPE_LEFT ||
        o === ScreenOrientation.Orientation.LANDSCAPE_RIGHT;
      if (!isLand) {
        setRootLayoutLandscape(false);
        browserRef?.current?.exitFullscreenAndPiP?.();
        restoreBrowserUi();
      } else {
        setRootLayoutLandscape(true);
        browserRef?.current?.armRotationGuard?.();
      }
    });
    return () => {
      sub.remove();
    };
  }, [restoreBrowserUi, browserRef]);

  // ⭐️ 기기 가로 눕힘 / 세로 세움 감지
  useEffect(() => {
    if (prevIsLandscapeRef.current === isLandscape) {
      return;
    }
    const wasLandscape = prevIsLandscapeRef.current;
    prevIsLandscapeRef.current = isLandscape;
    lastRotationAtRef.current = Date.now();

    if (!wasLandscape && isLandscape) {
      const activeScr = activeScreenRef.current;
      if (activeScr === 'browser') {
        browserRef?.current?.armRotationGuard?.();
        setTimeout(() => browserRef?.current?.armRotationGuard?.(), 1000);
      } else if (activeScr === 'player') {
        landscapeSourceScreenRef.current = 'player';
      }
    } else if (wasLandscape && !isLandscape) {
      const activeScr = activeScreenRef.current;
      if (activeScr === 'browser') {
        setRootLayoutLandscape(false);
        browserRef?.current?.exitFullscreenAndPiP?.();
        browserRef?.current?.armRotationGuard?.();
        restoreBrowserUi();
      } else if (landscapeSourceScreenRef.current === 'player') {
        landscapeSourceScreenRef.current = null;
      }
    }
  }, [isLandscape, browserRef, restoreBrowserUi, activeScreenRef]);

  // ⭐️ 브라우저 화면 진입 시 숨겨진 하단 주소창/독을 즉시 복원
  useEffect(() => {
    if (activeScreen === 'browser') {
      handleResetBottomBar();
    }
  }, [activeScreen, handleResetBottomBar]);

  // ⭐️ 방어(워치독): 플레이어 세로 전체화면(isPlayerFullscreen) 고착 방지
  useEffect(() => {
    if (activeScreen !== 'player' && isPlayerFullscreen) {
      setIsPlayerFullscreen(false);
    }
  }, [activeScreen, isPlayerFullscreen, setIsPlayerFullscreen]);

  // ⭐️ 방어(워치독②): 세로모드 브라우저에서 '확대(접힘) 고착' 복원
  useEffect(() => {
    if (activeScreen !== 'browser' || isLandscape) return;
    const watchdog = setInterval(() => {
      if (isBrowserScrollHidden) return;
      if (Date.now() - lastRotationAtRef.current < 1500) return;
      if (!isBrowserChromeCollapsed && chromeCollapseOffsetRef.current > 0.05) {
        restoreBrowserUi();
      }
    }, 1500);
    return () => clearInterval(watchdog);
  }, [activeScreen, isLandscape, isBrowserScrollHidden, isBrowserChromeCollapsed, restoreBrowserUi]);

  // ⭐️ 플레이어 화면에서는 브라우저 WebView 오디오가 절대 살아있지 않도록 정지
  useEffect(() => {
    if (activeScreen === 'player') {
      browserRef?.current?.pause?.();
      setIsBrowserVideoPlaying(false);
    }
  }, [activeScreen, browserRef, setIsBrowserVideoPlaying]);

  const handleToggleBrowserChromeCollapse = useCallback(() => {
    const next = !isBrowserChromeCollapsed;
    setIsBrowserChromeCollapsed(next);
    if (!next) {
      handleResetBottomBar();
    }
  }, [isBrowserChromeCollapsed, handleResetBottomBar]);

  return {
    rootLayoutLandscape,
    setRootLayoutLandscape,
    isAnyLandscape,
    isAnyLandscapeRef,
    isLandscapeView,
    isBrowserChromeCollapsed,
    setIsBrowserChromeCollapsed,
    browserChromeCollapseAnim,
    restoreBrowserUi,
    handleToggleBrowserFullscreen,
    handleToggleBrowserChromeCollapse,
  };
}
