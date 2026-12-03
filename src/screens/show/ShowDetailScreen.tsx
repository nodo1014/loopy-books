import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { showPlatformAlert } from '../../utils/platformAlert';
import AlertCircle from 'lucide-react-native/icons/alert-circle';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import Check from 'lucide-react-native/icons/check';
import CheckCircle2 from 'lucide-react-native/icons/check-circle-2';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Circle from 'lucide-react-native/icons/circle';
import Download from 'lucide-react-native/icons/download';
import Inbox from 'lucide-react-native/icons/inbox';
import MoreHorizontal from 'lucide-react-native/icons/more-horizontal';
import Play from 'lucide-react-native/icons/play';
import Star from 'lucide-react-native/icons/star';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BatchDownloadSheet } from '../../components/BatchDownloadSheet';
import { usePlayer } from '../../context/PlayerContext';
import { useTheme } from '../../context/ThemeContext';
import { HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import type {
  ShowDetailNavigationProp,
  ShowDetailRouteProp,
} from '../../types/navigation';
import type { PodcastEpisode } from '../../types/podcast';
import { cleanHtmlDescription, decodeHtmlEntities } from '../../utils/cleanHtml';
import { formatTime } from '../../utils/formatTime';
import { ChannelSettingsOverlay } from '../home/components/ChannelSettingsOverlay';
import { ShowDetailHeader } from './components/ShowDetailHeader';
import { useShowDetail } from './hooks/useShowDetail';
import { isEpisodeCompleted } from './utils/bookProgress';

interface ShowDetailScreenProps {
  navigation: ShowDetailNavigationProp;
  route: ShowDetailRouteProp;
}

export function ShowDetailScreen({ navigation, route }: ShowDetailScreenProps) {
  const channel = route.params?.channel;
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { currentEpisode, isPlaying } = usePlayer();
  const flatListRef = useRef<FlatList<PodcastEpisode>>(null);

  useEffect(() => {
    if (!channel?.feedUrl) {
      showPlatformAlert('오류', '채널 정보를 불러올 수 없습니다.', () =>
        navigation.goBack()
      );
    }
  }, [channel, navigation]);

  const detail = useShowDetail(channel ?? ({} as any), navigation);

  if (!channel?.feedUrl) {
    return <View style={[styles.root, { backgroundColor: colors.bgPrimary }]} />;
  }

  const displayTitle = decodeHtmlEntities(
    (detail.translations.showTitleTranslation &&
      detail.translations.getTranslatedTitle(channel.title)) ||
    channel.title
  );

  const renderEpisodeItem = ({
    item,
    index,
  }: {
    item: PodcastEpisode;
    index: number;
  }) => {
    const isCurrentPlaying = currentEpisode?.id === item.id && isPlaying;
    const isFav = detail.favIds.has(item.id);
    const isDownloaded = detail.downloadedIds.has(item.id);
    const isDownloading = detail.downloadingIds.has(item.id);
    const isSelected = detail.selectedEpIds.has(item.id);
    const savedPos = detail.savedPositions.get(item.id);
    const isCompleted = isEpisodeCompleted(item, savedPos);
    const dateLabel = item.publishedAt ? item.publishedAt.slice(0, 10) : '';
    const resumeLabel =
      !isCompleted && savedPos && savedPos.positionSec > 5
        ? `${formatTime(savedPos.positionSec)} 이어듣기`
        : '';
    const metaText = [dateLabel, resumeLabel].filter(Boolean).join(' · ');

    const translated = detail.translations.showTitleTranslation
      ? detail.translations.getTranslatedTitle(item.title)
      : undefined;

    const formattedDesc = item.description
      ? cleanHtmlDescription(item.description)
      : null;

    return (
      <Pressable
        onPress={() => detail.handleOpenEpisodeDetail(item)}
        onLongPress={() => detail.handleEpisodeMenu(item, index)}
        delayLongPress={350}
        style={[
          styles.episodeRow,
          {
            borderBottomColor: colors.borderSubtle,
            backgroundColor: isSelected
              ? colors.brandAccent + '14'
              : isCurrentPlaying
              ? colors.brandAccent + '08'
              : 'transparent',
          },
        ]}
      >
        <View style={styles.episodeRowInner}>
          {detail.selectMode && (
            <View style={styles.selectCheckboxWrap}>
              {isSelected ? (
                <CheckCircle2
                  size={22}
                  color={colors.brandAccent}
                  fill={colors.brandAccent + '20'}
                />
              ) : (
                <Circle size={22} color={colors.borderSubtle} />
              )}
            </View>
          )}

          <View style={{ flex: 1 }}>
            {(metaText || isCompleted) ? (
              <View style={styles.episodeMetaTop}>
                {metaText ? (
                  <Text
                    style={[TYPOGRAPHY.footnote, { color: colors.textSecondary }]}
                  >
                    {metaText}
                  </Text>
                ) : null}
                {isCompleted ? (
                  <View
                    style={[
                      styles.completedBadge,
                      { backgroundColor: colors.accentSuccess + '18' },
                    ]}
                  >
                    <Check
                      size={11}
                      color={colors.accentSuccess}
                      strokeWidth={2.5}
                    />
                    <Text
                      style={[
                        styles.completedBadgeText,
                        { color: colors.accentSuccess },
                      ]}
                    >
                      완료
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <Text
              style={[
                TYPOGRAPHY.headline,
                {
                  color: isCurrentPlaying ? colors.brandAccent : colors.textPrimary,
                  marginTop: 3,
                },
              ]}
              numberOfLines={2}
            >
              {decodeHtmlEntities(translated || item.title)}
            </Text>

            {formattedDesc ? (
              <Text
                style={[
                  TYPOGRAPHY.subhead,
                  { color: colors.textSecondary, marginTop: 4 },
                ]}
                numberOfLines={2}
              >
                {formattedDesc}
              </Text>
            ) : null}

            {!detail.selectMode && (
              <View style={styles.episodeActionRow}>
                <Pressable
                  onPress={() => detail.handlePlayEpisode(index)}
                  style={[
                    styles.playCapsuleBtn,
                    {
                      backgroundColor: isCurrentPlaying
                        ? colors.brandAccent
                        : isDark
                        ? colors.bgElevated
                        : colors.bgGrouped,
                      borderColor: isCurrentPlaying
                        ? colors.brandAccent
                        : colors.borderSubtle,
                      borderWidth: 1,
                    },
                  ]}
                  hitSlop={HIT_SLOP_44}
                >
                  <Play
                    size={15}
                    color={isCurrentPlaying ? '#FFFFFF' : colors.textPrimary}
                    fill={isCurrentPlaying ? '#FFFFFF' : colors.textPrimary}
                  />
                  <Text
                    style={[
                      styles.playCapsuleText,
                      {
                        color: isCurrentPlaying ? '#FFFFFF' : colors.textPrimary,
                      },
                    ]}
                  >
                    {formatTime(item.durationSec)}
                  </Text>
                </Pressable>

                <View style={styles.iconActions}>
                  <Pressable
                    onPress={() => {
                      detail.handleToggleFavoriteSingle(item);
                    }}
                    hitSlop={HIT_SLOP_44}
                    style={styles.actionIconBtn}
                  >
                    <Star
                      size={20}
                      color={isFav ? colors.accentBookmark : colors.textSecondary}
                      fill={isFav ? colors.accentBookmark : 'transparent'}
                    />
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      detail.handleDownloadSingle(item);
                    }}
                    hitSlop={HIT_SLOP_44}
                    style={styles.actionIconBtn}
                  >
                    {isDownloading ? (
                      <ActivityIndicator size="small" color={colors.brandAccent} />
                    ) : (
                      <Download
                        size={20}
                        color={
                          isDownloaded
                            ? colors.accentSuccess
                            : colors.textSecondary
                        }
                      />
                    )}
                  </Pressable>

                  <Pressable
                    onPress={() => detail.handleEpisodeMenu(item, index)}
                    hitSlop={HIT_SLOP_44}
                    style={styles.actionIconBtn}
                    accessibilityLabel="에피소드 메뉴"
                  >
                    <MoreHorizontal size={20} color={colors.textSecondary} />
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </View>
      </Pressable>
    );
  };

  const renderFooter = () => {
    if (detail.episodesLoading && detail.filteredEpisodes.length > 0) {
      return (
        <View style={styles.footerLoader}>
          <ActivityIndicator size="small" color={colors.brandAccent} />
        </View>
      );
    }
    const totalPages = Math.ceil(detail.epTotal / detail.pageSize);
    if (totalPages <= 1) return <View style={{ height: 60 }} />;

    return (
      <View style={styles.paginationRow}>
        <Pressable
          onPress={() => {
            detail.handlePrevPage();
            flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
          }}
          disabled={detail.epPage === 0}
          style={[styles.pageBtn, { opacity: detail.epPage === 0 ? 0.3 : 1 }]}
          hitSlop={HIT_SLOP_44}
        >
          <ChevronLeft size={20} color={colors.textPrimary} />
          <Text style={[TYPOGRAPHY.footnote, { color: colors.textPrimary }]}>
            이전
          </Text>
        </Pressable>

        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
          {detail.epPage + 1} / {totalPages}
        </Text>

        <Pressable
          onPress={() => {
            detail.handleNextPage();
            flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
          }}
          disabled={detail.epPage >= totalPages - 1}
          style={[
            styles.pageBtn,
            { opacity: detail.epPage >= totalPages - 1 ? 0.3 : 1 },
          ]}
          hitSlop={HIT_SLOP_44}
        >
          <Text style={[TYPOGRAPHY.footnote, { color: colors.textPrimary }]}>
            다음
          </Text>
          <ChevronRight size={20} color={colors.textPrimary} />
        </Pressable>
      </View>
    );
  };

  const renderEmpty = () => {
    if (detail.episodesLoading) {
      return (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="small" color={colors.brandAccent} />
          <Text
            style={[
              TYPOGRAPHY.footnote,
              { color: colors.textSecondary, marginTop: 12 },
            ]}
          >
            에피소드를 불러오는 중...
          </Text>
        </View>
      );
    }

    if (detail.loadError && detail.filteredEpisodes.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <AlertCircle size={32} color={colors.accentBookmark || colors.brandAccent} />
          <Text
            style={[
              TYPOGRAPHY.headline,
              { color: colors.textPrimary, marginTop: 10 },
            ]}
          >
            에피소드를 불러올 수 없습니다
          </Text>
          <Text
            style={[
              TYPOGRAPHY.footnote,
              { color: colors.textSecondary, marginTop: 4, textAlign: 'center' },
            ]}
          >
            피드 주소가 올바르지 않거나 네트워크 연결 상태를 확인해 주세요.
          </Text>
          <Pressable
            onPress={() => void detail.handleRefresh()}
            style={[
              styles.resetFilterBtn,
              {
                backgroundColor: colors.brandAccent,
                borderColor: colors.brandAccent,
                marginTop: 14,
                paddingHorizontal: 20,
                paddingVertical: 10,
              },
            ]}
            hitSlop={HIT_SLOP_44}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: '#FFFFFF', fontWeight: '700' },
              ]}
            >
              다시 시도
            </Text>
          </Pressable>
        </View>
      );
    }

    const isFiltered = Boolean(
      detail.epQuery || detail.epYear || detail.onlyUnfinished
    );
    return (
      <View style={styles.emptyContainer}>
        <Inbox size={30} color={colors.textSecondary} />
        <Text
          style={[
            TYPOGRAPHY.headline,
            { color: colors.textPrimary, marginTop: 8 },
          ]}
        >
          {detail.epQuery
            ? `"${detail.epQuery}" 검색 결과 없음`
            : detail.epYear
            ? `${detail.epYear}년도 에피소드 없음`
            : detail.onlyUnfinished
            ? '미완료 에피소드가 없습니다'
            : '에피소드가 없습니다'}
        </Text>
        <Text
          style={[
            TYPOGRAPHY.footnote,
            { color: colors.textSecondary, marginTop: 3, textAlign: 'center' },
          ]}
        >
          {detail.onlyUnfinished && !detail.epQuery && !detail.epYear
            ? '모든 트랙을 완료했습니다.'
            : isFiltered
            ? '선택한 조건에 맞는 에피소드가 없습니다.'
            : '등록된 에피소드가 아직 없습니다.'}
        </Text>
        {isFiltered ? (
          <Pressable
            onPress={detail.resetFilters}
            style={[
              styles.resetFilterBtn,
              {
                backgroundColor: colors.bgGrouped,
                borderColor: colors.borderSubtle,
              },
            ]}
            hitSlop={HIT_SLOP_44}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.brandAccent, fontWeight: '600' },
              ]}
            >
              필터 초기화
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bgPrimary }]}>
      {/* Top Bar with Dynamic Island Safe Area */}
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: colors.bgPrimary,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        {detail.selectMode ? (
          <>
            <Pressable
              onPress={() => {
                detail.setSelectMode(false);
                detail.batch.setSelectedEpIds(new Set());
              }}
              style={styles.topBarTextBtn}
              hitSlop={HIT_SLOP_44}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
                취소
              </Text>
            </Pressable>

            <Text
              style={[
                TYPOGRAPHY.headline,
                styles.topBarTitle,
                { color: colors.textPrimary },
              ]}
            >
              {detail.selectedEpIds.size}개 선택됨
            </Text>

            <Pressable
              onPress={detail.toggleSelectAll}
              style={styles.topBarTextBtn}
              hitSlop={HIT_SLOP_44}
            >
              <Text
                style={[
                  TYPOGRAPHY.bodySemibold,
                  { color: colors.brandAccent },
                ]}
              >
                {detail.filteredEpisodes.length > 0 &&
                detail.filteredEpisodes.every((e) =>
                  detail.selectedEpIds.has(e.id)
                )
                  ? '해제'
                  : '전체'}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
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
              {displayTitle}
            </Text>

            <View style={styles.topRightGroup}>
              <Pressable
                onPress={() => detail.setSelectMode(true)}
                style={styles.selectTextBtn}
                hitSlop={HIT_SLOP_44}
              >
                <Text
                  style={[
                    TYPOGRAPHY.bodySemibold,
                    { color: colors.brandAccent },
                  ]}
                >
                  선택
                </Text>
              </Pressable>

              <Pressable
                onPress={detail.handleOpenShowMenu}
                style={styles.topRightBtn}
                hitSlop={HIT_SLOP_44}
                accessibilityLabel="쇼 메뉴"
              >
                <MoreHorizontal size={22} color={colors.textPrimary} />
              </Pressable>
            </View>
          </>
        )}
      </View>

      <FlatList
        ref={flatListRef}
        data={detail.filteredEpisodes}
        keyExtractor={(item) => item.id}
        renderItem={renderEpisodeItem}
        ListHeaderComponent={
          <ShowDetailHeader
            channel={channel}
            displayTitle={displayTitle}
            subscribed={detail.subscribed}
            toggleSubscribe={detail.toggleSubscribe}
            handleOpenShowMenu={detail.handleOpenShowMenu}
            showTitleTranslation={detail.translations.showTitleTranslation}
            toggleTitleTranslation={detail.translations.toggleTitleTranslation}
            latestEp={detail.primaryPlayTarget?.episode}
            isResume={detail.primaryPlayTarget?.isResume ?? false}
            primaryPlayIndex={detail.primaryPlayTarget?.index ?? 0}
            selectMode={detail.selectMode}
            handlePlayEpisode={detail.handlePlayEpisode}
            onPlayPrimary={detail.handlePlayPrimary}
            handleOpenEpisodeDetail={detail.handleOpenEpisodeDetail}
            filteredEpisodesLength={detail.filteredEpisodes.length}
            loadedEpisodesLength={detail.episodes.length}
            epTotal={detail.epTotal}
            openBatchDownloadSheet={detail.openBatchDownloadSheet}
            handleOpenSortFilter={detail.handleOpenSortFilter}
            epSort={detail.epSort}
            epQuery={detail.epQuery}
            onSearchChange={detail.handleSearchChange}
            epYears={detail.epYears}
            epYear={detail.epYear}
            handleSelectYear={detail.handleSelectYear}
            bookProgress={detail.bookProgress}
            onlyUnfinished={detail.onlyUnfinished}
            onToggleOnlyUnfinished={detail.toggleOnlyUnfinished}
          />
        }
        ListFooterComponent={renderFooter}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={[
          styles.listContent,
          detail.selectMode && { paddingBottom: 140 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={detail.feedRefreshing}
            onRefresh={() => void detail.handleRefresh()}
            tintColor={colors.brandAccent}
          />
        }
      />

      {/* Floating Batch Action Dock in Select Mode */}
      {detail.selectMode && detail.selectedEpIds.size > 0 && (
        <View
          style={[
            styles.bottomBatchDock,
            {
              backgroundColor: isDark ? colors.bgElevated : '#FFFFFF',
              borderColor: colors.borderSubtle,
              bottom: Math.max(24, insets.bottom + 8),
            },
          ]}
        >
          <Pressable
            onPress={() => void detail.downloadSelected()}
            style={[
              styles.batchDownloadBtn,
              { backgroundColor: colors.brandAccent },
            ]}
          >
            <Download size={16} color="#FFFFFF" />
            <Text style={styles.batchDownloadText}>
              선택한 {detail.selectedEpIds.size}화 일괄 다운로드
            </Text>
          </Pressable>
        </View>
      )}

      {detail.channelSettingsOpen && (
        <ChannelSettingsOverlay
          channel={channel}
          channelCfg={detail.channelCfg}
          epSort={detail.epSort}
          subscribed={detail.subscribed}
          feedRefreshing={detail.feedRefreshing}
          onClose={() => detail.setChannelSettingsOpen(false)}
          onApplySort={detail.applySort}
          onToggleContinuousPlay={detail.toggleContinuousPlay}
          onSetPlaybackRate={detail.setRatePref}
          onSetSkipIntro={detail.setSkipIntro}
          onRefreshFeed={() => void detail.handleRefresh()}
          onToggleSubscribe={detail.toggleSubscribe}
          onUpdateTag={detail.updateChannelTag}
        />
      )}

      <BatchDownloadSheet {...detail.batchSheetProps} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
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
  topBarTextBtn: {
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  selectTextBtn: {
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  topRightBtn: {
    width: 36,
    height: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  listContent: {
    paddingBottom: 100,
  },
  episodeRow: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  episodeRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectCheckboxWrap: {
    marginRight: 12,
  },
  episodeMetaTop: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  completedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  completedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  episodeActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  iconActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionIconBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCapsuleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 38,
    borderRadius: 19,
    gap: 7,
  },
  playCapsuleText: {
    fontWeight: '600',
    fontSize: 14,
  },
  footerLoader: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: 20,
  },
  pageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
  },
  emptyContainer: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  resetFilterBtn: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  bottomBatchDock: {
    position: 'absolute',
    left: 20,
    right: 20,
    padding: 10,
    borderRadius: 24,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
    alignItems: 'center',
  },
  batchDownloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 20,
    width: '100%',
    gap: 8,
  },
  batchDownloadText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
