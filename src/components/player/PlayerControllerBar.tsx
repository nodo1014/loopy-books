import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { PlayerNormalDock } from './PlayerNormalDock';
import { PlayerStudyDock } from './PlayerStudyDock';
import type { PlayerControllerBarProps } from './types';

export const PlayerControllerBar = React.memo(function PlayerControllerBar({
  studyModeActive,
  hasVadSegments,
  isLeftHanded,
  isPlaying,
  rate,
  quickLoopSec,
  skipForwardSec,
  sleepTimerMinutes,
  abLoop,
  isEpisodeListOpen,
  studyModeEnabled,
  isPro,
  segmentsCount,
  segmentRepeatEnabled,
  dockHint,
  colors,
  isDark,
  dockRef,
  dockPanHandlers,
  onLayout,
  onPrev,
  onNext,
  onQuickLoop,
  onSkipForward,
  onFastSkip,
  playPressHandlers,
  onCycleRate,
  onToggleSegmentRepeat,
  onPickTimer,
  onToggleAbLoop,
  onToggleEpisodeList,
  onToggleStudyMode,
  onOpenVadSettings,
  onOpenEbook,
  onClose,
  canPlayPreviousEpisode,
  canPlayNextEpisode,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
  middleSlot,
}: PlayerControllerBarProps) {
  return (
    <View
      ref={dockRef}
      onLayout={onLayout}
      {...dockPanHandlers}
      style={styles.dockContainer}
    >
      {dockHint ? (
        <View
          pointerEvents="none"
          style={[
            styles.dockHintPill,
            {
              backgroundColor: colors.bgGrouped,
              borderColor: colors.borderSubtle,
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}
        >
          <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
            {dockHint}
          </Text>
        </View>
      ) : null}

      {studyModeActive ? (
        <PlayerStudyDock
          isLeftHanded={isLeftHanded}
          isPlaying={isPlaying}
          hasVadSegments={hasVadSegments}
          rate={rate}
          quickLoopSec={quickLoopSec}
          skipForwardSec={skipForwardSec}
          sleepTimerMinutes={sleepTimerMinutes}
          abLoop={abLoop}
          isEpisodeListOpen={isEpisodeListOpen}
          studyModeActive={studyModeActive}
          studyModeEnabled={studyModeEnabled}
          isPro={isPro}
          segmentsCount={segmentsCount}
          segmentRepeatEnabled={segmentRepeatEnabled}
          colors={colors}
          isDark={isDark}
          playPressHandlers={playPressHandlers}
          onPrev={onPrev}
          onNext={onNext}
          onQuickLoop={onQuickLoop}
          onSkipForward={onSkipForward}
          onFastSkip={onFastSkip}
          onCycleRate={onCycleRate}
          onToggleSegmentRepeat={onToggleSegmentRepeat}
          onPickTimer={onPickTimer}
          onToggleAbLoop={onToggleAbLoop}
          onToggleEpisodeList={onToggleEpisodeList}
          onToggleStudyMode={onToggleStudyMode}
          onOpenVadSettings={onOpenVadSettings}
          onOpenEbook={onOpenEbook}
          onClose={onClose}
          middleSlot={middleSlot}
        />
      ) : (
        <PlayerNormalDock
          isLeftHanded={isLeftHanded}
          isPlaying={isPlaying}
          hasVadSegments={hasVadSegments}
          rate={rate}
          quickLoopSec={quickLoopSec}
          skipForwardSec={skipForwardSec}
          sleepTimerMinutes={sleepTimerMinutes}
          abLoop={abLoop}
          isEpisodeListOpen={isEpisodeListOpen}
          studyModeActive={studyModeActive}
          studyModeEnabled={studyModeEnabled}
          isPro={isPro}
          colors={colors}
          playPressHandlers={playPressHandlers}
          onPrev={onPrev}
          onNext={onNext}
          onQuickLoop={onQuickLoop}
          onSkipForward={onSkipForward}
          onFastSkip={onFastSkip}
          onCycleRate={onCycleRate}
          onPickTimer={onPickTimer}
          onToggleAbLoop={onToggleAbLoop}
          onToggleEpisodeList={onToggleEpisodeList}
          onToggleStudyMode={onToggleStudyMode}
          onOpenVadSettings={onOpenVadSettings}
          onClose={onClose}
          canPlayPreviousEpisode={canPlayPreviousEpisode}
          canPlayNextEpisode={canPlayNextEpisode}
          onPlayPreviousEpisode={onPlayPreviousEpisode}
          onPlayNextEpisode={onPlayNextEpisode}
          middleSlot={middleSlot}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  dockContainer: {
    position: 'relative',
    marginHorizontal: -SPACING.screenPadding,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: 4,
    gap: 8,
    marginTop: 2,
  },
  dockHintPill: {
    position: 'absolute',
    bottom: '100%',
    marginBottom: 60,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    zIndex: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
});
