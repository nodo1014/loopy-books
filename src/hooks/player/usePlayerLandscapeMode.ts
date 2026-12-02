import { useState, useRef, useEffect, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { LandscapeViewMode } from '../../types';
import { setGlobalPlayerHudVisible } from './usePlayerPanelOffset';
import { usePlayerHudToggleListener } from './usePlayerGesturePanResponder';

export interface UsePlayerLandscapeModeOptions {
  landscapeViewMode?: LandscapeViewMode;
  onChangeLandscapeViewMode?: (mode: LandscapeViewMode) => void;
  isActive?: boolean;
  isFullscreen?: boolean;
}

export function usePlayerLandscapeMode({
  landscapeViewMode = 'immersive',
  onChangeLandscapeViewMode,
  isActive = false,
  isFullscreen = false,
}: UsePlayerLandscapeModeOptions) {
  // ⭐️ 가로모드(전체화면) 전용 보기 모드: 'immersive' | 'all'
  const [internalLandscapeViewMode, setInternalLandscapeViewMode] = useState<LandscapeViewMode>(
    landscapeViewMode === 'immersive' ? 'immersive' : 'all'
  );
  // ⭐️ 세로모드 전용 HUD 표시 여부: 기본값은 무조건 표시(true)
  const [isPortraitHudVisible, setIsPortraitHudVisible] = useState(true);

  const internalLandscapeViewModeRef = useRef<LandscapeViewMode>(internalLandscapeViewMode);
  const landscapeSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChangeLandscapeViewModeRef = useRef(onChangeLandscapeViewMode);
  const isFullscreenRef = useRef(isFullscreen);

  useEffect(() => {
    isFullscreenRef.current = isFullscreen;
  }, [isFullscreen]);

  useEffect(() => {
    internalLandscapeViewModeRef.current = internalLandscapeViewMode;
  }, [internalLandscapeViewMode]);

  useEffect(() => {
    onChangeLandscapeViewModeRef.current = onChangeLandscapeViewMode;
  }, [onChangeLandscapeViewMode]);

  // ⭐️ 화면 이탈 시 대기 중인 전역 설정 동기화를 즉시 반영
  useEffect(() => {
    return () => {
      if (landscapeSyncTimerRef.current) {
        clearTimeout(landscapeSyncTimerRef.current);
        landscapeSyncTimerRef.current = null;
        onChangeLandscapeViewModeRef.current?.(internalLandscapeViewModeRef.current);
      }
    };
  }, []);

  const [prevLandscapeMode, setPrevLandscapeMode] = useState(landscapeViewMode);
  if (landscapeViewMode && landscapeViewMode !== prevLandscapeMode) {
    setPrevLandscapeMode(landscapeViewMode);
    const mode = landscapeViewMode === 'immersive' ? 'immersive' : 'all';
    setInternalLandscapeViewMode(mode);
  }

  const handleToggleLandscapeViewMode = useCallback((targetMode?: LandscapeViewMode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (isFullscreenRef.current) {
      const currentMode = internalLandscapeViewModeRef.current;
      const nextMode: LandscapeViewMode = targetMode || (currentMode === 'all' ? 'immersive' : 'all');
      internalLandscapeViewModeRef.current = nextMode;
      setInternalLandscapeViewMode(nextMode);
      setGlobalPlayerHudVisible(nextMode === 'all');
      // ⭐️ 전역 설정 저장(AsyncStorage 왕복 + 앱 전체 리렌더)은 재생 중 잦은 탭에서 부담이 되므로 디바운스 적용
      if (landscapeSyncTimerRef.current) clearTimeout(landscapeSyncTimerRef.current);
      landscapeSyncTimerRef.current = setTimeout(() => {
        landscapeSyncTimerRef.current = null;
        onChangeLandscapeViewModeRef.current?.(internalLandscapeViewModeRef.current);
      }, 350);
    } else {
      setIsPortraitHudVisible((prev) => {
        const next = !prev;
        setGlobalPlayerHudVisible(next);
        return next;
      });
    }
  }, []);

  // ⭐️ 외부(하단 독 등)에서 원터치 HUD 토글 요청 수신 시 동기화
  usePlayerHudToggleListener(handleToggleLandscapeViewMode);

  // ⭐️ 원터치 컨트롤 숨김/표시 상태 전역 동기화 (최하단 독 + 상태표시줄 색상 제어용)
  useEffect(() => {
    if (!isActive) return;
    setGlobalPlayerHudVisible(isFullscreen ? internalLandscapeViewMode === 'all' : isPortraitHudVisible);
  }, [isActive, isFullscreen, internalLandscapeViewMode, isPortraitHudVisible]);

  useEffect(() => {
    return () => {
      setGlobalPlayerHudVisible(true);
    };
  }, []);

  return {
    internalLandscapeViewMode,
    isPortraitHudVisible,
    handleToggleLandscapeViewMode,
  };
}
