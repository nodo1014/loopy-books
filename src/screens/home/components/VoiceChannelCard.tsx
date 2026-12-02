import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Check, Pause, Play } from 'lucide-react-native';
import { RetryImage } from '../../../components/RetryImage';
import { useTheme } from '../../../context/ThemeContext';
import {
  getBookChannelCategoryLabel,
  getBookChannelLevelLabel,
} from '../../../services/bookCategories';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { formatTime } from '../../../utils/formatTime';
import { PodcastChannel } from '../../../types/podcast';
import { UnifiedEntry } from '../types';

interface VoiceChannelCardProps {
  entry: UnifiedEntry;
  chartGenreId: string;
  isTabletGrid?: boolean;
  showListTranslation: boolean;
  getTranslatedListTitle: (raw?: string) => string | undefined;
  isChannelActive: boolean;
  isChannelPlaying?: boolean;
  isChannelSubscribed: boolean;
  hasChannelTranscript: boolean;
  quickPlayingId?: string | null;
  positionSec?: number;
  onOpenChannel: (channel: PodcastChannel) => void;
  onQuickPlay?: (channel: PodcastChannel) => void;
}

export const VoiceChannelCard = React.memo(function VoiceChannelCard({
  entry,
  isTabletGrid = false,
  showListTranslation,
  getTranslatedListTitle,
  isChannelActive,
  isChannelPlaying = false,
  isChannelSubscribed,
  hasChannelTranscript,
  quickPlayingId,
  positionSec = 0,
  onOpenChannel,
  onQuickPlay,
}: VoiceChannelCardProps) {
  const { colors } = useTheme();
  const { ch, rank } = entry;

  const handleOpen = React.useCallback(() => {
    onOpenChannel(ch);
  }, [onOpenChannel, ch]);

  const translatedTitle = showListTranslation
    ? getTranslatedListTitle(ch.title)
    : undefined;
  const hasDifferentTranslation = Boolean(
    translatedTitle && translatedTitle !== ch.title
  );

  const categoryLabel = ch.isBooks ? getBookChannelCategoryLabel(ch) : '';
  const levelLabel = getBookChannelLevelLabel(ch.level);

  const hasBadges = Boolean(
    categoryLabel ||
    levelLabel ||
    ch.episodeCount ||
    isChannelSubscribed ||
    isChannelActive
  );

  return (
    <Pressable
      onPress={handleOpen}
      style={[
        styles.curatedRowCard,
        isTabletGrid && styles.curatedRowCardHalf,
        {
          backgroundColor: colors.bgElevated,
          borderColor: isChannelActive
            ? colors.brandAccent
            : colors.borderSubtle,
        },
      ]}
      accessibilityLabel={`${ch.title} 에피소드 목록 열기`}
    >
      <View style={styles.curatedArtWrap}>
        <RetryImage
          uri={ch.artworkUrl}
          style={[
            styles.curatedRowArt,
            { backgroundColor: colors.bgGrouped },
          ]}
        />
      </View>

      <View style={styles.curatedRowMeta}>
        {/* 1. Title Row: full horizontal space */}
        <Text
          style={[
            TYPOGRAPHY.bodyMedium,
            { color: colors.textPrimary, fontWeight: '600' },
          ]}
          numberOfLines={1}
        >
          {rank
            ? `${rank}. ${hasDifferentTranslation ? translatedTitle : ch.title}`
            : hasDifferentTranslation
              ? translatedTitle
              : ch.title}
        </Text>

        {/* 2. Subtitle / Original Title / Author / Voice Description */}
        {hasDifferentTranslation ? (
          <Text
            style={[
              TYPOGRAPHY.footnote,
              { color: colors.textSecondary },
            ]}
            numberOfLines={1}
          >
            {ch.title}
          </Text>
        ) : null}

        {ch.voiceDescription ? (
          <Text
            style={[
              TYPOGRAPHY.footnote,
              { color: colors.textSecondary, fontStyle: 'italic', marginTop: 1 },
            ]}
            numberOfLines={2}
          >
            {`"${ch.voiceDescription}"`}
          </Text>
        ) : ch.author ? (
          <Text
            style={[
              TYPOGRAPHY.footnote,
              { color: colors.textSecondary, fontWeight: '500' },
            ]}
            numberOfLines={1}
          >
            {ch.author}
          </Text>
        ) : null}

        {/* 3. Badges Row at Bottom */}
        {hasBadges ? (
          <View style={styles.badgeRow}>
            {categoryLabel ? (
              <View style={[styles.badgePill, { backgroundColor: '#2563EB18' }]}>
                <Text style={[styles.badgePillText, { color: '#2563EB' }]}>
                  {categoryLabel}
                </Text>
              </View>
            ) : null}
            {levelLabel ? (
              <View style={[styles.badgePill, { backgroundColor: '#0D948818' }]}>
                <Text style={[styles.badgePillText, { color: '#0F766E' }]}>
                  {levelLabel}
                </Text>
              </View>
            ) : null}
            {ch.episodeCount ? (
              <View style={[styles.badgePill, { backgroundColor: colors.bgGrouped }]}>
                <Text style={[styles.badgePillText, { color: colors.textSecondary }]}>
                  {`${ch.episodeCount}트랙`}
                </Text>
              </View>
            ) : null}
            {isChannelSubscribed ? (
              <View style={[styles.badgePill, { backgroundColor: `${colors.accentSuccess}18` }]}>
                <Check
                  size={10}
                  color={colors.accentSuccess}
                  strokeWidth={2.5}
                />
                <Text style={[styles.badgePillText, { color: colors.accentSuccess }]}>구독중</Text>
              </View>
            ) : null}
            {isChannelActive ? (
              <View style={[styles.badgePill, { backgroundColor: `${colors.brandAccent}18` }]}>
                <Text style={[styles.badgePillText, { color: colors.brandAccent }]}>
                  ▶ 재생 중{positionSec > 0 ? ` · ${formatTime(positionSec)}` : ''}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {onQuickPlay ? (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onQuickPlay(ch);
          }}
          hitSlop={HIT_SLOP_44}
          style={({ pressed }) => [
            styles.quickPlayBtn,
            {
              backgroundColor: isChannelPlaying
                ? colors.brandAccent
                : colors.bgGrouped,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
          accessibilityLabel={
            quickPlayingId === ch.id
              ? `${ch.title} 불러오는 중`
              : isChannelPlaying
              ? `${ch.title} 일시정지`
              : `${ch.title} 바로 재생`
          }
        >
          {quickPlayingId === ch.id ? (
            <ActivityIndicator size="small" color={colors.brandAccent} />
          ) : isChannelPlaying ? (
            <Pause size={16} color="#FFFFFF" fill="#FFFFFF" />
          ) : (
            <Play
              size={16}
              color={colors.brandAccent}
              fill={colors.brandAccent}
              style={{ marginLeft: 2 }}
            />
          )}
        </Pressable>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  curatedRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    gap: 14,
  },
  curatedRowCardHalf: {
    width: '49%',
  },
  curatedArtWrap: {
    position: 'relative',
  },
  curatedRowArt: {
    width: 72,
    height: 72,
    borderRadius: 12,
  },
  curatedRowMeta: {
    flex: 1,
    gap: 3,
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 3,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
  },
  badgePillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  quickPlayBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
