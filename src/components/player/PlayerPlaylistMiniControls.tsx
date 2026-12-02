import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ACCENT_COLORS } from '../../theme/tokens';
import { formatTime } from '../../data/videos';
import { SeekBar } from '../SeekBar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlayerLoopMode, RepeatMode } from '../../types';
import { PlayerPlaylistMiniButtonRow } from './PlayerPlaylistMiniButtonRow';

export interface PlayerPlaylistMiniControlsProps {
  currentIndex: number;
  totalCount: number;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onPrevSectionOrStart: () => void;
  onNextSentence: () => void;
  onPlayPreviousTrack: () => void;
  onPlayNextTrack: () => void;
  onPrevStepLongPress?: () => void;
  onPrevStepPressOut?: () => void;
  onNextStepLongPress?: () => void;
  onNextStepPressOut?: () => void;
  onPlayBtnLongPress?: () => void;
  onPlayBtnPressOut?: () => void;
  loopMode?: PlayerLoopMode;
  onCycleLoopMode?: () => void;
  repeatMode?: RepeatMode;
  onToggleRepeat?: () => void;
  hasSegments?: boolean;
  mediaSeekSeconds?: number;
}

export const PlayerPlaylistMiniControls: React.FC<PlayerPlaylistMiniControlsProps> = React.memo(({
  currentIndex,
  totalCount,
  currentTime,
  duration,
  isPlaying,
  onTogglePlay,
  onSeek,
  onPrevSectionOrStart,
  onNextSentence,
  onPlayPreviousTrack,
  onPlayNextTrack,
  onPrevStepLongPress,
  onPrevStepPressOut,
  onNextStepLongPress,
  onNextStepPressOut,
  onPlayBtnLongPress,
  onPlayBtnPressOut,
  loopMode = 'all',
  onCycleLoopMode,
  repeatMode = 'off',
  onToggleRepeat,
  hasSegments = true,
  mediaSeekSeconds = 3,
}) => {
  const [seekingRatio, setSeekingRatio] = useState<number | null>(null);
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 8);

  const safeDuration = duration > 0 ? duration : 1;
  const displayTime = seekingRatio !== null ? seekingRatio * safeDuration : currentTime;
  const currentRatio = safeDuration > 0 ? Math.min(1, Math.max(0, displayTime / safeDuration)) : 0;

  const isFirstTrack = currentIndex <= 0;
  const isLastTrack = currentIndex >= totalCount - 1;

  return (
    <View style={[styles.container, { paddingBottom: bottomPadding }]}>
      {/* ── 1행: 재생 슬라이더 (현재 시간 + 터치/드래그 슬라이더 + 전체 시간) ── */}
      <View style={styles.sliderRow}>
        <Text style={styles.timeText}>
          {formatTime(displayTime)}
        </Text>

        <View style={styles.sliderWrap}>
          <SeekBar
            progress={currentRatio}
            onSeeking={(ratio) => {
              setSeekingRatio(ratio);
            }}
            onSeek={(ratio) => {
              setSeekingRatio(null);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onSeek(ratio * safeDuration);
            }}
            height={28}
            trackHeight={3}
            thumbSize={11}
            fillColor={ACCENT_COLORS.sky.primary}
            trackColor="rgba(255, 255, 255, 0.18)"
            thumbColor="#ffffff"
            style={styles.seekBar}
          />
        </View>

        <Text style={styles.timeText}>
          {formatTime(duration)}
        </Text>
      </View>

      {/* ── 2행: 7개 컨트롤 버튼 (재생순서 | |◀ | ⏪ | ▶/⏸ | ⏩ | ▶| | 구간반복) ── */}
      <PlayerPlaylistMiniButtonRow
        loopMode={loopMode}
        onCycleLoopMode={onCycleLoopMode}
        isFirstTrack={isFirstTrack}
        onPlayPreviousTrack={onPlayPreviousTrack}
        hasSegments={hasSegments}
        mediaSeekSeconds={mediaSeekSeconds}
        onPrevSectionOrStart={onPrevSectionOrStart}
        onPrevStepLongPress={onPrevStepLongPress}
        onPrevStepPressOut={onPrevStepPressOut}
        isPlaying={isPlaying}
        onTogglePlay={onTogglePlay}
        onPlayBtnLongPress={onPlayBtnLongPress}
        onPlayBtnPressOut={onPlayBtnPressOut}
        onNextSentence={onNextSentence}
        onNextStepLongPress={onNextStepLongPress}
        onNextStepPressOut={onNextStepPressOut}
        isLastTrack={isLastTrack}
        onPlayNextTrack={onPlayNextTrack}
        repeatMode={repeatMode}
        onToggleRepeat={onToggleRepeat}
      />
    </View>
  );
});

PlayerPlaylistMiniControls.displayName = 'PlayerPlaylistMiniControls';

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
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  sliderWrap: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
  },
  seekBar: {
    width: '100%',
    height: 28,
  },
  timeText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(235, 235, 245, 0.65)',
    fontVariant: ['tabular-nums'],
    minWidth: 32,
    textAlign: 'center',
  },
});
