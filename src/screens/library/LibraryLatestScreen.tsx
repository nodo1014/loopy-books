import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  CheckCircle2,
  ChevronLeft,
  Download,
  Play,
  Sparkles,
} from 'lucide-react-native';
import { RetryImage } from '../../components/RetryImage';
import { useDownload } from '../../context/DownloadContext';
import { usePlayer } from '../../context/PlayerContext';
import { useTheme } from '../../context/ThemeContext';
import {
  getDownloads,
  getSubscriptions,
  subscribeDownloadsChange,
} from '../../db/storage';
import { downloadEpisode } from '../../services/downloadService';
import {
  buildSubscriptionInbox,
  InboxEpisodeItem,
} from '../../services/rssParser';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import type { StackParamList } from '../../types/navigation';
import { cleanHtmlDescription } from '../../utils/cleanHtml';
import { formatDurationBadge } from '../../utils/formatTime';
import { formatApplePodcastDate } from './utils/libraryDates';

export function LibraryLatestScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<StackParamList>>();
  const { playEpisode } = usePlayer();
  const { queue } = useDownload();

  const [episodes, setEpisodes] = useState<InboxEpisodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(
    () => new Set(getDownloads().map((d) => d.episodeId))
  );
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());

  const loadLatest = useCallback(async (force = false) => {
    const subs = getSubscriptions();
    if (subs.length === 0) {
      setEpisodes([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (force) setRefreshing(true);
    else setLoading(true);

    try {
      const inbox = await buildSubscriptionInbox(subs, {
        forceRefresh: force,
        concurrency: 3,
      });
      setEpisodes(inbox.items);
      setDownloadedIds(new Set(getDownloads().map((d) => d.episodeId)));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLatest(false);
  }, [loadLatest]);

  useFocusEffect(
    useCallback(() => {
      setDownloadedIds(new Set(getDownloads().map((d) => d.episodeId)));
    }, [])
  );

  useEffect(() => {
    return subscribeDownloadsChange(() => {
      setDownloadedIds(new Set(getDownloads().map((d) => d.episodeId)));
    });
  }, []);

  const completedCount = queue.filter((q) => q.status === 'completed').length;
  useEffect(() => {
    const timer = setTimeout(() => {
      setDownloadedIds(new Set(getDownloads().map((d) => d.episodeId)));
    }, 0);
    return () => clearTimeout(timer);
  }, [completedCount]);

  const handleDownload = useCallback(
    async (item: InboxEpisodeItem) => {
      const epId = item.episode.id;
      if (downloadedIds.has(epId) || downloadingIds.has(epId)) return;
      setDownloadingIds((prev) => new Set(prev).add(epId));
      try {
        await downloadEpisode(item.episode);
        setDownloadedIds(new Set(getDownloads().map((d) => d.episodeId)));
      } catch {
        Alert.alert('다운로드 실패', '오디오를 저장하지 못했습니다.');
      } finally {
        setDownloadingIds((prev) => {
          const next = new Set(prev);
          next.delete(epId);
          return next;
        });
      }
    },
    [downloadedIds, downloadingIds]
  );

  const handleOpenEpisode = useCallback(
    (item: InboxEpisodeItem) => {
      navigation.navigate('EpisodeDetail', {
        channel: item.channel,
        episode: item.episode,
      });
    },
    [navigation]
  );

  const handlePlayEpisode = useCallback(
    (item: InboxEpisodeItem) => {
      void playEpisode(item.episode, undefined, item.channel);
    },
    [playEpisode]
  );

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

      {/* Screen Title */}
      <View style={styles.titleHeader}>
        <Text
          style={[
            TYPOGRAPHY.largeTitle,
            styles.titleText,
            { color: colors.textPrimary },
          ]}
        >
          다음 진도
        </Text>
        <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
          정주행 중인 교재의 다음 학습 트랙
        </Text>
      </View>

      {/* Episode Feed */}
      {loading && episodes.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.brandAccent} />
        </View>
      ) : episodes.length === 0 ? (
        <View style={styles.empty}>
          <Sparkles size={36} color={colors.textSecondary} />
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            다음 학습 트랙이 없습니다
          </Text>
        </View>
      ) : (
        <FlatList
          data={episodes}
          keyExtractor={(item, index) => `${item.channel.id}:${item.episode.id}:${index}`}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadLatest(true)}
              tintColor={colors.brandAccent}
              colors={[colors.brandAccent]}
            />
          }
          renderItem={({ item }) => {
            const ep = item.episode;
            const ch = item.channel;
            const isDownloaded = downloadedIds.has(ep.id);
            const isQueueActive = queue.some(
              (q) => q.episode.id === ep.id && q.status !== 'completed'
            );
            const isDownloading = downloadingIds.has(ep.id) || isQueueActive;
            const dateStr = formatApplePodcastDate(ep.publishedAt);
            const durationStr = formatDurationBadge(ep.durationSec);

            return (
              <Pressable
                onPress={() => handleOpenEpisode(item)}
                style={({ pressed }) => [
                  styles.card,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderSubtle,
                  },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={styles.cardHeader}>
                  {/* Square Channel Artwork */}
                  <View
                    style={[
                      styles.artworkBox,
                      {
                        backgroundColor: colors.bgGrouped,
                        borderColor: colors.borderSubtle,
                      },
                    ]}
                  >
                    <RetryImage
                      uri={ep.artworkUrl || ch.artworkUrl}
                      style={[styles.artwork, { borderRadius: 10 }]}
                    />
                  </View>

                  {/* Title & Channel Info */}
                  <View style={styles.headerText}>
                    <Text
                      numberOfLines={1}
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.brandAccent, fontWeight: '700' },
                      ]}
                    >
                      {ch.title}
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={[
                        TYPOGRAPHY.headline,
                        styles.epTitle,
                        { color: colors.textPrimary },
                      ]}
                    >
                      {ep.title}
                    </Text>
                  </View>
                </View>

                {/* Description Snippet */}
                {ep.description ? (
                  <Text
                    numberOfLines={2}
                    style={[
                      TYPOGRAPHY.footnote,
                      styles.desc,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {cleanHtmlDescription(ep.description)}
                  </Text>
                ) : null}

                {/* Meta Row: Date, Duration, Play Button, Download Button */}
                <View style={styles.metaRow}>
                  <View style={styles.metaLeft}>
                    {dateStr ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        {dateStr}
                      </Text>
                    ) : null}
                    {dateStr && durationStr ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        ·
                      </Text>
                    ) : null}
                    {durationStr ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        {durationStr}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.actionsRight}>
                    {/* Offline Download Button */}
                    <Pressable
                      onPress={() => void handleDownload(item)}
                      hitSlop={HIT_SLOP_44}
                      style={styles.actionBtn}
                      disabled={isDownloaded || isDownloading}
                      accessibilityLabel="다운로드"
                    >
                      {isDownloading ? (
                        <ActivityIndicator size="small" color={colors.brandAccent} />
                      ) : isDownloaded ? (
                        <CheckCircle2 size={20} color={colors.accentSuccess} />
                      ) : (
                        <Download size={20} color={colors.textSecondary} />
                      )}
                    </Pressable>

                    {/* Quick Play Button */}
                    <Pressable
                      onPress={() => handlePlayEpisode(item)}
                      hitSlop={HIT_SLOP_44}
                      style={[
                        styles.playBtn,
                        { backgroundColor: colors.bgGrouped },
                      ]}
                      accessibilityLabel="재생"
                    >
                      <Play
                        size={14}
                        color={colors.textPrimary}
                        fill={colors.textPrimary}
                      />
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          }}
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
    marginBottom: 16,
    gap: 2,
  },
  titleText: {
    fontWeight: '700',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  list: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 140,
    gap: 14,
  },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    gap: 12,
  },
  artworkBox: {
    width: 72,
    height: 72,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  headerText: {
    flex: 1,
    gap: 3,
  },
  epTitle: {
    fontWeight: '600',
    lineHeight: 20,
  },
  desc: {
    marginTop: 10,
    lineHeight: 18,
  },
  metaRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  actionBtn: {
    padding: 4,
  },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
