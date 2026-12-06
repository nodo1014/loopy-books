import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import BookOpen from 'lucide-react-native/icons/book-open';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import Download from 'lucide-react-native/icons/download';
import Languages from 'lucide-react-native/icons/languages';
import MoreHorizontal from 'lucide-react-native/icons/more-horizontal';
import Play from 'lucide-react-native/icons/play';
import Plus from 'lucide-react-native/icons/plus';
import Sparkles from 'lucide-react-native/icons/sparkles';
import { RetryImage } from '../../../components/RetryImage';
import { usePro } from '../../../context/ProContext';
import { useTheme } from '../../../context/ThemeContext';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../../theme/tokens';
import type {
  PodcastChannel,
  PodcastEpisode,
  YearCount,
} from '../../../types/podcast';
import { decodeHtmlEntities } from '../../../utils/cleanHtml';
import { formatTime } from '../../../utils/formatTime';
import type { BookProgressSummary } from '../utils/bookProgress';

const CHIP_HIT_SLOP = { top: 8, bottom: 8, left: 3, right: 3 };

interface ShowDetailHeaderProps {
  channel: PodcastChannel;
  displayTitle: string;
  subscribed: boolean;
  toggleSubscribe: () => void;
  handleOpenShowMenu: () => void;
  showTitleTranslation: boolean;
  toggleTitleTranslation: () => void;
  latestEp?: PodcastEpisode;
  isResume?: boolean;
  primaryPlayIndex?: number;
  selectMode: boolean;
  handlePlayEpisode: (index: number) => void;
  onPlayPrimary?: () => void;
  handleOpenEpisodeDetail: (ep: PodcastEpisode) => void;
  filteredEpisodesLength: number;
  loadedEpisodesLength?: number;
  epTotal: number;
  openBatchDownloadSheet: () => void;
  handleOpenSortFilter: () => void;
  epSort: 'newest' | 'oldest';
  epQuery: string;
  onSearchChange: (q: string) => void;
  epYears: YearCount[];
  epYear: string;
  handleSelectYear: (year: string) => void;
  bookProgress?: BookProgressSummary;
  onlyUnfinished?: boolean;
  onToggleOnlyUnfinished?: () => void;
}

export const ShowDetailHeader = React.memo(function ShowDetailHeader({
  channel,
  displayTitle,
  subscribed,
  toggleSubscribe,
  handleOpenShowMenu,
  showTitleTranslation,
  toggleTitleTranslation,
  latestEp,
  isResume = false,
  primaryPlayIndex = 0,
  selectMode,
  handlePlayEpisode,
  onPlayPrimary,
  handleOpenEpisodeDetail,
  filteredEpisodesLength,
  loadedEpisodesLength,
  epTotal,
  openBatchDownloadSheet,
  epQuery,
  onSearchChange,
  epYears,
  epYear,
  handleSelectYear,
  bookProgress,
  onlyUnfinished = false,
  onToggleOnlyUnfinished,
}: ShowDetailHeaderProps) {
  const { colors, isDark } = useTheme();
  const { isPro } = usePro();
  const { width: windowWidth } = useWindowDimensions();
  const isWideWeb = Platform.OS === 'web' && windowWidth >= 760;
  const [bookInfoExpanded, setBookInfoExpanded] = useState(false);

  const hasBookInfo = Boolean(
    channel.isBooks &&
      (channel.bookIntro ||
        channel.author ||
        channel.publicationDate ||
        channel.pageCount)
  );
  const bookMetaSummary = [
    channel.author,
    channel.publicationDate,
    channel.pageCount,
    channel.bookLevelLabel,
  ]
    .filter(Boolean)
    .join(' · ');
  const cleanBookIntro = channel.bookIntro
    ? decodeHtmlEntities(channel.bookIntro.trim())
    : '';

  const primaryActionLabel = isResume ? '이어서 재생' : '재생';

  const primaryPlayButton =
    !epQuery && !epYear && latestEp && !selectMode ? (
      <Pressable
        onPress={() => (onPlayPrimary ? onPlayPrimary() : handlePlayEpisode(primaryPlayIndex))}
        style={({ pressed }) => [
          styles.primaryPlayBtn,
          isWideWeb && styles.primaryPlayBtnWide,
          {
            backgroundColor: colors.brandAccent,
            opacity: pressed ? 0.88 : 1,
          },
        ]}
        accessibilityLabel={`${primaryActionLabel}: ${latestEp.title}`}
      >
        <Play size={18} color="#FFFFFF" fill="#FFFFFF" />
        <Text style={styles.primaryPlayText} numberOfLines={1}>
          {primaryActionLabel} · {formatTime(latestEp.durationSec)}
        </Text>
      </Pressable>
    ) : null;

  const actionRow = (
    <View style={[styles.heroActionRow, isWideWeb && styles.heroActionRowWide]}>
      <Pressable
        onPress={toggleSubscribe}
        style={[
          styles.followBtn,
          subscribed
            ? {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              }
            : {
                backgroundColor: colors.brandAccent + '18',
                borderColor: colors.brandAccent + '50',
              },
        ]}
        hitSlop={HIT_SLOP_44}
      >
        {subscribed ? (
          <>
            <Check size={17} color={colors.textPrimary} />
            <Text
              style={[
                styles.followText,
                { color: colors.textPrimary, fontWeight: '600' },
              ]}
            >
              팔로잉
            </Text>
          </>
        ) : (
          <>
            <Plus size={17} color={colors.brandAccent} />
            <Text
              style={[
                styles.followText,
                { color: colors.brandAccent, fontWeight: '700' },
              ]}
            >
              팔로우
            </Text>
          </>
        )}
      </Pressable>

      <Pressable
        onPress={handleOpenShowMenu}
        style={[
          styles.iconCircleBtn,
          {
            backgroundColor: colors.bgGrouped,
            borderColor: colors.borderSubtle,
          },
        ]}
        hitSlop={HIT_SLOP_44}
        accessibilityLabel="쇼 추가 메뉴"
      >
        <MoreHorizontal size={20} color={colors.textPrimary} />
      </Pressable>

      <Pressable
        onPress={toggleTitleTranslation}
        style={[
          styles.iconCircleBtn,
          {
            backgroundColor: showTitleTranslation
              ? colors.brandAccent + '20'
              : colors.bgGrouped,
            borderColor: showTitleTranslation
              ? colors.brandAccent
              : colors.borderSubtle,
          },
        ]}
        hitSlop={HIT_SLOP_44}
        accessibilityLabel="제목 번역"
      >
        <Languages
          size={20}
          color={showTitleTranslation ? colors.brandAccent : colors.textPrimary}
        />
      </Pressable>
    </View>
  );

  return (
    <View style={styles.headerContainer}>
      {/* Hero Artwork & Channel Meta (Horizontal on Desktop Web, Centered on Mobile) */}
      <View style={isWideWeb ? styles.heroWide : styles.heroCenter}>
        <View style={[styles.artworkWrap, { shadowColor: '#000' }]}>
          <RetryImage
            uri={channel.artworkUrl}
            style={[
              isWideWeb ? styles.artworkWide : styles.artwork,
              { backgroundColor: colors.bgGrouped },
            ]}
          />
        </View>

        <View style={isWideWeb ? styles.heroRightCol : styles.heroNarrowCol}>
          <View style={[styles.heroMeta, isWideWeb && styles.heroMetaWide]}>
            <Text
              style={[
                TYPOGRAPHY.title1,
                styles.heroTitle,
                isWideWeb && styles.heroTextLeft,
                { color: colors.textPrimary },
              ]}
              numberOfLines={3}
            >
              {displayTitle}
            </Text>
            <Text
              style={[
                TYPOGRAPHY.callout,
                styles.heroAuthor,
                isWideWeb && styles.heroTextLeft,
                { color: colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {channel.author || channel.publisherName || '출판사 교재'}
            </Text>
          </View>

          {isWideWeb ? (
            <View style={styles.wideActionsWrap}>
              {primaryPlayButton}
              {actionRow}
            </View>
          ) : (
            <>
              {primaryPlayButton}
              {actionRow}
            </>
          )}
        </View>
      </View>

      {/* Latest Episode Summary Card */}
      {!epQuery && !epYear && latestEp && !selectMode ? (
        <Pressable
          onPress={() => handleOpenEpisodeDetail(latestEp)}
          style={({ pressed }) => [
            styles.latestCard,
            {
              backgroundColor: isDark ? colors.bgElevated : colors.bgGrouped,
              borderColor: colors.borderSubtle,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          <View style={styles.latestCardHeaderRow}>
            <View style={styles.latestCardHeader}>
              <Sparkles size={15} color={colors.brandAccent} />
              <Text
                style={[
                  TYPOGRAPHY.footnote,
                  { color: colors.brandAccent, marginLeft: 5, fontWeight: '700' },
                ]}
              >
                {isResume ? '이어서 재생' : '첫 번째 트랙'}
              </Text>
            </View>
            <Text
              style={[
                TYPOGRAPHY.footnote,
                { color: colors.textSecondary, fontWeight: '600' },
              ]}
            >
              상세보기 ›
            </Text>
          </View>

          <Text
            style={[
              TYPOGRAPHY.headline,
              { color: colors.textPrimary, marginTop: 6 },
            ]}
            numberOfLines={2}
          >
            {latestEp.title}
          </Text>
        </Pressable>
      ) : null}

      {/* Collapsible Book Info Card */}
      {hasBookInfo && !selectMode ? (
        <View
          style={[
            styles.bookInfoCard,
            {
              backgroundColor: isDark ? colors.bgElevated : colors.bgGrouped,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <Pressable
            onPress={() => setBookInfoExpanded((prev) => !prev)}
            hitSlop={HIT_SLOP_44}
            accessibilityRole="button"
            accessibilityState={{ expanded: bookInfoExpanded }}
            accessibilityLabel={bookInfoExpanded ? '도서 정보 접기' : '도서 정보 펼치기'}
            style={[styles.bookInfoHeaderRow, { minHeight: 44 }]}
          >
            <View style={styles.bookInfoHeaderLeft}>
              <BookOpen size={15} color={colors.brandAccent} />
              <Text
                style={[
                  TYPOGRAPHY.footnote,
                  { color: colors.textPrimary, fontWeight: '700' },
                ]}
              >
                도서 정보
              </Text>
            </View>
            <View style={styles.bookInfoToggleWrap}>
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textSecondary, fontWeight: '600' },
                ]}
              >
                {bookInfoExpanded ? '접기' : '자세히'}
              </Text>
              {bookInfoExpanded ? (
                <ChevronUp size={16} color={colors.textSecondary} />
              ) : (
                <ChevronDown size={16} color={colors.textSecondary} />
              )}
            </View>
          </Pressable>

          {bookMetaSummary ? (
            <Text
              style={[
                TYPOGRAPHY.footnote,
                { color: colors.textSecondary, marginTop: 6 },
              ]}
              numberOfLines={bookInfoExpanded ? undefined : 1}
            >
              {bookMetaSummary}
            </Text>
          ) : null}

          {cleanBookIntro ? (
            <Text
              style={[
                TYPOGRAPHY.subhead,
                styles.bookIntroText,
                { color: colors.textPrimary },
              ]}
              numberOfLines={bookInfoExpanded ? undefined : 2}
            >
              {cleanBookIntro}
            </Text>
          ) : null}

          {bookInfoExpanded ? (
            <View style={styles.bookInfoDetailGrid}>
              {channel.publisherName ? (
                <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                  출판사: {channel.publisherName}
                </Text>
              ) : null}
              {channel.isbn ? (
                <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}>
                  ISBN: {channel.isbn}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Section Header: All Episodes & Sort/Batch Download Group */}
      <View style={styles.sectionHeaderRow}>
        <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
          에피소드{' '}
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            ({onlyUnfinished && filteredEpisodesLength !== epTotal
              ? `${filteredEpisodesLength}/${epTotal}`
              : loadedEpisodesLength !== undefined &&
                filteredEpisodesLength !== loadedEpisodesLength
              ? `${filteredEpisodesLength}/${epTotal}`
              : epTotal})
          </Text>
        </Text>

        <View style={styles.sortPillGroup}>
          <Pressable
            onPress={openBatchDownloadSheet}
            style={[
              styles.batchPill,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
            hitSlop={CHIP_HIT_SLOP}
            accessibilityLabel="일괄 다운로드 메뉴 열기"
          >
            <Download size={13} color={colors.brandAccent} />
            <Text style={[styles.batchPillText, { color: colors.brandAccent }]}>
              일괄 다운로드 ▾
            </Text>
            {!isPro && (
              <View style={[styles.proBadge, { backgroundColor: colors.brandAccent }]}>
                <Text style={styles.proBadgeText}>PRO</Text>
              </View>
            )}
          </Pressable>

          <View
            style={[
              styles.sortPill,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
            accessibilityLabel="정주행 모드"
          >
            <Text
              style={[
                TYPOGRAPHY.footnote,
                { color: colors.textSecondary, fontWeight: '600' },
              ]}
            >
              정주행 모드
            </Text>
          </View>
        </View>
      </View>

      {/* Book-level Progress & Unfinished Filter */}
      {bookProgress && bookProgress.totalCount > 0 ? (
        <View style={styles.progressSection}>
          <View style={styles.progressTopRow}>
            <Text
              style={[
                TYPOGRAPHY.footnote,
                { color: colors.textSecondary, fontWeight: '600' },
              ]}
            >
              {bookProgress.completedCount} / {bookProgress.totalCount} 트랙 완료 ·{' '}
              {bookProgress.percent}%
            </Text>

            {onToggleOnlyUnfinished ? (
              <Pressable
                onPress={onToggleOnlyUnfinished}
                hitSlop={CHIP_HIT_SLOP}
                accessibilityRole="button"
                accessibilityState={{ selected: onlyUnfinished }}
                style={[
                  styles.unfinishedPill,
                  onlyUnfinished
                    ? {
                        backgroundColor: colors.brandAccent,
                        borderColor: colors.brandAccent,
                      }
                    : {
                        backgroundColor: colors.bgGrouped,
                        borderColor: colors.borderSubtle,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.unfinishedPillText,
                    { color: onlyUnfinished ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  미완료만
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View
            style={[
              styles.progressTrack,
              {
                backgroundColor: isDark
                  ? 'rgba(255,255,255,0.1)'
                  : 'rgba(0,0,0,0.08)',
              },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, Math.max(0, bookProgress.percent))}%`,
                  backgroundColor:
                    bookProgress.percent >= 100
                      ? colors.accentSuccess
                      : colors.brandAccent,
                },
              ]}
            />
          </View>
        </View>
      ) : null}

      {/* Instant In-Show Search Input */}
      <TextInput
        value={epQuery}
        onChangeText={onSearchChange}
        placeholder="에피소드 검색 (제목/키워드)..."
        placeholderTextColor={colors.textSecondary}
        style={[
          styles.searchInput,
          TYPOGRAPHY.subhead,
          {
            backgroundColor: colors.bgGrouped,
            color: colors.textPrimary,
            borderColor: colors.borderSubtle,
          },
        ]}
      />

      {/* Yearly Filter Chips Bar */}
      {epYears.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.yearScrollView}
          contentContainerStyle={styles.yearScrollContent}
        >
          <Pressable
            onPress={() => handleSelectYear('')}
            style={[
              styles.yearChip,
              !epYear
                ? {
                    backgroundColor: colors.brandAccent,
                    borderColor: colors.brandAccent,
                  }
                : {
                    backgroundColor: colors.bgGrouped,
                    borderColor: colors.borderSubtle,
                  },
            ]}
            hitSlop={CHIP_HIT_SLOP}
          >
            <Text
              style={[
                styles.yearChipText,
                { color: !epYear ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              전체 연도
            </Text>
          </Pressable>
          {epYears.map((y) => {
            const active = epYear === y.year;
            return (
              <Pressable
                key={y.year}
                onPress={() => handleSelectYear(active ? '' : y.year)}
                style={[
                  styles.yearChip,
                  active
                    ? {
                        backgroundColor: colors.brandAccent,
                        borderColor: colors.brandAccent,
                      }
                    : {
                        backgroundColor: colors.bgGrouped,
                        borderColor: colors.borderSubtle,
                      },
                ]}
                hitSlop={CHIP_HIT_SLOP}
              >
                <Text
                  style={[
                    styles.yearChipText,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {y.year}년 ({y.count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  headerContainer: {
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: 12,
    paddingBottom: 10,
  },
  heroCenter: {
    alignItems: 'center',
    marginBottom: 22,
  },
  heroWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
    marginTop: 6,
    marginBottom: 24,
  },
  heroNarrowCol: {
    width: '100%',
    alignItems: 'center',
  },
  heroRightCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingTop: 4,
  },
  artworkWrap: {
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 10,
  },
  artwork: {
    width: 220,
    height: 220,
    borderRadius: 18,
  },
  artworkWide: {
    width: 172,
    height: 172,
    borderRadius: 16,
  },
  heroMeta: {
    alignItems: 'center',
    marginTop: 18,
    paddingHorizontal: 8,
  },
  heroMetaWide: {
    alignItems: 'flex-start',
    marginTop: 0,
    paddingHorizontal: 0,
  },
  heroTitle: {
    textAlign: 'center',
  },
  heroTextLeft: {
    textAlign: 'left',
  },
  heroAuthor: {
    marginTop: 6,
    textAlign: 'center',
    fontWeight: '500',
  },
  wideActionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  primaryPlayBtn: {
    marginTop: 18,
    width: '100%',
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 8,
  },
  primaryPlayBtnWide: {
    marginTop: 0,
    width: 'auto',
    height: 42,
    borderRadius: 21,
    paddingHorizontal: 18,
  },
  primaryPlayText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  heroActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    gap: 10,
  },
  heroActionRowWide: {
    marginTop: 0,
    justifyContent: 'flex-start',
  },
  followBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    gap: 6,
  },
  followText: {
    fontSize: 15,
  },
  iconCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  latestCard: {
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    padding: 16,
    marginBottom: 22,
  },
  latestCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  latestCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
    marginBottom: 12,
  },
  sortPillGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  batchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    gap: 5,
  },
  batchPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  proBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  sortPill: {
    paddingHorizontal: 12,
    height: 34,
    justifyContent: 'center',
    borderRadius: 17,
    borderWidth: 1,
  },
  searchInput: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  yearScrollView: {
    marginBottom: 8,
  },
  yearScrollContent: {
    gap: 8,
  },
  yearChip: {
    paddingHorizontal: 16,
    height: 38,
    justifyContent: 'center',
    borderRadius: 19,
    borderWidth: 1,
  },
  yearChipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  bookInfoCard: {
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    padding: 14,
    marginBottom: 18,
  },
  bookInfoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bookInfoHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bookInfoToggleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  bookIntroText: {
    marginTop: 6,
    lineHeight: 20,
  },
  bookInfoDetailGrid: {
    marginTop: 8,
    gap: 3,
  },
  progressSection: {
    marginBottom: 12,
    gap: 7,
  },
  progressTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  unfinishedPill: {
    paddingHorizontal: 11,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unfinishedPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    width: '100%',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
  },
});
