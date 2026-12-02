import React, { useMemo } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ChevronRight, ListOrdered } from 'lucide-react-native';
import { getBookChannelById } from '../../services/bookCatalogAdapter';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../theme/tokens';
import { decodeHtmlEntities } from '../../utils/cleanHtml';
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
    const resolvedBook = useMemo(() => {
      const fallback = getBookChannelById(episode.channelId);
      if (!channel && !fallback) return null;
      return {
        ...fallback,
        ...channel,
        tableOfContents:
          channel?.tableOfContents || fallback?.tableOfContents,
      };
    }, [channel, episode.channelId]);

    const displayBookTitle = decodeHtmlEntities(
      resolvedBook?.title || episode.channelTitle
    );

    const tocLines = useMemo(() => {
      const raw = (resolvedBook?.tableOfContents || '').trim();
      if (!raw) return [];
      return raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line, idx, arr) => {
          if (line.length > 0) return true;
          return idx > 0 && idx < arr.length - 1 && arr[idx - 1].length > 0;
        });
    }, [resolvedBook?.tableOfContents]);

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
