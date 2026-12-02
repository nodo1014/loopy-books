import React, { useRef, useState } from 'react';
import {
  View,
  PanResponder,
  StyleSheet,
  LayoutChangeEvent,
  StyleProp,
  ViewStyle
} from 'react-native';
import { ACCENT_COLORS } from '../theme/tokens';

interface SeekBarProps {
  /** 0..1 current playback progress */
  progress: number;
  /** Called on tap / drag release with the selected ratio (0..1) */
  onSeek: (ratio: number) => void;
  /** ⭐️ 드래그 중 실시간 비율 업데이트 (0..1) */
  onSeeking?: (ratio: number) => void;
  style?: StyleProp<ViewStyle>;
  /** Height of the touch target (default 24). */
  height?: number;
  trackHeight?: number;
  thumbSize?: number;
  trackColor?: string;
  fillColor?: string;
  thumbColor?: string;
  showThumb?: boolean;
  /** ⭐️ A-B 반복 구간 비율 (0..1) */
  abRange?: {
    startRatio: number;
    endRatio?: number | null;
  } | null;
  /** ⭐️ 트랙마크 지점 비율 배열 (0..1) - 수직 틱 마커 렌더링용 */
  trackmarkRatios?: number[];
  /** ⭐️ 트랙마크 마커 색상 (기본: 은은한 네온 스카이) */
  trackmarkColor?: string;
  /** ⭐️ 트랙마크 마커 기본 너비 */
  trackmarkWidth?: number;
  /** ⭐️ 트랙마크 마커 기본 높이 */
  trackmarkHeight?: number;
  /** ⭐️ 트랙마크 마커 기본 투명도 */
  trackmarkOpacity?: number;
  /** ⭐️ 트랙마크 마커 스냅 시 너비 */
  trackmarkSnappedWidth?: number;
  /** ⭐️ 트랙마크 마커 스냅 시 높이 */
  trackmarkSnappedHeight?: number;
}

const HIT_HEIGHT = 24;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/**
 * A small, dependency-free draggable progress/seek bar.
 * The fill and thumb follow the finger while dragging; the actual seek is
 * committed once on release (tap-to-seek also works).
 */
export const SeekBar: React.FC<SeekBarProps> = React.memo(({
  progress,
  onSeek,
  onSeeking,
  style,
  height = HIT_HEIGHT,
  trackHeight = 4,
  thumbSize = 12,
  trackColor = 'rgba(255,255,255,0.18)',
  fillColor = '#8e8e93',
  thumbColor = '#ffffff',
  showThumb = true,
  abRange = null,
  trackmarkRatios,
  trackmarkColor = ACCENT_COLORS.sky.primary,
  trackmarkWidth = 1.2,
  trackmarkHeight,
  trackmarkOpacity = 0.75,
  trackmarkSnappedWidth,
  trackmarkSnappedHeight
}) => {
  const [width, setWidth] = useState(0);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [snappedRatio, setSnappedRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const widthRef = useRef(0);
  const startRatioRef = useRef(0);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;

  const onSeekingRef = useRef(onSeeking);
  onSeekingRef.current = onSeeking;

  const trackmarkRatiosRef = useRef(trackmarkRatios);
  trackmarkRatiosRef.current = trackmarkRatios;
  const lastSnappedRatioRef = useRef<number | null>(null);

  // ⭐️ 탐색 완료 후 실제 재생 헤드가 도달할 때까지 썸(Thumb) 위치를 고정하여 역행(Snap-to-0) 방지
  React.useEffect(() => {
    if (dragRatio !== null && !isDragging) {
      if (Math.abs(progress - dragRatio) < 0.02) {
        setDragRatio(null);
      }
    }
  }, [progress, dragRatio, isDragging]);

  React.useEffect(() => {
    if (dragRatio !== null && !isDragging) {
      const timer = setTimeout(() => setDragRatio(null), 2500);
      return () => clearTimeout(timer);
    }
  }, [dragRatio, isDragging]);

  // ⭐️ Sticky Snap Helper with Magnetic Detent (자석처럼 착 달라붙는 흡착 및 탈출 저항)
  const SNAP_CAPTURE_PX = 14; // 흡착 진입 거리 (14px)
  const SNAP_RELEASE_PX = 20; // 흡착 탈출 거리 (20px)

  const getSnappedRatio = (rawRatio: number, barWidth: number): number => {
    const list = trackmarkRatiosRef.current;
    if (!list || list.length === 0 || barWidth <= 0) {
      if (lastSnappedRatioRef.current !== null) {
        lastSnappedRatioRef.current = null;
        setSnappedRatio(null);
      }
      return rawRatio;
    }

    const currentSnapped = lastSnappedRatioRef.current;

    // 1. 이미 스냅된 상태인 경우: 탈출 임계값 이상 벗어나야 해제 (자석 저항감)
    if (currentSnapped !== null) {
      const distFromSnapped = Math.abs(rawRatio - currentSnapped) * barWidth;
      if (distFromSnapped < SNAP_RELEASE_PX) {
        return currentSnapped;
      }
      // 탈출
      lastSnappedRatioRef.current = null;
      setSnappedRatio(null);
    }

    // 2. 새 스냅 진입 검사
    const captureDistRatio = SNAP_CAPTURE_PX / barWidth;
    for (const tmRatio of list) {
      const clampedTm = clamp01(tmRatio);
      if (Math.abs(rawRatio - clampedTm) <= captureDistRatio) {
        lastSnappedRatioRef.current = clampedTm;
        setSnappedRatio(clampedTm);
        return clampedTm;
      }
    }

    lastSnappedRatioRef.current = null;
    setSnappedRatio(null);
    return rawRatio;
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    widthRef.current = nextWidth;
    setWidth(nextWidth);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const barWidth = widthRef.current;
        if (barWidth <= 0) return;

        const rawRatio = clamp01(event.nativeEvent.locationX / barWidth);
        const snapped = getSnappedRatio(rawRatio, barWidth);
        startRatioRef.current = rawRatio;
        setDragRatio(snapped);
        setIsDragging(true);
        if (onSeekingRef.current) {
          onSeekingRef.current(snapped);
        }
      },
      onPanResponderMove: (_event, gesture) => {
        const barWidth = widthRef.current;
        if (barWidth <= 0) return;

        const rawRatio = clamp01(startRatioRef.current + gesture.dx / barWidth);
        const snapped = getSnappedRatio(rawRatio, barWidth);
        setDragRatio(snapped);
        if (onSeekingRef.current) {
          onSeekingRef.current(snapped);
        }
      },
      onPanResponderRelease: (_event, gesture) => {
        const barWidth = widthRef.current;
        const rawRatio =
          barWidth > 0
            ? clamp01(startRatioRef.current + gesture.dx / barWidth)
            : null;
        const finalRatio = rawRatio !== null ? getSnappedRatio(rawRatio, barWidth) : null;

        setIsDragging(false);
        setDragRatio(finalRatio);
        setSnappedRatio(null);
        lastSnappedRatioRef.current = null;

        if (finalRatio !== null) {
          onSeekRef.current(finalRatio);
        }
      },
      onPanResponderTerminate: () => {
        setIsDragging(false);
        setDragRatio(null);
        setSnappedRatio(null);
        lastSnappedRatioRef.current = null;
      }
    })
  ).current;

  const ratio = clamp01(dragRatio ?? progress);
  const thumbLeft = width > 0 ? ratio * Math.max(0, width - thumbSize) : 0;

  const aRatio = abRange && abRange.startRatio !== undefined && abRange.startRatio !== null
    ? clamp01(abRange.startRatio)
    : null;
  const hasB = abRange && abRange.endRatio !== undefined && abRange.endRatio !== null;
  const bRatio = hasB ? clamp01(abRange!.endRatio!) : null;

  return (
    <View
      {...panResponder.panHandlers}
      onLayout={handleLayout}
      style={[styles.container, { height }, style]}
      accessible
      accessibilityRole="adjustable"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
      accessibilityActions={[
        { name: 'increment', label: '앞으로' },
        { name: 'decrement', label: '뒤로' }
      ]}
      onAccessibilityAction={(event) => {
        const step = 0.05;
        if (event.nativeEvent.actionName === 'increment') {
          onSeek(clamp01(ratio + step));
        } else if (event.nativeEvent.actionName === 'decrement') {
          onSeek(clamp01(ratio - step));
        }
      }}
    >
      <View
        pointerEvents="none"
        style={[
          styles.track,
          {
            height: trackHeight,
            borderRadius: trackHeight / 2,
            backgroundColor: trackColor
          }
        ]}
      >
        {/* ⭐️ A-B 반복 활성 구간 하이라이트 바 (네온 하늘색 계열 통일) */}
        {aRatio !== null && bRatio !== null && (
          <View
            style={{
              position: 'absolute',
              left: `${Math.min(aRatio, bRatio) * 100}%`,
              width: `${Math.abs(bRatio - aRatio) * 100}%`,
              height: trackHeight,
              backgroundColor: ACCENT_COLORS.sky.border,
              zIndex: 1
            }}
          />
        )}
        <View
          style={{
            width: `${ratio * 100}%`,
            height: trackHeight,
            borderRadius: trackHeight / 2,
            backgroundColor: fillColor
          }}
        />
      </View>

      {showThumb && (
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: thumbSize,
              height: thumbSize,
              borderRadius: thumbSize / 2,
              backgroundColor: thumbColor,
              left: thumbLeft,
              top: (height - thumbSize) / 2,
              transform: [{ scale: isDragging ? 1.25 : 1 }],
              zIndex: 6
            },
            snappedRatio !== null && styles.thumbSnapped
          ]}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    height: HIT_HEIGHT,
    justifyContent: 'center',
    position: 'relative'
  },
  track: {
    width: '100%',
    overflow: 'hidden',
    position: 'relative'
  },
  thumb: {
    position: 'absolute',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.35,
    shadowRadius: 2,
    elevation: 2
  },
  thumbSnapped: {
    borderWidth: 2,
    borderColor: '#ffffff',
    shadowColor: '#ff3b30',
    shadowOpacity: 0.8,
    shadowRadius: 5
  }
});

SeekBar.displayName = 'SeekBar';
