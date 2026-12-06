import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ListOrdered from 'lucide-react-native/icons/list-ordered';
import Play from 'lucide-react-native/icons/play';
import { usePlayer } from '../../context/PlayerContext';
import {
  ensureBookShowEpisodesLoaded,
  getBookAllEpisodes,
  getBookChannelById,
  isBookShowFeedUrl,
} from '../../services/bookCatalogAdapter';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../theme/tokens';
import type { PodcastChannel } from '../../types/podcast';
import { decodeHtmlEntities } from '../../utils/cleanHtml';
import { matchTocLinesToEpisodes } from './tocMatcher';
import type { PlayerTableOfContentsViewProps } from './types';

function isHeadingLine(line: string): boolean {
  return /^(?:Part\s*\d+|Chapter\s*\d+|Unit\s*\d+|Day\s*\d+|Section\s*\d+|Lesson\s*\d+|STEP\s*\d+|ROUND\s*\d+|Review\b|부록\b|머리말\b|일러두기\b|이 책의 구성|제\d+[장부편과])/i.test(
    line
  );
}

export const PlayerTableOfContentsView = React.memo(
  function PlayerTableOfContentsView({
    episode,
    channel,
    colors,
    isDark,
    onOpenChannelHome,
  }: PlayerTableOfContentsViewProps) {
    const { playQueue, currentEpisode } = usePlayer();

    const resolvedBook = useMemo<PodcastChannel | null>(() => {
      const fallback = getBookChannelById(episode.channelId);
      const base = channel ?? fallback;
      if (!base) return null;
      return {
        ...fallback,
        ...base,
        tableOfContents:
          channel?.tableOfContents || fallback?.tableOfContents,
      };
    }, [channel, episode.channelId]);

    const displayBookTitle = decodeHtmlEntities(
      resolvedBook?.title || episode.channelTitle
    );

    const tocLines = useMemo(() => {
      const raw = decodeHtmlEntities((resolvedBook?.tableOfContents || '').trim());
      if (!raw) return [];
      return raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line, idx, arr) => {
          if (line.length > 0) return true;
          return idx > 0 && idx < arr.length - 1 && arr[idx - 1].length > 0;
        });
    }, [resolvedBook?.tableOfContents]);

    const [shardRev, setShardRev] = useState(0);
    useEffect(() => {
      const feedUrl = resolvedBook?.feedUrl;
      if (!feedUrl || !isBookShowFeedUrl(feedUrl)) return;
      if (getBookAllEpisodes(feedUrl, 'oldest').length > 0) return;
      let alive = true;
      void ensureBookShowEpisodesLoaded(feedUrl).then((loaded) => {
        if (alive && loaded) setShardRev((n) => n + 1);
      });
      return () => {
        alive = false;
      };
    }, [resolvedBook?.feedUrl]);

    const bookEpisodes = useMemo(() => {
      if (!resolvedBook?.feedUrl || !isBookShowFeedUrl(resolvedBook.feedUrl)) {
        return [];
      }
      return getBookAllEpisodes(resolvedBook.feedUrl, 'oldest');
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [resolvedBook?.feedUrl, shardRev]);

    const matchedIndices = useMemo(
      () => matchTocLinesToEpisodes(tocLines, bookEpisodes),
      [tocLines, bookEpisodes]
    );

    return (
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {displayBookTitle ? (
          <Pressable
            onPress={onOpenChannelHome}
            disabled={!onOpenChannelHome}
            hitSlop={HIT_SLOP_44}
            style={styles.bookHeaderRow}
          >
            <Text
              style={[styles.bookTitle, { color: colors.brandAccent }]}
              numberOfLines={2}
            >
              {displayBookTitle}
            </Text>
            {onOpenChannelHome ? (
              <ChevronRight size={15} color={colors.brandAccent} />
            ) : null}
          </Pressable>
        ) : null}

        {tocLines.length > 0 ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              목차
            </Text>
            <View style={styles.tocList}>
              {tocLines.map((line, idx) => {
                if (!line) {
                  return <View key={`gap_${idx}`} style={styles.lineSpacer} />;
                }
                const heading = isHeadingLine(line);
                const matchedIndex = matchedIndices[idx] ?? null;
                const matchedEp =
                  matchedIndex !== null ? bookEpisodes[matchedIndex] : null;
                const isActive = Boolean(
                  matchedEp && currentEpisode?.id === matchedEp.id
                );

                if (matchedEp && matchedIndex !== null) {
                  return (
                    <Pressable
                      key={`toc_${idx}`}
                      onPress={() => {
                        void playQueue(
                          bookEpisodes,
                          matchedIndex,
                          resolvedBook ?? undefined
                        );
                      }}
                      hitSlop={{ top: 2, bottom: 2, left: 4, right: 4 }}
                      accessibilityRole="button"
                      accessibilityLabel={`${line}, 트랙 ${matchedIndex + 1} 재생`}
                      style={({ pressed }) => [
                        styles.tocInteractiveRow,
                        isActive
                          ? {
                              backgroundColor: colors.brandAccent + '14',
                              borderColor: colors.brandAccent + '38',
                            }
                          : {
                              borderColor: 'transparent',
                            },
                        pressed && { opacity: 0.72 },
                      ]}
                    >
                      <Text
                        style={[
                          heading ? styles.headingLineInRow : styles.itemLineInRow,
                          {
                            color: isActive
                              ? colors.brandAccent
                              : heading
                              ? colors.textPrimary
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {line}
                      </Text>

                      <View
                        style={[
                          styles.trackBadge,
                          isActive
                            ? {
                                backgroundColor: colors.brandAccent,
                              }
                            : {
                                backgroundColor: isDark
                                  ? 'rgba(255,255,255,0.08)'
                                  : 'rgba(0,0,0,0.05)',
                              },
                        ]}
                      >
                        <Text
                          style={[
                            styles.trackBadgeText,
                            {
                              color: isActive ? '#FFFFFF' : colors.textSecondary,
                            },
                          ]}
                        >
                          {isActive ? '재생 중' : `트랙 ${matchedIndex + 1}`}
                        </Text>
                        <Play
                          size={10}
                          color={isActive ? '#FFFFFF' : colors.brandAccent}
                          fill={isActive ? '#FFFFFF' : colors.brandAccent}
                        />
                      </View>
                    </Pressable>
                  );
                }

                return (
                  <Text
                    key={`toc_${idx}`}
                    selectable
                    style={[
                      heading ? styles.headingLine : styles.itemLine,
                      {
                        color: heading
                          ? colors.textPrimary
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {line}
                  </Text>
                );
              })}
            </View>
          </View>
        ) : (
          <View style={styles.emptyContainer}>
            <View
              style={[
                styles.emptyIconCircle,
                {
                  backgroundColor: isDark
                    ? 'rgba(255,255,255,0.05)'
                    : 'rgba(0,0,0,0.03)',
                },
              ]}
            >
              <ListOrdered size={32} color={colors.textSecondary} />
            </View>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              등록된 도서 목차가 없습니다.
            </Text>
          </View>
        )}
      </ScrollView>
    );
  }
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  contentContainer: {
    paddingVertical: 10,
    gap: 12,
  },
  bookHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 4,
  },
  bookTitle: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '700',
    textAlign: 'center',
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    ...TYPOGRAPHY.headline,
  },
  tocList: {
    gap: 4,
  },
  lineSpacer: {
    height: 6,
  },
  headingLine: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '700',
    marginTop: 6,
    lineHeight: 22,
  },
  itemLine: {
    ...TYPOGRAPHY.subhead,
    lineHeight: 21,
  },
  tocInteractiveRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginHorizontal: -10,
    borderRadius: 10,
    borderWidth: 1,
  },
  headingLineInRow: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '700',
    lineHeight: 21,
    flex: 1,
  },
  itemLineInRow: {
    ...TYPOGRAPHY.subhead,
    lineHeight: 20,
    flex: 1,
  },
  trackBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    flexShrink: 0,
  },
  trackBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 12,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 14,
    letterSpacing: -0.2,
  },
});
