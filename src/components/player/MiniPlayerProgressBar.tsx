import React from 'react';
import { StyleSheet, View } from 'react-native';
import { usePlayerPosition } from '../../context/PlayerContext';
import type { MiniPlayerProgressBarProps } from './types';

export const MiniPlayerProgressBar = React.memo(function MiniPlayerProgressBar({
  durationSec,
  studyModeActive,
  colors,
  isDark,
}: MiniPlayerProgressBarProps) {
  const positionSec = usePlayerPosition();
  const progressRatio =
    durationSec > 0 ? Math.min(1, Math.max(0, positionSec / durationSec)) : 0;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.progressBarTrack,
        { backgroundColor: isDark ? '#38383A' : '#E5E7EB' },
      ]}
    >
      <View
        style={[
          styles.progressBarFill,
          {
            width: `${progressRatio * 100}%`,
            backgroundColor: studyModeActive
              ? colors.accentLoop
              : colors.brandAccent,
          },
        ]}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  progressBarTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2.5,
  },
  progressBarFill: {
    height: '100%',
  },
});
