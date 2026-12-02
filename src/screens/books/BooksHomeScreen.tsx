import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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
import { useBooks } from '../../context/BooksContext';
import { ShowArtworkCard } from '../../components/books/ShowArtworkCard';
import { formatEpisodeMinutes, useBooksPalette } from '../../components/books/booksTheme';
import { BookEpisode, BookShow, HomeFeedItem, HomeFeedSection, StudyProgressRecord } from '../../types/feed';
import { BooksStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<BooksStackParamList, 'HomeMain'>;

const GUIDE_DISMISSED_KEY = '@loopy_books/guide_dismissed_v1';

const LANGUAGE_FILTER_CHIPS: { code: StudyRegionFilter; label: string }[] =
  FEATURED_STUDY_REGIONS.map((region) => ({
    code: region.code,
    label: region.code === 'all' ? '🌐 전체' : `${region.flag} ${region.name}`,
  }));

function formatRemainingLabel(lastPositionSec: number, durationSec: number): string {
  const remaining = Math.max(0, durationSec - lastPositionSec);
  if (remaining <= 0) return '이어 듣기';
  if (remaining < 60) return `${Math.max(1, Math.round(remaining))}초 남음`;
  return `${Math.max(1, Math.round(remaining / 60))}분 남음`;
}

function findQuickStartTarget(
  sections: HomeFeedSection[],
  filteredShows: BookShow[],
  episodesByShowId: Record<string, BookEpisode[]>,
  progressMap: Record<string, StudyProgressRecord>
): { show: BookShow; episode: BookEpisode; startAt: number } | null {
  const heroItem = sections.find((s) => s.id === 'continue_learning')?.items[0];
  if (heroItem?.highlightEpisode) {
    const ep = heroItem.highlightEpisode;
    const rec = progressMap[ep.episodeId];
    return {
      show: heroItem.show,
      episode: ep,
      startAt: rec && !rec.completed ? rec.lastPositionSec : 0,
    };
  }
  for (const sec of sections) {
    const candidate = sec.items.find((it) => Boolean(it.highlightEpisode));
    if (candidate?.highlightEpisode) {
      return {
        show: candidate.show,
        episode: candidate.highlightEpisode,
        startAt: 0,
      };
    }
  }
  const fallbackShow = filteredShows[0];
  if (!fallbackShow) return null;
  const fallbackEp = episodesByShowId[fallbackShow.showId]?.[0];
  if (!fallbackEp) return null;
  return { show: fallbackShow, episode: fallbackEp, startAt: 0 };
}

export const BooksHomeScreen: React.FC<Props> = ({ navigation }) => {
  const p = useBooksPalette();
  const insets = useSafeAreaInsets();
  const {
    filteredShows,
    allEpisodes,
    showsById,
    episodesByShowId,
    followedShowIds,
    progressMap,
    sections,
    selectedRegion,
    setSelectedRegion,
    isLoading,
    isRefreshing,
    refreshFeed,
    openGoalModal,
    playEpisode,
    sentenceBookmarks,
    savedLoops,
    trackmarks,
  } = useBooks();

  const [guideDismissed, setGuideDismissed] = useState<boolean>(true);
  const [failedHeroShowId, setFailedHeroShowId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(GUIDE_DISMISSED_KEY)
      .then((val) => {
        if (active) {
          setGuideDismissed(val === '1');
        }
      })
      .catch(() => {
        if (active) setGuideDismissed(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDismissGuide = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setGuideDismissed(true);
    void AsyncStorage.setItem(GUIDE_DISMISSED_KEY, '1').catch(() => {});
  }, []);

  const reviewCount =
    sentenceBookmarks.length + savedLoops.length + trackmarks.length;

  const continueHeroItem: HomeFeedItem | undefined = useMemo(() => {
    const continueSection = sections.find((s) => s.id === 'continue_learning');
    return continueSection?.items[0];
  }, [sections]);

  const remainingSections = useMemo(
    () => sections.filter((section) => section.id !== 'continue_learning'),
    [sections]
  );

  // 추천 레슨 (1분 쉐도잉 가이드 빠른 시작용)
  const quickStartTarget = useMemo(
    () =>
      findQuickStartTarget(
        sections,
        filteredShows,
        episodesByShowId,
        progressMap
      ),
    [sections, filteredShows, episodesByShowId, progressMap]
  );

  // 최신 에피소드 최대 6개 (팔로우 시리즈 우선 -> publishedAt desc -> orderIndex desc)
  const latestEpisodes = useMemo(() => {
    const filteredShowSet = new Set(filteredShows.map((s) => s.showId));
    const followedSet = new Set(followedShowIds);

    return allEpisodes
      .filter((ep) => filteredShowSet.has(ep.showId))
      .sort((a, b) => {
        const aFollowed = followedSet.has(a.showId) ? 1 : 0;
        const bFollowed = followedSet.has(b.showId) ? 1 : 0;
        if (aFollowed !== bFollowed) return bFollowed - aFollowed;

        const aPub = a.publishedAt ?? '';
        const bPub = b.publishedAt ?? '';
        if (aPub !== bPub) return bPub.localeCompare(aPub);

        return b.orderIndex - a.orderIndex;
      })
      .slice(0, 6);
  }, [allEpisodes, filteredShows, followedShowIds]);

  const handlePlayWithShadowing = useCallback(
    (show: BookShow, episode: BookEpisode, startAt = 0) => {
      const options = {
        startAt,
        openPlayer: true,
        openInShadowing: true,
      } as Parameters<typeof playEpisode>[2] & { openInShadowing?: boolean };
      playEpisode(show, episode, options);
    },
    [playEpisode]
  );

  const renderContinueHeroCard = () => {
    if (!continueHeroItem) return null;
    const { show, highlightEpisode } = continueHeroItem;
    const ep = highlightEpisode ?? (episodesByShowId[show.showId] ?? [])[0];
    if (!ep) return null;

    const rec = progressMap[ep.episodeId];
    const durationSec = rec?.durationSec || ep.durationSeconds || 0;
    const lastPos = rec && !rec.completed ? rec.lastPositionSec : 0;
    const progressRatio =
      durationSec > 0 && lastPos > 0
        ? Math.min(1, Math.max(0.04, lastPos / durationSec))
        : 0;
    const remainingText =
      rec && !rec.completed && durationSec > 0
        ? formatRemainingLabel(lastPos, durationSec)
        : formatEpisodeMinutes(ep.durationSeconds);

    const heroImageError = failedHeroShowId === show.showId;

    return (
      <View style={styles.heroSection}>
        <Text style={[styles.sectionTitle, styles.heroSectionHeading, { color: p.textPrimary }]}>
          이어서 학습하기
        </Text>

        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            navigation.navigate('ShowDetail', { showId: show.showId });
          }}
          style={({ pressed }) => [
            styles.heroCard,
            {
              backgroundColor: p.bgGrouped,
              borderColor: p.separator,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`이어서 학습하기: ${ep.title}, ${show.title}`}
        >
          <View style={styles.heroTopRow}>
            <View
              style={[
                styles.heroArtWrap,
                { backgroundColor: p.bgCard, borderColor: p.separator },
              ]}
            >
              {show.coverImageUrl && !heroImageError ? (
                <Image
                  source={{ uri: show.coverImageUrl }}
                  style={styles.heroArtImg}
                  resizeMode="cover"
                  onError={() => setFailedHeroShowId(show.showId)}
                />
              ) : (
                <Ionicons name="book-outline" size={28} color={p.textTertiary} />
              )}
            </View>

            <View style={styles.heroInfoCol}>
              <Text style={[styles.heroShowTitle, { color: p.textSecondary }]} numberOfLines={1}>
                {show.title}
              </Text>
              <Text style={[styles.heroEpisodeTitle, { color: p.textPrimary }]} numberOfLines={2}>
                {ep.title}
              </Text>
              <Text style={[styles.heroRemaining, { color: p.accent }]} numberOfLines={1}>
                {remainingText}
              </Text>
            </View>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                playEpisode(show, ep, {
                  startAt: lastPos,
                  openPlayer: true,
                });
              }}
              style={({ pressed }) => [
                styles.heroPlayBtn,
                { backgroundColor: p.accent, opacity: pressed ? 0.84 : 1 },
              ]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`${ep.title} 이어서 재생`}
            >
              <Ionicons name="play" size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          {progressRatio > 0 && (
            <View style={[styles.heroProgressTrack, { backgroundColor: p.bgSearch }]}>
              <View
                style={[
                  styles.heroProgressFill,
                  {
                    backgroundColor: p.accent,
                    width: `${Math.round(progressRatio * 100)}%`,
                  },
                ]}
              />
            </View>
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: p.bgPrimary }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: Math.max(insets.top, 12) + 8 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              void refreshFeed(true);
            }}
            tintColor={p.accent}
          />
        }
      >
        {/* Apple Large Title Header */}
        <View style={styles.headerRow}>
          <Text style={[styles.largeTitle, { color: p.textPrimary }]}>홈</Text>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              openGoalModal();
            }}
            style={styles.headerBtn}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="학습 목표 설정"
          >
            <Ionicons name="options-outline" size={24} color={p.accent} />
          </Pressable>
        </View>

        {/* Top Learning Language Selector (학습 언어: 전체 / 영어 / 일본어) */}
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

        {/* P1 #14: Dismissible 1-minute First-Run Shadowing Quick Guide */}
        {!guideDismissed && (
          <View
            style={[
              styles.guideBanner,
              { backgroundColor: p.accentTint, borderColor: p.accent },
            ]}
          >
            <View style={styles.guideHeaderRow}>
              <View style={styles.guideTitleWrap}>
                <Ionicons name="sparkles" size={16} color={p.accent} />
                <Text style={[styles.guideTitle, { color: p.accent }]}>
                  1분 쉐도잉 가이드
                </Text>
              </View>
              <Pressable
                onPress={handleDismissGuide}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="가이드 닫기"
              >
                <Ionicons name="close" size={18} color={p.textSecondary} />
              </Pressable>
            </View>
            <Text style={[styles.guideDesc, { color: p.textPrimary }]}>
              1분 쉐도잉 가이드 — 에피소드 재생 후 문장을 탭해 3회 반복 루프로 따라 말해보세요
            </Text>
            {quickStartTarget && (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                  handlePlayWithShadowing(
                    quickStartTarget.show,
                    quickStartTarget.episode,
                    quickStartTarget.startAt
                  );
                }}
                style={({ pressed }) => [
                  styles.guideCtaBtn,
                  { backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 },
                ]}
                accessibilityRole="button"
              >
                <Ionicons name="mic-outline" size={15} color="#FFFFFF" />
                <Text style={styles.guideCtaText}>추천 강의로 바로 시작</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* P1 #13: Pinned Episode-Level Continue Learning Hero Card */}
        {!isLoading && renderContinueHeroCard()}

        {/* Compact Today's Review Row */}
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            navigation.navigate('ReviewDetail');
          }}
          style={({ pressed }) => [
            styles.reviewCard,
            {
              backgroundColor: p.bgGrouped,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`오늘의 복습 ${reviewCount}개`}
        >
          <View style={styles.reviewLeft}>
            <Ionicons name="bookmark" size={20} color={p.amber} />
            <Text style={[styles.reviewTitle, { color: p.textPrimary }]}>
              오늘의 복습
            </Text>
          </View>
          <View style={styles.reviewRight}>
            <Text style={[styles.reviewCount, { color: p.textSecondary }]}>
              {reviewCount}개
            </Text>
            <Ionicons name="chevron-forward" size={18} color={p.textTertiary} />
          </View>
        </Pressable>

        {isLoading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={p.accent} />
          </View>
        ) : (
          <>
            {/* P1 #6: Latest Episodes Feed Section */}
            {latestEpisodes.length > 0 && (
              <View style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[styles.sectionTitle, { color: p.textPrimary }]}
                    numberOfLines={1}
                  >
                    최신 에피소드
                  </Text>
                </View>

                <View style={[styles.latestCard, { backgroundColor: p.bgGrouped }]}>
                  {latestEpisodes.map((ep, idx) => {
                    const parentShow = showsById[ep.showId];
                    if (!parentShow) return null;
                    const rec = progressMap[ep.episodeId];
                    const isUnstarted = !rec;
                    const isLast = idx === latestEpisodes.length - 1;
                    const metaText = [
                      parentShow.title,
                      formatEpisodeMinutes(ep.durationSeconds),
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <View key={ep.episodeId}>
                        <Pressable
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            playEpisode(parentShow, ep, {
                              startAt: rec && !rec.completed ? rec.lastPositionSec : 0,
                              openPlayer: true,
                            });
                          }}
                          style={({ pressed }) => [
                            styles.latestRow,
                            { opacity: pressed ? 0.75 : 1 },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel={`${ep.title}, ${metaText}`}
                        >
                          <View style={styles.unreadDotCol}>
                            {isUnstarted && (
                              <View
                                style={[
                                  styles.unreadDot,
                                  { backgroundColor: p.blue },
                                ]}
                              />
                            )}
                          </View>

                          <Image
                            source={{ uri: ep.thumbUrl || parentShow.coverImageUrl }}
                            style={[styles.latestThumb, { backgroundColor: p.bgCard }]}
                          />

                          <View style={styles.latestTextCol}>
                            <Text
                              style={[styles.latestTitle, { color: p.textPrimary }]}
                              numberOfLines={1}
                            >
                              {ep.title}
                            </Text>
                            <Text
                              style={[styles.latestMeta, { color: p.textSecondary }]}
                              numberOfLines={1}
                            >
                              {metaText}
                            </Text>
                          </View>

                          <Ionicons name="play-circle" size={28} color={p.accent} />
                        </Pressable>

                        {!isLast && (
                          <View
                            style={[styles.latestSeparator, { backgroundColor: p.separator }]}
                          />
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Remaining Curated Sections (incl. snack_shorts if present) */}
            {remainingSections.map((section) => {
              const isSnackShorts = (section.id as string) === 'snack_shorts';
              return (
                <View key={section.id} style={styles.sectionBlock}>
                  <View style={styles.sectionHeaderRow}>
                    <Text
                      style={[styles.sectionTitle, { color: p.textPrimary }]}
                      numberOfLines={1}
                    >
                      {section.title}
                    </Text>
                    {section.subtitle ? (
                      <Text
                        style={[styles.sectionSubtitle, { color: p.textSecondary }]}
                        numberOfLines={1}
                      >
                        {section.subtitle}
                      </Text>
                    ) : null}
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.carouselContent}
                  >
                    {section.items.map((item) => (
                      <ShowArtworkCard
                        key={`${section.id}_${item.show.showId}`}
                        show={item.show}
                        publisher={item.publisher}
                        reasonLabel={item.reasonLabel}
                        hasPdf={item.hasPdf}
                        completionRate={item.completionRate}
                        size={isSnackShorts ? 136 : 152}
                        onPress={(show) => {
                          if (isSnackShorts && item.highlightEpisode) {
                            const rec = progressMap[item.highlightEpisode.episodeId];
                            playEpisode(show, item.highlightEpisode, {
                              startAt: rec && !rec.completed ? rec.lastPositionSec : 0,
                              openPlayer: true,
                            });
                            return;
                          }
                          navigation.navigate('ShowDetail', { showId: show.showId });
                        }}
                      />
                    ))}
                  </ScrollView>
                </View>
              );
            })}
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
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  titleWithRegion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  headerBtn: {
    width: 44,
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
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
  guideBanner: {
    marginHorizontal: 20,
    marginBottom: 18,
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  guideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  guideTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  guideTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  guideDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  guideCtaBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 10,
  },
  guideCtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  heroSection: {
    marginBottom: 18,
  },
  heroSectionHeading: {
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  heroCard: {
    marginHorizontal: 20,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroArtWrap: {
    width: 64,
    height: 64,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroArtImg: {
    width: '100%',
    height: '100%',
  },
  heroInfoCol: {
    flex: 1,
    gap: 2,
  },
  heroShowTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroEpisodeTitle: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 21,
  },
  heroRemaining: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  heroPlayBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroProgressTrack: {
    marginTop: 12,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  heroProgressFill: {
    height: '100%',
    borderRadius: 2,
  },
  reviewCard: {
    marginHorizontal: 20,
    marginBottom: 24,
    paddingHorizontal: 16,
    minHeight: 52,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reviewLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reviewTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  reviewRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reviewCount: {
    fontSize: 15,
    fontWeight: '500',
  },
  loadingWrap: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  sectionBlock: {
    marginBottom: 28,
  },
  sectionHeaderRow: {
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '400',
  },
  latestCard: {
    marginHorizontal: 20,
    borderRadius: 16,
    overflow: 'hidden',
  },
  latestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingRight: 14,
    paddingLeft: 8,
    minHeight: 64,
    gap: 10,
  },
  unreadDotCol: {
    width: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  latestThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  latestTextCol: {
    flex: 1,
    gap: 2,
  },
  latestTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  latestMeta: {
    fontSize: 13,
    fontWeight: '400',
  },
  latestSeparator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 72,
  },
  carouselContent: {
    paddingHorizontal: 20,
    gap: 14,
  },
});
