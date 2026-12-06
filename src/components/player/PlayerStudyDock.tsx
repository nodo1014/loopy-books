import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  AbLoopBtn,
  FocusOptionsBtn,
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
  onOpenOptions?: () => void;
  middleSlot?: React.ReactNode;
}

/**
 * 집중모드 하단 슬림 바.
 * 이전/다음 곡 아이콘은 옵션 시트로 옮기고, 좌측에 옵션 버튼을 배치한다.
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
  onOpenOptions,
  middleSlot,
}: PlayerStudyDockProps) {
  const optionsBtn = (
    <FocusOptionsBtn colors={colors} onPress={onOpenOptions} />
  );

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

  // 기본: [옵션] [배속 0.7x/1x] [A·B] [자동반복]
  // 좌우 반전: [자동반복] [A·B] [배속 0.7x/1x] [옵션]
  return (
    <>
      {middleSlot}

      <View style={styles.studyDockRow}>
        {isLeftHanded ? (
          <>
            <View style={styles.dockCol}>{repeatBtn}</View>
            <View style={styles.dockCol}>{abBtn}</View>
            <View style={styles.dockCol}>{speedBtn}</View>
            <View style={styles.dockCol}>{optionsBtn}</View>
          </>
        ) : (
          <>
            <View style={styles.dockCol}>{optionsBtn}</View>
            <View style={styles.dockCol}>{speedBtn}</View>
            <View style={styles.dockCol}>{abBtn}</View>
            <View style={styles.dockCol}>{repeatBtn}</View>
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
});
