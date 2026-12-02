import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Dimensions,
  LayoutAnimation,
  PanResponder,
  PanResponderInstance,
  Platform,
  UIManager,
  View,
} from 'react-native';
import { getSettingBool, setSettingBool } from '../../../db/storage';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export interface UsePlayerDockResult {
  isLeftHanded: boolean;
  toggleLeftHanded: () => void;
  dockHint: string | null;
  dockHeight: number;
  setDockHeight: (height: number) => void;
  dockRef: React.RefObject<React.ComponentRef<typeof View> | null>;
  dockLayoutRef: React.MutableRefObject<{ x: number; width: number }>;
  dockPanResponder: PanResponderInstance;
  handleDockLayout: (e: any) => void;
}

export function usePlayerDock(): UsePlayerDockResult {
  const [isLeftHanded, setIsLeftHanded] = useState<boolean>(() =>
    getSettingBool('deck_left_handed', false)
  );
  const [dockHint, setDockHint] = useState<string | null>(null);
  const [dockHeight, setDockHeight] = useState(130);

  const dockHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dockRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const dockLayoutRef = useRef<{ x: number; width: number }>({
    x: 0,
    width: Dimensions.get('window').width || 375,
  });
  const startTouchXRef = useRef<number | null>(null);
  const didSwipeDockRef = useRef(false);

  const toggleLeftHandedRef = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    toggleLeftHandedRef.current = () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      let nextState = false;
      setIsLeftHanded((prev) => {
        nextState = !prev;
        setSettingBool('deck_left_handed', nextState);
        return nextState;
      });
      const nextMsg = nextState ? '버튼 좌우 반전' : '버튼 기본 배치';
      setDockHint(nextMsg);
      if (dockHintTimerRef.current) clearTimeout(dockHintTimerRef.current);
      dockHintTimerRef.current = setTimeout(() => {
        setDockHint(null);
        dockHintTimerRef.current = null;
      }, 1200);
    };
  });

  useEffect(() => {
    return () => {
      if (dockHintTimerRef.current) clearTimeout(dockHintTimerRef.current);
    };
  }, []);

  const toggleLeftHanded = () => {
    toggleLeftHandedRef.current();
  };

  // eslint-disable-next-line react-hooks/refs
  const [dockPanResponder] = useState<PanResponderInstance>(() => {
    const isOutwardEdgeSwipe = (g: {
      x0: number;
      moveX: number;
      dx: number;
      dy: number;
    }) => {
      const { x: dockX, width: dockWidth } = dockLayoutRef.current;
      const effectiveWidth =
        dockWidth > 0 ? dockWidth : Dimensions.get('window').width || 375;
      const absX = Math.abs(g.dx);
      const absY = Math.abs(g.dy);
      if (absX < 12 || absX <= absY) {
        return false;
      }

      // PanResponder only sets g.x0 in onResponderGrant, so during
      // onMoveShouldSetPanResponder* g.x0 is still 0. Use the initial pageX
      // recorded at touch start, falling back to (moveX - dx).
      const rawStartX =
        startTouchXRef.current ?? (g.moveX > 0 ? g.moveX - g.dx : g.x0);
      const relRatio = (rawStartX - dockX) / effectiveWidth;

      // Trigger only when swiping from inside (center) toward outside (edge):
      // - Leftward swipe (dx < 0) starting in center/left half (<= 62%)
      // - Rightward swipe (dx > 0) starting in center/right half (>= 38%)
      if (g.dx < -12 && relRatio <= 0.62) return true;
      if (g.dx > 12 && relRatio >= 0.38) return true;
      return false;
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: (evt) => {
        if (evt.nativeEvent.touches.length <= 1) {
          startTouchXRef.current = evt.nativeEvent.pageX;
        }
        return false;
      },
      onMoveShouldSetPanResponder: (_, g) =>
        !didSwipeDockRef.current && isOutwardEdgeSwipe(g),
      onMoveShouldSetPanResponderCapture: (_, g) =>
        !didSwipeDockRef.current && isOutwardEdgeSwipe(g),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (!didSwipeDockRef.current) {
          didSwipeDockRef.current = true;
          toggleLeftHandedRef.current();
        }
      },
      onPanResponderMove: () => {
        if (!didSwipeDockRef.current) {
          didSwipeDockRef.current = true;
          toggleLeftHandedRef.current();
        }
      },
      onPanResponderRelease: () => {
        didSwipeDockRef.current = false;
        startTouchXRef.current = null;
      },
      onPanResponderTerminate: () => {
        didSwipeDockRef.current = false;
        startTouchXRef.current = null;
      },
    });
  });

  const handleDockLayout = (e: any) => {
    const { width: layoutWidth, height: layoutHeight } = e.nativeEvent.layout;
    if (layoutHeight > 0 && Math.abs(layoutHeight - dockHeight) > 2) {
      setDockHeight(layoutHeight);
    }
    dockRef.current?.measureInWindow((x, _y, w) => {
      dockLayoutRef.current = { x, width: w || layoutWidth || 375 };
    });
  };

  return {
    isLeftHanded,
    toggleLeftHanded,
    dockHint,
    dockHeight,
    setDockHeight,
    dockRef,
    dockLayoutRef,
    dockPanResponder,
    handleDockLayout,
  };
}
