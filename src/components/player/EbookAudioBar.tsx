import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react-native';
import { usePlayerBuffering } from '../../context/PlayerContext';
import { FONTS, HIT_SLOP_44 } from '../../theme/tokens';
import { formatTime } from '../../utils/formatTime';
import { IosSkipBackwardIcon, IosSkipForwardIcon } from './PlayerControlButtons';
import { LivePositionText, LiveTrackFill } from './PlayerProgressBar';
import type { ThemeColors } from './types';

export interface EbookAudioBarProps {
  hasVadSegments: boolean;
  canPlayPreviousEpisode?: boolean;
  canPlayNextEpisode?: boolean;
  isPlaying: boolean;
  durationSec: number;
  quickLoopSec: number;
  skipForwardSec: number;
  readerBarBg: string;
  readerBorder: string;
  readerInk: string;
  readerMuted: string;
  isDark: boolean;
  colors: ThemeColors;
  onSeek?: (sec: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onPlayPreviousEpisode?: () => void;
  onPlayNextEpisode?: () => void;
  onQuickLoop: () => void;
  onSkipForward: () => void;
  onTogglePlayPause: () => void;
}

export const EbookAudioBar = React.memo(function EbookAudioBar({
  hasVadSegments,
  canPlayPreviousEpisode = false,
  canPlayNextEpisode = false,
  isPlaying,
  durationSec,
  quickLoopSec,
  skipForwardSec,
  readerBarBg,
  readerBorder,
  readerInk,
  readerMuted,
  isDark,
  colors,
  onSeek,
  onPrev,
  onNext,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
  onQuickLoop,
  onSkipForward,
  onTogglePlayPause,
}: EbookAudioBarProps) {
  const isBuffering = usePlayerBuffering();
  const [trackWidth, setTrackWidth] = useState(260);
  const [scrubSec, setScrubSec] = useState<number | null>(null);

  const trackWidthRef = useRef(trackWidth);
  const durationRef = useRef(durationSec);
  const onSeekRef = useRef(onSeek);
  const startXRef = useRef(0);
  const latestScrubSecRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    trackWidthRef.current = trackWidth;
    durationRef.current = durationSec;
    onSeekRef.current = onSeek;
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () =>
          durationRef.current > 0 && Boolean(onSeekRef.current),
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          durationRef.current > 0 &&
          Boolean(onSeekRef.current) &&
          Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const w = trackWidthRef.current;
          const dur = durationRef.current;
          if (dur <= 0 || w <= 0) return;
          const x = Math.min(w, Math.max(0, evt.nativeEvent.locationX));
          startXRef.current = x;
          const sec = (x / w) * dur;
          latestScrubSecRef.current = sec;
          setScrubSec(sec);
        },
        onPanResponderMove: (_, g) => {
          const w = trackWidthRef.current;
          const dur = durationRef.current;
          if (dur <= 0 || w <= 0) return;
          const x = Math.min(w, Math.max(0, startXRef.current + g.dx));
          const sec = (x / w) * dur;
          latestScrubSecRef.current = sec;
          setScrubSec(sec);
        },
        onPanResponderRelease: () => {
          const finalSec = latestScrubSecRef.current;
          latestScrubSecRef.current = null;
          setScrubSec(null);
          if (finalSec != null && durationRef.current > 0 && onSeekRef.current) {
            onSeekRef.current(finalSec);
          }
        },
        onPanResponderTerminate: () => {
          latestScrubSecRef.current = null;
          setScrubSec(null);
        },
      }),
    []
  );

  const prevEnabled = hasVadSegments || canPlayPreviousEpisode;
  const nextEnabled = hasVadSegments || canPlayNextEpisode;
  const handlePrevPress = hasVadSegments ? onPrev : onPlayPreviousEpisode;
  const handleNextPress = hasVadSegments ? onNext : onPlayNextEpisode;

  const trackBg = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(17,24,39,0.14)';
  const accentFill = colors.accentLoop;
  const playBg = readerInk;
  const playIconColor = isDark ? '#141416' : '#FFFFFF';
  const timeColor = scrubSec !== null ? accentFill : readerMuted;

  return (
    <View
      style={[
        styles.miniDock,
        {
          backgroundColor: readerBarBg,
          borderTopColor: readerBorder,
        },
      ]}
    >
      {/* Slim scrub slider row matching hifi-player */}
      <View style={styles.miniScrubRow}>
        <LivePositionText
          style={[styles.miniTimeText, { color: timeColor }]}
          overridePosSec={scrubSec}
        />

        <View
          style={styles.miniTrackTouch}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0) setTrackWidth(w);
          }}
          {...panResponder.panHandlers}
        >
          <View style={[styles.miniTrackBg, { backgroundColor: trackBg }]}>
            <LiveTrackFill
              durationSec={durationSec}
              color={accentFill}
              style={styles.miniTrackFill}
              thumbStyle={styles.miniThumb}
              overridePosSec={scrubSec}
            />
          </View>
        </View>

        <Text style={[styles.miniTimeText, styles.miniTimeRight, { color: readerMuted }]}>
          {formatTime(durationSec)}
        </Text>
      </View>

      {/* 5-button centered transport row matching hifi-player */}
      <View style={styles.miniTransportRow}>
        <Pressable
          onPress={handlePrevPress}
          disabled={!prevEnabled || !handlePrevPress}
          hitSlop={HIT_SLOP_44}
          style={[
            styles.miniBtn,
            (!prevEnabled || !handlePrevPress) && styles.disabledBtn,
          ]}
          accessibilityRole="button"
          accessibilityLabel={hasVadSegments ? '이전 구간' : '이전 에피소드'}
        >
          <SkipBack
            size={21}
            color={prevEnabled ? readerInk : readerMuted}
            strokeWidth={2.1}
          />
        </Pressable>

        <Pressable
          onPress={onQuickLoop}
          hitSlop={HIT_SLOP_44}
          style={styles.miniBtn}
          accessibilityRole="button"
          accessibilityLabel={`${quickLoopSec}초 뒤로`}
        >
          <IosSkipBackwardIcon
            seconds={quickLoopSec}
            color={readerInk}
            size={27}
          />
        </Pressable>

        <Pressable
          onPress={onTogglePlayPause}
          hitSlop={HIT_SLOP_44}
          style={[styles.miniPlayBtn, { backgroundColor: playBg }]}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? '일시정지' : '재생'}
        >
          {isBuffering ? (
            <ActivityIndicator size="small" color={playIconColor} />
          ) : isPlaying ? (
            <Pause size={21} color={playIconColor} fill={playIconColor} />
          ) : (
            <Play
              size={21}
              color={playIconColor}
              fill={playIconColor}
              style={{ marginLeft: 2 }}
            />
          )}
        </Pressable>

        <Pressable
          onPress={onSkipForward}
          hitSlop={HIT_SLOP_44}
          style={styles.miniBtn}
          accessibilityRole="button"
          accessibilityLabel={`${skipForwardSec}초 앞으로`}
        >
          <IosSkipForwardIcon
            seconds={skipForwardSec}
            color={readerInk}
            size={27}
          />
        </Pressable>

        <Pressable
          onPress={handleNextPress}
          disabled={!nextEnabled || !handleNextPress}
          hitSlop={HIT_SLOP_44}
          style={[
            styles.miniBtn,
            (!nextEnabled || !handleNextPress) && styles.disabledBtn,
          ]}
          accessibilityRole="button"
          accessibilityLabel={hasVadSegments ? '다음 구간' : '다음 에피소드'}
        >
          <SkipForward
            size={21}
            color={nextEnabled ? readerInk : readerMuted}
            strokeWidth={2.1}
          />
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  miniDock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 6,
  },
  miniScrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  miniTimeText: {
    width: 42,
    textAlign: 'right',
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  miniTimeRight: {
    textAlign: 'left',
  },
  miniTrackTouch: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
  },
  miniTrackBg: {
    height: 3,
    borderRadius: 1.5,
    position: 'relative',
    justifyContent: 'center',
  },
  miniTrackFill: {
    height: 3,
    borderRadius: 1.5,
  },
  miniThumb: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    top: -3.5,
    marginLeft: -5,
  },
  miniTransportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: 4,
  },
  miniBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPlayBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.35,
  },
});
