import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ACCENT_COLORS } from '../../theme/tokens';
import { PlayerLoopMode, RepeatMode } from '../../types';
import { RepeatLoopIcon } from './RepeatLoopIcon';

export interface PlayerPlaylistMiniButtonRowProps {
  loopMode?: PlayerLoopMode;
  onCycleLoopMode?: () => void;
  isFirstTrack?: boolean;
  onPlayPreviousTrack: () => void;
  hasSegments?: boolean;
  mediaSeekSeconds?: number;
  onPrevSectionOrStart: () => void;
  onPrevStepLongPress?: () => void;
  onPrevStepPressOut?: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onPlayBtnLongPress?: () => void;
  onPlayBtnPressOut?: () => void;
  onNextSentence: () => void;
  onNextStepLongPress?: () => void;
  onNextStepPressOut?: () => void;
  isLastTrack: boolean;
  onPlayNextTrack: () => void;
  repeatMode?: RepeatMode;
  repeatCount?: number;
  onToggleRepeat?: () => void;
}

export const PlayerPlaylistMiniButtonRow: React.FC<PlayerPlaylistMiniButtonRowProps> = React.memo(({
  loopMode = 'all',
  onCycleLoopMode,
  isFirstTrack: _isFirstTrack,
  onPlayPreviousTrack,
  hasSegments: _hasSegments = true,
  mediaSeekSeconds: _mediaSeekSeconds = 3,
  onPrevSectionOrStart,
  onPrevStepLongPress,
  onPrevStepPressOut,
  isPlaying,
  onTogglePlay,
  onPlayBtnLongPress,
  onPlayBtnPressOut,
  onNextSentence,
  onNextStepLongPress,
  onNextStepPressOut,
  isLastTrack,
  onPlayNextTrack,
  repeatMode = 'off',
  repeatCount = 0,
  onToggleRepeat,
}) => {
  return (
    <View style={styles.controlRow}>
      {/* 1. [가장 왼쪽] 곡 재생순서 (순차 ALL ↔ 1곡반복 100x ↔ 셔플) */}
      <TouchableOpacity
        style={styles.loopOrderBtn}
        onPress={() => {
          onCycleLoopMode?.();
        }}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`곡 재생순서: ${
          loopMode === 'all'
            ? '전체 순차 재생'
            : loopMode === '100x'
            ? '1곡 100회 반복'
            : '셔플 재생'
        }`}
      >
        {loopMode === 'all' ? (
          <View style={styles.loopOrderAllRow}>
            <Ionicons name="arrow-forward" size={12} color="#ffffff" style={{ marginRight: 2 }} />
            <Text style={styles.loopOrderAllText}>ALL</Text>
          </View>
        ) : loopMode === '100x' ? (
          <MaterialCommunityIcons
            name="repeat-once"
            size={22}
            color={ACCENT_COLORS.sky.primary}
          />
        ) : (
          <MaterialCommunityIcons
            name="shuffle"
            size={20}
            color={ACCENT_COLORS.amber.primary}
          />
        )}
      </TouchableOpacity>

      {/* 2. 이전 곡 (첫 곡/첫 트랙마크에서도 시각적 일관성 유지 및 탭 시 처음으로 되감기/이전) */}
      <TouchableOpacity
        style={styles.btn}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onPlayPreviousTrack();
        }}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        accessibilityLabel="이전 곡 재생"
      >
        <Ionicons
          name="play-skip-back"
          size={18}
          color="#f3f4f6"
        />
      </TouchableOpacity>

      {/* 3. 뒤로 스킵 (이전 구간 / 길게 누르면 이전 곡) */}
      <TouchableOpacity
        style={styles.btn}
        onPress={onPrevSectionOrStart}
        onLongPress={onPrevStepLongPress}
        onPressOut={onPrevStepPressOut}
        delayLongPress={500}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        accessibilityLabel="뒤로 스킵 또는 이전 구간 (길게 누르면 이전 곡)"
      >
        <Ionicons name="play-back" size={19} color="#f3f4f6" />
      </TouchableOpacity>

      {/* 4. 재생 / 일시정지 (길게 누르면 지정 배속) */}
      <TouchableOpacity
        style={styles.playBtn}
        onPress={onTogglePlay}
        onLongPress={onPlayBtnLongPress}
        onPressOut={onPlayBtnPressOut}
        delayLongPress={220}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        accessibilityLabel={isPlaying ? '일시정지' : '재생'}
      >
        <Ionicons
          name={isPlaying ? 'pause' : 'play'}
          size={20}
          color="#f3f4f6"
          style={!isPlaying ? { marginLeft: 2 } : undefined}
        />
      </TouchableOpacity>

      {/* 5. 앞으로 스킵 (다음 구간 / 길게 누르면 다음 곡) */}
      <TouchableOpacity
        style={styles.btn}
        onPress={onNextSentence}
        onLongPress={onNextStepLongPress}
        onPressOut={onNextStepPressOut}
        delayLongPress={500}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        accessibilityLabel="앞으로 스킵 또는 다음 구간 (길게 누르면 다음 곡)"
      >
        <Ionicons name="play-forward" size={19} color="#f3f4f6" />
      </TouchableOpacity>

      {/* 6. 다음 곡 (이전/이후 곡 유무와 상관없이 상시 원래대로 온전히 표시) */}
      <TouchableOpacity
        style={styles.btn}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onPlayNextTrack();
        }}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        accessibilityLabel="다음 곡 재생"
      >
        <Ionicons
          name="play-skip-forward"
          size={18}
          color="#f3f4f6"
        />
      </TouchableOpacity>

      {/* 7. [가장 오른쪽] 구간반복모드 on/off (🔁) */}
      <TouchableOpacity
        style={styles.repeatBtn}
        onPress={() => {
          onToggleRepeat?.();
        }}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`구간 반복: ${
          repeatMode === 'all' ? '구간 반복 켜짐' : '구간 반복 꺼짐'
        }`}
      >
        <RepeatLoopIcon
          size={28}
          isRepeatOn={repeatMode === 'all'}
          repeatCount={repeatCount}
        />
      </TouchableOpacity>
    </View>
  );
});

PlayerPlaylistMiniButtonRow.displayName = 'PlayerPlaylistMiniButtonRow';

const styles = StyleSheet.create({
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  loopOrderBtn: {
    width: 44,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loopOrderAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loopOrderAllText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  btn: {
    minWidth: 36,
    height: 36,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.35,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatBtn: {
    width: 38,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
