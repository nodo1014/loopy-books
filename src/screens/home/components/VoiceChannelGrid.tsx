import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { usePlayer } from '../../../context/PlayerContext';
import { useTheme } from '../../../context/ThemeContext';
import { normalizeFeedKey } from '../../../db/storage';
import { SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastChannel } from '../../../types/podcast';
import { UnifiedEntry } from '../types';
import { VoiceChannelCard } from './VoiceChannelCard';

interface VoiceChannelGridProps {
  chartGenreId: string;
  region: string;
  entries: UnifiedEntry[];
  chartsLoading: boolean;
  activeFilterCount: number;
  showListTranslation: boolean;
  getTranslatedListTitle: (raw?: string) => string | undefined;
  quickPlayingId: string | null;
  hasChannelTranscript: (ch: PodcastChannel) => boolean;
  isChannelSubscribed: (ch: PodcastChannel) => boolean;
  onOpenChannel: (ch: PodcastChannel) => void;
  onQuickPlay: (ch: PodcastChannel) => void;
  onResetFilters: () => void;
}

export const VoiceChannelGrid = React.memo(function VoiceChannelGrid({
  chartGenreId,
  region,
  entries,
  chartsLoading,
  activeFilterCount,
  showListTranslation,
  getTranslatedListTitle,
  quickPlayingId,
  hasChannelTranscript,
  isChannelSubscribed,
  onOpenChannel,
  onQuickPlay,
  onResetFilters,
}: VoiceChannelGridProps) {
  const { colors } = useTheme();
  const { currentEpisode, isPlaying } = usePlayer();
  const { width: screenWidth } = useWindowDimensions();
  const isTabletGrid = screenWidth >= 700;

  if (chartsLoading && entries.length === 0) {
    return (
      <ActivityIndicator
        color={colors.brandAccent}
        style={{ paddingVertical: 28 }}
      />
    );
  }

  if (entries.length === 0) {
    return (
      <View
        style={[
          styles.emptyFilterBox,
          {
            backgroundColor: colors.bgElevated,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
          {activeFilterCount > 0
            ? '설정한 조건에 맞는 교재가 없습니다.'
            : '선택한 카테고리에 해당하는 교재가 없습니다.'}
        </Text>
        {activeFilterCount > 0 ? (
          <Pressable
            onPress={onResetFilters}
            style={[styles.voiceFilterPill, { backgroundColor: colors.brandAccent }]}
          >
            <Text style={[TYPOGRAPHY.caption, { color: '#FFFFFF', fontWeight: '600' }]}>
              필터 초기화
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.curatedGrid, isTabletGrid && styles.curatedGridTablet]}>
      {entries.map((entry) => {
        const { ch } = entry;
        const isChannelActive =
          currentEpisode?.channelId === ch.id ||
          currentEpisode?.channelTitle === ch.title;

        return (
          <VoiceChannelCard
            key={`${chartGenreId}:${normalizeFeedKey(ch.feedUrl || ch.id)}`}
            entry={entry}
            chartGenreId={chartGenreId}
            isTabletGrid={isTabletGrid}
            showListTranslation={showListTranslation}
            getTranslatedListTitle={getTranslatedListTitle}
            isChannelActive={isChannelActive}
            isChannelPlaying={isChannelActive && isPlaying}
            isChannelSubscribed={isChannelSubscribed(ch)}
            hasChannelTranscript={hasChannelTranscript(ch)}
            quickPlayingId={quickPlayingId}
            positionSec={0}
            onOpenChannel={onOpenChannel}
            onQuickPlay={onQuickPlay}
          />
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  emptyFilterBox: {
    marginHorizontal: SPACING.screenPadding,
    padding: 24,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    alignItems: 'center',
    gap: 12,
  },
  voiceFilterPill: {
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  curatedGrid: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 10,
  },
  curatedGridTablet: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 0,
    rowGap: 10,
  },
  hallOfFameBanner: {
    width: '100%',
    padding: 16,
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    gap: 8,
    marginBottom: 4,
  },
  hallOfFameHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hallOfFameTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  miniTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 24,
    borderRadius: 6,
  },
  miniTagText: {
    fontSize: 12,
    fontWeight: '700',
  },
  hallOfFameDesc: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 21,
  },
});
