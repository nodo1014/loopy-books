import React from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { usePlayer } from '../context/PlayerContext';
import { useTheme } from '../context/ThemeContext';
import {
  MiniPlayerControls,
  MiniPlayerMeta,
  MiniPlayerProgressBar,
  useHoldToBoostRate,
  useMiniPlayerDismissGesture,
} from './player';
import type { MiniPlayerProps } from './player/types';

export type { MiniPlayerProps };

export function MiniPlayer({ onExpand }: MiniPlayerProps) {
  const { currentEpisode, isPlayerExpanded } = usePlayer();
  if (!currentEpisode || isPlayerExpanded) {
    return null;
  }
  return <MiniPlayerContent onExpand={onExpand} />;
}

function MiniPlayerContent({ onExpand }: MiniPlayerProps) {
  const { colors, isDark } = useTheme();
  const {
    currentEpisode,
    isPlaying,
    durationSec,
    rate,
    setPlaybackRate,
    quickLoopSec,
    skipForwardSec,
    togglePlayPause,
    dismissPlayer,
    quickLoop,
    skipForward,
    prevAction,
    studyModeActive,
    segments,
    segmentRepeatEnabled,
  } = usePlayer();

  const hasVadSegments = studyModeActive && segments.length > 0;

  const playPressHandlers = useHoldToBoostRate({
    rate,
    isPlaying,
    togglePlayPause,
    setPlaybackRate,
  });

  const { panHandlers, animatedStyle } = useMiniPlayerDismissGesture({
    onDismiss: dismissPlayer,
  });

  if (!currentEpisode) {
    return null;
  }

  return (
    <Animated.View
      {...panHandlers}
      style={[
        styles.container,
        {
          backgroundColor: isDark ? '#2C2C31' : '#FFFFFF',
          borderColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.06)',
          shadowOpacity: isDark ? 0.25 : 0.08,
        },
        animatedStyle,
      ]}
    >
      <Pressable
        onPress={onExpand}
        style={styles.innerPressable}
        accessibilityRole="button"
        accessibilityLabel={`미니 플레이어: ${currentEpisode.title}, 탭하여 전체 화면으로 확장`}
      >
        <View style={styles.contentRow}>
          <MiniPlayerMeta
            episode={currentEpisode}
            studyModeActive={studyModeActive}
            segmentRepeatEnabled={segmentRepeatEnabled}
            colors={colors}
          />
          <MiniPlayerControls
            isPlaying={isPlaying}
            studyModeActive={studyModeActive}
            hasVadSegments={hasVadSegments}
            quickLoopSec={quickLoopSec}
            skipForwardSec={skipForwardSec}
            prevAction={prevAction}
            quickLoop={quickLoop}
            skipForward={skipForward}
            playPressHandlers={playPressHandlers}
            colors={colors}
          />
        </View>

        <MiniPlayerProgressBar
          durationSec={durationSec}
          studyModeActive={studyModeActive}
          colors={colors}
          isDark={isDark}
        />
      </Pressable>
    </Animated.View>
  );
}

export default MiniPlayer;

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 12,
    marginTop: 10,
    marginBottom: 4,
    height: 68,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
    elevation: 5,
  },
  innerPressable: {
    flex: 1,
  },
  contentRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
});
