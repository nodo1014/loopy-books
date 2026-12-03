import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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
import { SPACING } from '../theme/tokens';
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
  VoiceChannelGrid,
  VoiceFilterBar,
} from './home';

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
  const { requestedChannel, requestOpenChannel } = usePlayer();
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

  const { hasMoreCharts, isLoadingMore, loadMoreCharts } = feed;
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
      const isNearBottom =
        layoutMeasurement.height + contentOffset.y >= contentSize.height - 350;
      if (isNearBottom && hasMoreCharts && !isLoadingMore) {
        void loadMoreCharts();
      }
    },
    [hasMoreCharts, isLoadingMore, loadMoreCharts]
  );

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
      <ScrollView
          contentContainerStyle={styles.scrollContent}
          onScroll={handleScroll}
          scrollEventThrottle={32}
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
        >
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
                  onQuickPlay={(ch) => void search.quickPlayChannel(ch)}
                  quickPlayingId={search.quickPlayingId}
                />
              ))}

              {/* Section Header: 전체 교재 */}
              <View style={styles.chartSectionHeader}>
                <View style={styles.chartTitleLine}>
                  <BookOpen size={20} color={colors.brandAccent} />
                  <Text style={[styles.chartSectionTitle, { color: colors.textPrimary }]}>
                    전체 교재 ({feed.realtimeChartEntries.length}권)
                  </Text>
                </View>
              </View>

              <VoiceChannelGrid
                chartGenreId={feed.chartGenreId}
                region={feed.region}
                entries={feed.realtimeChartEntries}
                chartsLoading={feed.chartsLoading}
                activeFilterCount={0}
                showListTranslation={translation.showListTranslation}
                getTranslatedListTitle={translation.getTranslatedListTitle}
                quickPlayingId={search.quickPlayingId}
                hasChannelTranscript={feed.hasChannelTranscript}
                isChannelSubscribed={feed.isChannelSubscribed}
                onOpenChannel={handleOpenChannel}
                onQuickPlay={(ch) => void search.quickPlayChannel(ch)}
                onResetFilters={filters.resetAllVoiceFilters}
              />
            </>
          ) : (
            <>
              <View style={styles.chartSectionHeader}>
                <Text style={[styles.chartSectionTitle, { color: colors.textPrimary }]}>
                  {`${activeCategoryMeta.emoji} ${activeCategoryMeta.label}`}
                </Text>
                <Text style={[styles.chartSectionSubtitle, { color: colors.textSecondary }]}>
                  교재 카테고리 ({feed.unifiedEntries.length}권)
                </Text>
              </View>
              <VoiceChannelGrid
                chartGenreId={feed.chartGenreId}
                region={feed.region}
                entries={feed.unifiedEntries}
                chartsLoading={feed.chartsLoading}
                activeFilterCount={0}
                showListTranslation={translation.showListTranslation}
                getTranslatedListTitle={translation.getTranslatedListTitle}
                quickPlayingId={search.quickPlayingId}
                hasChannelTranscript={feed.hasChannelTranscript}
                isChannelSubscribed={feed.isChannelSubscribed}
                onOpenChannel={handleOpenChannel}
                onQuickPlay={(ch) => void search.quickPlayChannel(ch)}
                onResetFilters={filters.resetAllVoiceFilters}
              />
            </>
          )}
        </ScrollView>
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
    gap: 20,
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
