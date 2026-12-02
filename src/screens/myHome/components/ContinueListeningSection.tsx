import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Pause, Play, X } from 'lucide-react-native';
import { RetryImage } from '../../../components/RetryImage';
import { usePlayer, usePlayerBuffering, usePlayerCoarsePosition } from '../../../context/PlayerContext';
import { useTheme } from '../../../context/ThemeContext';
import { PlaybackPosition } from '../../../db/storage';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel, RecentPlayItem } from '../../../types/podcast';
import { formatTime } from '../../../utils/formatTime';

interface ContinueListeningSectionProps {
  recentPlays: RecentPlayItem[];
  savedPositions: Map<string, PlaybackPosition>;
  resolveChannel: (item: RecentPlayItem) => PodcastChannel | null;
  onDismiss: (episodeId: string) => void;
}

export function ContinueListeningSection({
  recentPlays,
  savedPositions,
  resolveChannel,
  onDismiss,
}: ContinueListeningSectionProps) {
  const { colors } = useTheme();
  const isBuffering = usePlayerBuffering();
  const {
    currentEpisode,
    isPlaying,
    durationSec,
    playEpisode,
    togglePlayPause,
    setPlayerExpanded,
  } = usePlayer();
  const positionSec = usePlayerCoarsePosition();

  if (recentPlays.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text
        style={[
          TYPOGRAPHY.title2,
          styles.sectionTitle,
          { color: colors.textPrimary, fontWeight: '700' },
        ]}
      >
        내가 듣던 목소리
      </Text>
      <View style={styles.resumeList}>
        {recentPlays.slice(0, 3).map((item) => {
          const isCurrent = currentEpisode?.id === item.episode.id;
          const livePos = isCurrent ? positionSec : item.positionSec;
          const liveDur =
            isCurrent && durationSec > 0
              ? durationSec
              : item.durationSec > 0
                ? item.durationSec
                : item.episode.durationSec;
          const ratio =
            liveDur > 0 ? Math.min(1, Math.max(0, livePos / liveDur)) : 0;
          const resolvedCh = resolveChannel(item);

          return (
            <Pressable
              key={item.episode.id}
              onPress={() => {
                if (isCurrent) {
                  setPlayerExpanded(true);
                  return;
                }
                void playEpisode(
                  item.episode,
                  livePos > 3 ? livePos : undefined,
                  resolvedCh ?? undefined
                );
              }}
              style={[
                styles.resumeCard,
                {
                  backgroundColor: colors.bgElevated,
                  borderColor: isCurrent
                    ? colors.brandAccent
                    : colors.borderSubtle,
                },
              ]}
            >
              <RetryImage
                uri={item.episode.artworkUrl || resolvedCh?.artworkUrl || ''}
                style={[
                  styles.resumeArt,
                  { backgroundColor: colors.bgGrouped },
                ]}
              />
              <View style={styles.resumeMeta}>
                <Text
                  style={[
                    TYPOGRAPHY.headline,
                    { color: colors.textPrimary, fontWeight: '600' },
                  ]}
                  numberOfLines={2}
                >
                  {item.episode.title}
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.footnote,
                    { color: colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {item.episode.channelTitle}
                  {liveDur > 0
                    ? ` · ${formatTime(livePos)} / ${formatTime(liveDur)}`
                    : livePos > 0
                      ? ` · ${formatTime(livePos)}`
                      : ''}
                </Text>
                {liveDur > 0 ? (
                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: colors.bgGrouped },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${Math.max(4, ratio * 100)}%`,
                          backgroundColor: colors.brandAccent,
                        },
                      ]}
                    />
                  </View>
                ) : null}
              </View>

              <Pressable
                onPress={(e) => {
                  e?.stopPropagation?.();
                  if (isCurrent) {
                    void togglePlayPause();
                  } else {
                    void playEpisode(
                      item.episode,
                      livePos > 3 ? livePos : undefined,
                      resolvedCh ?? undefined
                    );
                  }
                }}
                hitSlop={HIT_SLOP_44}
                style={[
                  styles.playPill,
                  { backgroundColor: colors.brandAccent },
                ]}
                accessibilityLabel={
                  isCurrent && isBuffering
                    ? '오디오 불러오는 중'
                    : isCurrent && isPlaying
                    ? '일시정지'
                    : '이어듣기'
                }
              >
                {isCurrent && isBuffering ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : isCurrent && isPlaying ? (
                  <Pause size={18} color="#FFFFFF" fill="#FFFFFF" />
                ) : (
                  <Play size={18} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 2 }} />
                )}
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e?.stopPropagation?.();
                  onDismiss(item.episode.id);
                }}
                hitSlop={HIT_SLOP_44}
                style={styles.dismissBtn}
                accessibilityLabel="기록 삭제"
              >
                <X size={18} color={colors.textSecondary} />
              </Pressable>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 12,
  },
  sectionTitle: {
    paddingHorizontal: SPACING.screenPadding,
  },
  resumeList: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 12,
  },
  resumeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    gap: 12,
  },
  resumeArt: {
    width: 72,
    height: 72,
    borderRadius: 14,
  },
  resumeMeta: {
    flex: 1,
    gap: 5,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  playPill: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
