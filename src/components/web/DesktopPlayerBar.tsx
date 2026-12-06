import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FileText, Maximize2, X } from 'lucide-react-native';
import { usePlayer } from '../../context/PlayerContext';
import { usePro } from '../../context/ProContext';
import { useTheme } from '../../context/ThemeContext';
import { FONTS, RADIUS, TYPOGRAPHY } from '../../theme/tokens';
import { decodeHtmlEntities } from '../../utils/cleanHtml';
import { RetryImage } from '../RetryImage';
import {
  NextActionBtn,
  NextEpisodeBtn,
  PlayCircleBtn,
  PrevActionBtn,
  PrevEpisodeBtn,
} from '../player/PlayerControlButtons';
import { PlayerProgressBar } from '../player/PlayerProgressBar';
import {
  PlaybackOrderBtn,
  RateSubBtn,
  SpeedCapsuleBtn,
  StudyModeSubBtn,
} from '../player/PlayerSubdeckButtons';
import { PlayerVolumeSlider } from '../player/PlayerVolumeSlider';
import { useHoldToBoostRate } from '../player/hooks/useHoldToBoostRate';
import { cyclePlaybackRate } from '../player/playerUtils';

interface DesktopPlayerBarProps {
  onExpand: () => void;
}

export function DesktopPlayerBar({ onExpand }: DesktopPlayerBarProps) {
  const { colors, isDark } = useTheme();
  const { isPro, openProGate } = usePro();
  const {
    currentEpisode,
    isPlaying,
    durationSec,
    rate,
    playbackRepeatMode,
    togglePlaybackRepeatMode,
    queue,
    queueIndex,
    playPreviousEpisode,
    playNextEpisode,
    quickLoopSec,
    skipForwardSec,
    volume,
    setVolume,
    abLoop,
    togglePlayPause,
    quickLoop,
    skipForward,
    prevAction,
    nextAction,
    seekTo,
    setPlaybackRate,
    dismissPlayer,
    studyModeEnabled,
    studyModeActive,
    toggleStudyMode,
    segments,
  } = usePlayer();

  const playPressHandlers = useHoldToBoostRate({
    rate,
    isPlaying,
    togglePlayPause,
    setPlaybackRate,
  });

  if (!currentEpisode) {
    return null;
  }

  const hasVadSegments = studyModeActive && segments.length > 0;
  const hoverBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(17,24,39,0.06)';

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.bgDock,
          borderTopColor: colors.borderSubtle,
        },
      ]}
    >
      {/* Left: Episode metadata */}
      <Pressable
        onPress={onExpand}
        style={({ pressed }) => [
          styles.leftMeta,
          { opacity: pressed ? 0.8 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`플레이어 열기: ${currentEpisode.title}`}
      >
        <RetryImage
          uri={currentEpisode.artworkUrl}
          style={[styles.artwork, { backgroundColor: colors.bgGrouped }]}
        />
        <View style={styles.metaText}>
          <Text
            style={[
              TYPOGRAPHY.subhead,
              styles.title,
              { color: colors.textPrimary },
            ]}
            numberOfLines={1}
          >
            {decodeHtmlEntities(currentEpisode.title)}
          </Text>
          <Text
            style={[
              TYPOGRAPHY.caption,
              styles.channel,
              { color: colors.textSecondary },
            ]}
            numberOfLines={1}
          >
            {decodeHtmlEntities(currentEpisode.channelTitle || '교재 MP3')}
          </Text>
        </View>
      </Pressable>

      {/* Center: Transport controls + progress bar */}
      <View style={styles.centerControls}>
        <View style={styles.transportRow}>
          {studyModeActive ? (
            <SpeedCapsuleBtn
              rate={rate}
              colors={colors}
              isDark={isDark}
              onCycleRate={() =>
                cyclePlaybackRate(rate, setPlaybackRate, studyModeActive)
              }
            />
          ) : (
            <RateSubBtn
              rate={rate}
              colors={colors}
              onCycleRate={() =>
                cyclePlaybackRate(rate, setPlaybackRate, studyModeActive)
              }
            />
          )}

          {!studyModeActive ? (
            <PrevEpisodeBtn
              canPlay={
                queue.length > 1 &&
                (playbackRepeatMode === 'all' || queueIndex > 0)
              }
              size={16}
              colors={colors}
              onPress={() => void playPreviousEpisode()}
            />
          ) : null}

          <PrevActionBtn
            hasVadSegments={hasVadSegments}
            quickLoopSec={quickLoopSec}
            skipIconSize={26}
            colors={colors}
            onPrev={() => void prevAction()}
            onQuickLoop={() => void quickLoop()}
          />

          <PlayCircleBtn
            isPlaying={isPlaying}
            size={42}
            colors={colors}
            playPressHandlers={playPressHandlers}
          />

          <NextActionBtn
            hasVadSegments={hasVadSegments}
            skipForwardSec={skipForwardSec}
            skipIconSize={26}
            colors={colors}
            onNext={() => void nextAction()}
            onSkipForward={() => void skipForward()}
            onFastSkip={() => void skipForward(60)}
          />

          {!studyModeActive ? (
            <NextEpisodeBtn
              canPlay={
                queue.length > 1 &&
                (playbackRepeatMode === 'all' || queueIndex < queue.length - 1)
              }
              size={16}
              colors={colors}
              onPress={() => void playNextEpisode()}
            />
          ) : null}

          {!studyModeActive ? (
            <PlaybackOrderBtn
              playbackRepeatMode={playbackRepeatMode}
              colors={colors}
              isDark={isDark}
              onTogglePlaybackRepeatMode={togglePlaybackRepeatMode}
            />
          ) : null}

          <StudyModeSubBtn
            studyModeActive={studyModeActive}
            studyModeEnabled={studyModeEnabled}
            isPro={isPro}
            colors={colors}
            onToggleStudyMode={toggleStudyMode}
            onOpenVadSettings={() =>
              openProGate(
                'Podcast Books Pro 집중모드',
                '집중모드에서는 반복 문장 파형 분석·제스처 조작, 0.7x 배속, 이북 정독 리더를 사용할 수 있습니다.'
              )
            }
          />
        </View>

        <View style={styles.progressWrap}>
          <PlayerProgressBar
            durationSec={durationSec}
            abLoop={abLoop}
            colors={colors}
            onSeek={(sec) => void seekTo(sec)}
          />
        </View>
      </View>

      {/* Right: Volume + Expand to full player/transcript + Close */}
      <View style={styles.rightActions}>
        <View style={styles.volumeWrap}>
          <PlayerVolumeSlider
            volume={volume}
            colors={colors}
            onChangeVolume={setVolume}
          />
        </View>

        <Pressable
          onPress={onExpand}
          style={(state) => {
            const hovered = Boolean((state as { hovered?: boolean }).hovered);
            return [
              styles.expandPill,
              {
                backgroundColor:
                  hovered || state.pressed ? hoverBg : colors.bgElevated,
                borderColor: colors.borderSubtle,
              },
            ];
          }}
          accessibilityRole="button"
          accessibilityLabel="스크립트 및 전체 플레이어 열기"
        >
          <FileText size={14} color={colors.textPrimary} />
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textPrimary, fontWeight: '600' },
            ]}
          >
            스크립트
          </Text>
          <Maximize2 size={12} color={colors.textSecondary} />
        </Pressable>

        <Pressable
          onPress={() => void dismissPlayer()}
          style={(state) => {
            const hovered = Boolean((state as { hovered?: boolean }).hovered);
            return [
              styles.dismissBtn,
              {
                backgroundColor:
                  hovered || state.pressed ? hoverBg : 'transparent',
              },
            ];
          }}
          accessibilityRole="button"
          accessibilityLabel="플레이어 닫기"
        >
          <X size={16} color={colors.textSecondary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    height: 88,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  leftMeta: {
    flex: 1,
    minWidth: 180,
    maxWidth: 320,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  artwork: {
    width: 52,
    height: 52,
    borderRadius: 10,
  },
  metaText: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontFamily: FONTS.semiBold,
    fontWeight: '600',
  },
  channel: {
    fontWeight: '500',
  },
  centerControls: {
    flex: 2,
    maxWidth: 560,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  progressWrap: {
    width: '100%',
  },
  rightActions: {
    flex: 1,
    minWidth: 220,
    maxWidth: 320,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  volumeWrap: {
    width: 132,
  },
  expandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  dismissBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
