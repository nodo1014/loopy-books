import React, { useCallback, useRef } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  SpeaterTimelineView,
  type SpeaterTimelineViewProps,
  isSpeaterVadSupported,
} from '../../modules/speater-vad/src';
import { isWebVadSupported } from '../services/webVadService';
import { WebWaveformTimeline } from './web/WebWaveformTimeline';
import {
  usePlayer,
  usePlayerBuffering,
  usePlayerPosition,
  useSeekSnap,
} from '../context/PlayerContext';
import { usePro } from '../context/ProContext';
import { useTheme } from '../context/ThemeContext';
import { resolveWaveformWindowDuration } from '../services/vadService';
import { TYPOGRAPHY } from '../theme/tokens';
import type { ThemeColors } from './player/types';

/**
 * Isolates 10Hz `usePlayerPosition()` updates from `StudyWaveformBar` so
 * status text, theme/dimension hooks, and callback wrappers never re-render at 10Hz.
 */
const TimelineClockBridge = React.memo(function TimelineClockBridge(
  props: Omit<SpeaterTimelineViewProps, 'currentTime'>
) {
  const positionSec = usePlayerPosition();
  if (Platform.OS === 'web') {
    return <WebWaveformTimeline {...props} currentTime={positionSec} />;
  }
  return <SpeaterTimelineView {...props} currentTime={positionSec} />;
});

interface StudyWaveformBarProps {
  bookmarkPositions: number[];
  onOpenSettings?: () => void;
  colors?: ThemeColors;
  isDark?: boolean;
}

export function StudyWaveformBar({
  bookmarkPositions,
  onOpenSettings,
  colors: colorsProp,
  isDark: isDarkProp,
}: StudyWaveformBarProps) {
  const theme = useTheme();
  const colors = colorsProp ?? theme.colors;
  const isDark = isDarkProp ?? theme.isDark;
  const { width, height } = useWindowDimensions();
  const { waveformWindow } = usePro();
  const isBuffering = usePlayerBuffering();
  const seekSnap = useSeekSnap();
  const {
    studyModeActive,
    vadStatus,
    vadError,
    vadMediaKey,
    segments,
    isPlaying,
    rate,
    durationSec,
    segmentRepeatEnabled,
    isRepeatPauseWaiting,
    abLoop,
    seekTo,
    scrubTo,
  } = usePlayer();

  const lastScrubAtMsRef = useRef(0);
  const scrubInFlightRef = useRef(false);

  const handleSelectTime = useCallback(
    (e: { nativeEvent: { time: number; segmentIndex: number } }) => {
      void seekTo(e.nativeEvent.time);
    },
    [seekTo]
  );

  const handleScrubTime = useCallback(
    (e: { nativeEvent: { time: number; phase: 'changed' | 'ended' } }) => {
      if (e.nativeEvent.phase === 'ended') {
        lastScrubAtMsRef.current = 0;
        void seekTo(e.nativeEvent.time);
        return;
      }
      if (Platform.OS === 'android') {
        const now = Date.now();
        if (scrubInFlightRef.current || now - lastScrubAtMsRef.current < 260) {
          return;
        }
        lastScrubAtMsRef.current = now;
        scrubInFlightRef.current = true;
        void scrubTo(e.nativeEvent.time).finally(() => {
          scrubInFlightRef.current = false;
        });
      } else {
        void scrubTo(e.nativeEvent.time);
      }
    },
    [seekTo, scrubTo]
  );

  if (!studyModeActive) {
    return null;
  }

  const isWeb = Platform.OS === 'web';
  const vadSupported = isWeb ? isWebVadSupported() : isSpeaterVadSupported();
  const showTimeline = vadSupported && (vadStatus === 'ready' || segments.length > 0);
  const trackBg = isDark ? '#101012' : '#EFEFF4';
  const accent = colors.accentLoop;
  const visibleDuration = resolveWaveformWindowDuration(waveformWindow, width, height);

  const formattedError = (() => {
    if (!vadError) return '음성 구간 분석에 실패했습니다';
    if (vadError.includes('App Transport Security')) {
      return '보안 연결(HTTP) 다운로드 제한';
    }
    if (vadError.includes('Unable to download')) {
      return '오디오 다운로드에 실패했습니다';
    }
    return vadError;
  })();

  const statusMsg = (() => {
    if (!vadSupported) return '집중모드 파형은 이 기기에서 지원되지 않습니다';
    if (vadStatus === 'downloading') {
      return segments.length > 0
        ? '자막 구간 사용 중 · 오디오 다운로드 중...'
        : '집중모드 오디오 준비 중...';
    }
    if (vadStatus === 'analyzing') return '음성 에너지 구간 분석 중...';
    if (vadStatus === 'error') return formattedError;
    if (isRepeatPauseWaiting) return '따라 말하기 대기 중...';
    return null;
  })();

  return (
    <View style={styles.container}>
      {statusMsg ? (
        <View style={styles.metaBar}>
          <View style={styles.statusLeft}>
            {(vadStatus === 'downloading' || vadStatus === 'analyzing') && (
              <ActivityIndicator size="small" color={accent} />
            )}
            <Text
              style={[TYPOGRAPHY.caption, styles.statusText, { color: colors.textSecondary }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {statusMsg}
            </Text>
          </View>
        </View>
      ) : null}

      {showTimeline ? (
        <View style={styles.timelineWrapper}>
          <TimelineClockBridge
            style={styles.timeline}
            mediaKey={vadMediaKey}
            segments={segments}
            isPlaying={isPlaying && !isBuffering}
            playbackRate={rate}
            duration={durationSec}
            isLight={!isDark}
            segmentRepeatEnabled={segmentRepeatEnabled}
            abLoopStart={abLoop?.active ? abLoop.startSec : -1}
            abLoopEnd={abLoop?.active ? abLoop.endSec : -1}
            bookmarks={bookmarkPositions}
            visibleDuration={visibleDuration}
            seekSnap={seekSnap}
            onSelectTime={handleSelectTime}
            onScrubTime={handleScrubTime}
            onLongPressWaveform={onOpenSettings}
          />
        </View>
      ) : (
        <View style={[styles.placeholderTrack, { backgroundColor: trackBg }]}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
            {vadStatus === 'downloading'
              ? '스트리밍 재생 중 · 백그라운드 다운로드 완료 후 파형이 표시됩니다'
              : vadStatus === 'analyzing'
                ? Platform.OS === 'ios'
                  ? 'AVAssetReader 에너지 구간 분석 중...'
                  : Platform.OS === 'web'
                    ? 'Web Audio 에너지 구간 분석 중...'
                    : 'MediaCodec 에너지 구간 분석 중...'
                : vadStatus === 'error'
                  ? '파형 생성 불가 (스트리밍 재생 계속)'
                  : '파형 준비 중...'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 5,
  },
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 18,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    paddingRight: 8,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  timelineWrapper: {
    position: 'relative',
    width: '100%',
  },
  timeline: {
    width: '100%',
    height: 58,
    borderRadius: 8,
    overflow: 'hidden',
  },
  placeholderTrack: {
    width: '100%',
    height: 58,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
});
