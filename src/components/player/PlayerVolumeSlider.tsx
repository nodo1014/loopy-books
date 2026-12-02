import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { Volume1, Volume2, VolumeX } from 'lucide-react-native';
import type { PlayerVolumeSliderProps } from './types';

const FINE_VOLUME_THRESHOLD = 0.1;
const FINE_VOLUME_STEP = 0.02;
const NORMAL_VOLUME_STEP = 0.1;

function roundVol(v: number): number {
  return Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
}

export function stepVolumeDown(current: number): number {
  const v = Math.min(1, Math.max(0, current));
  if (v <= 0.005) return 0;
  if (v <= FINE_VOLUME_THRESHOLD + 0.001) {
    return roundVol(Math.max(0, v - FINE_VOLUME_STEP));
  }
  return roundVol(Math.max(FINE_VOLUME_THRESHOLD, v - NORMAL_VOLUME_STEP));
}

export function stepVolumeUp(current: number): number {
  const v = Math.min(1, Math.max(0, current));
  if (v < FINE_VOLUME_THRESHOLD - 0.001) {
    return roundVol(Math.min(FINE_VOLUME_THRESHOLD, v + FINE_VOLUME_STEP));
  }
  return roundVol(Math.min(1, v + NORMAL_VOLUME_STEP));
}

export const PlayerVolumeSlider = React.memo(function PlayerVolumeSlider({
  volume,
  colors,
  onChangeVolume,
}: PlayerVolumeSliderProps) {
  const [trackWidth, setTrackWidth] = useState(260);
  const [isDragging, setIsDragging] = useState(false);

  const trackWidthRef = useRef(trackWidth);
  const onChangeVolumeRef = useRef(onChangeVolume);
  const startXRef = useRef(0);
  const lastNonZeroVolRef = useRef(volume > 0.01 ? volume : 1.0);

  useLayoutEffect(() => {
    trackWidthRef.current = trackWidth;
    onChangeVolumeRef.current = onChangeVolume;
    if (volume > 0.01) {
      lastNonZeroVolRef.current = volume;
    }
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) >= Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const w = trackWidthRef.current;
          if (w <= 0) return;
          setIsDragging(true);
          const x = Math.min(w, Math.max(0, evt.nativeEvent.locationX));
          startXRef.current = x;
          onChangeVolumeRef.current(x / w);
        },
        onPanResponderMove: (_, g) => {
          const w = trackWidthRef.current;
          if (w <= 0) return;
          const x = Math.min(w, Math.max(0, startXRef.current + g.dx));
          onChangeVolumeRef.current(x / w);
        },
        onPanResponderRelease: () => {
          setIsDragging(false);
        },
        onPanResponderTerminate: () => {
          setIsDragging(false);
        },
      }),
    []
  );

  const clamped = Math.min(1, Math.max(0, volume));
  const pct = clamped * 100;
  const isMuted = clamped <= 0.005;
  const activeFillColor = isDragging ? colors.brandAccent : colors.textSecondary;
  const activeThumbColor = isDragging ? colors.brandAccent : colors.textPrimary;

  const handleToggleMute = () => {
    if (isMuted) {
      onChangeVolume(lastNonZeroVolRef.current > 0.01 ? lastNonZeroVolRef.current : 0.7);
    } else {
      lastNonZeroVolRef.current = clamped;
      onChangeVolume(0);
    }
  };

  return (
    <View
      style={styles.row}
      accessibilityRole="adjustable"
      accessibilityLabel="음량 조절"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
    >
      <Pressable
        onPress={() => onChangeVolume(stepVolumeDown(clamped))}
        onLongPress={handleToggleMute}
        hitSlop={8}
        style={styles.iconBtn}
        accessibilityLabel="음량 줄이기 (길게 눌러 음소거)"
      >
        {isMuted ? (
          <VolumeX size={16} color={colors.textSecondary} />
        ) : (
          <Volume1 size={16} color={colors.textSecondary} />
        )}
      </Pressable>

      <View
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && Math.abs(w - trackWidth) > 1) {
            trackWidthRef.current = w;
            setTrackWidth(w);
          }
        }}
        {...panResponder.panHandlers}
        style={styles.touchArea}
      >
        <View
          pointerEvents="none"
          style={[
            styles.track,
            isDragging && styles.trackActive,
            { backgroundColor: colors.bgGrouped },
          ]}
        >
          <View
            pointerEvents="none"
            style={[
              styles.trackFill,
              {
                width: `${pct}%`,
                backgroundColor: activeFillColor,
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              isDragging && styles.thumbActive,
              {
                left: `${pct}%`,
                backgroundColor: activeThumbColor,
              },
            ]}
          />
        </View>
      </View>

      <Pressable
        onPress={() => onChangeVolume(stepVolumeUp(clamped))}
        hitSlop={8}
        style={styles.iconBtn}
        accessibilityLabel="음량 높이기"
      >
        <Volume2
          size={16}
          color={clamped >= 0.995 ? colors.textPrimary : colors.textSecondary}
        />
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 6,
    height: 28,
  },
  iconBtn: {
    width: 24,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  touchArea: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
  },
  track: {
    height: 4,
    borderRadius: 2,
    position: 'relative',
    justifyContent: 'center',
  },
  trackActive: {
    height: 6,
    borderRadius: 3,
  },
  trackFill: {
    height: '100%',
    borderRadius: 3,
  },
  thumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
    elevation: 3,
  },
  thumbActive: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    marginLeft: -7.5,
  },
});
