import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEventListener } from 'expo';
import * as Haptics from 'expo-haptics';
import { ExportedFileItem } from '../../types';
import { formatTime } from '../../data/videos';
import { useTheme } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';
import { MediaInspectResult } from '../../core/appleMediaPipeline';
import { getFormatMeta } from '../libraryUtils';
import { SeekBar } from '../SeekBar';
import { LibraryFileDetailsStyles } from './LibraryFileDetailsModal.styles';

export interface LibraryMediaPreviewCardProps {
  styles: LibraryFileDetailsStyles;
  colors: ReturnType<typeof useTheme>['colors'];
  isDark: boolean;
  isVideo: boolean;
  file: ExportedFileItem;
  activeThumbnailUri?: string | null;
  mediaInfo: MediaInspectResult | null;
  meta?: ReturnType<typeof getFormatMeta>;
  fileDurationText: string | null;
  fileSizeText: string;
  resumeTime: number;
  onPlay: (time: number) => void;
}

export const LibraryMediaPreviewCard: React.FC<LibraryMediaPreviewCardProps> = React.memo(({
  styles,
  colors,
  isDark,
  isVideo,
  file,
  activeThumbnailUri,
  mediaInfo,
  fileDurationText,
  fileSizeText,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playerDuration, setPlayerDuration] = useState(0);
  const [seekingRatio, setSeekingRatio] = useState<number | null>(null);

  // ⭐️ 독립된 경량 플레이어 (메인 플레이어 상태를 전혀 덮어쓰지 않고 인라인으로만 재생)
  const source = useMemo(() => {
    if (!file?.fileUri) return null;
    return { uri: file.fileUri };
  }, [file?.fileUri]);

  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
    p.volume = 1.0;
    p.timeUpdateEventInterval = 0.25; // 250ms interval for smooth preview slider
  });

  // 전체 재생 시간 산출 (플레이어 보고값 우선, 메타데이터 fallback)
  const totalDuration = useMemo(() => {
    if (playerDuration > 0) return playerDuration;
    if (mediaInfo?.duration && mediaInfo.duration > 0) return mediaInfo.duration;
    if (typeof (file as any).duration === 'number' && (file as any).duration > 0) {
      return (file as any).duration;
    }
    return 0;
  }, [playerDuration, mediaInfo?.duration, file]);

  // 플레이어 이벤트 리스너 등록
  useEventListener(player, 'playingChange', ({ isPlaying: playing }) => {
    setIsPlaying(playing);
    if (playing) {
      setHasStarted(true);
    }
  });

  useEventListener(player, 'playToEnd', () => {
    setIsPlaying(false);
  });

  useEventListener(player, 'timeUpdate', ({ currentTime: curr }) => {
    if (typeof curr === 'number' && !isNaN(curr)) {
      setCurrentTime(curr);
    }
    if (player?.duration && player.duration > 0 && player.duration !== playerDuration) {
      setPlayerDuration(player.duration);
    }
  });

  useEventListener(player, 'statusChange', () => {
    if (player?.duration && player.duration > 0) {
      setPlayerDuration(player.duration);
    }
  });

  // 모달 닫힘 또는 파일 변경 시 인라인 미리보기 즉시 정지
  useEffect(() => {
    return () => {
      try {
        player?.pause();
      } catch {}
    };
  }, [player, file.id]);

  // 재생/일시정지 토글
  const handleTogglePlay = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (!player) return;
    if (!hasStarted) {
      setHasStarted(true);
    }
    if (isPlaying) {
      player.pause();
    } else {
      player.play();
    }
  }, [player, isPlaying, hasStarted]);

  // 좌우 10초 스킵
  const handleSkip = useCallback((seconds: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (!player) return;
    if (!hasStarted) {
      setHasStarted(true);
    }
    const cur = player.currentTime || 0;
    const dur = totalDuration > 0 ? totalDuration : (player.duration || 999999);
    const target = Math.max(0, Math.min(dur, cur + seconds));

    if (typeof player.seekBy === 'function') {
      try {
        player.seekBy(seconds);
      } catch {
        player.currentTime = target;
      }
    } else {
      player.currentTime = target;
    }
    setCurrentTime(target);
  }, [player, hasStarted, totalDuration]);

  // 하단 슬라이더 탐색 (시크)
  const handleSeek = useCallback((targetTime: number) => {
    if (!player) return;
    if (!hasStarted) {
      setHasStarted(true);
    }
    try {
      player.currentTime = targetTime;
    } catch {}
    setCurrentTime(targetTime);
  }, [player, hasStarted]);

  const previewDisplayTime = seekingRatio !== null && totalDuration > 0
    ? seekingRatio * totalDuration
    : currentTime;

  const previewProgress = totalDuration > 0
    ? Math.max(0, Math.min(1, currentTime / totalDuration))
    : 0;

  return (
    <View style={styles.previewCardWrapper}>
      {isVideo ? (
        /* 비디오 전용 16:9 프리뷰 박스 (화면 위 오버레이 버튼 제거, 왼쪽 상단 프리뷰 뱃지만 유지) */
        <TouchableOpacity
          style={styles.previewMediaBox}
          activeOpacity={0.95}
          onPress={handleTogglePlay}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? '미리보기 일시정지' : '미리보기 재생'}
        >
          {hasStarted ? (
            <VideoView
              player={player}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              nativeControls={false}
              pointerEvents="none"
            />
          ) : activeThumbnailUri ? (
            <Image
              source={{ uri: activeThumbnailUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.previewPlaceholderBox}>
              <Ionicons name="videocam" size={40} color={colors.textMuted} />
            </View>
          )}

          {/* 왼쪽 상단 프리뷰 뱃지만 단독 유지 */}
          <View style={styles.previewFormatBadge} pointerEvents="none">
            <Text style={styles.previewFormatBadgeText}>미리보기</Text>
          </View>
        </TouchableOpacity>
      ) : (
        /* 🎵 오디오 전용 16:9 프리뷰 박스 (앨범아트 / 톤다운 미니멀 사운드웨이브 디자인) */
        <TouchableOpacity
          style={styles.audioPreviewBox}
          activeOpacity={0.95}
          onPress={handleTogglePlay}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? '미리보기 일시정지' : '미리보기 재생'}
        >
          {activeThumbnailUri ? (
            <Image
              source={{ uri: activeThumbnailUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.audioVisualizerContainer}>
              {/* 은은한 톤다운 모노크롬 이퀄라이저 파형 바 */}
              <View style={styles.audioWaveformRow}>
                {[28, 55, 40, 75, 48, 92, 68, 38, 82, 58, 34, 72, 88, 52, 64, 32, 48, 76, 42].map(
                  (h, i) => (
                    <View
                      key={i}
                      style={[
                        styles.audioWaveformBar,
                        {
                          height: `${h}%`,
                          backgroundColor: isDark
                            ? i % 2 === 0
                              ? 'rgba(255, 255, 255, 0.22)'
                              : 'rgba(255, 255, 255, 0.12)'
                            : i % 2 === 0
                            ? 'rgba(0, 0, 0, 0.18)'
                            : 'rgba(0, 0, 0, 0.10)',
                        },
                      ]}
                    />
                  )
                )}
              </View>

              <View style={styles.audioGlowDisc}>
                <Ionicons
                  name="musical-notes"
                  size={34}
                  color={isDark ? '#d4d4d8' : '#52525b'}
                />
              </View>
            </View>
          )}

          {/* 왼쪽 상단 프리뷰 뱃지만 단독 유지 */}
          <View style={styles.previewFormatBadge} pointerEvents="none">
            <Text style={styles.previewFormatBadgeText}>미리보기</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* ⭐️ 슬라이더 및 슬라이더 아래 스킵/재생 버튼 컨트롤러 */}
      <View style={styles.previewControlsWrapper}>
        {/* 1. 인라인 탐색 슬라이더 */}
        <SeekBar
          progress={previewProgress}
          onSeeking={(ratio) => setSeekingRatio(ratio)}
          onSeek={(ratio) => {
            setSeekingRatio(null);
            handleSeek(ratio * totalDuration);
          }}
          height={26}
          trackHeight={4}
          thumbSize={12}
          trackColor={isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.08)'}
          fillColor={ACCENT_COLORS.sky.primary}
          thumbColor="#ffffff"
          showThumb={true}
        />

        {/* 재생 시간 / 총 길이 타임코드 */}
        <View style={styles.previewTimeRow}>
          <Text style={styles.previewTimeText}>{formatTime(previewDisplayTime)}</Text>
          <Text style={styles.previewTimeText}>
            {totalDuration > 0 ? formatTime(totalDuration) : '--:--'}
          </Text>
        </View>

        {/* 2. 슬라이더 아래 스킵과 재생/정지 버튼 행 */}
        <View style={styles.previewControlsRow}>
          {/* 10초 뒤로 건너뛰기 */}
          <TouchableOpacity
            style={styles.previewSkipBtn}
            onPress={() => handleSkip(-10)}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="10초 뒤로 건너뛰기"
          >
            <Ionicons name="play-back" size={17} color={colors.textPrimary} />
            <Text style={styles.previewSkipText}>10s</Text>
          </TouchableOpacity>

          {/* 중앙 재생 / 일시정지 */}
          <TouchableOpacity
            style={styles.previewPlayPauseBtn}
            onPress={handleTogglePlay}
            activeOpacity={0.8}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? '미리보기 일시정지' : '미리보기 재생'}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={25}
              color={isDark ? '#18181b' : '#ffffff'}
              style={{ marginLeft: isPlaying ? 0 : 2 }}
            />
          </TouchableOpacity>

          {/* 10초 앞으로 건너뛰기 */}
          <TouchableOpacity
            style={styles.previewSkipBtn}
            onPress={() => handleSkip(10)}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="10초 앞으로 건너뛰기"
          >
            <Ionicons name="play-forward" size={17} color={colors.textPrimary} />
            <Text style={styles.previewSkipText}>10s</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 파일 타이틀 & 기본 스펙 */}
      <View style={styles.mediaTitleWrap}>
        <Text style={styles.mediaFileName} numberOfLines={2}>
          {file.fileName}
        </Text>
        <Text style={styles.mediaFileMetaSub}>
          {fileDurationText ? `길이: ${fileDurationText} · ` : ''}
          용량: {fileSizeText}
        </Text>
      </View>
    </View>
  );
});

LibraryMediaPreviewCard.displayName = 'LibraryMediaPreviewCard';
