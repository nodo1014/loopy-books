import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  NextActionBtn,
  PlayCircleBtn,
  PrevActionBtn,
} from './PlayerControlButtons';
import {
  DismissChevronBtn,
  PlaylistBtn,
  RateSubBtn,
  StudyModeSubBtn,
  TimerBtn,
} from './PlayerSubdeckButtons';
import type { PlayPressHandlers, ThemeColors } from './types';

export interface PlayerNormalDockProps {
  isLeftHanded: boolean;
  isPlaying: boolean;
  hasVadSegments: boolean;
  rate: number;
  quickLoopSec: number;
  skipForwardSec: number;
  sleepTimerMinutes: number | null;
  abLoop: { startSec: number; endSec: number; active: boolean } | null;
  isEpisodeListOpen: boolean;
  studyModeActive?: boolean;
  studyModeEnabled?: boolean;
  isPro?: boolean;
  colors: ThemeColors;
  playPressHandlers: PlayPressHandlers;
  onPrev: () => void;
  onNext: () => void;
  onQuickLoop: () => void;
  onSkipForward: () => void;
  onFastSkip?: () => void;
  onCycleRate: () => void;
  onPickTimer: () => void;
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
  quickLoopSec,
  skipForwardSec,
  sleepTimerMinutes,
  abLoop,
  isEpisodeListOpen,
  studyModeActive,
  studyModeEnabled,
  isPro,
  colors,
  playPressHandlers,
  onPrev,
  onNext,
  onQuickLoop,
  onSkipForward,
  onFastSkip,
  onCycleRate,
  onPickTimer,
  onToggleAbLoop,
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
  const prevBtn = (
    <PrevActionBtn
      hasVadSegments={hasVadSegments}
      quickLoopSec={quickLoopSec}
      skipIconSize={38}
      colors={colors}
      onPrev={onPrev}
      onQuickLoop={onQuickLoop}
    />
  );

  const nextBtn = (
    <NextActionBtn
      hasVadSegments={hasVadSegments}
      skipForwardSec={skipForwardSec}
      skipIconSize={38}
      colors={colors}
      onNext={onNext}
      onSkipForward={onSkipForward}
      onFastSkip={onFastSkip}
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

  const timerBtn = (
    <TimerBtn
      sleepTimerMinutes={sleepTimerMinutes}
      colors={colors}
      onPickTimer={onPickTimer}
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

  // Row 1 (5컬럼): [배속] [이전스킵] [재생] [다음스킵] [수면] (왼손모드시 양끝 Col1/Col5 반전)
  // Row 2 (최하단): [학습모드] [ ] [닫기] [ ] [재생목록]
  const row1OuterLeft = isLeftHanded ? timerBtn : rateBtn;
  const row1OuterRight = isLeftHanded ? rateBtn : timerBtn;

  return (
    <>
      <View style={styles.normalDockRow}>
        <View style={styles.dockCol}>{row1OuterLeft}</View>
        <View style={styles.dockCol}>{prevBtn}</View>
        <View style={styles.dockCol}>{playBtn}</View>
        <View style={styles.dockCol}>{nextBtn}</View>
        <View style={styles.dockCol}>{row1OuterRight}</View>
      </View>

      {middleSlot}

      <View style={styles.normalDockSubRow}>
        <View style={styles.dockCol}>{studyModeBtn}</View>
        <View style={styles.dockCol} />
        <View style={styles.dockCol}>
          <DismissChevronBtn colors={colors} onClose={onClose} />
        </View>
        <View style={styles.dockCol} />
        <View style={styles.dockCol}>{playlistBtn}</View>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  normalDockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minHeight: 74,
  },
  normalDockSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minHeight: 40,
  },
  dockCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
