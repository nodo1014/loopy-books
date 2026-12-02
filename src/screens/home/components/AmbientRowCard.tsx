import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, Play } from 'lucide-react-native';
import { RetryImage } from '../../../components/RetryImage';
import { usePlayer, usePlayerCoarsePosition } from '../../../context/PlayerContext';
import { useTheme } from '../../../context/ThemeContext';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';
import { formatTime } from '../../../utils/formatTime';

interface AmbientRowCardProps {
  channel: PodcastChannel;
  quickPlayingId: string | null;
  isSubscribed: boolean;
  onOpenChannel: () => void;
  onQuickPlay: () => void;
}

export function AmbientRowCard({
  channel,
  quickPlayingId,
  isSubscribed,
  onOpenChannel,
  onQuickPlay,
}: AmbientRowCardProps) {
  const { colors } = useTheme();
  const { currentEpisode } = usePlayer();
  const positionSec = usePlayerCoarsePosition();

  const isChannelActive =
    currentEpisode?.channelId === channel.id ||
    currentEpisode?.channelTitle === channel.title;

  return (
    <Pressable
      onPress={onOpenChannel}
      style={[
        styles.ambientRowCard,
        {
          backgroundColor: colors.bgElevated,
          borderColor: colors.borderSubtle,
        },
      ]}
      accessibilityLabel={`${channel.title} 에피소드 목록 열기`}
    >
      <Pressable
        onPress={(e) => {
          e?.stopPropagation?.();
          onOpenChannel();
        }}
        accessibilityLabel={`${channel.title} 에피소드 목록 열기`}
      >
        <RetryImage
          uri={channel.artworkUrl}
          style={[
            styles.ambientRowArt,
            { backgroundColor: colors.bgGrouped },
          ]}
        />
      </Pressable>
      <View style={styles.ambientRowMeta}>
        <View style={styles.rowTitleInline}>
          <Text
            style={[
              TYPOGRAPHY.bodyMedium,
              { flexShrink: 1, color: colors.textPrimary },
            ]}
            numberOfLines={1}
          >
            {channel.title}
          </Text>
          {isSubscribed ? (
            <View
              style={[
                styles.miniTag,
                styles.subTagBadge,
                { backgroundColor: `${colors.accentSuccess}20` },
              ]}
            >
              <Check
                size={10}
                color={colors.accentSuccess}
                strokeWidth={2.5}
              />
              <Text
                style={[
                  styles.miniTagText,
                  {
                    color: colors.accentSuccess,
                    fontWeight: '600',
                  },
                ]}
              >
                구독 중
              </Text>
            </View>
          ) : null}
        </View>
        {channel.author ? (
          <Text
            style={[
              TYPOGRAPHY.footnote,
              { color: colors.textSecondary },
            ]}
            numberOfLines={1}
          >
            {channel.author}
          </Text>
        ) : null}
      </View>
      <Pressable
        onPress={(e) => {
          e?.stopPropagation?.();
          onQuickPlay();
        }}
        hitSlop={HIT_SLOP_44}
        style={[
          styles.ambientPlayBtn,
          { backgroundColor: colors.bgGrouped },
        ]}
        accessibilityLabel={isChannelActive ? '이어듣기' : '바로 재생'}
      >
        {quickPlayingId === channel.id ? (
          <ActivityIndicator size="small" color={colors.brandAccent} />
        ) : (
          <>
            <Play
              size={16}
              color={colors.brandAccent}
              fill={colors.brandAccent}
            />
            {isChannelActive ? (
              <Text
                style={[
                  TYPOGRAPHY.footnote,
                  { color: colors.brandAccent, fontWeight: '600' },
                ]}
              >
                {formatTime(positionSec)}
              </Text>
            ) : null}
          </>
        )}
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ambientRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    gap: 14,
  },
  ambientRowArt: {
    width: 68,
    height: 68,
    borderRadius: 12,
  },
  ambientRowMeta: {
    flex: 1,
    gap: 4,
  },
  rowTitleInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    height: 22,
    borderRadius: 5,
  },
  miniTagText: {
    fontSize: 12,
    fontWeight: '600',
  },
  subTagBadge: {
    alignSelf: 'flex-start',
  },
  ambientPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 19,
  },
});
