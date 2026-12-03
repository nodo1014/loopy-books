import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { PlaybackRepeatMode } from '../../context/player/playbackOrder';
import {
  NextActionBtn,
  NextEpisodeBtn,
  PlayCircleBtn,
  PrevActionBtn,
  PrevEpisodeBtn,
} from './PlayerControlButtons';
import {
  DismissChevronBtn,
  PlaybackOrderBtn,
  PlaylistBtn,
  RateSubBtn,
  StudyModeSubBtn,
} from './PlayerSubdeckButtons';
import type { PlayPressHandlers, ThemeColors } from './types';

export interface PlayerNormalDockProps {
  isLeftHanded: boolean;
  isPlaying: boolean;
  hasVadSegments: boolean;
  rate: number;
  playbackRepeatMode: PlaybackRepeatMode;
  quickLoopSec: number;
  skipForwardSec: number;
  abLoop: { startSec: number; endSec: number; active: boolean } | null;
  isEpisodeListOpen: boolean;
  studyModeActive?: boolean;
  studyModeEnabled?: boolean;
  isPro?: boolean;
  colors: ThemeColors;
  isDark: boolean;
  playPressHandlers: PlayPressHandlers;
  onPrev: () => void;
  onNext: () => void;
  onQuickLoop: () => void;
  onSkipForward: () => void;
  onFastSkip?: () => void;
  onCycleRate: () => void;
  onTogglePlaybackRepeatMode: () => void;
  onToggleAbLoop: () => void;
  onToggleEpisodeList: () => void;
  onToggleStudyMode?: () => void;
  onOpenVadSettings?: () => void;
  onClose?: () => void;
  canPlayPreviousEpisode?: boolean;
  canPlayNextEpisode?: boolean;
  onPlayPreviousEpisode?: () => void;
  onPlayNextEpisode?: () => void;
  middleSlot?: React.ReactNode;
}

export const PlayerNormalDock = React.memo(function PlayerNormalDock({
  isLeftHanded,
  isPlaying,
  hasVadSegments,
  rate,
  playbackRepeatMode,
  quickLoopSec,
  skipForwardSec,
  isEpisodeListOpen,
  studyModeActive,
  studyModeEnabled,
  isPro,
  colors,
  isDark,
  playPressHandlers,
  onPrev,
  onNext,
  onQuickLoop,
  onSkipForward,
  onFastSkip,
  onCycleRate,
  onTogglePlaybackRepeatMode,
  onToggleEpisodeList,
  onToggleStudyMode,
  onOpenVadSettings,
  onClose,
  canPlayPreviousEpisode,
  canPlayNextEpisode,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
  middleSlot,
}: PlayerNormalDockProps) {
  const prevEpBtn = (
    <PrevEpisodeBtn
      canPlay={canPlayPreviousEpisode}
      colors={colors}
      onPress={onPlayPreviousEpisode}
    />
  );

  const prevBtn = (
    <PrevActionBtn
      hasVadSegments={hasVadSegments}
      quickLoopSec={quickLoopSec}
      skipIconSize={36}
      colors={colors}
      onPrev={onPrev}
      onQuickLoop={onQuickLoop}
    />
  );

  const playBtn = (
    <PlayCircleBtn
      isPlaying={isPlaying}
      size={68}
      colors={colors}
      playPressHandlers={playPressHandlers}
    />
  );

  const nextBtn = (
    <NextActionBtn
      hasVadSegments={hasVadSegments}
      skipForwardSec={skipForwardSec}
      skipIconSize={36}
      colors={colors}
      onNext={onNext}
      onSkipForward={onSkipForward}
      onFastSkip={onFastSkip}
    />
  );

  const nextEpBtn = (
    <NextEpisodeBtn
      canPlay={canPlayNextEpisode}
      colors={colors}
      onPress={onPlayNextEpisode}
    />
  );

  const playbackOrderBtn = (
    <PlaybackOrderBtn
      playbackRepeatMode={playbackRepeatMode}
      colors={colors}
      isDark={isDark}
      onTogglePlaybackRepeatMode={onTogglePlaybackRepeatMode}
    />
  );

  const rateBtn = (
    <RateSubBtn
      rate={rate}
      colors={colors}
      onCycleRate={onCycleRate}
    />
  );

  const playlistBtn = (
    <PlaylistBtn
      isEpisodeListOpen={isEpisodeListOpen}
      colors={colors}
      onToggleEpisodeList={onToggleEpisodeList}
    />
  );

  const studyModeBtn = (
    <StudyModeSubBtn
      studyModeActive={studyModeActive}
      studyModeEnabled={studyModeEnabled}
      isPro={isPro}
      colors={colors}
      onToggleStudyMode={onToggleStudyMode}
      onOpenVadSettings={onOpenVadSettings}
    />
  );

  // Row 1 (5컬럼, 크기·비중 차등으로 트랙 스킵과 초 스킵 오터치 방지):
  //   [이전트랙] [초 되감기] [재생 68px] [초 앞으로] [다음트랙]
  // Row 2 (5컬럼, 수면버튼 제거 -> 재생순서(전체/1곡) 배치, 왼손모드시 양끝 Col1/Col5 반전):
  //   [재생순서] [배속] [닫기] [집중모드] [재생목록]
  const row2OuterLeft = isLeftHanded ? playlistBtn : playbackOrderBtn;
  const row2OuterRight = isLeftHanded ? playbackOrderBtn : playlistBtn;

  return (
    <>
      <View style={styles.normalDockRow}>
        <View style={styles.trackCol}>{prevEpBtn}</View>
        <View style={styles.skipCol}>{prevBtn}</View>
        <View style={styles.playCol}>{playBtn}</View>
        <View style={styles.skipCol}>{nextBtn}</View>
        <View style={styles.trackCol}>{nextEpBtn}</View>
      </View>

      {middleSlot}

      <View style={styles.normalDockSubRow}>
        <View style={styles.dockCol}>{row2OuterLeft}</View>
        <View style={styles.dockCol}>{rateBtn}</View>
        <View style={styles.dockCol}>
          <DismissChevronBtn colors={colors} onClose={onClose} />
        </View>
        <View style={styles.dockCol}>{studyModeBtn}</View>
        <View style={styles.dockCol}>{row2OuterRight}</View>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  normalDockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minHeight: 78,
  },
  normalDockSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minHeight: 44,
  },
  trackCol: {
    flex: 0.82,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCol: {
    flex: 1.24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
