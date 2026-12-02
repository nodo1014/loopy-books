import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LEVEL_LABELS } from '../../constants/taxonomy';
import { useBooks } from '../../context/BooksContext';
import {
  OfflineDownloadRecord,
  useOfflineDownloads,
} from '../../services/offlineDownloadService';
import {
  EpisodeBookmarkRecord,
  useEpisodeBookmarks,
} from '../../services/episodeBookmarkService';
import { ReviewScreen } from '../../components/ReviewScreen';
import { formatEpisodeMinutes, useBooksPalette } from '../../components/books/booksTheme';
import { BookEpisode, BookShow } from '../../types/feed';
import { BooksStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<BooksStackParamList, 'LibraryMain'>;

type LibrarySegment = 'series' | 'bookmarks' | 'review';

export const BooksLibraryScreen: React.FC<Props> = ({ navigation }) => {
  const p = useBooksPalette();
  const insets = useSafeAreaInsets();
  const {
    followedShowIds,
    showsById,
    episodesByShowId,
    publishersById,
    progressMap,
    playEpisode,
    sentenceBookmarks,
    trackmarks,
    savedLoops,
    onPlayBookmark,
    onRemoveBookmark,
    onPlayTrackmark,
    onRemoveTrackmark,
    onPlayLoop,
    onRemoveLoop,
  } = useBooks();

  const {
    completedDownloads,
    totalBytes,
    removeDownloadedEpisode,
    clearAllDownloads,
    formatBytes,
  } = useOfflineDownloads();

  const {
    bookmarks: episodeBookmarks,
    removeEpisodeBookmark,
    clearAllEpisodeBookmarks,
  } = useEpisodeBookmarks();

  const audioDownloads = useMemo(
    () => completedDownloads.filter((d) => Boolean(d.audioLocalUri)),
    [completedDownloads]
  );

  const [segment, setSegment] = useState<LibrarySegment>('series');

  const followedShows = useMemo(
    () =>
      followedShowIds
        .map((id) => showsById[id])
        .filter((s): s is NonNullable<typeof s> => Boolean(s)),
    [followedShowIds, showsById]
  );

  const handlePlayDownloaded = useCallback(
    (record: OfflineDownloadRecord) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const show: BookShow = showsById[record.showId] ?? {
        showId: record.showId,
        publisherId: 'offline',
        title: record.showTitle,
        coverImageUrl: '',
        primaryCategory: 'SPEAKING',
        subCategory: 'DAILY_CONVERSATION',
        skills: ['LISTENING'],
        level: 'LV2_BASIC',
        episodeCount: 1,
        updatedAt: record.downloadedAt,
      };
      const catalogEp = (episodesByShowId[record.showId] ?? []).find(
        (ep) => ep.episodeId === record.episodeId
      );
      const episode: BookEpisode = catalogEp
        ? {
            ...catalogEp,
            audioUri: record.audioLocalUri || catalogEp.audioUri,
            subtitleUri: record.subtitleLocalUri || catalogEp.subtitleUri,
          }
        : {
            episodeId: record.episodeId,
            showId: record.showId,
            orderIndex: 1,
            title: record.title,
            durationSeconds: 0,
            sourceType: 'local_mp3',
            audioUri: record.audioLocalUri,
            subtitleUri: record.subtitleLocalUri,
            embeddable: true,
            captionQuality: 'none',
            isManualCaption: false,
            hasPunctuation: false,
            qualityScore: 80,
            lastCheckedAt: record.downloadedAt,
          };

      const rec = progressMap[episode.episodeId];
      playEpisode(show, episode, {
        startAt: rec && !rec.completed ? rec.lastPositionSec : 0,
        openPlayer: true,
      });
    },
    [episodesByShowId, playEpisode, progressMap, showsById]
  );

  const handleDeleteDownload = useCallback(
    (record: OfflineDownloadRecord) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (Platform.OS === 'web') {
        void removeDownloadedEpisode(record.episodeId);
        return;
      }
      Alert.alert(
        '다운로드 삭제',
        `"${record.title}" 오프라인 파일을 삭제할까요?`,
        [
          { text: '취소', style: 'cancel' },
          {
            text: '삭제',
            style: 'destructive',
            onPress: () => {
              void removeDownloadedEpisode(record.episodeId);
            },
          },
        ]
      );
    },
    [removeDownloadedEpisode]
  );

  const handlePlayBookmarkedEpisode = useCallback(
    (record: EpisodeBookmarkRecord) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const show: BookShow = showsById[record.showId] ?? {
        showId: record.showId,
        publisherId: 'bookmarked',
        title: record.showTitle,
        coverImageUrl: record.thumbUrl ?? '',
        primaryCategory: 'SPEAKING',
        subCategory: 'DAILY_CONVERSATION',
        skills: ['LISTENING'],
        level: 'LV2_BASIC',
        episodeCount: 1,
        updatedAt: record.bookmarkedAt,
      };
      const catalogEp = (episodesByShowId[record.showId] ?? []).find(
        (ep) => ep.episodeId === record.episodeId
      );
      const episode: BookEpisode = catalogEp ?? {
        episodeId: record.episodeId,
        showId: record.showId,
        orderIndex: 1,
        title: record.title,
        durationSeconds: record.durationSeconds,
        sourceType: record.sourceType,
        youtubeId: record.youtubeId,
        thumbUrl: record.thumbUrl,
        embeddable: true,
        lastCheckedAt: record.bookmarkedAt,
      };

      const rec = progressMap[episode.episodeId];
      playEpisode(show, episode, {
        startAt: rec && !rec.completed ? rec.lastPositionSec : 0,
        openPlayer: true,
      });
    },
    [episodesByShowId, playEpisode, progressMap, showsById]
  );

  const handleDeleteBookmark = useCallback(
    (record: EpisodeBookmarkRecord) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      void removeEpisodeBookmark(record.episodeId);
    },
    [removeEpisodeBookmark]
  );

  const handleClearAllBookmarks = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (Platform.OS === 'web') {
      void clearAllEpisodeBookmarks();
      return;
    }
    Alert.alert(
      '전체 북마크 삭제',
      `저장된 에피소드 북마크 ${episodeBookmarks.length}개를 모두 삭제할까요?`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '전체 삭제',
          style: 'destructive',
          onPress: () => {
            void clearAllEpisodeBookmarks();
          },
        },
      ]
    );
  }, [clearAllEpisodeBookmarks, episodeBookmarks.length]);

  const handleClearAllDownloads = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (Platform.OS === 'web') {
      void clearAllDownloads();
      return;
    }
    Alert.alert(
      '전체 다운로드 삭제',
      `저장된 ${completedDownloads.length}개 에피소드 (${formatBytes(totalBytes)})를 모두 삭제할까요?`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '전체 삭제',
          style: 'destructive',
          onPress: () => {
            void clearAllDownloads();
          },
        },
      ]
    );
  }, [clearAllDownloads, completedDownloads.length, formatBytes, totalBytes]);

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: p.bgPrimary, paddingTop: Math.max(insets.top, 12) + 8 },
      ]}
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <Text style={[styles.largeTitle, { color: p.textPrimary }]}>보관함</Text>
      </View>

      {/* Apple Segmented Control (3 segments) */}
      <View style={[styles.segmentedBar, { backgroundColor: p.bgSearch }]}>
        {(
          [
            { key: 'series', label: '시리즈' },
            { key: 'bookmarks', label: '북마크' },
            { key: 'review', label: '문장 · 복습' },
          ] as { key: LibrarySegment; label: string }[]
        ).map((tab) => {
          const active = segment === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setSegment(tab.key);
              }}
              style={[
                styles.segmentItem,
                active && [
                  styles.segmentItemActive,
                  { backgroundColor: p.bgElevated },
                ],
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  { color: active ? p.textPrimary : p.textSecondary },
                  active && styles.segmentLabelActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {segment === 'review' ? (
        <View style={styles.reviewWrap}>
          <ReviewScreen
            bookmarks={sentenceBookmarks}
            trackmarks={trackmarks}
            savedLoops={savedLoops}
            onPlayBookmark={onPlayBookmark}
            onRemoveBookmark={onRemoveBookmark}
            onPlayTrackmark={onPlayTrackmark}
            onRemoveTrackmark={onRemoveTrackmark}
            onPlayLoop={onPlayLoop}
            onRemoveLoop={onRemoveLoop}
          />
        </View>
      ) : segment === 'bookmarks' ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Episode Bookmarks Summary Card */}
          <View
            style={[
              styles.storageSummaryCard,
              { backgroundColor: p.bgGrouped, borderColor: p.separator },
            ]}
          >
            <View style={styles.storageSummaryLeft}>
              <Ionicons name="bookmark" size={20} color={p.amber} />
              <View>
                <Text style={[styles.storageTitle, { color: p.textPrimary }]}>
                  에피소드 북마크 ({episodeBookmarks.length}개)
                </Text>
                <Text style={[styles.storageMeta, { color: p.textSecondary }]}>
                  다시 듣고 싶은 강의를 모아 바로 재생하세요
                </Text>
              </View>
            </View>
            {episodeBookmarks.length > 0 && (
              <Pressable
                onPress={handleClearAllBookmarks}
                style={({ pressed }) => [
                  styles.clearAllBtn,
                  { backgroundColor: p.accentTint, opacity: pressed ? 0.78 : 1 },
                ]}
                accessibilityRole="button"
              >
                <Text style={[styles.clearAllText, { color: p.accent }]}>
                  전체 삭제
                </Text>
              </Pressable>
            )}
          </View>

          {episodeBookmarks.length > 0 ? (
            <View style={[styles.groupCard, { backgroundColor: p.bgGrouped }]}>
              {episodeBookmarks.map((record, idx) => {
                const isLast = idx === episodeBookmarks.length - 1;
                const parentShow = showsById[record.showId];
                const coverUri = record.thumbUrl || parentShow?.coverImageUrl;
                const metaParts = [
                  record.showTitle,
                  record.durationSeconds > 0
                    ? formatEpisodeMinutes(record.durationSeconds)
                    : null,
                ].filter(Boolean);

                return (
                  <View key={record.episodeId}>
                    <Pressable
                      onPress={() => handlePlayBookmarkedEpisode(record)}
                      style={({ pressed }) => [
                        styles.downloadRow,
                        { opacity: pressed ? 0.78 : 1 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`${record.title} 재생`}
                    >
                      {coverUri ? (
                        <Image
                          source={{ uri: coverUri }}
                          style={[styles.thumbImg, { backgroundColor: p.bgPrimary }]}
                        />
                      ) : (
                        <View
                          style={[
                            styles.thumbFallback,
                            { backgroundColor: p.bgCard },
                          ]}
                        >
                          <Ionicons
                            name="bookmark-outline"
                            size={22}
                            color={p.textTertiary}
                          />
                        </View>
                      )}

                      <View style={styles.rowTextCol}>
                        <Text
                          style={[styles.rowTitle, { color: p.textPrimary }]}
                          numberOfLines={1}
                        >
                          {record.title}
                        </Text>
                        <Text
                          style={[styles.rowMeta, { color: p.textSecondary }]}
                          numberOfLines={1}
                        >
                          {metaParts.join(' · ')}
                        </Text>
                      </View>

                      <View style={styles.downloadActions}>
                        <Pressable
                          onPress={() => handlePlayBookmarkedEpisode(record)}
                          style={[
                            styles.smallPlayBtn,
                            { backgroundColor: p.accent },
                          ]}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="재생"
                        >
                          <Ionicons name="play" size={16} color="#FFFFFF" />
                        </Pressable>

                        <Pressable
                          onPress={() => handleDeleteBookmark(record)}
                          style={[
                            styles.smallDeleteBtn,
                            { backgroundColor: p.bgSearch },
                          ]}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="북마크 삭제"
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color={p.textSecondary}
                          />
                        </Pressable>
                      </View>
                    </Pressable>

                    {!isLast && (
                      <View
                        style={[styles.separator, { backgroundColor: p.separator }]}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          ) : (
            <View style={styles.emptyWrap}>
              <Ionicons
                name="bookmark-outline"
                size={44}
                color={p.textTertiary}
              />
              <Text style={[styles.emptyTitle, { color: p.textPrimary }]}>
                북마크한 에피소드 없음
              </Text>
              <Text style={[styles.emptySub, { color: p.textSecondary }]}>
                시리즈 상세 화면에서 에피소드 옆 북마크 아이콘을 누르면 이곳에 모아볼 수 있어요
              </Text>
            </View>
          )}

          {audioDownloads.length > 0 && (
            <View style={styles.sectionBlock}>
              <View style={styles.storageSummaryCard}>
                <Text style={[styles.sectionTitle, { color: p.textPrimary }]}>
                  오프라인 오디오 ({audioDownloads.length}개 · {formatBytes(totalBytes)})
                </Text>
                <Pressable onPress={handleClearAllDownloads} hitSlop={8}>
                  <Text style={[styles.clearAllText, { color: p.accent }]}>
                    전체 삭제
                  </Text>
                </Pressable>
              </View>
              <View style={[styles.groupCard, { backgroundColor: p.bgGrouped }]}>
                {audioDownloads.map((record, idx) => {
                  const isLast = idx === audioDownloads.length - 1;
                  const parentShow = showsById[record.showId];
                  const metaParts = [
                    record.showTitle,
                    formatBytes(record.bytes),
                  ].filter(Boolean);

                  return (
                    <View key={record.episodeId}>
                      <Pressable
                        onPress={() => handlePlayDownloaded(record)}
                        style={({ pressed }) => [
                          styles.downloadRow,
                          { opacity: pressed ? 0.78 : 1 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`${record.title} 재생`}
                      >
                        {parentShow?.coverImageUrl ? (
                          <Image
                            source={{ uri: parentShow.coverImageUrl }}
                            style={[styles.thumbImg, { backgroundColor: p.bgPrimary }]}
                          />
                        ) : (
                          <View
                            style={[
                              styles.thumbFallback,
                              { backgroundColor: p.bgCard },
                            ]}
                          >
                            <Ionicons
                              name="musical-notes-outline"
                              size={22}
                              color={p.textTertiary}
                            />
                          </View>
                        )}
                        <View style={styles.rowTextCol}>
                          <Text
                            style={[styles.rowTitle, { color: p.textPrimary }]}
                            numberOfLines={1}
                          >
                            {record.title}
                          </Text>
                          <Text
                            style={[styles.rowMeta, { color: p.textSecondary }]}
                            numberOfLines={1}
                          >
                            {metaParts.join(' · ')}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => handleDeleteDownload(record)}
                          style={[
                            styles.smallDeleteBtn,
                            { backgroundColor: p.bgSearch },
                          ]}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="다운로드 삭제"
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color={p.textSecondary}
                          />
                        </Pressable>
                      </Pressable>
                      {!isLast && (
                        <View
                          style={[styles.separator, { backgroundColor: p.separator }]}
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {followedShows.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text style={[styles.sectionTitle, { color: p.textPrimary }]}>
                팔로우한 시리즈
              </Text>
              <View style={[styles.groupCard, { backgroundColor: p.bgGrouped }]}>
                {followedShows.map((show, idx) => {
                  const isLast = idx === followedShows.length - 1;
                  const showEps = episodesByShowId[show.showId] ?? [];
                  const epCount = showEps.length || show.episodeCount;
                  const unreadCount = showEps.filter(
                    (ep) => !progressMap[ep.episodeId]
                  ).length;
                  const pubName = publishersById[show.publisherId]?.name ?? '';
                  const meta = [
                    pubName || LEVEL_LABELS[show.level],
                    `${epCount}강`,
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <View key={show.showId}>
                      <Pressable
                        onPress={() =>
                          navigation.navigate('ShowDetail', { showId: show.showId })
                        }
                        style={({ pressed }) => [
                          styles.seriesRow,
                          { opacity: pressed ? 0.72 : 1 },
                        ]}
                      >
                        <Image
                          source={{ uri: show.coverImageUrl }}
                          style={[styles.thumbImg, { backgroundColor: p.bgPrimary }]}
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
                            {meta}
                          </Text>
                        </View>
                        {unreadCount > 0 && (
                          <View
                            style={[styles.unreadBadge, { backgroundColor: p.blue }]}
                          >
                            <Text style={styles.unreadBadgeText}>
                              {unreadCount}
                            </Text>
                          </View>
                        )}
                        <Ionicons
                          name="chevron-forward"
                          size={18}
                          color={p.textTertiary}
                        />
                      </Pressable>
                      {!isLast && (
                        <View
                          style={[styles.separator, { backgroundColor: p.separator }]}
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          ) : (
            <View style={styles.emptyWrap}>
              <Ionicons name="library-outline" size={44} color={p.textTertiary} />
              <Text style={[styles.emptyTitle, { color: p.textPrimary }]}>
                팔로우한 시리즈 없음
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  segmentedBar: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 16,
    borderRadius: 12,
    padding: 3,
  },
  segmentItem: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  segmentLabelActive: {
    fontWeight: '700',
  },
  reviewWrap: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 32,
    paddingTop: 4,
  },
  storageSummaryCard: {
    marginHorizontal: 20,
    marginBottom: 16,
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storageSummaryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  storageTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  storageMeta: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '400',
  },
  clearAllBtn: {
    paddingHorizontal: 11,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionBlock: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  groupCard: {
    marginHorizontal: 20,
    borderRadius: 16,
    overflow: 'hidden',
  },
  seriesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 72,
  },
  downloadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 72,
  },
  thumbImg: {
    width: 52,
    height: 52,
    borderRadius: 10,
    marginRight: 12,
  },
  thumbFallback: {
    width: 52,
    height: 52,
    borderRadius: 10,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextCol: {
    flex: 1,
    paddingRight: 8,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  rowMeta: {
    marginTop: 2,
    fontSize: 13,
  },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  downloadActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallDeleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 80,
  },
  emptyWrap: {
    paddingTop: 72,
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 17,
    fontWeight: '600',
  },
  emptySub: {
    marginTop: 6,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
});
