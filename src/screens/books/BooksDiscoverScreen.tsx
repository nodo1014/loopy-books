import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  FEATURED_STUDY_REGIONS,
  normalizeStudyLanguageFilter,
  StudyRegionFilter,
} from '../../constants/languages';
import {
  getPodcastTaxonomyForRegion,
  LEVEL_LABELS,
  PrimaryCategoryCode,
  PrimaryCategoryMeta,
  SkillCode,
  SUBCATEGORY_LABELS,
} from '../../constants/taxonomy';
import { useBooks } from '../../context/BooksContext';
import { EpisodeRow } from '../../components/books/EpisodeRow';
import { useBooksPalette } from '../../components/books/booksTheme';
import { BookEpisode, BookShow } from '../../types/feed';
import { BooksStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<BooksStackParamList, 'DiscoverMain'>;

const RECENT_SEARCHES_KEY = '@loopy_books/recent_searches_v1';
const MAX_RECENT_SEARCHES = 8;
const EPISODE_PAGE_SIZE = 50;

const SKILL_LABELS: Record<SkillCode, string> = {
  VOCAB: '어휘 단어',
  PATTERN: '패턴',
  LISTENING: '리스닝 듣기',
  SPEAKING: '스피킹 회화 말하기',
  GRAMMAR: '문법 구문',
};

const LANGUAGE_FILTER_CHIPS: { code: StudyRegionFilter; label: string }[] =
  FEATURED_STUDY_REGIONS.map((region) => ({
    code: region.code,
    label: region.code === 'all' ? '🌐 전체' : `${region.flag} ${region.name}`,
  }));

const CATEGORY_ICONS: Record<
  PrimaryCategoryCode,
  keyof typeof Ionicons.glyphMap
> = {
  FOUNDATIONS: 'book-outline',
  SPEAKING: 'chatbubble-ellipses-outline',
  BUSINESS: 'briefcase-outline',
  TEST_PREP: 'school-outline',
  NEWS_CULTURE: 'newspaper-outline',
};

function getEpisodeTags(episode: BookEpisode): string[] {
  const candidate = (episode as BookEpisode & { tags?: unknown }).tags;
  if (!Array.isArray(candidate)) return [];
  return candidate.filter((t): t is string => typeof t === 'string');
}

function scoreShowMatch(
  show: BookShow,
  publisherName: string,
  normalizedQuery: string
): number {
  const title = show.title.toLowerCase();
  if (title === normalizedQuery) return 100;
  if (title.startsWith(normalizedQuery)) return 75;
  if (title.includes(normalizedQuery)) return 50;

  let score = 0;
  const pubLower = publisherName.toLowerCase();
  const subLabel = (SUBCATEGORY_LABELS[show.subCategory] ?? '').toLowerCase();
  const levelLabel = (LEVEL_LABELS[show.level] ?? '').toLowerCase();
  const descLower = (show.description ?? '').toLowerCase();
  const skillsText = show.skills
    .map((s) => `${s} ${SKILL_LABELS[s] ?? ''}`.toLowerCase())
    .join(' ');

  if (pubLower.includes(normalizedQuery)) score += 28;
  if (subLabel.includes(normalizedQuery)) score += 24;
  if (levelLabel.includes(normalizedQuery)) score += 20;
  if (skillsText.includes(normalizedQuery)) score += 16;
  if (descLower.includes(normalizedQuery)) score += 14;

  return score;
}

function scoreEpisodeMatch(
  episode: BookEpisode,
  normalizedQuery: string
): number {
  const title = episode.title.toLowerCase();
  if (title === normalizedQuery) return 100;
  if (title.startsWith(normalizedQuery)) return 75;
  if (title.includes(normalizedQuery)) return 50;

  const tags = getEpisodeTags(episode);
  if (tags.some((tag) => tag.toLowerCase().includes(normalizedQuery))) {
    return 20;
  }
  return 0;
}

export const BooksDiscoverScreen: React.FC<Props> = ({ navigation }) => {
  const p = useBooksPalette();
  const insets = useSafeAreaInsets();
  const {
    catalog,
    filteredShows,
    allEpisodes,
    publishersById,
    showsById,
    progressMap,
    selectedRegion,
    setSelectedRegion,
    activeEpisode,
    isPlaying,
    playEpisode,
  } = useBooks();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [episodeLimit, setEpisodeLimit] = useState(EPISODE_PAGE_SIZE);

  // 200ms debounce for search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
      setEpisodeLimit(EPISODE_PAGE_SIZE);
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  // Load recent searches from AsyncStorage
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(RECENT_SEARCHES_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setRecentSearches(
            parsed.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENT_SEARCHES)
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const persistRecentSearches = useCallback((next: string[]) => {
    setRecentSearches(next);
    void AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next)).catch(
      () => {}
    );
  }, []);

  const recordRecentSearch = useCallback(
    (term: string) => {
      const cleaned = term.trim();
      if (!cleaned) return;
      setRecentSearches((prev) => {
        const next = [
          cleaned,
          ...prev.filter((item) => item.toLowerCase() !== cleaned.toLowerCase()),
        ].slice(0, MAX_RECENT_SEARCHES);
        void AsyncStorage.setItem(
          RECENT_SEARCHES_KEY,
          JSON.stringify(next)
        ).catch(() => {});
        return next;
      });
    },
    []
  );

  const removeRecentSearch = useCallback(
    (term: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      persistRecentSearches(recentSearches.filter((item) => item !== term));
    },
    [persistRecentSearches, recentSearches]
  );

  const clearRecentSearches = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    persistRecentSearches([]);
  }, [persistRecentSearches]);

  const trimmed = debouncedQuery.trim().toLowerCase();

  const matchingShows = useMemo(() => {
    if (!trimmed) return [];
    return filteredShows
      .map((show) => {
        const pubName = publishersById[show.publisherId]?.name ?? '';
        return {
          show,
          score: scoreShowMatch(show, pubName, trimmed),
        };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.show);
  }, [filteredShows, publishersById, trimmed]);

  const filteredShowIdSet = useMemo(
    () => new Set(filteredShows.map((s) => s.showId)),
    [filteredShows]
  );

  const allMatchingEpisodes = useMemo(() => {
    if (!trimmed) return [];
    return allEpisodes
      .filter((ep) => filteredShowIdSet.has(ep.showId))
      .map((ep) => ({
        episode: ep,
        score: scoreEpisodeMatch(ep, trimmed),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.episode);
  }, [allEpisodes, filteredShowIdSet, trimmed]);

  const matchingEpisodes = useMemo(
    () => allMatchingEpisodes.slice(0, episodeLimit),
    [allMatchingEpisodes, episodeLimit]
  );

  const hasMoreEpisodes = allMatchingEpisodes.length > matchingEpisodes.length;

  const visibleCategories: PrimaryCategoryMeta[] = useMemo(() => {
    const base = getPodcastTaxonomyForRegion(selectedRegion);
    if (selectedRegion === 'all') return base;
    const withShows = base.filter((cat) =>
      filteredShows.some((show) => show.primaryCategory === cat.code)
    );
    return withShows.length > 0 ? withShows : base;
  }, [filteredShows, selectedRegion]);

  const activePublishers = useMemo(() => {
    return catalog.publishers
      .filter((pub) => pub.isActive)
      .map((pub) => ({
        publisher: pub,
        count: filteredShows.filter((s) => s.publisherId === pub.publisherId).length,
      }))
      .filter((entry) => entry.count > 0);
  }, [catalog.publishers, filteredShows]);

  const showRecentSection =
    recentSearches.length > 0 && (trimmed.length === 0 || isInputFocused);

  return (
    <View style={[styles.root, { backgroundColor: p.bgPrimary }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: Math.max(insets.top, 12) + 8 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.largeTitle, { color: p.textPrimary }]}>탐색</Text>
        </View>

        {/* Top Learning Language Selector (학습 언어 선택) */}
        <Text style={[styles.languageSelectorLabel, { color: p.textSecondary }]}>
          학습 언어
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.regionChipsContent}
          style={styles.regionChipsScroll}
        >
          {LANGUAGE_FILTER_CHIPS.map((chip) => {
            const active = normalizeStudyLanguageFilter(selectedRegion) === chip.code;
            return (
              <Pressable
                key={chip.code}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  void setSelectedRegion(chip.code);
                }}
                style={[
                  styles.regionChip,
                  {
                    backgroundColor: active ? p.accent : p.bgGrouped,
                    borderColor: active ? p.accent : p.separator,
                  },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.regionChipText,
                    { color: active ? '#FFFFFF' : p.textPrimary },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Native Rounded iOS Search Bar */}
        <View style={[styles.searchBar, { backgroundColor: p.bgSearch }]}>
          <Ionicons name="search" size={18} color={p.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setIsInputFocused(true)}
            onBlur={() => setIsInputFocused(false)}
            onSubmitEditing={() => {
              recordRecentSearch(query);
            }}
            placeholder="시리즈, 출판사, 주제, 레벨, 에피소드"
            placeholderTextColor={p.textTertiary}
            style={[styles.searchInput, { color: p.textPrimary }]}
            returnKeyType="search"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <Pressable
              onPress={() => {
                setQuery('');
                setDebouncedQuery('');
              }}
              style={styles.clearBtn}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="검색어 지우기"
            >
              <Ionicons name="close-circle" size={18} color={p.textTertiary} />
            </Pressable>
          )}
        </View>

        {/* P1 #9: Recent Searches */}
        {showRecentSection && trimmed.length === 0 && (
          <View style={styles.recentWrap}>
            <View style={styles.recentHeader}>
              <Text style={[styles.recentTitle, { color: p.textSecondary }]}>
                최근 검색
              </Text>
              <Pressable
                onPress={clearRecentSearches}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={[styles.recentClearAll, { color: p.accent }]}>
                  전체 삭제
                </Text>
              </Pressable>
            </View>
            <View style={styles.recentChipsRow}>
              {recentSearches.map((term) => (
                <View
                  key={term}
                  style={[
                    styles.recentChip,
                    { backgroundColor: p.bgGrouped, borderColor: p.separator },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      setQuery(term);
                      setDebouncedQuery(term);
                      recordRecentSearch(term);
                    }}
                    style={styles.recentChipTextBtn}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[styles.recentChipText, { color: p.textPrimary }]}
                      numberOfLines={1}
                    >
                      {term}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => removeRecentSearch(term)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`${term} 검색 기록 삭제`}
                  >
                    <Ionicons name="close" size={14} color={p.textTertiary} />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        )}

        {trimmed.length > 0 ? (
          <View style={styles.resultsWrap}>
            {matchingShows.length > 0 && (
              <View style={styles.sectionBlock}>
                <Text style={[styles.sectionTitle, { color: p.textPrimary }]}>
                  시리즈 ({matchingShows.length})
                </Text>
                <View style={[styles.groupCard, { backgroundColor: p.bgGrouped }]}>
                  {matchingShows.map((show, idx) => {
                    const pubName = publishersById[show.publisherId]?.name ?? '';
                    const isLast = idx === matchingShows.length - 1;
                    return (
                      <View key={show.showId}>
                        <Pressable
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            recordRecentSearch(query);
                            navigation.navigate('ShowDetail', { showId: show.showId });
                          }}
                          style={({ pressed }) => [
                            styles.showRow,
                            { opacity: pressed ? 0.72 : 1 },
                          ]}
                        >
                          <Image
                            source={{ uri: show.coverImageUrl }}
                            style={[styles.smallArt, { backgroundColor: p.bgPrimary }]}
                          />
                          <View style={styles.rowTextCol}>
                            <Text
                              style={[styles.rowTitle, { color: p.textPrimary }]}
                              numberOfLines={1}
                            >
                              {show.title}
                            </Text>
                            <Text
                              style={[styles.rowMeta, { color: p.textSecondary }]}
                              numberOfLines={1}
                            >
                              {[
                                pubName,
                                SUBCATEGORY_LABELS[show.subCategory],
                                LEVEL_LABELS[show.level],
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                          </View>
                          <Ionicons name="chevron-forward" size={18} color={p.textTertiary} />
                        </Pressable>
                        {!isLast && (
                          <View style={[styles.separator, { backgroundColor: p.separator }]} />
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {matchingEpisodes.length > 0 && (
              <View style={styles.sectionBlock}>
                <Text style={[styles.sectionTitle, { color: p.textPrimary }]}>
                  에피소드 ({allMatchingEpisodes.length})
                </Text>
                {matchingEpisodes.map((ep, idx) => {
                  const parentShow = showsById[ep.showId];
                  if (!parentShow) return null;
                  return (
                    <EpisodeRow
                      key={ep.episodeId}
                      episode={ep}
                      progress={progressMap[ep.episodeId]}
                      isActive={activeEpisode?.episodeId === ep.episodeId}
                      isPlaying={isPlaying}
                      onPressPlay={(episode) => {
                        recordRecentSearch(query);
                        playEpisode(parentShow, episode);
                      }}
                      showSeparator={idx < matchingEpisodes.length - 1}
                    />
                  );
                })}

                {hasMoreEpisodes && (
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      setEpisodeLimit((prev) => prev + EPISODE_PAGE_SIZE);
                    }}
                    style={[
                      styles.loadMoreBtn,
                      { backgroundColor: p.bgGrouped, borderColor: p.separator },
                    ]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.loadMoreText, { color: p.accent }]}>
                      더 보기 ({allMatchingEpisodes.length - matchingEpisodes.length}개 남음)
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {matchingShows.length === 0 && matchingEpisodes.length === 0 && (
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyText, { color: p.textSecondary }]}>
                  검색 결과 없음
                </Text>
              </View>
            )}
          </View>
        ) : (
          <>
            {/* Topic-based Categories (주제별 카테고리) */}
            <View style={styles.sectionBlock}>
              <Text style={[styles.sectionTitle, { color: p.textPrimary }]}>
                주제별 카테고리
              </Text>
              <View style={[styles.groupCard, { backgroundColor: p.bgGrouped }]}>
                {visibleCategories.map((cat, idx) => {
                  const isLast = idx === visibleCategories.length - 1;
                  const subSummary = cat.subcategories
                    .map((s) => s.label)
                    .join(' · ');
                  return (
                    <View key={cat.code}>
                      <Pressable
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          navigation.navigate('CategoryShows', {
                            primaryCode: cat.code,
                            title: cat.label,
                          });
                        }}
                        style={({ pressed }) => [
                          styles.categoryRow,
                          { opacity: pressed ? 0.72 : 1 },
                        ]}
                        accessibilityRole="button"
                      >
                        <View style={[styles.catIconWrap, { backgroundColor: p.accentTint }]}>
                          <Ionicons
                            name={CATEGORY_ICONS[cat.code]}
                            size={20}
                            color={p.accent}
                          />
                        </View>
                        <View style={styles.rowTextCol}>
                          <Text
                            style={[styles.rowTitle, { color: p.textPrimary }]}
                            numberOfLines={1}
                          >
                            {cat.label}
                          </Text>
                          <Text
                            style={[styles.rowMeta, { color: p.textSecondary }]}
                            numberOfLines={1}
                          >
                            {subSummary}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={p.textTertiary} />
                      </Pressable>
                      {!isLast && (
                        <View style={[styles.separator, { backgroundColor: p.separator }]} />
                      )}
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Publishers Section */}
            <View style={styles.sectionBlock}>
              <Text style={[styles.sectionTitle, { color: p.textPrimary }]}>
                출판사
              </Text>
              <View style={[styles.groupCard, { backgroundColor: p.bgGrouped }]}>
                {activePublishers.map(({ publisher, count }, idx) => {
                  const isLast = idx === activePublishers.length - 1;
                  return (
                    <View key={publisher.publisherId}>
                      <Pressable
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          navigation.navigate('CategoryShows', {
                            publisherId: publisher.publisherId,
                            title: publisher.name,
                          });
                        }}
                        style={({ pressed }) => [
                          styles.pubRow,
                          { opacity: pressed ? 0.72 : 1 },
                        ]}
                        accessibilityRole="button"
                      >
                        <Text
                          style={[styles.pubTitle, { color: p.textPrimary }]}
                          numberOfLines={1}
                        >
                          {publisher.name}
                        </Text>
                        <View style={styles.pubRight}>
                          <Text style={[styles.pubCount, { color: p.textSecondary }]}>
                            {count}
                          </Text>
                          <Ionicons name="chevron-forward" size={18} color={p.textTertiary} />
                        </View>
                      </Pressable>
                      {!isLast && (
                        <View
                          style={[styles.separatorSimple, { backgroundColor: p.separator }]}
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 32,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 20,
    marginBottom: 10,
  },
  languageSelectorLabel: {
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
    paddingHorizontal: 20,
  },
  regionChipsScroll: {
    marginBottom: 14,
  },
  regionChipsContent: {
    paddingHorizontal: 20,
    gap: 8,
  },
  regionChip: {
    minHeight: 36,
    paddingHorizontal: 13,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  regionChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  searchBar: {
    marginHorizontal: 20,
    marginBottom: 18,
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
  },
  clearBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentWrap: {
    marginHorizontal: 20,
    marginBottom: 22,
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  recentTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  recentClearAll: {
    fontSize: 13,
    fontWeight: '600',
  },
  recentChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    minHeight: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '100%',
  },
  recentChipTextBtn: {
    paddingVertical: 6,
  },
  recentChipText: {
    fontSize: 13,
    fontWeight: '500',
  },
  resultsWrap: {
    gap: 8,
  },
  loadMoreBtn: {
    marginHorizontal: 20,
    marginTop: 12,
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: {
    fontSize: 15,
    fontWeight: '600',
  },
  sectionBlock: {
    marginBottom: 28,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.2,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  groupCard: {
    marginHorizontal: 20,
    borderRadius: 16,
    overflow: 'hidden',
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 64,
  },
  showRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 68,
  },
  catIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  smallArt: {
    width: 48,
    height: 48,
    borderRadius: 8,
    marginRight: 12,
  },
  rowTextCol: {
    flex: 1,
    paddingRight: 8,
  },
  rowTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  rowMeta: {
    marginTop: 2,
    fontSize: 13,
  },
  pubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 52,
  },
  pubTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '500',
    paddingRight: 12,
  },
  pubRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pubCount: {
    fontSize: 15,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 68,
  },
  separatorSimple: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  emptyWrap: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 17,
    fontWeight: '500',
  },
});
