import { useState, useRef, useCallback, useEffect } from 'react';
import { Animated, PanResponder } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';

export const ASYNC_PLAYER_PANEL_OFFSET_KEY = '@ytlooper:player_subtitle_offset_y';

// ⭐️ 세로모드 자막 블럭 전용 수직 오프셋 (하단 독 세트는 고정, 자막만 독립 이동)
export const playerPanelPanY = new Animated.Value(0);

const panelOffsetState = {
  currentY: 0,
};

// ⭐️ 플레이어 HUD/컨트롤 표시 여부 전역 동기화 (원터치 숨김 시 최하단 독 + 상태표시줄 동시 제어)
const hudVisibilityListeners = new Set<(visible: boolean) => void>();
let globalPlayerHudVisible = true;

export function setGlobalPlayerHudVisible(visible: boolean) {
  if (globalPlayerHudVisible === visible) return;
  globalPlayerHudVisible = visible;
  hudVisibilityListeners.forEach((fn) => fn(visible));
}

export function getGlobalPlayerHudVisible(): boolean {
  return globalPlayerHudVisible;
}

export function usePlayerHudVisible(): boolean {
  const [visible, setVisible] = useState(globalPlayerHudVisible);
  useEffect(() => {
    hudVisibilityListeners.add(setVisible);
    return () => {
      hudVisibilityListeners.delete(setVisible);
    };
  }, []);
  return visible;
}

export function getSharedPanelOffsetY(): number {
  return panelOffsetState.currentY;
}

export function setSharedPanelOffsetY(val: number): void {
  panelOffsetState.currentY = val;
}

// 초기 영속화 로드 (앱 기동 시 1회 실행)
AsyncStorage.getItem(ASYNC_PLAYER_PANEL_OFFSET_KEY)
  .then((val) => {
    if (val !== null) {
      const parsed = parseFloat(val);
      if (!isNaN(parsed)) {
        setSharedPanelOffsetY(parsed);
        playerPanelPanY.setValue(parsed);
      }
    }
  })
  .catch(() => {});

/**
 * 하단 전체 컨트롤 높이를 기본값(0)으로 리셋
 */
export function resetPlayerPanelPosition(showHaptic = true) {
  if (showHaptic) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }
  setSharedPanelOffsetY(0);
  Animated.spring(playerPanelPanY, {
    toValue: 0,
    friction: 12,
    tension: 140,
    useNativeDriver: true,
  }).start();
  AsyncStorage.removeItem(ASYNC_PLAYER_PANEL_OFFSET_KEY).catch(() => {});
}

/**
 * ⭐️ 자막이 컨트롤 독 영역(currentY > targetY)에 위치해 있어
 *    독이 펼쳐지거나 확장될 때 가려지는 경우에만 자동으로 위로 안전 복원
 */
export function autoResetSubtitleIfCovered(targetY = 0) {
  const currentY = getSharedPanelOffsetY();
  if (currentY > targetY) {
    setSharedPanelOffsetY(targetY);
    Animated.spring(playerPanelPanY, {
      toValue: targetY,
      friction: 12,
      tension: 140,
      useNativeDriver: true,
    }).start();
    AsyncStorage.setItem(ASYNC_PLAYER_PANEL_OFFSET_KEY, String(targetY)).catch(() => {});
  }
}

export interface UsePlayerPanelPanResponderOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
}

/**
 * ⭐️ 자막 블럭 전용 드래그 & 스와이프 제스처 훅 (수직 이동 + 수평 문장 넘김)
 */
export function usePlayerPanelPanResponder(options?: UsePlayerPanelPanResponderOptions) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);
  const lastTapRef = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const dragAxisRef = useRef<'none' | 'vertical' | 'horizontal'>('none');
  const [panResponder, setPanResponder] = useState<ReturnType<
    typeof PanResponder.create
  > | null>(null);

  const handleDoubleTapReset = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < 350) {
      resetPlayerPanelPosition(true);
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  }, []);

  useEffect(() => {
    const pr = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        const absX = Math.abs(gestureState.dx);
        const absY = Math.abs(gestureState.dy);
        const isVert = absY > 8 && absY > absX * 1.3;
        const isHoriz = absX > 16 && absX > absY * 1.3 && Boolean(optionsRef.current?.onSwipeLeft || optionsRef.current?.onSwipeRight);
        return isVert || isHoriz;
      },
      onMoveShouldSetPanResponderCapture: () => false,
      onPanResponderGrant: () => {
        isDraggingRef.current = true;
        dragAxisRef.current = 'none';
        playerPanelPanY.stopAnimation((val) => {
          if (typeof val === 'number') {
            setSharedPanelOffsetY(val);
          }
        });
        playerPanelPanY.setOffset(getSharedPanelOffsetY());
        playerPanelPanY.setValue(0);
        Haptics.selectionAsync().catch(() => {});
      },
      onPanResponderMove: (_, gestureState) => {
        const absX = Math.abs(gestureState.dx);
        const absY = Math.abs(gestureState.dy);

        if (dragAxisRef.current === 'none') {
          if (absY > 8 && absY > absX * 1.2) {
            dragAxisRef.current = 'vertical';
          } else if (absX > 14 && absX > absY * 1.2) {
            dragAxisRef.current = 'horizontal';
          }
        }

        if (dragAxisRef.current === 'vertical') {
          playerPanelPanY.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        setTimeout(() => {
          isDraggingRef.current = false;
        }, 120);

        if (dragAxisRef.current === 'horizontal') {
          playerPanelPanY.flattenOffset();
          Animated.spring(playerPanelPanY, {
            toValue: getSharedPanelOffsetY(),
            friction: 12,
            tension: 140,
            useNativeDriver: true,
          }).start();

          if (gestureState.dx < -24) {
            // 왼쪽 스와이프: 다음 문장 (손가락을 왼쪽으로 쓸어넘김)
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            optionsRef.current?.onSwipeLeft?.();
          } else if (gestureState.dx > 24) {
            // 오른쪽 스와이프: 이전 문장
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            optionsRef.current?.onSwipeRight?.();
          }
          dragAxisRef.current = 'none';
          return;
        }

        playerPanelPanY.flattenOffset();
        const base = getSharedPanelOffsetY();
        const finalY = base + gestureState.dy;
        setSharedPanelOffsetY(finalY);

        Animated.spring(playerPanelPanY, {
          toValue: finalY,
          friction: 12,
          tension: 140,
          useNativeDriver: true,
        }).start();

        AsyncStorage.setItem(ASYNC_PLAYER_PANEL_OFFSET_KEY, String(finalY)).catch(() => {});
        dragAxisRef.current = 'none';
      },
      onPanResponderTerminate: () => {
        setTimeout(() => {
          isDraggingRef.current = false;
        }, 120);
        playerPanelPanY.flattenOffset();
        dragAxisRef.current = 'none';
      },
    });

    setPanResponder(pr);
  }, []);

  return {
    panResponder,
    isDraggingRef,
    handleDoubleTapReset,
    resetPosition: resetPlayerPanelPosition,
  };
}
