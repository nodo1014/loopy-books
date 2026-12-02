import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  NextActionBtn,
  PlayCircleBtn,
  PrevActionBtn,
} from './PlayerControlButtons';
import {
  AbLoopBtn,
  DismissChevronBtn,
  EbookSubBtn,
  PlaylistBtn,
  SegmentRepeatBtn,
  SpeedCapsuleBtn,
  StudyModeSubBtn,
} from './PlayerSubdeckButtons';
import type { PlayPressHandlers, ThemeColors } from './types';

export interface PlayerStudyDockProps {
  isLeftHanded: boolean;
  isPlaying: boolean;
  hasVadSegments: boolean;
  rate: number;
  quickLoopSec: number;
  skipForwardSec: number;
  sleepTimerMinutes?: number | null;
  abLoop: { startSec: number; endSec: number; active: boolean } | null;
  isEpisodeListOpen: boolean;
  studyModeActive?: boolean;
  studyModeEnabled?: boolean;
  isPro?: boolean;
  segmentsCount: number;
  segmentRepeatEnabled: boolean;
  colors: ThemeColors;
  isDark: boolean;
  playPressHandlers: PlayPressHandlers;
  onPrev: () => void;
  onNext: () => void;
  onQuickLoop: () => void;
  onSkipForward: () => void;
  onFastSkip?: () => void;
  onCycleRate: () => void;
  onToggleSegmentRepeat: () => void;
  onPickTimer?: () => void;
  onToggleAbLoop: () => void;
  onToggleEpisodeList: () => void;
  onToggleStudyMode?: () => void;
  onOpenVadSettings?: () => void;
  onOpenEbook?: () => void;
  onClose?: () => void;
  middleSlot?: React.ReactNode;
}

export const PlayerStudyDock = React.memo(function PlayerStudyDock({
  isLeftHanded,
  isPlaying,
  hasVadSegments,
  rate,
  quickLoopSec,
  skipForwardSec,
  sleepTimerMinutes: _sleepTimerMinutes,
  abLoop,
  isEpisodeListOpen,
  studyModeActive = true,
  studyModeEnabled,
  isPro,
  segmentsCount,
  segmentRepeatEnabled,
  colors,
  isDark,
  playPressHandlers,
  onPrev,
  onNext,
  onQuickLoop,
  onSkipForward,
  onFastSkip,
  onCycleRate,
  onToggleSegmentRepeat,
  onPickTimer: _onPickTimer,
  onToggleAbLoop,
  onToggleEpisodeList,
  onToggleStudyMode,
  onOpenVadSettings,
  onOpenEbook,
  onClose,
  middleSlot,
}: PlayerStudyDockProps) {
  const speedBtn = (
    <SpeedCapsuleBtn
      rate={rate}
      colors={colors}
      isDark={isDark}
      onCycleRate={onCycleRate}
    />
  );

  const repeatBtn = (
    <SegmentRepeatBtn
      segmentsCount={segmentsCount}
      segmentRepeatEnabled={segmentRepeatEnabled}
      colors={colors}
      onToggleSegmentRepeat={onToggleSegmentRepeat}
    />
  );

  const ebookBtn = (
    <EbookSubBtn
      isPro={isPro}
      colors={colors}
      onOpenEbook={onOpenEbook}
    />
  );

  const abBtn = (
    <AbLoopBtn
      abLoop={abLoop}
      colors={colors}
      onToggleAbLoop={onToggleAbLoop}
    />
  );

  const prevBtn = (
    <PrevActionBtn
      hasVadSegments={hasVadSegments}
      quickLoopSec={quickLoopSec}
      skipIconSize={34}
      colors={colors}
      onPrev={onPrev}
      onQuickLoop={onQuickLoop}
    />
  );

  const nextBtn = (
    <NextActionBtn
      hasVadSegments={hasVadSegments}
      skipForwardSec={skipForwardSec}
      skipIconSize={34}
      colors={colors}
      onNext={onNext}
      onSkipForward={onSkipForward}
      onFastSkip={onFastSkip}
    />
  );

  const playBtn = (
    <PlayCircleBtn
      isPlaying={isPlaying}
      colors={colors}
      playPressHandlers={playPressHandlers}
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

  // 5컬럼 대칭 그리드 (가장 끝 버튼끼리만 좌우 반전):
  // Row 1 안쪽 이전/다음 버튼은 항상 고정
  const row1OuterLeft = isLeftHanded ? repeatBtn : speedBtn;
  const row1InnerLeft = prevBtn;
  const row1InnerRight = nextBtn;
  const row1OuterRight = isLeftHanded ? speedBtn : repeatBtn;

  // 기본 배치:
  //   Row 1: [배속] [이전구간] [재생] [다음구간] [반복]
  //   Row 2: [어학모드] [재생목록] [닫기] [이북] [구간반복]
  // 좌우 반전 (가장 끝 Col 1과 Col 5만 교체, 안쪽 버튼 고정):
  //   Row 1: [반복] [이전구간] [재생] [다음구간] [배속]
  //   Row 2: [구간반복] [재생목록] [닫기] [이북] [어학모드]
  const row2OuterLeft = isLeftHanded ? abBtn : studyModeBtn;
  const row2InnerLeft = playlistBtn;
  const row2InnerRight = ebookBtn;
  const row2OuterRight = isLeftHanded ? studyModeBtn : abBtn;

  return (
    <>
      <View style={styles.studyDockRow}>
        <View style={styles.dockCol}>{row1OuterLeft}</View>
        <View style={styles.dockCol}>{row1InnerLeft}</View>
        <View style={styles.dockCol}>{playBtn}</View>
        <View style={styles.dockCol}>{row1InnerRight}</View>
        <View style={styles.dockCol}>{row1OuterRight}</View>
      </View>

      {middleSlot}

      <View style={styles.studyDockSubRow}>
        <View style={styles.dockCol}>{row2OuterLeft}</View>
        <View style={styles.dockCol}>{row2InnerLeft}</View>
        <View style={styles.dockCol}>
          <DismissChevronBtn colors={colors} onClose={onClose} />
        </View>
        <View style={styles.dockCol}>{row2InnerRight}</View>
        <View style={styles.dockCol}>{row2OuterRight}</View>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  studyDockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minHeight: 68,
  },
  studyDockSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minHeight: 38,
  },
  dockCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
