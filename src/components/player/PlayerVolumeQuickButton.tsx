import React, { useRef, useEffect, useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Animated,
  PanResponder,
  GestureResponderEvent,
  PanResponderGestureState,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ACCENT_COLORS } from '../../theme/tokens';
import { useVolumeControl } from '../../hooks/useVolumeControl';
import { usePlayerContext } from './PlayerContext';

const TRACK_HEIGHT = 84;
const clamp01 = (val: number): number => Math.max(0, Math.min(1, val));

export interface PlayerVolumeQuickButtonProps {
  onVolumeChange?: (volume: number) => void;
  buttonSize?: number;
  style?: StyleProp<ViewStyle>;
}

export const PlayerVolumeQuickButton: React.FC<PlayerVolumeQuickButtonProps> = React.memo(({
  onVolumeChange: propOnVolumeChange,
  buttonSize = 44,
  style,
}) => {
  const { onVolumeChange: contextOnVolumeChange } = usePlayerContext();
  const effectiveOnVolumeChange = propOnVolumeChange ?? contextOnVolumeChange;

  const {
    volume,
    isMuted,
    isSliderOpen,
    toggleSlider,
    setVolume,
    toggleMute,
    resetAutoCloseTimer,
    clearAutoCloseTimer,
  } = useVolumeControl({
    onVolumeChange: effectiveOnVolumeChange,
    autoCloseTimeoutMs: 3000,
  });

  const [popoverAnim] = useState(() => new Animated.Value(0));
  const [isRendered, setIsRendered] = useState(false);

  useEffect(() => {
    if (isSliderOpen) {
      setIsRendered(true);
      Animated.spring(popoverAnim, {
        toValue: 1,
        tension: 260,
        friction: 18,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(popoverAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setIsRendered(false);
        }
      });
    }
  }, [isSliderOpen, popoverAnim]);

  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const initialVolumeRef = useRef(volume);
  const reachedBoundaryRef = useRef<'min' | 'max' | null>(null);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          clearAutoCloseTimer();
          initialVolumeRef.current = volumeRef.current;
          reachedBoundaryRef.current = null;
          Haptics.selectionAsync().catch(() => {});

          const { locationY } = evt.nativeEvent;
          if (typeof locationY === 'number') {
            const relativeY = locationY - 26;
            if (relativeY >= 0 && relativeY <= TRACK_HEIGHT) {
              const nextVal = clamp01(1 - relativeY / TRACK_HEIGHT);
              setVolume(nextVal, true);
            }
          }
        },
        onPanResponderMove: (_: GestureResponderEvent, gestureState: PanResponderGestureState) => {
          clearAutoCloseTimer();
          const delta = -gestureState.dy / TRACK_HEIGHT;
          const nextVal = clamp01(initialVolumeRef.current + delta);

          if (nextVal !== volumeRef.current) {
            setVolume(nextVal, true);

            if (nextVal >= 1 && reachedBoundaryRef.current !== 'max') {
              reachedBoundaryRef.current = 'max';
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            } else if (nextVal <= 0 && reachedBoundaryRef.current !== 'min') {
              reachedBoundaryRef.current = 'min';
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            } else if (nextVal > 0 && nextVal < 1) {
              reachedBoundaryRef.current = null;
            }
          }
        },
        onPanResponderRelease: () => {
          resetAutoCloseTimer();
        },
        onPanResponderTerminate: () => {
          resetAutoCloseTimer();
        },
      }),
    [clearAutoCloseTimer, resetAutoCloseTimer, setVolume]
  );

  const getVolumeIconName = () => {
    if (isMuted || volume === 0) return 'volume-mute';
    if (volume < 0.5) return 'volume-medium';
    return 'volume-high';
  };

  const volumePercent = Math.round(volume * 100);

  const buttonIconColor = isSliderOpen
    ? ACCENT_COLORS.sky.primary
    : isMuted
    ? ACCENT_COLORS.rose.primary
    : '#e4e4e7';

  return (
    <View style={[styles.wrapper, style]}>
      {isRendered && (
        <Animated.View
          style={[
            styles.popoverCapsule,
            {
              opacity: popoverAnim,
              transform: [
                {
                  scale: popoverAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.82, 1],
                  }),
                },
                {
                  translateY: popoverAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12, 0],
                  }),
                },
              ],
            },
          ]}
          {...panResponder.panHandlers}
        >
          <View style={styles.percentContainer}>
            <Text style={styles.percentText} numberOfLines={1}>
              {volumePercent}%
            </Text>
          </View>

          <View style={styles.trackContainer}>
            <View style={styles.trackBackground}>
              <View
                style={[
                  styles.trackFill,
                  {
                    height: `${volumePercent}%`,
                    backgroundColor: isMuted
                      ? '#71717a'
                      : ACCENT_COLORS.sky.primary,
                  },
                ]}
              />
            </View>

            <View
              style={[
                styles.trackThumb,
                {
                  bottom: Math.max(0, Math.min(TRACK_HEIGHT - 12, volume * TRACK_HEIGHT - 6)),
                },
              ]}
            />
          </View>

          <TouchableOpacity
            style={styles.popoverMuteBtn}
            onPress={toggleMute}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={isMuted ? "음소거 해제" : "음소거"}
          >
            <MaterialCommunityIcons
              name={getVolumeIconName()}
              size={16}
              color="#e4e4e7"
            />
          </TouchableOpacity>
        </Animated.View>
      )}

      <TouchableOpacity
        style={[
          styles.triggerBtn,
          {
            width: buttonSize,
            height: buttonSize,
            borderRadius: Math.round(buttonSize / 2),
            borderColor: isSliderOpen ? ACCENT_COLORS.sky.primary : 'transparent',
          },
        ]}
        onPress={toggleSlider}
        onLongPress={toggleMute}
        delayLongPress={350}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`볼륨 ${volumePercent}%, 누르면 볼륨 조절 슬라이더 표시`}
      >
        <MaterialCommunityIcons
          name={getVolumeIconName()}
          size={Math.round(buttonSize * 0.52)}
          color={buttonIconColor}
        />
      </TouchableOpacity>
    </View>
  );
});

PlayerVolumeQuickButton.displayName = 'PlayerVolumeQuickButton';

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  triggerBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  popoverCapsule: {
    position: 'absolute',
    bottom: 50,
    width: 44,
    height: 154,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(20, 20, 24, 0.96)',
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 12,
    zIndex: 10000,
  },
  percentContainer: {
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  percentText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  trackContainer: {
    height: TRACK_HEIGHT,
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  trackBackground: {
    width: 6,
    height: TRACK_HEIGHT,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  trackFill: {
    width: '100%',
    borderRadius: 3,
  },
  trackThumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(0, 0, 0, 0.25)',
    backgroundColor: '#ffffff',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 3,
  },
  popoverMuteBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
