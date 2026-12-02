import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, Play } from 'lucide-react-native';
import { RetryImage } from '../../../components/RetryImage';
import { usePlayer, usePlayerCoarsePosition } from '../../../context/PlayerContext';
import { useTheme } from '../../../context/ThemeContext';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';
import { formatTime } from '../../../utils/formatTime';

interface AmbientCardProps {
  channel: PodcastChannel;
  subtitle: string;
  large?: boolean;
  cardWidth?: number;
  quickPlayingId: string | null;
  hasTranscript: boolean;
  isSubscribed: boolean;
  onOpenChannel: () => void;
  onQuickPlay: () => void;
}

export function AmbientCard({
  channel,
  subtitle,
  large = false,
  cardWidth,
  quickPlayingId,
  hasTranscript,
  isSubscribed,
  onOpenChannel,
  onQuickPlay,
}: AmbientCardProps) {
  const { colors } = useTheme();
  const { currentEpisode, durationSec } = usePlayer();
  const positionSec = usePlayerCoarsePosition();
  const resolvedWidth = cardWidth ?? 163;

  const isChannelActive =
    currentEpisode?.channelId === channel.id ||
    currentEpisode?.channelTitle === channel.title;
  const activeRatio =
    isChannelActive && durationSec > 0
      ? Math.min(1, Math.max(0, positionSec / durationSec))
      : 0;

  return (
    <View style={[large ? styles.catCard : styles.voiceCardCompact, { width: resolvedWidth }]}>
      <Pressable
        onPress={onOpenChannel}
        style={styles.catArtWrap}
        accessibilityLabel={`${channel.title} 에피소드 목록 열기`}
      >
        <RetryImage
          uri={channel.artworkUrl}
          style={[
            large ? styles.catArt : styles.voiceArtCompact,
            {
              width: resolvedWidth,
              height: resolvedWidth,
              backgroundColor: colors.bgGrouped,
            },
          ]}
        />
        {hasTranscript ? (
          <View
            style={[
              styles.transcriptBadge,
              { backgroundColor: colors.accentLoop },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: '#FFFFFF', fontWeight: '700' },
              ]}
            >
              자막
            </Text>
          </View>
        ) : null}
        {isChannelActive ? (
          <View style={styles.cardProgressTrack}>
            <View
              style={[
                styles.cardProgressFill,
                {
                  width: `${Math.max(4, activeRatio * 100)}%`,
                  backgroundColor: colors.brandAccent,
                },
              ]}
            />
          </View>
        ) : null}
        <Pressable
          onPress={onQuickPlay}
          hitSlop={HIT_SLOP_44}
          style={[styles.previewBadge, { backgroundColor: colors.bgElevated }]}
          accessibilityLabel={isChannelActive ? '이어듣기' : '바로 재생'}
        >
          {quickPlayingId === channel.id ? (
            <ActivityIndicator size="small" color={colors.brandAccent} />
          ) : (
            <>
              <Play
                size={14}
                color={colors.brandAccent}
                fill={colors.brandAccent}
              />
              {isChannelActive ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.brandAccent, fontWeight: '600' }]}>
                  {formatTime(positionSec)}
                </Text>
              ) : null}
            </>
          )}
        </Pressable>
      </Pressable>
      <Pressable
        onPress={onOpenChannel}
        accessibilityLabel={`${channel.title} 에피소드 목록 열기`}
      >
        <View style={styles.compactTitleRow}>
          <Text
            style={[
              TYPOGRAPHY.subhead,
              styles.compactCardTitle,
              {
                fontWeight: '600',
                color: colors.textPrimary,
              },
            ]}
            numberOfLines={2}
          >
            {channel.title}
          </Text>
          {channel.isTheater || channel.mood === '오디오 극장' ? (
            <View style={{ backgroundColor: '#8B5CF620', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4, marginLeft: 2 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#7C3AED' }}>극장</Text>
            </View>
          ) : null}
          {channel.is19 ? (
            <View style={{ backgroundColor: '#EF444420', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4, marginLeft: 2 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626' }}>19+</Text>
            </View>
          ) : null}
          {isSubscribed ? (
            <Check size={14} color={colors.accentSuccess} strokeWidth={2.5} />
          ) : null}
        </View>
        {subtitle ? (
          <Text
            style={[TYPOGRAPHY.footnote, { color: colors.textSecondary, marginTop: 2 }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  catCard: {
    width: 168,
    gap: 8,
  },
  voiceCardCompact: {
    width: 148,
    gap: 6,
  },
  catArtWrap: {
    position: 'relative',
  },
  catArt: {
    width: 168,
    height: 168,
    borderRadius: 14,
  },
  voiceArtCompact: {
    width: 148,
    height: 148,
    borderRadius: 14,
  },
  transcriptBadge: {
    position: 'absolute',
    left: 6,
    top: 6,
    paddingHorizontal: 6,
    height: 20,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardProgressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  cardProgressFill: {
    height: '100%',
  },
  previewBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 15,
  },
  compactTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  compactCardTitle: {
    flexShrink: 1,
  },
});
