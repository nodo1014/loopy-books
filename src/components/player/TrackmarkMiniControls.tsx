import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ACCENT_COLORS } from '../../theme/tokens';
import { formatTime } from '../../data/videos';
import { formatTrackmarkRange } from '../../core/trackmarkTimeUtils';
import { SeekBar } from '../SeekBar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trackmark, PlayerLoopMode, RepeatMode } from '../../types';
import { PlayerPlaylistMiniButtonRow } from './PlayerPlaylistMiniButtonRow';

export interface TrackmarkMiniControlsProps {
  trackmarks: Trackmark[];
  currentIndex: number;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  loopMode?: PlayerLoopMode;
  onCycleLoopMode?: () => void;
  repeatMode?: RepeatMode;
  onToggleRepeat?: () => void;
  isAbActive?: boolean;
  pointA?: number | null;
  pointB?: number | null;
  speed?: number;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSelectTrackmark: (tm: Trackmark) => void;
  onToggleTrackmarkAbLoop?: (start: number, end: number) => void;
  onCycleSpeed?: () => void;
  onPrevSentence?: () => void;
  onNextSentence?: () => void;
  onPrevStepLongPress?: () => void;
  onPrevStepPressOut?: () => void;
  onNextStepLongPress?: () => void;
  onNextStepPressOut?: () => void;
  onPlayBtnLongPress?: () => void;
  onPlayBtnPressOut?: () => void;
  hasSegments?: boolean;
  mediaSeekSeconds?: number;
}

const REWIND_THRESHOLD_SECONDS = 0.8;

export const TrackmarkMiniControls: React.FC<TrackmarkMiniControlsProps> = React.memo(({
  trackmarks,
  currentIndex,
  currentTime,
  duration,
  isPlaying,
  loopMode = 'all',
  onCycleLoopMode,
  repeatMode = 'off',
  onToggleRepeat,
  isAbActive = false,
  pointA = null,
  pointB = null,
  onTogglePlay,
  onSeek,
  onSelectTrackmark,
  onToggleTrackmarkAbLoop,
  onPrevSentence,
  onNextSentence,
  onPrevStepLongPress,
  onPrevStepPressOut,
  onNextStepLongPress,
  onNextStepPressOut,
  onPlayBtnLongPress,
  onPlayBtnPressOut,
  hasSegments = true,
  mediaSeekSeconds = 3,
}) => {
  const [seekingRatio, setSeekingRatio] = useState<number | null>(null);
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 8);

  const totalCount = trackmarks.length;
  const currentTm = trackmarks[currentIndex];

  // ⭐️ 현재 트랙마크의 구간 (start ~ end) 계산
  const { start, end, trackmarkDuration } = useMemo(() => {
    if (!currentTm) {
      return { start: 0, end: Math.max(1, duration), trackmarkDuration: Math.max(1, duration) };
    }
    const s = currentTm.time;
    const nextTm = trackmarks[currentIndex + 1];
    const e = nextTm ? nextTm.time : (duration > s ? duration : s + 30);
    return { start: s, end: e, trackmarkDuration: Math.max(0.5, e - s) };
  }, [currentTm, trackmarks, currentIndex, duration]);

  // ⭐️ 트랙마크 전용 돋보기 슬라이더 (사용자 선호: 트랙마크 구간 내 상대 시간 스크러빙)
  const effectiveCurrentTime = seekingRatio !== null ? start + seekingRatio * trackmarkDuration : currentTime;
  const clampedElapsed = Math.max(0, Math.min(trackmarkDuration, effectiveCurrentTime - start));
  const progressRatio = trackmarkDuration > 0 ? Math.min(1, Math.max(0, clampedElapsed / trackmarkDuration)) : 0;

  // ⭐️ 현재 트랙마크가 구간 반복(A-B) 중인지 판정
  const isLoopActive = Boolean(
    isAbActive &&
    pointA !== null &&
    pointB !== null &&
    Math.abs(pointA - start) < 0.5 &&
    Math.abs(pointB - end) < 0.5
  );

  const isFirstTrack = currentIndex <= 0;
  const isLastTrack = currentIndex >= totalCount - 1;

  // ⭐️ 이전 트랙마크 이동 (0.8초 쓰레숄드 적용: 현재 구간 처음 ↔ 이전 구간)
  const handlePrevTrackmark = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (currentTime - start > REWIND_THRESHOLD_SECONDS) {
      onSeek(start);
    } else if (currentIndex > 0) {
      const prevTm = trackmarks[currentIndex - 1];
      if (prevTm) onSelectTrackmark(prevTm);
    } else if (trackmarks.length > 0) {
      onSelectTrackmark(trackmarks[trackmarks.length - 1]);
    } else {
      onSeek(start);
    }
  };

  // ⭐️ 다음 트랙마크 이동 (규칙 2: 다음 이동에는 어떠한 쓰레숄드도 절대 없이 즉시 점프)
  const handleNextTrackmark = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const nextTm = trackmarks[currentIndex + 1];
    if (nextTm) {
      onSelectTrackmark(nextTm);
    } else if (trackmarks.length > 0) {
      onSelectTrackmark(trackmarks[0]);
    }
  };

  return (
    <View style={[styles.container, { paddingBottom: bottomPadding }]}>
      {/* ── 0행: 트랙마크 라벨 & 정보 ── */}
      {currentTm && (
        <View style={styles.trackInfoRow}>
          <View style={styles.badgeWrap}>
            <Text style={styles.badgeText}>{`${currentIndex + 1}/${totalCount}`}</Text>
          </View>
          <Text style={styles.trackTitle} numberOfLines={1}>
            {currentTm.text || formatTrackmarkRange(start, end)}
          </Text>
          {isLoopActive && (
            <View style={styles.loopingTag}>
              <Text style={styles.loopingTagText}>구간 반복 중</Text>
            </View>
          )}
        </View>
      )}

      {/* ── 1행: 트랙마크 시그니처 붉은색(Rose) 돋보기 슬라이더 (start ~ end 확대 탐색) ── */}
      <View style={styles.sliderRow}>
        <Text style={styles.timeText}>
          {formatTime(effectiveCurrentTime)}
        </Text>

        <View style={styles.sliderWrap}>
          <SeekBar
            progress={progressRatio}
            onSeeking={(ratio) => {
              setSeekingRatio(ratio);
            }}
            onSeek={(ratio) => {
              setSeekingRatio(null);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onSeek(start + ratio * trackmarkDuration);
            }}
            height={28}
            trackHeight={3}
            thumbSize={11}
            fillColor={ACCENT_COLORS.rose.primary}
            trackColor="rgba(255, 255, 255, 0.18)"
            thumbColor="#ffffff"
            style={styles.seekBar}
          />
        </View>

        <Text style={styles.timeText}>
          {formatTime(end)}
        </Text>
      </View>

      {/* ── 2행: 7개 컨트롤 버튼 (롱프레스 0.8x/1.5x/2.0x 및 정규 조작감 일치) ── */}
      <PlayerPlaylistMiniButtonRow
        loopMode={loopMode}
        onCycleLoopMode={onCycleLoopMode}
        isFirstTrack={isFirstTrack}
        onPlayPreviousTrack={handlePrevTrackmark}
        hasSegments={hasSegments}
        mediaSeekSeconds={mediaSeekSeconds}
        onPrevSectionOrStart={onPrevSentence || (() => onSeek(Math.max(start, currentTime - mediaSeekSeconds)))}
        onPrevStepLongPress={onPrevStepLongPress}
        onPrevStepPressOut={onPrevStepPressOut}
        isPlaying={isPlaying}
        onTogglePlay={onTogglePlay}
        onPlayBtnLongPress={onPlayBtnLongPress}
        onPlayBtnPressOut={onPlayBtnPressOut}
        onNextSentence={onNextSentence || (() => onSeek(Math.min(end, currentTime + mediaSeekSeconds)))}
        onNextStepLongPress={onNextStepLongPress}
        onNextStepPressOut={onNextStepPressOut}
        isLastTrack={isLastTrack}
        onPlayNextTrack={handleNextTrackmark}
        repeatMode={repeatMode}
        onToggleRepeat={onToggleRepeat || (() => onToggleTrackmarkAbLoop?.(start, end))}
      />
    </View>
  );
});

TrackmarkMiniControls.displayName = 'TrackmarkMiniControls';

const styles = StyleSheet.create({
  container: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    backgroundColor: '#1b1c21',
    marginHorizontal: -16,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  trackInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  badgeWrap: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 0.5,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  badgeText: {
    color: ACCENT_COLORS.rose.primary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  trackTitle: {
    flex: 1,
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  loopingTag: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 0.5,
    borderColor: 'rgba(239, 68, 68, 0.5)',
  },
  loopingTagText: {
    color: ACCENT_COLORS.rose.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 28,
    marginBottom: 2,
  },
  sliderWrap: {
    flex: 1,
    marginHorizontal: 8,
  },
  seekBar: {
    width: '100%',
  },
  timeText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
    minWidth: 42,
    textAlign: 'center',
  },
});
