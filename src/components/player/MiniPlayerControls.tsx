import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Pause, Play, RotateCw, SkipBack } from 'lucide-react-native';
import { usePlayerBuffering } from '../../context/PlayerContext';
import { HIT_SLOP_44 } from '../../theme/tokens';
import type { MiniPlayerControlsProps } from './types';

export const MiniPlayerControls = React.memo(function MiniPlayerControls({
  isPlaying,
  studyModeActive,
  hasVadSegments,
  quickLoopSec,
  skipForwardSec,
  prevAction,
  quickLoop,
  skipForward,
  playPressHandlers,
  colors,
}: MiniPlayerControlsProps) {
  const isBuffering = usePlayerBuffering();
  const { handlePlayPress, handlePlayPressIn, handlePlayPressOut } =
    playPressHandlers;

  return (
    <View style={styles.controlsRow}>
      {studyModeActive ? (
        /* 집중모드: 이전 문장 구간 (길게 누르면 되감기) */
        <Pressable
          onPress={() => void prevAction()}
          onLongPress={hasVadSegments ? () => void quickLoop() : undefined}
          delayLongPress={380}
          hitSlop={HIT_SLOP_44}
          style={[styles.jumpBtn, { backgroundColor: colors.bgGrouped }]}
          accessibilityLabel={
            hasVadSegments
              ? `이전 구간 (길게 누르면 ${quickLoopSec}초 되감기)`
              : `${quickLoopSec}초 되감기`
          }
        >
          <SkipBack size={17} color={colors.textPrimary} />
        </Pressable>
      ) : (
        /* 일반 모드: 설정된 시간만큼 앞으로 건너뛰기 */
        <Pressable
          onPress={() => void skipForward()}
          hitSlop={HIT_SLOP_44}
          style={[styles.jumpBtn, { backgroundColor: colors.bgGrouped }]}
          accessibilityLabel={`${skipForwardSec}초 앞으로`}
        >
          <RotateCw size={16} color={colors.textPrimary} />
          <Text style={[styles.jumpBtnText, { color: colors.textPrimary }]}>
            {skipForwardSec}s
          </Text>
        </Pressable>
      )}

      {/* 재생 / 일시정지 (길게 누르면 2배속 재생) */}
      <Pressable
        onPress={handlePlayPress}
        onPressIn={handlePlayPressIn}
        onPressOut={handlePlayPressOut}
        hitSlop={HIT_SLOP_44}
        style={[styles.playBtn, { backgroundColor: colors.brandAccent }]}
        accessibilityLabel={
          isBuffering
            ? '오디오 불러오는 중 (탭하여 중지)'
            : isPlaying
            ? '일시정지 (길게 누르면 2배속 재생)'
            : '재생 (길게 누르면 2배속 재생)'
        }
      >
        {isBuffering ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : isPlaying ? (
          <Pause size={20} color="#FFFFFF" fill="#FFFFFF" />
        ) : (
          <Play
            size={20}
            color="#FFFFFF"
            fill="#FFFFFF"
            style={styles.playGlyphOffset}
          />
        )}
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  jumpBtn: {
    height: 38,
    paddingHorizontal: 10,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  jumpBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  playBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playGlyphOffset: {
    marginLeft: 2,
  },
});
