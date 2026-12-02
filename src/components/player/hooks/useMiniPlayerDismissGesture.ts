/* eslint-disable react-hooks/refs */
import { useMemo, useRef } from 'react';
import { Animated, PanResponder, PanResponderInstance } from 'react-native';

export interface UseMiniPlayerDismissGestureOptions {
  onDismiss: () => void;
  dismissThresholdDx?: number;
  dismissThresholdVx?: number;
  exitDistance?: number;
  fadeDistance?: number;
}

export interface UseMiniPlayerDismissGestureResult {
  panHandlers: PanResponderInstance['panHandlers'];
  translateX: Animated.Value;
  opacity: Animated.Value;
  animatedStyle: {
    transform: { translateX: Animated.Value }[];
    opacity: Animated.Value;
  };
}

export function useMiniPlayerDismissGesture({
  onDismiss,
  dismissThresholdDx = 90,
  dismissThresholdVx = 0.55,
  exitDistance = 420,
  fadeDistance = 260,
}: UseMiniPlayerDismissGestureOptions): UseMiniPlayerDismissGestureResult {
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, gestureState) => {
          return (
            gestureState.dx > 14 &&
            gestureState.dx > Math.abs(gestureState.dy) * 1.4
          );
        },
        onMoveShouldSetPanResponderCapture: (_, gestureState) => {
          return (
            gestureState.dx > 14 &&
            gestureState.dx > Math.abs(gestureState.dy) * 1.4
          );
        },
        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dx > 0) {
            translateX.setValue(gestureState.dx);
            opacity.setValue(Math.max(0.1, 1 - gestureState.dx / fadeDistance));
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (
            gestureState.dx > dismissThresholdDx ||
            gestureState.vx > dismissThresholdVx
          ) {
            Animated.parallel([
              Animated.timing(translateX, {
                toValue: exitDistance,
                duration: 180,
                useNativeDriver: true,
              }),
              Animated.timing(opacity, {
                toValue: 0,
                duration: 180,
                useNativeDriver: true,
              }),
            ]).start(() => {
              translateX.setValue(0);
              opacity.setValue(1);
              onDismissRef.current();
            });
          } else {
            Animated.parallel([
              Animated.spring(translateX, {
                toValue: 0,
                useNativeDriver: true,
                friction: 7,
              }),
              Animated.spring(opacity, {
                toValue: 1,
                useNativeDriver: true,
              }),
            ]).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.parallel([
            Animated.spring(translateX, {
              toValue: 0,
              useNativeDriver: true,
              friction: 7,
            }),
            Animated.spring(opacity, {
              toValue: 1,
              useNativeDriver: true,
            }),
          ]).start();
        },
      }),
    [translateX, opacity, dismissThresholdDx, dismissThresholdVx, exitDistance, fadeDistance]
  );

  return {
    panHandlers: panResponder.panHandlers,
    translateX,
    opacity,
    animatedStyle: {
      transform: [{ translateX }],
      opacity,
    },
  };
}
