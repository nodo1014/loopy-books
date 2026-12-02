import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  FlatList,
  SectionList,
  Share,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { AppSettings, SavedLoop, SentenceBookmark, WebLinkItem } from '../../types';
import { useTheme } from '../../theme';
import { ACCENT_COLORS } from '../../theme/tokens';
import { getStyles } from './SentenceBookmarksScreen.styles';
import {
  BookmarkSortMode,
  MediaBookmarkGroup,
  sortBookmarksRecent,
  sortLoopsRecent,
  savedLoopToBookmarkItem,
  groupBookmarksByMediaTitle,
} from './sentenceBookmarkHelpers';
import { SentenceBookmarkPreviewPlayer } from './SentenceBookmarkPreviewPlayer';
import { SentenceBookmarkRow } from './SentenceBookmarkRow';
import {
  BookmarkPlaylistSetupModal,
  PlaylistRepeatCount,
} from './BookmarkPlaylistSetupModal';

export interface SentenceBookmarksScreenProps {
  bookmarks: SentenceBookmark[];
  savedLoops?: SavedLoop[];
  webLinks?: WebLinkItem[];
  settings?: AppSettings;
  isActiveScreen: boolean;
  onOpenFullPlayer: (bookmark: SentenceBookmark) => void;
  onOpenFullPlayerLoop?: (loop: SavedLoop) => void;
  onRemoveBookmark: (id: string) => void;
  onRemoveLoop?: (id: number) => void;
  onRemoveLoops?: (ids: number[]) => void;
  onOpenInBrowser?: (url: string) => void;
  onPauseOtherMedia?: () => void;
}

interface PreviewQueueState {
  items: SentenceBookmark[];
  index: number;
  label?: string;
  repeatCount: PlaylistRepeatCount;
  pauseSeconds: number;
  sessionNonce: number;
}

interface PendingPlaylistSetup {
  items: SentenceBookmark[];
  startIndex: number;
  label?: string;
  unitLabel?: string;
}

export const SentenceBookmarksScreen: React.FC<SentenceBookmarksScreenProps> = React.memo(({
  bookmarks,
  savedLoops = [],
  webLinks = [],
  settings,
  isActiveScreen,
  onOpenFullPlayer,
  onOpenFullPlayerLoop,
  onRemoveBookmark,
  onRemoveLoop,
  onRemoveLoops,
  onOpenInBrowser,
  onPauseOtherMedia,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  const [sortMode, setSortMode] = useState<BookmarkSortMode>('loop');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [swipedRowId, setSwipedRowId] = useState<string | null>(null);

  const [previewQueue, setPreviewQueue] = useState<PreviewQueueState | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  // 모아듣기 설정 모달 상태 (기본값: 3회 반복, 반복당 1s 정지)
  const [pendingPlaylistSetup, setPendingPlaylistSetup] = useState<PendingPlaylistSetup | null>(null);
  const [setupRepeatCount, setSetupRepeatCount] = useState<PlaylistRepeatCount>(3);
  const [setupPauseSeconds, setSetupPauseSeconds] = useState<number>(1);

  const isLoopTab = sortMode === 'loop';

  const filteredBookmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter((bm) => {
      const text = (bm.text || '').toLowerCase();
      const ko = (bm.ko || '').toLowerCase();
      const title = (bm.videoTitle || '').toLowerCase();
      return text.includes(q) || ko.includes(q) || title.includes(q);
    });
  }, [bookmarks, searchQuery]);

  const filteredLoops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return savedLoops;
    return savedLoops.filter((loop) => {
      const text = (loop.text || '').toLowerCase();
      const title = (loop.title || '').toLowerCase();
      const videoTitle = (loop.videoTitle || '').toLowerCase();
      const label = (loop.label || '').toLowerCase();
      return (
        text.includes(q) ||
        title.includes(q) ||
        videoTitle.includes(q) ||
        label.includes(q)
      );
    });
  }, [savedLoops, searchQuery]);

  const recentBookmarks = useMemo(
    () => sortBookmarksRecent(filteredBookmarks),
    [filteredBookmarks]
  );

  const { recentLoopRows, loopByRowId } = useMemo(() => {
    const sorted = sortLoopsRecent(filteredLoops);
    const map = new Map<string, SavedLoop>();
    const rows = sorted.map((loop) => {
      const adapted = savedLoopToBookmarkItem(loop);
      map.set(adapted.id, loop);
      return adapted;
    });
    return { recentLoopRows: rows, loopByRowId: map };
  }, [filteredLoops]);

  const groupedByTitle = useMemo(
    () => groupBookmarksByMediaTitle(filteredBookmarks),
    [filteredBookmarks]
  );

  const flatTitleOrder = useMemo(
    () => groupedByTitle.flatMap((g) => g.data),
    [groupedByTitle]
  );

  const displayedFlatList =
    sortMode === 'loop'
      ? recentLoopRows
      : sortMode === 'recent'
      ? recentBookmarks
      : flatTitleOrder;
  const activeTotalCount = isLoopTab ? savedLoops.length : bookmarks.length;
  const activePreviewId = previewQueue?.items[previewQueue.index]?.id ?? null;

  const handleChangeSortMode = useCallback((nextMode: BookmarkSortMode) => {
    Haptics.selectionAsync().catch(() => {});
    setSwipedRowId(null);
    setIsSelectMode(false);
    setSelectedIds([]);
    setSortMode(nextMode);
  }, []);

  const startPlaylist = useCallback(
    (
      items: SentenceBookmark[],
      startIndex: number = 0,
      label?: string,
      repeatCount: PlaylistRepeatCount = 1,
      pauseSeconds: number = 0
    ) => {
      if (items.length === 0) return;
      onPauseOtherMedia?.();
      setSwipedRowId(null);
      setPreviewQueue((prev) => ({
        items,
        index: Math.max(0, Math.min(items.length - 1, startIndex)),
        label,
        repeatCount,
        pauseSeconds,
        sessionNonce: (prev?.sessionNonce ?? 0) + 1,
      }));
      setIsPreviewPlaying(true);
    },
    [onPauseOtherMedia]
  );

  const openPlaylistSetupModal = useCallback(
    (items: SentenceBookmark[], startIndex: number = 0, label?: string, unitLabel?: string) => {
      if (items.length === 0) return;
      setSwipedRowId(null);
      setPendingPlaylistSetup({ items, startIndex, label, unitLabel });
    },
    []
  );

  const handleConfirmPlaylistSetup = useCallback(() => {
    if (!pendingPlaylistSetup) return;
    const { items, startIndex, label } = pendingPlaylistSetup;
    setPendingPlaylistSetup(null);
    setIsSelectMode(false);
    setSelectedIds([]);
    startPlaylist(items, startIndex, label, setupRepeatCount, setupPauseSeconds);
  }, [pendingPlaylistSetup, setupRepeatCount, setupPauseSeconds, startPlaylist]);

  const handleStopPlayback = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsPreviewPlaying(false);
    setPreviewQueue(null);
  }, []);

  const handleChangePreviewIndex = useCallback((nextIdx: number) => {
    setPreviewQueue((prev) => (prev ? { ...prev, index: nextIdx } : null));
  }, []);

  const handlePressRow = useCallback(
    (bookmark: SentenceBookmark) => {
      if (swipedRowId) {
        setSwipedRowId(null);
        return;
      }

      if (isSelectMode) {
        setSelectedIds((prev) =>
          prev.includes(bookmark.id)
            ? prev.filter((id) => id !== bookmark.id)
            : [...prev, bookmark.id]
        );
        return;
      }

      if (activePreviewId === bookmark.id) {
        setIsPreviewPlaying((prev) => !prev);
        return;
      }

      startPlaylist([bookmark], 0);
    },
    [swipedRowId, isSelectMode, activePreviewId, startPlaylist]
  );

  const handleOpenRowFullPlayer = useCallback(
    (bm: SentenceBookmark) => {
      const loop = loopByRowId.get(bm.id);
      if (loop && onOpenFullPlayerLoop) {
        onOpenFullPlayerLoop(loop);
        return;
      }
      onOpenFullPlayer(bm);
    },
    [loopByRowId, onOpenFullPlayerLoop, onOpenFullPlayer]
  );

  const handleCopy = useCallback(async (content: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    await Clipboard.setStringAsync(content);
  }, []);

  const handleAskAI = useCallback(async (bm: SentenceBookmark) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const message = [
      `"${bm.text}"`,
      '',
      '이 영어 문장의 뜻, 문법 구조, 뉘앙스를 한국어로 자세히 설명해줘.',
      bm.ko ? `참고 번역: ${bm.ko}` : '',
      `영상: ${bm.videoTitle} (${bm.label})`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await Share.share({ title: 'AI에게 문장 질문하기', message });
    } catch {}
  }, []);

  const handleRemoveWithConfirm = useCallback(
    (bm: SentenceBookmark) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const loop = loopByRowId.get(bm.id);
      if (loop) {
        onRemoveLoop?.(loop.id);
      } else {
        onRemoveBookmark(bm.id);
      }
      setPreviewQueue((prev) => {
        if (!prev) return null;
        const nextItems = prev.items.filter((it) => it.id !== bm.id);
        if (nextItems.length === 0) {
          setIsPreviewPlaying(false);
          return null;
        }
        return {
          ...prev,
          items: nextItems,
          index: Math.min(prev.index, nextItems.length - 1),
        };
      });
    },
    [loopByRowId, onRemoveLoop, onRemoveBookmark]
  );

  const handleBatchPlaySelected = useCallback(() => {
    const selectedSet = new Set(selectedIds);
    const chosen = displayedFlatList.filter((b) => selectedSet.has(b.id));
    if (chosen.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    openPlaylistSetupModal(chosen, 0, `선택 ${chosen.length}개`, isLoopTab ? '루프' : '문장');
  }, [selectedIds, displayedFlatList, openPlaylistSetupModal, isLoopTab]);

  const handleBatchDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const removeSet = new Set(selectedIds);
    if (isLoopTab) {
      const loopIds = selectedIds
        .map((rowId) => loopByRowId.get(rowId)?.id)
        .filter((id): id is number => typeof id === 'number');
      if (loopIds.length > 0) {
        if (onRemoveLoops) {
          onRemoveLoops(loopIds);
        } else {
          loopIds.forEach((id) => onRemoveLoop?.(id));
        }
      }
    } else {
      selectedIds.forEach((id) => onRemoveBookmark(id));
    }
    setPreviewQueue((prev) => {
      if (!prev) return null;
      const nextItems = prev.items.filter((it) => !removeSet.has(it.id));
      if (nextItems.length === 0) {
        setIsPreviewPlaying(false);
        return null;
      }
      return {
        ...prev,
        items: nextItems,
        index: Math.min(prev.index, nextItems.length - 1),
      };
    });
    setSelectedIds([]);
    setIsSelectMode(false);
  }, [selectedIds, isLoopTab, loopByRowId, onRemoveLoops, onRemoveLoop, onRemoveBookmark]);

  const renderEmpty = () => {
    const hasQuery = Boolean(searchQuery.trim());
    return (
      <View style={styles.emptyWrap}>
        <View style={styles.emptyIconCircle}>
          <Ionicons
            name={hasQuery ? 'search-outline' : isLoopTab ? 'sync-outline' : 'bookmark-outline'}
            size={26}
            color={colors.textMuted}
          />
        </View>
        <Text style={styles.emptyTitle}>
          {hasQuery
            ? '검색 결과가 없습니다'
            : isLoopTab
            ? '저장된 루프 구간이 없습니다'
            : '저장된 문장 북마크가 없습니다'}
        </Text>
        <Text style={styles.emptyDesc}>
          {hasQuery
            ? '다른 문장이나 미디어 제목으로 검색해 보세요.'
            : isLoopTab
            ? '재생 중 A-B 구간을 등록하면 이곳에서\n오디오 미리듣기와 루프 모아듣기를 이용할 수 있습니다.'
            : '자막에서 문장을 북마크하면 이곳에서\n오디오 미리듣기와 문장 플레이리스트를 이용할 수 있습니다.'}
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      {/* 1. Apple Large Title 헤더 */}
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Text
            style={styles.largeTitle}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            북마크&amp;루프
          </Text>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{activeTotalCount}</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {previewQueue && !isSelectMode && (
            <TouchableOpacity
              style={styles.headerTextBtn}
              onPress={handleStopPlayback}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel="재생 정지"
            >
              <Ionicons name="stop-circle-outline" size={18} color={ACCENT_COLORS.rose.primary} />
              <Text style={[styles.headerPlayText, { color: ACCENT_COLORS.rose.primary }]}>정지</Text>
            </TouchableOpacity>
          )}

          {displayedFlatList.length > 0 && !isSelectMode && (
            <TouchableOpacity
              style={styles.headerTextBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                openPlaylistSetupModal(
                  displayedFlatList,
                  0,
                  sortMode === 'loop'
                    ? '루프 최근등록순'
                    : sortMode === 'recent'
                    ? '최근 북마크'
                    : '미디어별 북마크',
                  isLoopTab ? '루프' : '문장'
                );
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel={isLoopTab ? '루프 구간 전체 모아듣기' : '북마크 문장 전체 모아듣기'}
            >
              <Ionicons name="play-circle" size={18} color={ACCENT_COLORS.sky.primary} />
              <Text style={styles.headerPlayText}>모아 듣기</Text>
            </TouchableOpacity>
          )}

          {activeTotalCount > 0 && (
            <TouchableOpacity
              style={styles.headerTextBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setSwipedRowId(null);
                setIsSelectMode((prev) => !prev);
                setSelectedIds([]);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={styles.headerSelectText}>{isSelectMode ? '완료' : '선택'}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* 2. iOS UISegmentedControl 스타일 탭 스위치: 루프 | 최근 북마크 | 미디어별 북마크 */}
      <View style={styles.segmentContainer}>
        <TouchableOpacity
          style={[styles.segmentBtn, sortMode === 'loop' && styles.segmentBtnActive]}
          onPress={() => handleChangeSortMode('loop')}
          accessibilityRole="tab"
          accessibilityState={{ selected: sortMode === 'loop' }}
        >
          <Text
            style={[styles.segmentText, sortMode === 'loop' && styles.segmentTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            루프
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, sortMode === 'recent' && styles.segmentBtnActive]}
          onPress={() => handleChangeSortMode('recent')}
          accessibilityRole="tab"
          accessibilityState={{ selected: sortMode === 'recent' }}
        >
          <Text
            style={[styles.segmentText, sortMode === 'recent' && styles.segmentTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            최근 북마크
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, sortMode === 'title' && styles.segmentBtnActive]}
          onPress={() => handleChangeSortMode('title')}
          accessibilityRole="tab"
          accessibilityState={{ selected: sortMode === 'title' }}
        >
          <Text
            style={[styles.segmentText, sortMode === 'title' && styles.segmentTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            미디어별 북마크
          </Text>
        </TouchableOpacity>
      </View>

      {/* 3. iOS 검색 바 */}
      {activeTotalCount > 0 && (
        <View style={styles.searchRow}>
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={15} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder={isLoopTab ? '구간, 문장, 미디어 제목 검색' : '문장, 번역, 미디어 제목 검색'}
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
          </View>
        </View>
      )}

      {/* 4. iOS Inset Grouped 리스트 */}
      {sortMode === 'loop' || sortMode === 'recent' ? (
        <FlatList
          data={sortMode === 'loop' ? recentLoopRows : recentBookmarks}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onScrollBeginDrag={() => setSwipedRowId(null)}
          ListEmptyComponent={renderEmpty}
          renderItem={({ item, index }) => {
            const listLen = sortMode === 'loop' ? recentLoopRows.length : recentBookmarks.length;
            return (
              <SentenceBookmarkRow
                bookmark={item}
                itemKind={sortMode === 'loop' ? 'loop' : 'bookmark'}
                isFirst={index === 0}
                isLast={index === listLen - 1}
                isActive={activePreviewId === item.id}
                isPlaying={isPreviewPlaying}
                isSelectMode={isSelectMode}
                isSelected={selectedIds.includes(item.id)}
                isSwiped={swipedRowId === item.id}
                onOpenSwipe={() => setSwipedRowId(item.id)}
                onCloseSwipe={() => setSwipedRowId(null)}
                onPress={handlePressRow}
                onStopPlayback={handleStopPlayback}
                onOpenFullPlayer={handleOpenRowFullPlayer}
                onCopy={handleCopy}
                onAskAI={handleAskAI}
                onRemove={handleRemoveWithConfirm}
              />
            );
          }}
        />
      ) : (
        <SectionList<SentenceBookmark, MediaBookmarkGroup>
          sections={groupedByTitle}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          stickySectionHeadersEnabled={false}
          onScrollBeginDrag={() => setSwipedRowId(null)}
          ListEmptyComponent={renderEmpty}
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle} numberOfLines={1}>
                {section.title} ({section.data.length})
              </Text>

              {!isSelectMode && (
                <TouchableOpacity
                  style={styles.sectionPlayBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    openPlaylistSetupModal(section.data, 0, section.title);
                  }}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons name="play" size={12} color={ACCENT_COLORS.sky.primary} />
                  <Text style={styles.sectionPlayText}>모아 듣기</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          renderItem={({ item, index, section }) => (
            <SentenceBookmarkRow
              bookmark={item}
              hideMediaTitle
              isFirst={index === 0}
              isLast={index === section.data.length - 1}
              isActive={activePreviewId === item.id}
              isPlaying={isPreviewPlaying}
              isSelectMode={isSelectMode}
              isSelected={selectedIds.includes(item.id)}
              isSwiped={swipedRowId === item.id}
              onOpenSwipe={() => setSwipedRowId(item.id)}
              onCloseSwipe={() => setSwipedRowId(null)}
              onPress={handlePressRow}
              onStopPlayback={handleStopPlayback}
              onOpenFullPlayer={onOpenFullPlayer}
              onCopy={handleCopy}
              onAskAI={handleAskAI}
              onRemove={handleRemoveWithConfirm}
            />
          )}
        />
      )}

      {/* 5. 백그라운드 오디오 전용 엔진 (별도 미니 창 없이 리스트 행에서 직접 재생/정지) */}
      {previewQueue && (
        <SentenceBookmarkPreviewPlayer
          queue={previewQueue.items}
          activeIndex={previewQueue.index}
          initialRepeatCount={previewQueue.repeatCount}
          initialPauseSeconds={previewQueue.pauseSeconds}
          sessionNonce={previewQueue.sessionNonce}
          isPlaying={isPreviewPlaying}
          isActiveScreen={isActiveScreen}
          webLinks={webLinks}
          settings={settings}
          onChangeIndex={handleChangePreviewIndex}
          onTogglePlaying={setIsPreviewPlaying}
          onOpenInBrowser={onOpenInBrowser}
        />
      )}

      {/* 7. 모아듣기 설정 모달 (기본값: 3회 반복, 반복당 1s 정지) */}
      <BookmarkPlaylistSetupModal
        visible={Boolean(pendingPlaylistSetup)}
        itemCount={pendingPlaylistSetup?.items.length ?? 0}
        itemUnitLabel={pendingPlaylistSetup?.unitLabel ?? '문장'}
        titleLabel={pendingPlaylistSetup?.label}
        repeatCount={setupRepeatCount}
        pauseSeconds={setupPauseSeconds}
        onChangeRepeatCount={setSetupRepeatCount}
        onChangePauseSeconds={setSetupPauseSeconds}
        onStart={handleConfirmPlaylistSetup}
        onClose={() => setPendingPlaylistSetup(null)}
      />

      {/* 6. 다중 선택 액션 바 */}
      {isSelectMode && (
        <View style={styles.batchBar}>
          <Text style={styles.batchInfoText}>
            {selectedIds.length > 0 ? `${selectedIds.length}개 선택됨` : isLoopTab ? '루프 선택' : '문장 선택'}
          </Text>
          <View style={styles.batchActions}>
            <TouchableOpacity
              style={[
                styles.batchActionBtn,
                selectedIds.length === 0 && { opacity: 0.4 },
              ]}
              disabled={selectedIds.length === 0}
              onPress={handleBatchPlaySelected}
            >
              <Ionicons name="play-circle" size={17} color={ACCENT_COLORS.sky.primary} />
              <Text style={styles.batchPlayText}>모아 듣기</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.batchActionBtn,
                selectedIds.length === 0 && { opacity: 0.4 },
              ]}
              disabled={selectedIds.length === 0}
              onPress={handleBatchDeleteSelected}
            >
              <Ionicons name="trash-outline" size={16} color={ACCENT_COLORS.rose.primary} />
              <Text style={styles.batchDeleteText}>삭제</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
});

SentenceBookmarksScreen.displayName = 'SentenceBookmarksScreen';
