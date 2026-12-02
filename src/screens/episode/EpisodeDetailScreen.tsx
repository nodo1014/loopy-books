import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { showPlatformAlert } from '../../utils/platformAlert';
import { useFocusEffect } from '@react-navigation/native';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ListPlus,
  MoreHorizontal,
  Pause,
  Play,
  Sparkles,
  Star,
} from 'lucide-react-native';
import { RetryImage } from '../../components/RetryImage';
import { usePlayer, usePlayerBuffering } from '../../context/PlayerContext';
import { useTheme } from '../../context/ThemeContext';
import {
  isFavorite,
  subscribeDownloadsChange,
  subscribeFavoritesChange,
  toggleFavorite,
} from '../../db/storage';
import {
  deleteDownloadedEpisode,
  downloadEpisode,
  getVerifiedLocalUri,
} from '../../services/downloadService';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { cleanHtmlDescription } from '../../utils/cleanHtml';
import type {
  EpisodeDetailNavigationProp,
  EpisodeDetailRouteProp,
} from '../../types/navigation';
import { formatTime } from '../../utils/formatTime';
import { openEpisodeActionSheet } from '../show/utils/podcastMenus';

interface EpisodeDetailScreenProps {
  navigation: EpisodeDetailNavigationProp;
  route: EpisodeDetailRouteProp;
}

export function EpisodeDetailScreen({
  navigation,
  route,
}: EpisodeDetailScreenProps) {
  const { channel, episode } = route.params;
  const { colors, isDark } = useTheme();
  const {
    currentEpisode,
    isPlaying,
    togglePlayPause,
    playEpisode,
    addToPlayNext,
    addToQueueEnd,
    setPlayerExpanded,
  } = usePlayer();

  const isCurrentPlaying = currentEpisode?.id === episode.id && isPlaying;
  const isThisEpisodeLoaded = currentEpisode?.id === episode.id;
  const isBuffering = usePlayerBuffering();
  const isThisEpisodeLoading = isThisEpisodeLoaded && isBuffering;

  const [isFav, setIsFav] = useState(() => isFavorite(episode.id));
  const [isDownloaded, setIsDownloaded] = useState(() =>
    Boolean(getVerifiedLocalUri(episode.id))
  );
  const [isDownloading, setIsDownloading] = useState(false);

  const syncDownloaded = useCallback(() => {
    setIsDownloaded(Boolean(getVerifiedLocalUri(episode.id)));
  }, [episode.id]);

  useEffect(() => {
    const unsubDownloads = subscribeDownloadsChange(syncDownloaded);
    const unsubFavorites = subscribeFavoritesChange(() => {
      setIsFav(isFavorite(episode.id));
    });
    return () => {
      unsubDownloads();
      unsubFavorites();
    };
  }, [episode.id, syncDownloaded]);

  useFocusEffect(
    useCallback(() => {
      syncDownloaded();
      setIsFav(isFavorite(episode.id));
    }, [episode.id, syncDownloaded])
  );

  const handlePlayToggle = () => {
    if (isThisEpisodeLoaded) {
      togglePlayPause();
    } else {
      void playEpisode(episode, undefined, channel);
      setPlayerExpanded(true);
    }
  };

  const handleToggleFav = () => {
    toggleFavorite(episode);
    setIsFav(isFavorite(episode.id));
  };

  const handleToggleDownload = async () => {
    if (isDownloading) return;
    if (isDownloaded) {
      deleteDownloadedEpisode(episode.id);
      setIsDownloaded(false);
    } else {
      setIsDownloading(true);
      try {
        await downloadEpisode(episode);
        setIsDownloaded(true);
      } catch {
        showPlatformAlert('다운로드 실패', '오디오를 저장하지 못했습니다.');
      } finally {
        setIsDownloading(false);
      }
    }
  };

  const handleOpenActionSheet = () => {
    openEpisodeActionSheet({
      episode,
      channelTitle: channel.title,
      isCurrentPlaying,
      isFav,
      isDownloaded,
      onTogglePlay: handlePlayToggle,
      onPlayNext: () => {
        addToPlayNext(episode);
        showPlatformAlert('대기열 추가', '다음에 재생할 목록에 추가되었습니다.');
      },
      onAddToQueue: () => {
        addToQueueEnd(episode);
        showPlatformAlert('대기열 추가', '대기열 끝에 추가되었습니다.');
      },
      onToggleFav: handleToggleFav,
      onToggleDownload: () => void handleToggleDownload(),
    });
  };

  const cleanDescription = episode.description
    ? cleanHtmlDescription(episode.description)
    : '에피소드 설명이 없습니다.';

  return (
    <View style={[styles.root, { backgroundColor: colors.bgPrimary }]}>
      {/* Top Bar with Back Button & Apple Podcasts ••• Menu */}
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: colors.bgPrimary,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          hitSlop={HIT_SLOP_44}
          accessibilityLabel="뒤로가기"
        >
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>

        <Text
          style={[
            TYPOGRAPHY.headline,
            styles.topBarTitle,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {channel.title}
        </Text>

        <Pressable
          onPress={handleOpenActionSheet}
          style={styles.moreBtn}
          hitSlop={HIT_SLOP_44}
          accessibilityLabel="에피소드 메뉴"
        >
          <MoreHorizontal size={22} color={colors.textPrimary} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Artwork & Header Info */}
        <View style={styles.headerSection}>
          <View style={[styles.artworkWrap, { shadowColor: '#000' }]}>
            <RetryImage
              uri={episode.artworkUrl || channel.artworkUrl}
              style={[
                styles.artwork,
                { backgroundColor: colors.bgGrouped },
              ]}
            />
          </View>

          <Text
            style={[
              TYPOGRAPHY.footnote,
              { color: colors.textSecondary, marginTop: 16 },
            ]}
          >
            {episode.publishedAt ? episode.publishedAt.slice(0, 10) : ''} ·{' '}
            {formatTime(episode.durationSec)}
          </Text>

          <Text
            style={[
              TYPOGRAPHY.title1,
              {
                color: colors.textPrimary,
                textAlign: 'center',
                marginTop: 8,
              },
            ]}
          >
            {episode.title}
          </Text>

          <Pressable
            onPress={() => navigation.navigate('ShowDetail', { channel })}
            hitSlop={HIT_SLOP_44}
            style={{ marginTop: 6 }}
          >
            <Text
              style={[
                TYPOGRAPHY.headline,
                { color: colors.brandAccent },
              ]}
            >
              {channel.title} ❯
            </Text>
          </Pressable>
        </View>

        {/* Hero Play CTA */}
        <Pressable
          onPress={handlePlayToggle}
          style={[
            styles.heroPlayBtn,
            { backgroundColor: colors.brandAccent },
          ]}
        >
          {isThisEpisodeLoading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : isCurrentPlaying ? (
            <Pause size={18} color="#FFFFFF" fill="#FFFFFF" />
          ) : (
            <Play size={18} color="#FFFFFF" fill="#FFFFFF" />
          )}
          <Text style={styles.heroPlayText}>
            {isThisEpisodeLoading
              ? '불러오는 중...'
              : isCurrentPlaying
              ? '일시정지'
              : `에피소드 재생 · ${formatTime(episode.durationSec)}`}
          </Text>
        </Pressable>

        {/* Quick Action Pills: Download / Bookmark / More (•••) */}
        <View style={styles.actionPillsRow}>
          <Pressable
            onPress={() => void handleToggleDownload()}
            style={[
              styles.actionPill,
              {
                backgroundColor: isDownloaded
                  ? colors.accentSuccess + '20'
                  : colors.bgGrouped,
                borderColor: isDownloaded
                  ? colors.accentSuccess
                  : colors.borderSubtle,
              },
            ]}
            hitSlop={HIT_SLOP_44}
          >
            {isDownloading ? (
              <ActivityIndicator size="small" color={colors.brandAccent} />
            ) : isDownloaded ? (
              <CheckCircle2 size={16} color={colors.accentSuccess} />
            ) : (
              <Download size={16} color={colors.textPrimary} />
            )}
            <Text
              style={[
                TYPOGRAPHY.footnote,
                {
                  color: isDownloaded
                    ? colors.accentSuccess
                    : colors.textPrimary,
                  marginLeft: 6,
                  fontWeight: '600',
                },
              ]}
            >
              {isDownloaded ? '다운로드됨' : '다운로드'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleFav}
            style={[
              styles.actionPill,
              {
                backgroundColor: isFav
                  ? colors.accentBookmark + '20'
                  : colors.bgGrouped,
                borderColor: isFav
                  ? colors.accentBookmark
                  : colors.borderSubtle,
              },
            ]}
            hitSlop={HIT_SLOP_44}
          >
            <Star
              size={16}
              color={isFav ? colors.accentBookmark : colors.textPrimary}
              fill={isFav ? colors.accentBookmark : 'transparent'}
            />
            <Text
              style={[
                TYPOGRAPHY.footnote,
                {
                  color: isFav
                    ? colors.accentBookmark
                    : colors.textPrimary,
                  marginLeft: 6,
                  fontWeight: '600',
                },
              ]}
            >
              {isFav ? '보관함에 저장됨' : '보관'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              addToPlayNext(episode);
              showPlatformAlert('대기열 추가', '다음에 재생할 목록에 추가되었습니다.');
            }}
            style={[
              styles.actionPill,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
            hitSlop={HIT_SLOP_44}
          >
            <ListPlus size={16} color={colors.textPrimary} />
            <Text
              style={[
                TYPOGRAPHY.footnote,
                {
                  color: colors.textPrimary,
                  marginLeft: 6,
                  fontWeight: '600',
                },
              ]}
            >
              다음에 재생
            </Text>
          </Pressable>

          <Pressable
            onPress={handleOpenActionSheet}
            style={[
              styles.actionPillIconOnly,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
            hitSlop={HIT_SLOP_44}
            accessibilityLabel="에피소드 메뉴 더보기"
          >
            <MoreHorizontal size={18} color={colors.textPrimary} />
          </Pressable>
        </View>

        {/* Study Mode Prompt Card */}
        {isThisEpisodeLoaded ? (
          <Pressable
            onPress={() => setPlayerExpanded(true)}
            style={[
              styles.studyCard,
              {
                backgroundColor: isDark
                  ? colors.bgElevated
                  : colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <View style={styles.studyCardHeader}>
              <Sparkles size={16} color={colors.accentLoop} />
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.accentLoop, marginLeft: 6 },
                ]}
              >
                어학 학습 & 자막 도구
              </Text>
            </View>
            <Text
              style={[
                TYPOGRAPHY.bodyMedium,
                { color: colors.textPrimary, marginTop: 4 },
              ]}
            >
              풀 플레이어에서 AI 자막 및 A-B 구간 반복을 이용할 수 있습니다.
            </Text>
            <Text
              style={[
                TYPOGRAPHY.footnote,
                { color: colors.brandAccent, marginTop: 6, fontWeight: '600' },
              ]}
            >
              플레이어 열기 ❯
            </Text>
          </Pressable>
        ) : null}

        {/* Episode Show Notes / Description */}
        <View style={[styles.notesSection, { borderTopColor: colors.borderSubtle }]}>
          <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
            에피소드 소개
          </Text>
          <Text
            selectable
            style={[
              TYPOGRAPHY.body,
              {
                color: colors.textPrimary,
                marginTop: 12,
                lineHeight: 24,
              },
            ]}
          >
            {cleanDescription}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    height: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
  },
  moreBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  scrollContent: {
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: 20,
    paddingBottom: 120,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  artworkWrap: {
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 8,
  },
  artwork: {
    width: 160,
    height: 160,
    borderRadius: SPACING.artworkRadius,
  },
  heroPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: 24,
    gap: 8,
    marginBottom: 16,
  },
  heroPlayText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  actionPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
  },
  actionPillIconOnly: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  studyCard: {
    borderRadius: SPACING.cardRadius,
    borderWidth: 1,
    padding: 14,
    marginBottom: 20,
  },
  studyCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  notesSection: {
    marginTop: 8,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
