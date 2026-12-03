import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePlayerBuffering, usePlayerPosition } from '../../context/PlayerContext';
import { formatTime } from '../../utils/formatTime';
import type { PlayerProgressBarProps } from './types';

export const LiveTrackFill = React.memo(function LiveTrackFill({
  durationSec,
  color,
  style,
  thumbStyle,
  overridePosSec,
}: {
  durationSec: number;
  color: string;
  style: object;
  thumbStyle?: object;
  overridePosSec?: number | null;
}) {
  const livePos = usePlayerPosition();
  const pos = overridePosSec ?? livePos;
  const ratio = durationSec > 0 ? Math.min(1, Math.max(0, pos / durationSec)) : 0;
  return (
    <>
      <View
        pointerEvents="none"
        style={[
          style,
          {
            width: `${ratio * 100}%`,
            backgroundColor: color,
          },
        ]}
      />
      {thumbStyle ? (
        <View
          pointerEvents="none"
          style={[
            thumbStyle,
            {
              left: `${ratio * 100}%`,
              backgroundColor: color,
            },
          ]}
        />
      ) : null}
    </>
  );
});

export const LivePositionText = React.memo(function LivePositionText({
  style,
  suffix,
  overridePosSec,
}: {
  style: object;
  suffix?: string;
  overridePosSec?: number | null;
}) {
  const livePos = usePlayerPosition();
  const pos = overridePosSec ?? livePos;
  const label = formatTime(pos);
  return <Text style={style}>{suffix ? `${label}${suffix}` : label}</Text>;
});

export const LiveDurationOrRemainingText = React.memo(function LiveDurationOrRemainingText({
  durationSec,
  style,
  overridePosSec,
}: {
  durationSec: number;
  style: object;
  overridePosSec?: number | null;
}) {
  const livePos = usePlayerPosition();
  const pos = overridePosSec ?? livePos;
  const [showRemaining, setShowRemaining] = useState(false);
  const remaining = Math.max(0, durationSec - pos);
  const text = showRemaining ? `-${formatTime(remaining)}` : formatTime(durationSec);

  return (
    <Pressable onPress={() => setShowRemaining((v) => !v)} hitSlop={8}>
      <Text style={style}>{text}</Text>
    </Pressable>
  );
});

const LiveBufferingLabel = React.memo(function LiveBufferingLabel({
  color,
  style,
}: {
  color: string;
  style: object;
}) {
  const isBuffering = usePlayerBuffering();
  if (!isBuffering) return null;
  return <Text style={[style, { color }]}>불러오는 중...</Text>;
});

export const PlayerProgressBar = React.memo(function PlayerProgressBar({
  durationSec,
  abLoop,
  colors,
  onSeek,
  bookmarks,
}: PlayerProgressBarProps) {
  const [trackWidth, setTrackWidth] = useState(320);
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
        onStartShouldSetPanResponder: () => durationRef.current > 0,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          durationRef.current > 0 && Math.abs(g.dx) > Math.abs(g.dy),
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
          if (finalSec != null && durationRef.current > 0) {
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

  const isScrubbing = scrubSec !== null;

  return (
    <View style={styles.progressSection}>
      <View style={styles.timeRow}>
        <LivePositionText
          style={[styles.timeText, { color: isScrubbing ? colors.brandAccent : colors.textSecondary }]}
          overridePosSec={scrubSec}
        />
        {abLoop ? (
          <Text style={[styles.timeText, { color: colors.accentLoop }]}>
            {abLoop.active
              ? `A ${formatTime(abLoop.startSec)} – B ${formatTime(abLoop.endSec)}`
              : `A ${formatTime(abLoop.startSec)}`}
          </Text>
        ) : (
          <LiveBufferingLabel
            color={colors.brandAccent}
            style={styles.timeText}
          />
        )}
        <LiveDurationOrRemainingText
          durationSec={durationSec}
          style={[styles.timeText, { color: colors.textSecondary }]}
          overridePosSec={scrubSec}
        />
      </View>
      <View
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && Math.abs(w - trackWidth) > 1) {
            trackWidthRef.current = w;
            setTrackWidth(w);
          }
        }}
        {...panResponder.panHandlers}
        hitSlop={{ top: 6, bottom: 6 }}
        style={styles.touchArea}
      >
        <View
          pointerEvents="none"
          style={[
            styles.track,
            isScrubbing && styles.trackActive,
            { backgroundColor: colors.bgGrouped },
          ]}
        >
          <LiveTrackFill
            durationSec={durationSec}
            color={colors.brandAccent}
            style={styles.trackFill}
            thumbStyle={[
              styles.thumb,
              isScrubbing && styles.thumbActive,
            ]}
            overridePosSec={scrubSec}
          />
          {abLoop && durationSec > 0 ? (() => {
            const aRatio = Math.min(1, Math.max(0, abLoop.startSec / durationSec));
            const bRatio = abLoop.active
              ? Math.min(1, Math.max(aRatio, abLoop.endSec / durationSec))
              : aRatio;
            return (
              <>
                {abLoop.active ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.abRange,
                      {
                        left: `${aRatio * 100}%`,
                        width: `${Math.max(1, (bRatio - aRatio) * 100)}%`,
                        backgroundColor: colors.accentLoop,
                      },
                    ]}
                  />
                ) : null}
                <View
                  pointerEvents="none"
                  style={[
                    styles.abMarker,
                    {
                      left: `${aRatio * 100}%`,
                      backgroundColor: colors.accentLoop,
                    },
                  ]}
                />
                {abLoop.active ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.abMarker,
                      {
                        left: `${bRatio * 100}%`,
                        backgroundColor: colors.accentLoop,
                      },
                    ]}
                  />
                ) : null}
              </>
            );
          })() : null}
          {/* Jump points: 추가된 점프 포인트 지점 흰색 원 마커 */}
          {bookmarks && durationSec > 0
            ? bookmarks.map((sec, idx) => {
                if (sec < 0 || sec > durationSec) return null;
                const ratio = Math.min(1, Math.max(0, sec / durationSec));
                return (
                  <View
                    key={`bm_${idx}_${Math.round(sec)}`}
                    pointerEvents="none"
                    style={[
                      styles.trackmarkDot,
                      {
                        left: `${ratio * 100}%`,
                      },
                    ]}
                  />
                );
              })
            : null}
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  progressSection: {
    gap: 4,
  },
  touchArea: {
    height: 30,
    justifyContent: 'center',
  },
  track: {
    height: 6,
    borderRadius: 3,
    position: 'relative',
    justifyContent: 'center',
  },
  trackActive: {
    height: 8,
    borderRadius: 4,
  },
  trackFill: {
    height: '100%',
    borderRadius: 4,
  },
  thumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.28,
    shadowRadius: 2,
    elevation: 3,
    zIndex: 6,
  },
  thumbActive: {
    width: 16,
    height: 16,
    borderRadius: 8,
    marginLeft: -8,
  },
  abRange: {
    position: 'absolute',
    top: -1,
    height: 8,
    borderRadius: 4,
    opacity: 0.45,
  },
  abMarker: {
    position: 'absolute',
    top: -4,
    width: 3,
    height: 14,
    borderRadius: 1.5,
    marginLeft: -1.5,
  },
  trackmarkDot: {
    position: 'absolute',
    top: -1,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    marginLeft: -4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.35,
    shadowRadius: 1.5,
    elevation: 2,
    zIndex: 5,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
});
