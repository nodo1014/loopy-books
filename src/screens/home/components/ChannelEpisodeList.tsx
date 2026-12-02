import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { showPlatformAlert } from '../../../utils/platformAlert';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { BottomSheetFlatList } from '../../../components/BottomSheet';
import { SwipeableEpisodeRow } from '../../../components/SwipeableEpisodeRow';
import { usePlayer, usePlayerCoarsePosition } from '../../../context/PlayerContext';
import { useTheme } from '../../../context/ThemeContext';
import { PlaybackPosition, toggleFavorite } from '../../../db/storage';
import {
  deleteDownloadedEpisode,
  downloadEpisode,
} from '../../../services/downloadService';
import { HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';
import { PodcastEpisode } from '../../../types/podcast';

interface ChannelEpisodeListProps {
  episodes: PodcastEpisode[];
  episodesLoading: boolean;
  epPage: number;
  epTotal: number;
  epSort: 'newest' | 'oldest';
  epQuery: string;
  epYear: string;
  pageSize: number;
  showTitleTranslation: boolean;
  getTranslatedTitle: (raw?: string) => string | undefined;
  favIds: Set<string>;
  downloadedIds: Set<string>;
  downloadingIds: Set<string>;
  savedPositions: Map<string, PlaybackPosition>;
  selectMode: boolean;
  selectedEpIds: Set<string>;
  onSelectModeChange: (active: boolean) => void;
  onSelectEpIdsChange: (updater: (prev: Set<string>) => Set<string>) => void;
  onLoadPage: (page: number) => void;
  onSearchQueryChange: (query: string) => void;
  onPlayEpisode: (index: number) => void;
  onBatchDownload: (targets: PodcastEpisode[], onSuccess?: () => void) => void;
  refreshEpisodeBadges: () => void;
  setDownloadingIds: React.Dispatch<React.SetStateAction<Set<string>>>;
}

export function ChannelEpisodeList({
  episodes,
  episodesLoading,
  epPage,
  epTotal,
  epSort,
  epQuery,
  epYear,
  pageSize,
  showTitleTranslation,
  getTranslatedTitle,
  favIds,
  downloadedIds,
  downloadingIds,
  savedPositions,
  selectMode,
  selectedEpIds,
  onSelectModeChange,
  onSelectEpIdsChange,
  onLoadPage,
  onSearchQueryChange,
  onPlayEpisode,
  onBatchDownload,
  refreshEpisodeBadges,
  setDownloadingIds,
}: ChannelEpisodeListProps) {
  const { colors } = useTheme();
  const { currentEpisode, isPlaying, durationSec, addToPlayNext } = usePlayer();
  const positionSec = usePlayerCoarsePosition();
  const selectedEpisodesMapRef = useRef<Map<string, PodcastEpisode>>(new Map());

  useEffect(() => {
    const map = selectedEpisodesMapRef.current;
    for (const id of Array.from(map.keys())) {
      if (!selectedEpIds.has(id)) {
        map.delete(id);
      }
    }
    for (const ep of episodes) {
      if (selectedEpIds.has(ep.id)) {
        map.set(ep.id, ep);
      }
    }
  }, [episodes, selectedEpIds]);

  return (
    <>
      {epTotal > 30 || epQuery.length > 0 || epYear !== '' ? (
        <TextInput
          value={epQuery}
          onChangeText={onSearchQueryChange}
          placeholder={`총 ${epTotal}화 · 회차/제목 검색`}
          placeholderTextColor={colors.textSecondary}
          style={[
            TYPOGRAPHY.subhead,
            styles.epSearchInput,
            {
              backgroundColor: colors.bgGrouped,
              color: colors.textPrimary,
            },
          ]}
        />
      ) : null}

      {episodesLoading ? (
        <ActivityIndicator
          color={colors.brandAccent}
          style={{ padding: 24 }}
        />
      ) : (
        <>
          <BottomSheetFlatList
            data={episodes}
            keyExtractor={(ep) => ep.id}
            style={{ flex: 1 }}
            renderItem={({ item, index }) => {
              const offset = epPage * pageSize + index;
              const episodeNumber =
                epSort === 'oldest'
                  ? offset + 1
                  : Math.max(1, epTotal - offset);
              const isCurrentEp = currentEpisode?.id === item.id;
              const savedPos = isCurrentEp
                ? { positionSec, durationSec }
                : savedPositions.get(item.id) ?? null;

              return (
                <SwipeableEpisodeRow
                  episode={item}
                  translatedTitle={
                    showTitleTranslation
                      ? getTranslatedTitle(item.title)
                      : undefined
                  }
                  episodeNumber={episodeNumber}
                  savedPos={savedPos}
                  isCurrent={isCurrentEp}
                  isPlaying={isCurrentEp && isPlaying}
                  isFav={favIds.has(item.id)}
                  isDownloaded={downloadedIds.has(item.id)}
                  isDownloading={downloadingIds.has(item.id)}
                  selectMode={selectMode}
                  isSelected={selectedEpIds.has(item.id)}
                  onPress={() => {
                    if (selectMode) {
                      onSelectEpIdsChange((prev) => {
                        const next = new Set(prev);
                        if (next.has(item.id)) {
                          next.delete(item.id);
                          selectedEpisodesMapRef.current.delete(item.id);
                        } else {
                          next.add(item.id);
                          selectedEpisodesMapRef.current.set(item.id, item);
                        }
                        return next;
                      });
                      return;
                    }
                    onPlayEpisode(index);
                  }}
                  onToggleFavorite={() => {
                    toggleFavorite(item);
                    refreshEpisodeBadges();
                  }}
                  onAddToQueue={() => {
                    addToPlayNext(item);
                    showPlatformAlert(
                      '대기열 추가',
                      `"${item.title}" 에피소드가 다음에 재생할 목록에 추가되었습니다.`
                    );
                  }}
                  onToggleDownload={() => {
                    if (downloadingIds.has(item.id)) return;
                    if (downloadedIds.has(item.id)) {
                      deleteDownloadedEpisode(item.id);
                      refreshEpisodeBadges();
                      return;
                    }
                    setDownloadingIds((prev) => new Set(prev).add(item.id));
                    void downloadEpisode(item)
                      .then(() => refreshEpisodeBadges())
                      .catch(() => showPlatformAlert('다운로드 실패'))
                      .finally(() =>
                        setDownloadingIds((prev) => {
                          const next = new Set(prev);
                          next.delete(item.id);
                          return next;
                        })
                      );
                  }}
                />
              );
            }}
          />

          {epTotal > pageSize ? (() => {
            const totalPages = Math.ceil(epTotal / pageSize);
            const startPage = Math.max(0, Math.min(epPage - 2, totalPages - 5));
            const pageNums = Array.from(
              { length: Math.min(5, totalPages) },
              (_, i) => startPage + i
            );

            return (
              <View style={styles.paginationBar}>
                <Pressable
                  disabled={epPage === 0}
                  onPress={() => onLoadPage(epPage - 1)}
                  hitSlop={HIT_SLOP_44}
                  style={[
                    styles.pageArrow,
                    { opacity: epPage === 0 ? 0.3 : 1 },
                  ]}
                >
                  <ChevronLeft size={18} color={colors.textPrimary} />
                </Pressable>

                <View style={styles.pageNums}>
                  {pageNums.map((p) => {
                    const active = p === epPage;
                    return (
                      <Pressable
                        key={p}
                        onPress={() => onLoadPage(p)}
                        style={[
                          styles.pageNumBtn,
                          {
                            backgroundColor: active
                              ? colors.brandAccent
                              : colors.bgGrouped,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            {
                              color: active
                                ? '#FFFFFF'
                                : colors.textPrimary,
                            },
                          ]}
                        >
                          {p + 1}
                        </Text>
                      </Pressable>
                    );
                  })}
                  {totalPages > 5 ? (
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.textSecondary, marginLeft: 4 },
                      ]}
                    >
                      / {totalPages}
                    </Text>
                  ) : null}
                </View>

                <Pressable
                  disabled={epPage >= totalPages - 1}
                  onPress={() => onLoadPage(epPage + 1)}
                  hitSlop={HIT_SLOP_44}
                  style={[
                    styles.pageArrow,
                    { opacity: epPage >= totalPages - 1 ? 0.3 : 1 },
                  ]}
                >
                  <ChevronRight size={18} color={colors.textPrimary} />
                </Pressable>
              </View>
            );
          })() : null}

          {selectMode ? (
            <View style={styles.paginationBar}>
              <Pressable
                onPress={() => {
                  onSelectModeChange(false);
                  onSelectEpIdsChange(() => new Set());
                }}
                style={[
                  styles.filterBtn,
                  { backgroundColor: colors.bgGrouped, height: 38 },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.subhead,
                    { color: colors.textPrimary },
                  ]}
                >
                  취소
                </Text>
              </Pressable>
              <Pressable
                disabled={selectedEpIds.size === 0}
                onPress={() => {
                  const targets: PodcastEpisode[] = [];
                  const seen = new Set<string>();
                  for (const ep of selectedEpisodesMapRef.current.values()) {
                    if (selectedEpIds.has(ep.id) && !seen.has(ep.id)) {
                      targets.push(ep);
                      seen.add(ep.id);
                    }
                  }
                  for (const ep of episodes) {
                    if (selectedEpIds.has(ep.id) && !seen.has(ep.id)) {
                      targets.push(ep);
                      seen.add(ep.id);
                    }
                  }
                  onBatchDownload(targets, () => {
                    onSelectModeChange(false);
                    onSelectEpIdsChange(() => new Set());
                  });
                }}
                style={[
                  styles.filterBtn,
                  {
                    backgroundColor: colors.brandAccent,
                    height: 38,
                    paddingHorizontal: 16,
                    opacity: selectedEpIds.size === 0 ? 0.4 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.subhead,
                    { color: '#FFFFFF', fontWeight: '600' },
                  ]}
                >
                  선택한 {selectedEpIds.size}화 다운로드
                </Text>
              </Pressable>
            </View>
          ) : null}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  epSearchInput: {
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
  },
  paginationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  pageArrow: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNums: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pageNumBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
