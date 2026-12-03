import React, { useMemo } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ChevronRight, Clock, FileText } from 'lucide-react-native';
import { RetryImage } from '../RetryImage';
import { getBookChannelById } from '../../services/bookCatalogAdapter';
import { getBookChannelLevelLabel } from '../../services/bookCategories';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../theme/tokens';
import { cleanHtmlDescription, decodeHtmlEntities } from '../../utils/cleanHtml';
import { formatTime } from '../../utils/formatTime';
import type { PlayerShowNotesViewProps } from './types';

interface BookSpecRow {
  label: string;
  value: string;
}

export const PlayerShowNotesView = React.memo(function PlayerShowNotesView({
  episode,
  channel,
  colors,
  isDark,
  onOpenChannelHome,
}: PlayerShowNotesViewProps) {
  const cardBg = colors.bgGrouped;
  const dividerColor = colors.borderSubtle;

  const resolvedBook = useMemo(() => {
    const fallback = getBookChannelById(episode.channelId);
    if (!channel && !fallback) return null;
    return {
      ...fallback,
      ...channel,
      price: channel?.price || fallback?.price,
      isbn: channel?.isbn || fallback?.isbn,
      publicationDate:
        channel?.publicationDate || fallback?.publicationDate,
      pageCount: channel?.pageCount || fallback?.pageCount,
      bookLevelLabel:
        channel?.bookLevelLabel || fallback?.bookLevelLabel,
      bookIntro: channel?.bookIntro || fallback?.bookIntro,
      author: channel?.author || fallback?.author,
    };
  }, [channel, episode.channelId]);

  const cleanIntro = resolvedBook?.bookIntro?.trim()
    ? decodeHtmlEntities(resolvedBook.bookIntro.trim())
    : cleanHtmlDescription(episode.description);
  const displayTitle = decodeHtmlEntities(episode.title);
  const displayChannelTitle = decodeHtmlEntities(episode.channelTitle);

  const formattedDate =
    resolvedBook?.publicationDate ||
    (episode.publishedAt ? episode.publishedAt.slice(0, 10) : '');
  const formattedDuration =
    episode.durationSec && episode.durationSec > 0
      ? formatTime(episode.durationSec)
      : '';
  const levelDisplay =
    resolvedBook?.bookLevelLabel && resolvedBook.bookLevelLabel !== '관계없음'
      ? resolvedBook.bookLevelLabel
      : getBookChannelLevelLabel(resolvedBook?.level) ||
        resolvedBook?.bookLevelLabel ||
        '';

  const specRows: BookSpecRow[] = [
    ...(resolvedBook?.author
      ? [{ label: '지은이', value: resolvedBook.author }]
      : []),
    ...(resolvedBook?.price
      ? [{ label: '가격', value: resolvedBook.price }]
      : []),
    ...(resolvedBook?.isbn
      ? [{ label: 'ISBN', value: resolvedBook.isbn }]
      : []),
    ...(formattedDate
      ? [{ label: '출간', value: formattedDate }]
      : []),
    ...(resolvedBook?.pageCount
      ? [{ label: '분량', value: resolvedBook.pageCount }]
      : []),
    ...(levelDisplay
      ? [{ label: '난이도', value: levelDisplay }]
      : []),
  ];

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* 1. 상단 표지 */}
      {episode.artworkUrl ? (
        <View style={styles.thumbnailWrapper}>
          <RetryImage
            uri={episode.artworkUrl}
            style={[styles.thumbnail, { backgroundColor: cardBg }]}
          />
        </View>
      ) : null}

      {/* 2. 트랙 제목 & 교재 홈 이동 */}
      <View style={styles.titleSection}>
        <Text style={[styles.episodeTitle, { color: colors.textPrimary }]}>
          {displayTitle}
        </Text>
        {displayChannelTitle ? (
          <Pressable
            onPress={onOpenChannelHome}
            disabled={!onOpenChannelHome}
            hitSlop={HIT_SLOP_44}
            style={styles.channelRow}
            accessibilityRole={onOpenChannelHome ? 'button' : undefined}
            accessibilityLabel={`교재 상세 이동: ${displayChannelTitle}`}
          >
            <Text
              style={[styles.channelTitle, { color: colors.brandAccent }]}
              numberOfLines={1}
            >
              {displayChannelTitle}
            </Text>
            {onOpenChannelHome ? (
              <ChevronRight size={14} color={colors.brandAccent} />
            ) : null}
          </Pressable>
        ) : null}
      </View>

      {/* 3. 재생시간 배지 */}
      {formattedDuration ? (
        <View style={styles.badgeRow}>
          <View
            style={[
              styles.metaBadge,
              {
                backgroundColor: isDark
                  ? 'rgba(255,255,255,0.06)'
                  : 'rgba(0,0,0,0.04)',
              },
            ]}
          >
            <Clock size={12} color={colors.textSecondary} />
            <Text
              style={[styles.metaBadgeText, { color: colors.textSecondary }]}
            >
              트랙 길이 {formattedDuration}
            </Text>
          </View>
        </View>
      ) : null}

      {/* 4. 도서 서지 정보 (지은이 / 가격 / ISBN / 출간 / 분량 / 난이도) */}
      {specRows.length > 0 ? (
        <View
          style={[
            styles.bodyCard,
            { backgroundColor: cardBg, borderColor: dividerColor },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            도서 정보
          </Text>
          <View style={styles.specGrid}>
            {specRows.map((row) => (
              <View
                key={row.label}
                style={[styles.specRow, { borderTopColor: dividerColor }]}
              >
                <Text
                  style={[styles.specLabel, { color: colors.textSecondary }]}
                >
                  {row.label}
                </Text>
                <Text
                  selectable
                  style={[styles.specValue, { color: colors.textPrimary }]}
                >
                  {row.value}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* 5. 도서 소개 (텍스트만) */}
      {cleanIntro ? (
        <View
          style={[
            styles.bodyCard,
            { backgroundColor: cardBg, borderColor: dividerColor },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            도서 소개
          </Text>
          {Platform.OS === 'web' ? (
            <Text
              selectable
              selectionColor={colors.brandAccent}
              style={[
                styles.bodyText,
                {
                  color: colors.textPrimary,
                },
              ]}
            >
              {cleanIntro}
            </Text>
          ) : (
            <TextInput
              value={cleanIntro}
              multiline
              scrollEnabled={false}
              editable={Platform.OS === 'ios' ? false : true}
              showSoftInputOnFocus={false}
              contextMenuHidden={false}
              caretHidden={Platform.OS === 'android'}
              selectionColor={colors.brandAccent}
              onChangeText={() => {}}
              style={[
                styles.bodyText,
                {
                  color: colors.textPrimary,
                  paddingTop: 0,
                  paddingBottom: 0,
                  paddingHorizontal: 0,
                  margin: 0,
                  backgroundColor: 'transparent',
                  textAlignVertical: 'top',
                },
              ]}
            />
          )}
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
            <FileText size={32} color={colors.textSecondary} />
          </View>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            등록된 책정보(도서소개)가 없습니다.
          </Text>
        </View>
      )}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  contentContainer: {
    paddingVertical: 10,
    gap: 12,
  },
  thumbnailWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  thumbnail: {
    width: 170,
    height: 170,
    borderRadius: 14,
  },
  titleSection: {
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 4,
  },
  episodeTitle: {
    ...TYPOGRAPHY.headline,
    fontSize: 18,
    lineHeight: 24,
    textAlign: 'center',
  },
  channelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  channelTitle: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '600',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  metaBadgeText: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  bodyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  specGrid: {
    gap: 0,
  },
  specRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  specLabel: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '600',
    minWidth: 56,
  },
  specValue: {
    ...TYPOGRAPHY.subhead,
    flex: 1,
    textAlign: 'right',
  },
  sectionTitle: {
    ...TYPOGRAPHY.headline,
  },
  bodyText: {
    ...TYPOGRAPHY.body,
    lineHeight: 25,
    letterSpacing: -0.3,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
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
