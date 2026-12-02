import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { showPlatformConfirm } from '../../utils/platformAlert';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Bookmark, ChevronLeft, Trash2 } from 'lucide-react-native';
import { usePlayer } from '../../context/PlayerContext';
import { useTheme } from '../../context/ThemeContext';
import {
  getBookmarks,
  getFavorites,
  getPlaybackPosition,
  getSubscriptions,
  removeBookmark,
  removeBookmarksBatch,
  removeFavorite,
  removeFavoritesBatch,
} from '../../db/storage';
import { FONTS, HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import type { StackParamList } from '../../types/navigation';
import type { BookmarkItem, PodcastEpisode } from '../../types/podcast';
import { SwipeableLibraryRow } from '../bookmarks/components/SwipeableLibraryRow';
import { SavedFilter } from './types';

export function LibrarySavedScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<StackParamList>>();
  const { playEpisode, currentEpisode } = usePlayer();

  const [filter, setFilter] = useState<SavedFilter>('all');
  const [favorites, setFavorites] = useState<PodcastEpisode[]>(() => getFavorites());
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => getBookmarks());

  // iOS-style selection mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const reload = useCallback(() => {
    setFavorites(getFavorites());
    setBookmarks(getBookmarks());
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  const switchFilter = (next: SavedFilter) => {
    setFilter(next);
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  // Unified items
  type DisplayItem =
    | { type: 'favorite'; id: string; episode: PodcastEpisode }
    | { type: 'bookmark'; id: string; bookmark: BookmarkItem };

  const displayedItems = useMemo<DisplayItem[]>(() => {
    const favs: DisplayItem[] = favorites.map((f) => ({
      type: 'favorite',
      id: f.id,
      episode: f,
    }));
    const bms: DisplayItem[] = bookmarks.map((b) => ({
      type: 'bookmark',
      id: b.id,
      bookmark: b,
    }));

    if (filter === 'favorites') return favs;
    if (filter === 'bookmarks') return bms;
    return [...favs, ...bms];
  }, [filter, favorites, bookmarks]);

  const isSelectionActive = selectMode && displayedItems.length > 0;

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const isAllSelected =
    displayedItems.length > 0 && selectedIds.size === displayedItems.length;

  const toggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(displayedItems.map((i) => i.id)));
    }
  }, [isAllSelected, displayedItems]);

  const handleBatchDelete = useCallback(() => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;

    showPlatformConfirm({
      title: '항목 삭제',
      message: `선택한 ${count}개 항목을 보관함에서 삭제하시겠습니까?`,
      confirmLabel: '삭제',
      destructive: true,
      onConfirm: () => {
        const favIds: string[] = [];
        const bmIds: string[] = [];
        for (const item of displayedItems) {
          if (selectedIds.has(item.id)) {
            if (item.type === 'favorite') {
              favIds.push(item.episode.id);
            } else {
              bmIds.push(item.id);
            }
          }
        }
        if (favIds.length > 0) removeFavoritesBatch(favIds);
        if (bmIds.length > 0) removeBookmarksBatch(bmIds);
        setSelectedIds(new Set());
        setSelectMode(false);
        reload();
      },
    });
  }, [selectedIds, displayedItems, reload]);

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

        {displayedItems.length > 0 ? (
          <Pressable
            onPress={() => {
              setSelectMode((prev) => !prev);
              setSelectedIds(new Set());
            }}
            hitSlop={HIT_SLOP_44}
            style={styles.selectToggleBtn}
          >
            <Text
              style={[
                styles.selectToggleText,
                { color: colors.brandAccent },
                selectMode && { fontWeight: '700' },
              ]}
            >
              {selectMode ? '완료' : '선택'}
            </Text>
          </Pressable>
        ) : null}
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
          저장됨
        </Text>
      </View>

      {/* Filter Segment Tabs */}
      <View style={[styles.segment, { backgroundColor: colors.bgGrouped }]}>
        {(
          [
            { key: 'all', label: '전체' },
            { key: 'favorites', label: '즐겨찾기' },
            { key: 'bookmarks', label: '북마크' },
          ] as { key: SavedFilter; label: string }[]
        ).map((item) => {
          const active = filter === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => switchFilter(item.key)}
              style={[
                styles.segmentBtn,
                active && { backgroundColor: colors.bgElevated },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.subhead,
                  {
                    fontWeight: active ? '700' : '500',
                    color: active ? colors.textPrimary : colors.textSecondary,
                  },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Select Mode Sub-bar */}
      {isSelectionActive ? (
        <View
          style={[
            styles.selectSubBar,
            {
              backgroundColor: colors.bgElevated,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <Pressable onPress={toggleSelectAll} hitSlop={HIT_SLOP_44}>
            <Text
              style={[
                TYPOGRAPHY.subhead,
                { color: colors.brandAccent, fontWeight: '600' },
              ]}
            >
              {isAllSelected ? '선택 해제' : '전체 선택'}
            </Text>
          </Pressable>

          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: colors.textSecondary, fontWeight: '600' },
            ]}
          >
            {selectedIds.size}개 선택됨
          </Text>
        </View>
      ) : null}

      {/* Main List */}
      {displayedItems.length === 0 ? (
        <View style={styles.empty}>
          <Bookmark size={36} color={colors.textSecondary} />
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            저장된 에피소드나 북마크가 없습니다
          </Text>
        </View>
      ) : (
        <FlatList
          data={displayedItems}
          keyExtractor={(item) => `${item.type}-${item.id}`}
          contentContainerStyle={[
            styles.list,
            isSelectionActive && selectedIds.size > 0 && { paddingBottom: 180 },
          ]}
          renderItem={({ item }) => {
            if (item.type === 'favorite') {
              const ep = item.episode;
              return (
                <SwipeableLibraryRow
                  id={ep.id}
                  title={ep.title ?? ''}
                  channelTitle={ep.channelTitle ?? ''}
                  artworkUrl={ep.artworkUrl}
                  durationSec={ep.durationSec}
                  badgeText="즐겨찾기"
                  selectMode={isSelectionActive}
                  isSelected={selectedIds.has(ep.id)}
                  onPress={() => {
                    if (selectMode) {
                      toggleSelect(ep.id);
                    } else {
                      void playEpisode(ep);
                    }
                  }}
                  onDelete={() => {
                    removeFavorite(ep.id);
                    reload();
                  }}
                />
              );
            } else {
              const bm = item.bookmark;
              return (
                <SwipeableLibraryRow
                  id={bm.id}
                  title={bm.episodeTitle ?? ''}
                  channelTitle={bm.channelTitle ?? ''}
                  artworkUrl={bm.artworkUrl}
                  badgeText={bm.title ? `북마크: ${bm.title}` : '북마크'}
                  selectMode={isSelectionActive}
                  isSelected={selectedIds.has(bm.id)}
                  onPress={() => {
                    if (selectMode) {
                      toggleSelect(bm.id);
                    } else {
                      const pos = getPlaybackPosition(bm.episodeId);
                      const subMatch = getSubscriptions().find((s) => s.title === bm.channelTitle);
                      void playEpisode(
                        {
                          id: bm.episodeId,
                          channelId: subMatch?.id || '',
                          channelTitle: bm.channelTitle,
                          title: bm.episodeTitle,
                          description: '',
                          audioUrl: bm.audioUrl,
                          artworkUrl: bm.artworkUrl,
                          durationSec: pos?.durationSec ?? 0,
                          publishedAt: '',
                        },
                        bm.positionSec
                      );
                    }
                  }}
                  onDelete={() => {
                    removeBookmark(bm.id);
                    reload();
                  }}
                />
              );
            }
          }}
        />
      )}

      {/* Select Mode Floating Bottom Batch Dock */}
      {isSelectionActive && selectedIds.size > 0 ? (
        <View
          style={[
            styles.batchDock,
            {
              backgroundColor: colors.bgElevated,
              borderColor: colors.borderSubtle,
              bottom: currentEpisode ? 72 : 16,
            },
          ]}
        >
          <Text
            style={[
              TYPOGRAPHY.subhead,
              { color: colors.textPrimary, fontWeight: '600' },
            ]}
          >
            {selectedIds.size}개 선택
          </Text>
          <Pressable
            onPress={handleBatchDelete}
            style={[styles.batchDeleteBtn, { backgroundColor: '#EF4444' }]}
          >
            <Trash2 size={16} color="#FFFFFF" />
            <Text style={styles.batchDeleteText}>선택 항목 삭제</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: 12,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginBottom: 4,
  },
  backButton: {
    padding: 6,
  },
  selectToggleBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  selectToggleText: {
    fontSize: 16,
    fontWeight: '500',
    fontFamily: FONTS.medium,
  },
  titleHeader: {
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: 12,
  },
  titleText: {
    fontWeight: '700',
  },
  segment: {
    marginHorizontal: SPACING.screenPadding,
    marginBottom: 12,
    flexDirection: 'row',
    padding: 3,
    borderRadius: 10,
  },
  segmentBtn: {
    flex: 1,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  selectSubBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: SPACING.screenPadding,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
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
  },
  batchDock: {
    position: 'absolute',
    left: SPACING.screenPadding,
    right: SPACING.screenPadding,
    bottom: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  batchDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  batchDeleteText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
    fontFamily: FONTS.semiBold,
  },
});
