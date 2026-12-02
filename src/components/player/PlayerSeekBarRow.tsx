import React, { useRef, useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  StyleSheet
} from 'react-native';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { SeekBar } from '../SeekBar';
import { formatTime } from '../../data/videos';
import { ACCENT_COLORS } from '../../theme/tokens';
import { usePlayerContext, usePlayerTime } from './PlayerContext';

export interface PlayerSeekBarRowProps {
  visible?: boolean;
  onToggleFullscreen?: () => void;
}

export const PlayerSeekBarRow: React.FC<PlayerSeekBarRowProps> = React.memo(({
  visible = true,
  onToggleFullscreen,
}) => {
  const {
    pointA,
    pointB,
    loopMode,
    remainingLoops,
    onCycleLoopMode,
    onResetLoopMode,
    onSeekToTime,
    playerControlDeckTheme,
  } = usePlayerContext();

  const isMinimal = playerControlDeckTheme === 'minimal';

  const { currentTime, duration } = usePlayerTime();

  const [seekingRatio, setSeekingRatio] = useState<number | null>(null);
  const isSeekingActiveRef = useRef<boolean>(false);

  // ⭐️ 루프 횟수 변경 시 캡슐 바운스 펄스 애니메이션
  const [loopPulseAnim] = useState(() => new Animated.Value(1));
  const prevRemainingRef = useRef<number | undefined>(remainingLoops);

  useEffect(() => {
    if (
      typeof remainingLoops === 'number' &&
      remainingLoops > 0 &&
      prevRemainingRef.current !== undefined &&
      prevRemainingRef.current !== remainingLoops
    ) {
      Animated.sequence([
        Animated.timing(loopPulseAnim, {
          toValue: 1.18,
          duration: 90,
          useNativeDriver: true
        }),
        Animated.spring(loopPulseAnim, {
          toValue: 1,
          tension: 180,
          friction: 10,
          useNativeDriver: true
        })
      ]).start();
    }
    prevRemainingRef.current = remainingLoops;
  }, [remainingLoops, loopPulseAnim]);

  const progressRatio = useMemo(() => {
    return duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  }, [currentTime, duration]);

  // ⭐️ 탐색 완료 후 실제 비디오 재생 위치가 도달할 때까지 표시 시간 및 썸 위치 고정 (Snap-to-0 방지)
  useEffect(() => {
    if (seekingRatio !== null && !isSeekingActiveRef.current) {
      if (Math.abs(progressRatio - seekingRatio) < 0.02) {
        setSeekingRatio(null);
      }
    }
  }, [progressRatio, seekingRatio]);

  useEffect(() => {
    if (seekingRatio !== null && !isSeekingActiveRef.current) {
      const timer = setTimeout(() => {
        setSeekingRatio(null);
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [seekingRatio]);

  const handleSeekRatio = useCallback((ratio: number) => {
    if (onSeekToTime && duration > 0) {
      onSeekToTime(ratio * duration);
    }
  }, [onSeekToTime, duration]);

  const abRange = useMemo(() => {
    if (pointA === null || pointA === undefined || duration <= 0) return null;
    return {
      startRatio: pointA / duration,
      endRatio: pointB !== null && pointB !== undefined ? pointB / duration : null
    };
  }, [pointA, pointB, duration]);

  if (!visible) return null;

  const displayTime = seekingRatio !== null ? seekingRatio * duration : currentTime;

  // ⭐️ 곡 반복 모드 버튼 (전체 ↔ 1곡 ↔ 셔플) - 오른손 기준 우측 고정 배치
  const loopModeButton = (
    <Animated.View style={[styles.playbarLoopContainer, { transform: [{ scale: loopPulseAnim }] }]}>
      <TouchableOpacity
        style={styles.playbarLoopBtn}
        onPress={onCycleLoopMode}
        onLongPress={onResetLoopMode}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`곡 반복 모드: ${loopMode === 'all' ? '전체 순차 재생' : loopMode === '100x' ? '1곡 반복 재생' : '셔플 재생'}`}
      >
        {loopMode === 'all' ? (
          <View style={styles.loopModeRow}>
            <Ionicons name="arrow-forward" size={13} color="#ffffff" style={{ marginRight: 2 }} />
            <Text style={styles.loopModeAllText}>ALL</Text>
          </View>
        ) : loopMode === '100x' ? (
          <View style={styles.loopModeRow}>
            <MaterialCommunityIcons
              name="repeat-once"
              size={23}
              color={ACCENT_COLORS.sky.primary}
            />
          </View>
        ) : (
          <View style={styles.loopModeRow}>
            <MaterialCommunityIcons
              name="shuffle"
              size={21}
              color={ACCENT_COLORS.amber.primary}
            />
          </View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );

  // ⭐️ 재생 슬라이더 영역은 왼손/오른손 스위치와 무관하게 항상 오른손 기준(기본값) 레이아웃으로 고정:
  // [현재시간][SeekBar][총길이][반복버튼]
  // 손잡이(handedness) 모드 변경 시에도 슬라이더 시작 지점과 진행 바가 좌우로 요동치지 않고 안정적으로 유지된다.
  return (
    <Animated.View
      style={[
        styles.timeRow,
        !isMinimal && styles.timeRowSpacious,
      ]}
    >
      {/* 1. 현재 재생 시간 */}
      <Text style={styles.timeValCurrent}>
        {formatTime(displayTime)}
      </Text>

      {/* 2. 인터랙티브 탐색바 (Seekbar) - flex: 1 로 남은 공간 전체 사용 */}
      <SeekBar
        progress={seekingRatio !== null ? seekingRatio : progressRatio}
        onSeek={(r) => {
          isSeekingActiveRef.current = false;
          setSeekingRatio(r);
          handleSeekRatio(r);
        }}
        onSeeking={(r) => {
          isSeekingActiveRef.current = true;
          setSeekingRatio(r);
        }}
        style={styles.timeSeek}
        trackHeight={4}
        thumbSize={12}
        fillColor="#8e8e93"
        abRange={abRange}
      />

      {/* 3. 총 영상 길이 */}
      <Text style={styles.timeValDuration}>
        {formatTime(duration)}
      </Text>

      {/* 4. 곡 반복 모드 버튼 (오른손 기준 우측 고정) */}
      {loopModeButton}
    </Animated.View>
  );
});

PlayerSeekBarRow.displayName = 'PlayerSeekBarRow';

const styles = StyleSheet.create({
  timeRow: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8,
    zIndex: 10
  },
  timeRowSpacious: {
    height: 44,
    marginVertical: 4
  },
  timeValCurrent: {
    fontSize: 12,
    color: '#e4e4e7',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 38
  },
  timeValDuration: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.45)',
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    minWidth: 38
  },
  timeSeek: {
    flex: 1
  },
  playbarLoopContainer: {
    width: 52,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playbarLoopBtn: {
    width: 52,
    height: 32,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center'
  },
  loopModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  loopModeAllText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  playbarFullscreenBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
