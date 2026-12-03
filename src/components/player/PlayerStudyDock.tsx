import React from 'react';
import { StyleSheet, View } from 'react-native';
import { NextEpisodeBtn, PrevEpisodeBtn } from './PlayerControlButtons';
import {
  AbLoopBtn,
  SegmentRepeatBtn,
  SpeedCapsuleBtn,
} from './PlayerSubdeckButtons';
import type { ThemeColors } from './types';

export interface PlayerStudyDockProps {
  isLeftHanded: boolean;
  rate: number;
  abLoop: { startSec: number; endSec: number; active: boolean } | null;
  segmentsCount: number;
  segmentRepeatEnabled: boolean;
  colors: ThemeColors;
  isDark: boolean;
  onCycleRate: () => void;
  onToggleSegmentRepeat: () => void;
  onToggleAbLoop: () => void;
  canPlayPreviousEpisode?: boolean;
  canPlayNextEpisode?: boolean;
  onPlayPreviousEpisode?: () => void;
  onPlayNextEpisode?: () => void;
  middleSlot?: React.ReactNode;
}

/**
 * 집중모드 하단 슬림 바.
 * 이북 버튼은 우상단 플로팅 메뉴로 분리하고, 해당 자리에 이전/다음 곡 버튼을 배치한다.
 */
export const PlayerStudyDock = React.memo(function PlayerStudyDock({
  isLeftHanded,
  rate,
  abLoop,
  segmentsCount,
  segmentRepeatEnabled,
  colors,
  isDark,
  onCycleRate,
  onToggleSegmentRepeat,
  onToggleAbLoop,
  canPlayPreviousEpisode,
  canPlayNextEpisode,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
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

  const abBtn = (
    <AbLoopBtn
      abLoop={abLoop}
      colors={colors}
      onToggleAbLoop={onToggleAbLoop}
    />
  );

  const prevEpBtn = (
    <PrevEpisodeBtn
      canPlay={canPlayPreviousEpisode}
      size={18}
      colors={colors}
      onPress={onPlayPreviousEpisode}
    />
  );

  const nextEpBtn = (
    <NextEpisodeBtn
      canPlay={canPlayNextEpisode}
      size={18}
      colors={colors}
      onPress={onPlayNextEpisode}
    />
  );

  // 기본: [이전곡] [다음곡] [A·B] [문장반복] [배속 0.7x/1x]
  // 좌우 반전: [배속 0.7x/1x] [문장반복] [A·B] [이전곡] [다음곡]
  return (
    <>
      {middleSlot}

      <View style={styles.studyDockRow}>
        {isLeftHanded ? (
          <>
            <View style={styles.dockCol}>{speedBtn}</View>
            <View style={styles.dockCol}>{repeatBtn}</View>
            <View style={styles.dockCol}>{abBtn}</View>
            <View style={styles.trackCol}>{prevEpBtn}</View>
            <View style={styles.trackCol}>{nextEpBtn}</View>
          </>
        ) : (
          <>
            <View style={styles.trackCol}>{prevEpBtn}</View>
            <View style={styles.trackCol}>{nextEpBtn}</View>
            <View style={styles.dockCol}>{abBtn}</View>
            <View style={styles.dockCol}>{repeatBtn}</View>
            <View style={styles.dockCol}>{speedBtn}</View>
          </>
        )}
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  studyDockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minHeight: 48,
    paddingTop: 2,
  },
  dockCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackCol: {
    flex: 0.9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
