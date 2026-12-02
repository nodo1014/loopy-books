import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react-native';
import { RetryImage } from '../../components/RetryImage';
import { useTheme } from '../../context/ThemeContext';
import { useDesktopLayout } from '../../hooks/useDesktopLayout';
import { getCachedFeedPage, getSubscriptions } from '../../db/storage';
import { FONTS, HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import type { StackParamList } from '../../types/navigation';
import type { PodcastChannel } from '../../types/podcast';
import { LibraryPosterCard } from './components/LibraryPosterCard';
import { LibrarySortBar } from './components/LibrarySortBar';
import { ShowsSortOption, ShowsViewMode } from './types';
import { formatUpdatedBadge } from './utils/libraryDates';

const CARD_GAP = 14;

export function LibraryShowsScreen() {
  const { colors } = useTheme();
  const { contentWidth } = useDesktopLayout();
  const navigation = useNavigation<NativeStackNavigationProp<StackParamList>>();
  const numColumns =
    contentWidth >= 960 ? 5 : contentWidth >= 700 ? 4 : contentWidth >= 520 ? 3 : 2;
  const posterWidth = Math.floor(
    (contentWidth - SPACING.screenPadding * 2 - CARD_GAP * (numColumns - 1)) /
      numColumns
  );

  const [subs, setSubs] = useState<PodcastChannel[]>(() => getSubscriptions());
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<ShowsSortOption>('updated');
  const [viewMode, setViewMode] = useState<ShowsViewMode>('grid');

  useFocusEffect(
    useCallback(() => {
      setSubs(getSubscriptions());
    }, [])
  );

  // Cycle sort option: updated -> title -> followed -> updated
  const handleCycleSort = () => {
    setSortOption((prev) => {
      if (prev === 'updated') return 'title';
      if (prev === 'title') return 'followed';
      return 'updated';
    });
  };

  const handleToggleViewMode = () => {
    setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'));
  };

  // 1. Pre-process channel metadata and cache dates (only re-computes when subs change)
  const channelsWithMeta = useMemo(() => {
    return subs.map((channel) => {
      let latestEpisodeDate: string | undefined;
      const cached = getCachedFeedPage(channel.feedUrl);
      if (cached?.episodes && cached.episodes.length > 0) {
        latestEpisodeDate = cached.episodes[0].publishedAt;
      }
      return {
        channel,
        latestEpisodeDate,
        updateText: formatUpdatedBadge(latestEpisodeDate, channel.author),
        searchKey: `${channel.title || ''} ${channel.author || ''}`.toLowerCase(),
      };
    });
  }, [subs]);

  // 2. Filtered and sorted channels (pure in-memory, 0 SQLite / JSON.parse)
  const processedChannels = useMemo(() => {
    let result = channelsWithMeta;

    // 1. Search Filter
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter((item) => item.searchKey.includes(q));
    }

    // 2. Sorting
    return [...result].sort((a, b) => {
      if (sortOption === 'title') {
        return (a.channel.title || '').localeCompare(b.channel.title || '', 'ko');
      }
      if (sortOption === 'followed') {
        // preserve original DB subscription order
        return 0;
      }
      // sortOption === 'updated'
      const timeA = a.latestEpisodeDate ? Date.parse(a.latestEpisodeDate) : 0;
      const timeB = b.latestEpisodeDate ? Date.parse(b.latestEpisodeDate) : 0;
      const validA = Number.isFinite(timeA) ? timeA : 0;
      const validB = Number.isFinite(timeB) ? timeB : 0;
      return validB - validA;
    });
  }, [channelsWithMeta, searchQuery, sortOption]);

  const handleOpenShow = (channel: PodcastChannel) => {
    navigation.navigate('ShowDetail', { channel });
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bgPrimary }]}>
      {/* Navigation Bar */}
      <View style={styles.navBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={HIT_SLOP_44}
          style={styles.backButton}
          accessibilityLabel="뒤로가기"
        >
          <ChevronLeft size={28} color={colors.brandAccent} />
        </Pressable>
      </View>

      {/* Screen Title & Subtitle */}
      <View style={styles.titleHeader}>
        <Text
          style={[
            TYPOGRAPHY.largeTitle,
            styles.titleText,
            { color: colors.textPrimary },
          ]}
        >
          프로그램
        </Text>
        <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
          {processedChannels.length}개의 프로그램
        </Text>
      </View>

      {/* Search Input Bar */}
      <View
        style={[
          styles.searchBox,
          { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
        ]}
      >
        <Search size={16} color={colors.textSecondary} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="프로그램 검색"
          placeholderTextColor={colors.textSecondary}
          style={[styles.searchInput, { color: colors.textPrimary }]}
          returnKeyType="search"
        />
        {searchQuery.length > 0 ? (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={HIT_SLOP_44}>
            <X size={16} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {/* Sort & View Options Toolbar */}
      <View style={styles.toolbarContainer}>
        <LibrarySortBar
          sortOption={sortOption}
          viewMode={viewMode}
          onCycleSort={handleCycleSort}
          onToggleViewMode={handleToggleViewMode}
        />
      </View>

      {/* Main List / Grid */}
      {processedChannels.length === 0 ? (
        <View style={styles.empty}>
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            {searchQuery ? '검색 결과가 없습니다' : '팔로우한 프로그램이 없습니다'}
          </Text>
        </View>
      ) : viewMode === 'grid' ? (
        <FlatList
          key={`grid-list-${numColumns}`}
          data={processedChannels}
          numColumns={numColumns}
          keyExtractor={(item) => item.channel.id}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <LibraryPosterCard
              channel={item.channel}
              updateText={item.updateText}
              width={posterWidth}
              onPress={handleOpenShow}
            />
          )}
        />
      ) : (
        <FlatList
          key="row-list"
          data={processedChannels}
          keyExtractor={(item) => item.channel.id}
          contentContainerStyle={styles.listContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable
              onPress={() => handleOpenShow(item.channel)}
              style={({ pressed }) => [
                styles.channelRow,
                { borderBottomColor: colors.borderSubtle },
                pressed && { backgroundColor: colors.bgGrouped },
              ]}
              hitSlop={HIT_SLOP_44}
            >
              <View
                style={[
                  styles.rowArtworkBox,
                  { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
                ]}
              >
                <RetryImage
                  uri={item.channel.artworkUrl}
                  style={[styles.rowArtwork, { borderRadius: 12 }]}
                />
              </View>

              <View style={styles.rowTextContainer}>
                <Text
                  numberOfLines={1}
                  style={[
                    TYPOGRAPHY.headline,
                    styles.rowTitle,
                    { color: colors.textPrimary },
                  ]}
                >
                  {item.channel.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    TYPOGRAPHY.footnote,
                    { color: colors.textSecondary, marginTop: 2 },
                  ]}
                >
                  {item.updateText}
                </Text>
              </View>

              <ChevronRight size={18} color={colors.textSecondary} opacity={0.6} />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: 12,
  },
  navBar: {
    paddingHorizontal: 8,
    marginBottom: 4,
  },
  backButton: {
    padding: 6,
    alignSelf: 'flex-start',
  },
  titleHeader: {
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: 12,
    gap: 2,
  },
  titleText: {
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: SPACING.screenPadding,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: FONTS.regular,
    padding: 0,
  },
  toolbarContainer: {
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: 8,
  },
  listContent: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 140,
  },
  columnWrapper: {
    gap: CARD_GAP,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowArtworkBox: {
    width: 68,
    height: 68,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    marginRight: 14,
  },
  rowArtwork: {
    width: '100%',
    height: '100%',
  },
  rowTextContainer: {
    flex: 1,
    marginRight: 8,
  },
  rowTitle: {
    fontWeight: '600',
  },
});
