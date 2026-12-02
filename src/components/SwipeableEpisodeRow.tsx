/* eslint-disable react-hooks/refs */
import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CheckCircle2,
  CheckSquare,
  Download,
  ListPlus,
  Square,
  Star,
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { TYPOGRAPHY } from '../theme/tokens';
import { PodcastEpisode } from '../types/podcast';
import { formatTime } from '../utils/formatTime';
import { decodeHtmlEntities } from '../utils/cleanHtml';
import { EpisodeDurationBadge } from './EpisodeDurationBadge';

interface SwipeableEpisodeRowProps {
  episode: PodcastEpisode;
  translatedTitle?: string;
  episodeNumber?: number;
  savedPos?: { positionSec: number; durationSec: number } | null;
  isCurrent?: boolean;
  isPlaying?: boolean;
  isFav: boolean;
  isDownloaded: boolean;
  isDownloading: boolean;
  selectMode: boolean;
  isSelected: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
  onToggleDownload: () => void;
  onAddToQueue?: () => void;
  onLongPress?: () => void;
}

const DEFAULT_ACTION_WIDTH = 112;

export function SwipeableEpisodeRow({
  episode,
  translatedTitle,
  episodeNumber,
  savedPos,
  isCurrent = false,
  isPlaying = false,
  isFav,
  isDownloaded,
  isDownloading,
  selectMode,
  isSelected,
  onPress,
  onToggleFavorite,
  onToggleDownload,
  onAddToQueue,
  onLongPress,
}: SwipeableEpisodeRowProps) {
  const { colors, isDark } = useTheme();
  const translateX = useRef(new Animated.Value(0)).current;
  const isOpenRef = useRef(false);

  const actionWidth = onAddToQueue ? 168 : DEFAULT_ACTION_WIDTH;

  const snapTo = (toValue: number) => {
    isOpenRef.current = toValue !== 0;
    Animated.spring(translateX, {
      toValue,
      useNativeDriver: true,
      bounciness: 0,
      speed: 20,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        !selectMode && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => {
        const base = isOpenRef.current ? -actionWidth : 0;
        const next = Math.min(0, Math.max(-actionWidth, base + g.dx));
        translateX.setValue(next);
      },
      onPanResponderRelease: (_, g) => {
        const base = isOpenRef.current ? -actionWidth : 0;
        const finalX = base + g.dx;
        if (finalX < -actionWidth / 2 || g.vx < -0.3) {
          snapTo(-actionWidth);
        } else {
          snapTo(0);
        }
      },
      onPanResponderTerminate: () => {
        snapTo(0);
      },
      onPanResponderTerminationRequest: () => true,
    })
  ).current;

  const effectiveDuration =
    savedPos && savedPos.durationSec > 0
      ? savedPos.durationSec
      : episode.durationSec;
  const resumeSec = savedPos?.positionSec ?? 0;
  const progressRatio =
    effectiveDuration > 0 && resumeSec > 3
      ? Math.min(1, Math.max(0, resumeSec / effectiveDuration))
      : 0;

  const displayTitle = decodeHtmlEntities(episode.title);
  const displayTranslatedTitle = translatedTitle ? decodeHtmlEntities(translatedTitle) : undefined;

  const metaParts = [
    episodeNumber != null ? `#${episodeNumber}` : '',
    episode.publishedAt ? episode.publishedAt.slice(0, 10) : '',
    resumeSec > 3 ? `${formatTime(resumeSec)} 이어듣기` : '',
    isFav ? '★' : '',
    isDownloaded ? '저장됨' : '',
  ].filter(Boolean);

  return (
    <View
      style={[
        styles.container,
        { borderBottomColor: colors.borderSubtle },
      ]}
    >
      <View style={[styles.actionsBehind, { width: actionWidth }]}>
        {onAddToQueue ? (
          <Pressable
            onPress={() => {
              onAddToQueue();
              snapTo(0);
            }}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.brandAccent },
            ]}
            accessibilityLabel="다음에 재생"
          >
            <ListPlus size={19} color="#FFFFFF" />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => {
            onToggleFavorite();
            snapTo(0);
          }}
          style={[
            styles.actionBtn,
            { backgroundColor: colors.accentBookmark },
          ]}
          accessibilityLabel="즐겨찾기"
        >
          <Star
            size={18}
            color="#FFFFFF"
            fill={isFav ? '#FFFFFF' : 'transparent'}
          />
        </Pressable>
        <Pressable
          onPress={() => {
            onToggleDownload();
            snapTo(0);
          }}
          style={[
            styles.actionBtn,
            {
              backgroundColor: isDownloaded
                ? colors.accentSuccess
                : colors.accentLoop,
            },
          ]}
          accessibilityLabel="오프라인 다운로드"
        >
          {isDownloading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : isDownloaded ? (
            <CheckCircle2 size={18} color="#FFFFFF" />
          ) : (
            <Download size={18} color="#FFFFFF" />
          )}
        </Pressable>
      </View>

      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.frontRow,
          {
            backgroundColor: isFav
              ? isDark
                ? '#2B2416'
                : '#FFFBEB'
              : colors.bgElevated,
            borderLeftWidth: isFav ? 3 : 0,
            borderLeftColor: colors.accentBookmark,
            transform: [{ translateX }],
          },
        ]}
      >
        <Pressable
          onPress={() => {
            if (isOpenRef.current) {
              snapTo(0);
              return;
            }
            onPress();
          }}
          onLongPress={() => {
            if (onLongPress) {
              onLongPress();
            } else if (onAddToQueue) {
              onAddToQueue();
            }
          }}
          delayLongPress={350}
          style={styles.rowPressable}
        >
          {selectMode ? (
            isSelected ? (
              <CheckSquare size={20} color={colors.brandAccent} />
            ) : (
              <Square size={20} color={colors.textSecondary} />
            )
          ) : null}
          <View style={styles.textWrap}>
            {displayTranslatedTitle && displayTranslatedTitle !== displayTitle ? (
              <>
                <Text
                  style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}
                  numberOfLines={2}
                >
                  {displayTranslatedTitle}
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {displayTitle}
                </Text>
              </>
            ) : (
              <Text
                style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}
                numberOfLines={2}
              >
                {displayTitle}
              </Text>
            )}

            <View style={styles.bottomMetaRow}>
              {effectiveDuration > 0 ? (
                <EpisodeDurationBadge
                  durationSec={effectiveDuration}
                  isCurrent={isCurrent}
                  isPlaying={isPlaying}
                />
              ) : null}

              {metaParts.length > 0 ? (
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    styles.metaText,
                    {
                      color: isCurrent || resumeSec > 3
                        ? colors.brandAccent
                        : isDownloaded
                          ? colors.accentSuccess
                          : colors.textSecondary,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {metaParts.join(' · ')}
                </Text>
              ) : null}

              {episode.transcriptUrl ? (
                <View
                  style={[
                    styles.transcriptBadge,
                    { backgroundColor: isDark ? '#1E293B' : '#F0F9FF' },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      { color: colors.accentLoop, fontWeight: '700' },
                    ]}
                  >
                    자막
                  </Text>
                </View>
              ) : null}
            </View>

            {progressRatio > 0 ? (
              <View
                style={[styles.miniBarTrack, { backgroundColor: colors.bgGrouped }]}
              >
                <View
                  style={[
                    styles.miniBarFill,
                    {
                      width: `${progressRatio * 100}%`,
                      backgroundColor: colors.brandAccent,
                    },
                  ]}
                />
              </View>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionsBehind: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: DEFAULT_ACTION_WIDTH,
    flexDirection: 'row',
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frontRow: {
    width: '100%',
  },
  rowPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 10,
  },
  textWrap: {
    flex: 1,
    gap: 4,
  },
  bottomMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
    flexWrap: 'wrap',
  },
  metaText: {
    flexShrink: 1,
  },
  miniBarTrack: {
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
    marginTop: 3,
  },
  miniBarFill: {
    height: '100%',
    borderRadius: 1.5,
  },
  transcriptBadge: {
    paddingHorizontal: 6,
    height: 20,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
