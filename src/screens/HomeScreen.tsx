import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import BookOpen from 'lucide-react-native/icons/book-open';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { usePlayer } from '../context/PlayerContext';
import { useTheme } from '../context/ThemeContext';
import {
  addSubscription,
  getDeadFeedUrls,
  getSubscriptions,
  normalizeFeedKey,
  removeSubscription,
} from '../db/storage';
import { getBookPodcastChannels } from '../services/bookCatalogAdapter';
import {
  ALL_BOOK_CATEGORY_ID,
  getBookCategoryOption,
} from '../services/bookCategories';
import { SPACING, TYPOGRAPHY } from '../theme/tokens';
import type { StackParamList } from '../types/navigation';
import type { PodcastChannel } from '../types/podcast';
import {
  CategoryPickerBottomSheet,
  computeStudyRegionCounts,
  CountryPickerBottomSheet,
  HomeSearchView,
  HomeSectionCarousel,
  HomeTopBar,
  RssAddBottomSheet,
  useFeedTranslation,
  useHomeFeed,
  useHomeSearch,
  useInterestGenreCharts,
  useVoiceFilters,
  VoiceChannelCard,
  VoiceFilterBar,
} from './home';
import type { UnifiedEntry } from './home/types';

export function HomeScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<StackParamList>>();
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);

  const handleOpenChannel = useCallback(
    async (ch: PodcastChannel) => {
      navigation.navigate('ShowDetail', { channel: ch });
    },
    [navigation]
  );

  // 1. Voice filters hook
  const filters = useVoiceFilters();

  // 2. Feed & catalog data hook
  const feed = useHomeFeed({ filters });

  const handleToggleSubscribe = useCallback(
    (ch: PodcastChannel) => {
      if (feed.isChannelSubscribed(ch)) {
        const feedKey = ch.feedUrl ? normalizeFeedKey(ch.feedUrl) : '';
        const match = getSubscriptions().find(
          (s) =>
            s.id === ch.id ||
            (Boolean(feedKey) && normalizeFeedKey(s.feedUrl) === feedKey)
        );
        removeSubscription(match ? match.id : ch.id);
      } else {
        addSubscription(ch);
      }
      feed.refreshSubscribedState();
    },
    [feed]
  );

  // 3. Feed title translation hook
  const translation = useFeedTranslation({
    unifiedEntries: feed.unifiedEntries,
    region: feed.region,
  });

  // 4. Player requested channel redirection
  const { currentEpisode, isPlaying, requestedChannel, requestOpenChannel } = usePlayer();
  const { width: screenWidth } = useWindowDimensions();
  const isTabletGrid = screenWidth >= 700;
  useEffect(() => {
    if (requestedChannel) {
      const target = requestedChannel;
      requestOpenChannel(null);
      navigation.navigate('ShowDetail', { channel: target });
    }
  }, [requestedChannel, navigation, requestOpenChannel]);

  // 5. Book subcategory carousels (up to 3 active textbook categories)
  const interestCharts = useInterestGenreCharts({
    region: feed.region,
    allowExplicit: false,
    enabled: feed.chartGenreId === ALL_BOOK_CATEGORY_ID,
  });

  const activeCategoryMeta = useMemo(
    () => getBookCategoryOption(feed.chartGenreId),
    [feed.chartGenreId]
  );

  const regionCounts = useMemo(() => {
    const deadFeedUrls = getDeadFeedUrls();
    const allBooks = getBookPodcastChannels('all').filter((ch) => {
      const feedKey = ch.feedUrl ? normalizeFeedKey(ch.feedUrl) : '';
      return !deadFeedUrls.has(ch.id) && !(feedKey && deadFeedUrls.has(feedKey));
    });
    const seen = new Set<string>();
    const combined: PodcastChannel[] = [];
    for (const ch of [...allBooks, ...feed.curated, ...feed.ambientChannels]) {
      const feedKey = ch.feedUrl ? normalizeFeedKey(ch.feedUrl).toLowerCase() : '';
      const key = feedKey || ch.id;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      combined.push(ch);
    }
    return computeStudyRegionCounts(combined);
  }, [feed.ambientChannels, feed.curated]);

  const {
    chartsLoading: feedChartsLoading,
    region: feedRegion,
    selectRegion: feedSelectRegion,
    chartGenreId: feedChartGenreId,
    setChartGenreId: feedSetChartGenreId,
    availableCategories: feedAvailableCategories,
    realtimeChartEntries: feedRealtimeChartEntries,
    unifiedEntries: feedUnifiedEntries,
  } = feed;

  useEffect(() => {
    if (feedChartsLoading || feedRegion === 'all') return;
    if ((regionCounts[feedRegion] ?? 0) === 0 && (regionCounts.all ?? 0) > 0) {
      feedSelectRegion('all');
    }
  }, [feedChartsLoading, feedRegion, feedSelectRegion, regionCounts]);

  useEffect(() => {
    if (feedChartsLoading || feedChartGenreId === ALL_BOOK_CATEGORY_ID) return;
    const isAvailable =
      feedAvailableCategories.primaryOptions.some(
        (opt) => opt.id === feedChartGenreId && (opt.count ?? 0) > 0
      ) ||
      feedAvailableCategories.subOptions.some(
        (opt) => opt.id === feedChartGenreId && (opt.count ?? 0) > 0
      );
    if (
      !isAvailable ||
      (feedRealtimeChartEntries.length > 0 && feedUnifiedEntries.length === 0)
    ) {
      feedSetChartGenreId(ALL_BOOK_CATEGORY_ID);
    }
  }, [
    feedAvailableCategories.primaryOptions,
    feedAvailableCategories.subOptions,
    feedChartGenreId,
    feedChartsLoading,
    feedRealtimeChartEntries.length,
    feedSetChartGenreId,
    feedUnifiedEntries.length,
  ]);

  // 6. Search & RSS hook
  const localSearchChannels = useMemo(
    () => [...feed.curated, ...feed.ambientChannels],
    [feed.ambientChannels, feed.curated]
  );

  const search = useHomeSearch({
    region: feed.region,
    localChannels: localSearchChannels,
    openChannel: handleOpenChannel,
    refreshSubscribedState: feed.refreshSubscribedState,
    learnTranscriptIfPresent: feed.learnTranscriptIfPresent,
  });

  const { quickPlayChannel, quickPlayingId } = search;
  const handleQuickPlay = useCallback(
    (ch: PodcastChannel) => {
      void quickPlayChannel(ch);
    },
    [quickPlayChannel]
  );

  const activeEntries = useMemo(
    () =>
      feed.chartGenreId === ALL_BOOK_CATEGORY_ID
        ? feed.realtimeChartEntries
        : feed.unifiedEntries,
    [feed.chartGenreId, feed.realtimeChartEntries, feed.unifiedEntries]
  );

  const keyExtractor = useCallback(
    (entry: UnifiedEntry) =>
      `${feed.chartGenreId}:${normalizeFeedKey(entry.ch.feedUrl || entry.ch.id)}`,
    [feed.chartGenreId]
  );

  const renderChannelItem = useCallback(
    ({ item: entry }: { item: UnifiedEntry }) => {
      const { ch } = entry;
      const isChannelActive =
        currentEpisode?.channelId === ch.id ||
        currentEpisode?.channelTitle === ch.title;

      return (
        <View style={isTabletGrid ? styles.gridItemTablet : styles.gridItemMobile}>
          <VoiceChannelCard
            entry={entry}
            chartGenreId={feed.chartGenreId}
            isTabletGrid={false}
            showListTranslation={translation.showListTranslation}
            getTranslatedListTitle={translation.getTranslatedListTitle}
            isChannelActive={isChannelActive}
            isChannelPlaying={isChannelActive && isPlaying}
            isChannelSubscribed={feed.isChannelSubscribed(ch)}
            hasChannelTranscript={feed.hasChannelTranscript(ch)}
            quickPlayingId={quickPlayingId}
            positionSec={0}
            onOpenChannel={handleOpenChannel}
            onQuickPlay={handleQuickPlay}
          />
        </View>
      );
    },
    [
      currentEpisode?.channelId,
      currentEpisode?.channelTitle,
      feed.chartGenreId,
      feed.hasChannelTranscript,
      feed.isChannelSubscribed,
      handleOpenChannel,
      handleQuickPlay,
      isPlaying,
      isTabletGrid,
      quickPlayingId,
      translation.getTranslatedListTitle,
      translation.showListTranslation,
    ]
  );

  const listHeader = useMemo(
    () => (
      <View style={styles.listHeaderWrap}>
        <VoiceFilterBar
          chartGenreId={feed.chartGenreId}
          primaryOptions={feed.availableCategories.primaryOptions}
          subOptions={feed.availableCategories.subOptions}
          onSelectGenre={feed.setChartGenreId}
          onOpenCategoryPicker={() => setCategoryPickerOpen(true)}
        />

        {feed.chartGenreId === ALL_BOOK_CATEGORY_ID ? (
          <>
            {interestCharts.sections.map((section) => (
              <HomeSectionCarousel
                key={`${feed.region}:${section.genreId}`}
                title={`${section.emoji} ${section.label}`}
                channels={section.channels}
                onSeeAll={() => feed.setChartGenreId(section.genreId)}
                onOpenChannel={handleOpenChannel}
                onQuickPlay={handleQuickPlay}
                quickPlayingId={quickPlayingId}
              />
            ))}

            <View style={styles.chartSectionHeader}>
              <View style={styles.chartTitleLine}>
                <BookOpen size={20} color={colors.brandAccent} />
                <Text style={[styles.chartSectionTitle, { color: colors.textPrimary }]}>
                  전체 교재 ({feed.realtimeChartEntries.length}권)
                </Text>
              </View>
            </View>
          </>
        ) : (
          <View style={styles.chartSectionHeader}>
            <Text style={[styles.chartSectionTitle, { color: colors.textPrimary }]}>
              {`${activeCategoryMeta.emoji} ${activeCategoryMeta.label}`}
            </Text>
            <Text style={[styles.chartSectionSubtitle, { color: colors.textSecondary }]}>
              교재 카테고리 ({feed.unifiedEntries.length}권)
            </Text>
          </View>
        )}
      </View>
    ),
    [
      activeCategoryMeta.emoji,
      activeCategoryMeta.label,
      colors.brandAccent,
      colors.textPrimary,
      colors.textSecondary,
      feed.availableCategories.primaryOptions,
      feed.availableCategories.subOptions,
      feed.chartGenreId,
      feed.realtimeChartEntries.length,
      feed.region,
      feed.setChartGenreId,
      feed.unifiedEntries.length,
      handleOpenChannel,
      handleQuickPlay,
      interestCharts.sections,
      quickPlayingId,
    ]
  );

  const listEmpty = useMemo(() => {
    if (feed.chartsLoading) {
      return (
        <ActivityIndicator
          color={colors.brandAccent}
          style={{ paddingVertical: 28 }}
        />
      );
    }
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
          선택한 카테고리에 해당하는 교재가 없습니다.
        </Text>
        <Pressable
          onPress={filters.resetAllVoiceFilters}
          style={[styles.voiceFilterPill, { backgroundColor: colors.brandAccent }]}
        >
          <Text style={[TYPOGRAPHY.caption, { color: '#FFFFFF', fontWeight: '600' }]}>
            필터 초기화
          </Text>
        </Pressable>
      </View>
    );
  }, [
    colors.bgElevated,
    colors.borderSubtle,
    colors.brandAccent,
    colors.textSecondary,
    feed.chartsLoading,
    filters.resetAllVoiceFilters,
  ]);

  return (
    <View style={[styles.root, { backgroundColor: colors.bgPrimary }]}>
      <HomeTopBar
        region={feed.region}
        searchOpen={search.searchOpen}
        onToggleSearch={() => search.setSearchOpen((v) => !v)}
        onOpenRss={() => search.setRssOpen(true)}
        onOpenCountryPicker={() => setCountryPickerOpen(true)}
        showListTranslateBtn={
          feed.chartGenreId !== 'ambient' && translation.showListTranslateBtn
        }
        showListTranslation={translation.showListTranslation}
        listTranslating={translation.listTranslating}
        onToggleListTranslation={translation.toggleListTranslation}
      />

      {search.searchOpen ? (
        <HomeSearchView
          region={feed.chartGenreId === 'ambient' ? 'ambient' : feed.region}
          query={search.query}
          onChangeQuery={search.setQuery}
          onSubmitSearch={() => void search.handleSearch()}
          searchResults={search.searchResults}
          isSearching={search.isSearching}
          quickPlayingId={search.quickPlayingId}
          isChannelPlaying={search.isChannelPlaying}
          isChannelLoading={search.isChannelLoading}
          isChannelSubscribed={feed.isChannelSubscribed}
          onOpenChannel={handleOpenChannel}
          onQuickPlay={(ch) =>
            void search.quickPlayChannel(ch, { expandPlayer: false })
          }
          onToggleSubscribe={handleToggleSubscribe}
        />
      ) : (
        <FlatList
          key={isTabletGrid ? 'home-grid-2' : 'home-grid-1'}
          data={activeEntries}
          keyExtractor={keyExtractor}
          renderItem={renderChannelItem}
          numColumns={isTabletGrid ? 2 : 1}
          columnWrapperStyle={isTabletGrid ? styles.gridColumnWrapper : undefined}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          contentContainerStyle={styles.scrollContent}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS !== 'web'}
          refreshControl={
            <RefreshControl
              refreshing={feed.chartsRefreshing}
              onRefresh={() => {
                void feed.refreshChartsManually();
                void interestCharts.refreshInterestCharts();
              }}
              tintColor={colors.brandAccent}
              colors={[colors.brandAccent]}
            />
          }
        />
      )}

      {/* BottomSheets */}
      <CountryPickerBottomSheet
        visible={countryPickerOpen}
        activeRegion={feed.region}
        regionCounts={regionCounts}
        onSelectRegion={(code) => {
          feed.selectRegion(code);
          setCountryPickerOpen(false);
        }}
        onClose={() => setCountryPickerOpen(false)}
      />

      <CategoryPickerBottomSheet
        visible={categoryPickerOpen}
        activeGenreId={feed.chartGenreId}
        primaryOptions={feed.availableCategories.primaryOptions}
        subOptions={feed.availableCategories.subOptions}
        totalCount={feed.realtimeChartEntries.length}
        onSelectGenre={feed.setChartGenreId}
        onClose={() => setCategoryPickerOpen(false)}
      />

      <RssAddBottomSheet
        visible={search.rssOpen}
        rssUrl={search.rssUrl}
        onChangeRssUrl={search.setRssUrl}
        onSubmitRss={() => void search.handleAddRss()}
        onClose={() => search.setRssOpen(false)}
      />
    </View>
  );
}

export default HomeScreen;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: 12,
  },
  scrollContent: {
    paddingBottom: 110,
  },
  listHeaderWrap: {
    gap: 20,
    marginBottom: 12,
  },
  gridColumnWrapper: {
    paddingHorizontal: SPACING.screenPadding,
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  gridItemMobile: {
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: 10,
  },
  gridItemTablet: {
    width: '49%',
  },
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
  chartSectionHeader: {
    paddingHorizontal: SPACING.screenPadding,
    gap: 2,
    marginTop: 2,
  },
  chartTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  chartSectionTitle: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  chartSectionSubtitle: {
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 19,
  },
  loadMoreContainer: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '600',
  },
  loadMoreEndText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
