import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  ScrollView,
  Animated,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PlayerQueueItem,
  Trackmark,
  SavedLoop,
  SentenceBookmark,
  PlayerLoopMode,
  RepeatMode,
  BrowserPlaylistFolder,
  BrowserPlaylistItem,
} from '../../types';
import { showActionSheet } from '../settings/actionSheetHelper';
import { PlayerPlaylistQueueList } from './PlayerPlaylistQueueList';
import { PlayerPlaylistMiniControls } from './PlayerPlaylistMiniControls';
import { PlayerPlaylistQueueEditBar } from './PlayerPlaylistQueueHeader';
import { PlayerQueueTrackmarkHeader, QueueTrackmarkTab } from './PlayerQueueTrackmarkHeader';
import { PlayerTrackmarkTabContent } from './PlayerTrackmarkTabContent';
import { BookmarkedSentencesWidget } from './BookmarkedSentencesWidget';
import { usePlaylistSheetPan } from '../../hooks/player/usePlaylistSheetPan';
import { styles, HUB_TOKENS } from './PlayerQueueTrackmarkModal.styles';
import { useTheme } from '../../theme';
import { StorageService } from '../../services/storage';
import { ALL_MODAL_ORIENTATIONS } from '../../core/fullscreenNotchMetrics';

export interface PlayerQueueTrackmarkModalProps {
  visible: boolean;
  defaultTab?: QueueTrackmarkTab;
  initialTab?: QueueTrackmarkTab;
  onClose: () => void;

  // 0. 북마크 문장 관련
  currentVideoId?: string;
  currentVideoIds?: string[];
  sentenceBookmarks?: SentenceBookmark[];
  onPlayBookmark?: (bookmark: SentenceBookmark) => void;
  onRemoveSentenceBookmark?: (id: string) => void;

  // 1. 재생목록(대기열) 관련
  queueName?: string;
  queueItems?: PlayerQueueItem[];
  queueCurrentIndex?: number;
  onPlayQueueItem?: (index: number) => void;
  onRemoveQueueItem?: (index: number) => void;
  onRemoveQueueItems?: (indices: number[]) => void;
  onMoveQueueItem?: (index: number, direction: -1 | 1) => void;
  onClearQueue?: () => void;
  onExit?: () => void;

  // 2. AB 루프(구 트랙마크) 관련
  savedLoops?: SavedLoop[];
  onRemoveSavedLoop?: (id: number) => void;
  onClearSavedLoops?: (ids: number[]) => void;
  trackmarks?: Trackmark[];
  onSelectTrackmark?: (trackmark: Trackmark) => void;
  onDeleteTrackmark?: (id: number) => void;
  onDeleteTrackmarks?: (ids: number[]) => void;
  isAbActive?: boolean;
  pointA?: number | null;
  pointB?: number | null;
  onToggleTrackmarkAbLoop?: (start: number, end: number) => void;

  // 3. 미니 재생 컨트롤러 연동
  currentTime?: number;
  duration?: number;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onSeek?: (time: number) => void;
  onPrevSectionOrStart?: () => void;
  onNextSentence?: () => void;
  speed?: number;
  onSetSpeed?: (speed: number) => void;
  loopMode?: PlayerLoopMode;
  onCycleLoopMode?: () => void;
  repeatMode?: RepeatMode;
  onToggleRepeat?: () => void;
  hasSegments?: boolean;
  mediaSeekSeconds?: number;

  // 5. 웹 플레이리스트 폴더 연동
  browserPlaylistFolders?: BrowserPlaylistFolder[];
  browserPlaylistAllItems?: BrowserPlaylistItem[];
  onPlayBrowserPlaylistItem?: (
    item: BrowserPlaylistItem,
    index?: number,
    list?: BrowserPlaylistItem[]
  ) => void;
}

export const PlayerQueueTrackmarkModal: React.FC<PlayerQueueTrackmarkModalProps> = React.memo(({
  visible,
  defaultTab,
  initialTab,
  onClose,

  // 0. 북마크 문장
  currentVideoId,
  currentVideoIds,
  sentenceBookmarks: propSentenceBookmarks,
  onPlayBookmark,
  onRemoveSentenceBookmark,

  // 1. 재생목록
  queueName = '',
  queueItems = [],
  queueCurrentIndex = -1,
  onPlayQueueItem,
  onRemoveQueueItem,
  onRemoveQueueItems,
  onMoveQueueItem,
  onClearQueue,

  // 2. AB 루프(구 트랙마크)
  savedLoops: propSavedLoops,
  onRemoveSavedLoop,
  onClearSavedLoops,
  trackmarks: _trackmarks = [],
  onSelectTrackmark: _onSelectTrackmark,
  onDeleteTrackmark: _onDeleteTrackmark,
  onDeleteTrackmarks: _onDeleteTrackmarks,
  isAbActive = false,
  pointA = null,
  pointB = null,
  onToggleTrackmarkAbLoop,

  // 3. 재생 제어
  currentTime = 0,
  duration = 0,
  isPlaying = false,
  onTogglePlay,
  onSeek,
  onPrevSectionOrStart,
  onNextSentence,
  speed = 1.0,
  onSetSpeed,
  loopMode = 'all',
  onCycleLoopMode,
  repeatMode = 'off',
  onToggleRepeat,
  hasSegments = true,
  mediaSeekSeconds = 3,

  // 5. 웹 플레이리스트 폴더 연동
  browserPlaylistFolders = [],
  browserPlaylistAllItems = [],
  onPlayBrowserPlaylistItem,
}) => {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const resolvedDefaultTab: QueueTrackmarkTab = defaultTab ?? initialTab ?? 'bookmarks';
  const [activeTab, setActiveTab] = useState<QueueTrackmarkTab>(resolvedDefaultTab);
  const bookmarksScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // ── 재생목록 편집 상태 ──
  const [isQueueEditing, setIsQueueEditing] = useState(false);
  const [trackmarksMap, setTrackmarksMap] = useState<Record<string, number>>({});

  // ── 폴더식 플레이리스트 둘러보기 상태 ('current' = 현재 재생 큐) ──
  const [browsingFolderId, setBrowsingFolderId] = useState<string>('current');

  useEffect(() => {
    if (!visible) {
      setBrowsingFolderId('current');
    }
  }, [visible]);

  // 폴더별 항목 개수 집계
  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const it of browserPlaylistAllItems) {
      const fid = it.folderId || 'default';
      counts[fid] = (counts[fid] || 0) + 1;
    }
    return counts;
  }, [browserPlaylistAllItems]);

  // 둘러보기 중인 폴더의 아이템들 (이미 useBrowserPlaylist에서 최신순으로 정렬됨)
  const browsingSourceItems = useMemo(() => {
    if (browsingFolderId === 'current') return [];
    if (browsingFolderId === 'default') {
      return browserPlaylistAllItems.filter((it) => !it.folderId || it.folderId === 'default');
    }
    return browserPlaylistAllItems.filter((it) => it.folderId === browsingFolderId);
  }, [browserPlaylistAllItems, browsingFolderId]);

  // BrowserPlaylistItem -> PlayerQueueItem 변환
  const browsingQueueItems = useMemo((): PlayerQueueItem[] => {
    return browsingSourceItems.map((it) => {
      const isYt = /^[\w-]{11}$/.test(it.videoId);
      return {
        youtubeId: isYt ? it.videoId : undefined,
        localId: !isYt ? it.videoId : undefined,
        streamUrl: it.streamUrl,
        localUri: it.streamUrl,
        url: it.url,
        title: it.title,
        channelTitle: it.channel,
        thumb: it.thumb,
        durationSeconds: it.durationSeconds,
        duration: it.durationSeconds
          ? `${Math.floor(it.durationSeconds / 60)}:${String(Math.floor(it.durationSeconds % 60)).padStart(2, '0')}`
          : undefined,
      };
    });
  }, [browsingSourceItems]);

  const isBrowsingOtherFolder = browsingFolderId !== 'current';
  const effectiveQueueItems = isBrowsingOtherFolder ? browsingQueueItems : queueItems;
  const effectiveCurrentIndex = isBrowsingOtherFolder ? -1 : queueCurrentIndex;

  // 현재 표시 중인 폴더/큐 이름
  const currentFolderName = useMemo(() => {
    if (browsingFolderId === 'current') {
      return queueName || '현재 재생 대기열';
    }
    if (browsingFolderId === 'default') {
      return '기본 플레이리스트';
    }
    const found = browserPlaylistFolders.find((f) => f.id === browsingFolderId);
    return found ? found.name : '플레이리스트';
  }, [browsingFolderId, queueName, browserPlaylistFolders]);

  // 폴더 선택 ActionSheet
  const handleOpenFolderPicker = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    const options: { label: string; value: string }[] = [];

    // 1. 현재 재생 중인 큐
    options.push({
      label: `현재 재생 대기열 (${queueItems.length}곡)`,
      value: 'current',
    });

    // 2. 기본 플레이리스트
    const defaultCount = folderCounts['default'] || 0;
    options.push({
      label: `기본 플레이리스트 (${defaultCount}곡)`,
      value: 'default',
    });

    // 3. 사용자 폴더들
    for (const f of browserPlaylistFolders) {
      const c = folderCounts[f.id] || 0;
      options.push({
        label: `${f.name} (${c}곡)`,
        value: f.id,
      });
    }

    showActionSheet<string>({
      title: '재생목록 (플레이리스트) 선택',
      cancelLabel: '취소',
      options,
      onSelect: (selectedId) => {
        Haptics.selectionAsync().catch(() => {});
        setIsQueueEditing(false);
        setBrowsingFolderId(selectedId);
      },
    });
  }, [queueItems.length, folderCounts, browserPlaylistFolders]);

  // 대기열 아이템 터치 시 재생 처리
  const handlePlayEffectiveItem = useCallback(
    (index: number) => {
      if (isBrowsingOtherFolder) {
        // ⭐️ 핵심: 바뀐 플레이리스트 안에서 곡을 선택했을 때만 비로소 기존 큐를 교체하고 재생 시작!
        const targetItem = browsingSourceItems[index];
        if (targetItem && onPlayBrowserPlaylistItem) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          onPlayBrowserPlaylistItem(targetItem, index, browsingSourceItems);
          setBrowsingFolderId('current');
        }
      } else {
        onPlayQueueItem?.(index);
      }
    },
    [isBrowsingOtherFolder, browsingSourceItems, onPlayBrowserPlaylistItem, onPlayQueueItem]
  );

  // ── 북마크 문장 상태 & 스토리지 구독 ──
  const [storedBookmarks, setStoredBookmarks] = useState<SentenceBookmark[]>(
    propSentenceBookmarks ?? []
  );
  const [isBmEditing, setIsBmEditing] = useState(false);

  useEffect(() => {
    if (propSentenceBookmarks) {
      setStoredBookmarks(propSentenceBookmarks);
    }
  }, [propSentenceBookmarks]);

  useEffect(() => {
    if (!visible) return;
    let mounted = true;
    StorageService.getSentenceBookmarks()
      .then((list) => {
        if (mounted && Array.isArray(list)) {
          setStoredBookmarks(list);
        }
      })
      .catch(() => {});
    const unsub = StorageService.addSentenceBookmarksListener((list) => {
      if (mounted) {
        setStoredBookmarks(list);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [visible]);

  const targetMediaIds = useMemo(() => {
    const set = new Set<string>();
    if (currentVideoId) set.add(currentVideoId);
    if (currentVideoIds) {
      for (const id of currentVideoIds) {
        if (id) set.add(id);
      }
    }
    return set;
  }, [currentVideoId, currentVideoIds]);

  const effectiveBookmarks = useMemo(() => {
    const source = propSentenceBookmarks ?? storedBookmarks;
    if (targetMediaIds.size === 0) return [];
    return source.filter((bm) => Boolean(bm.videoId && targetMediaIds.has(bm.videoId)));
  }, [propSentenceBookmarks, storedBookmarks, targetMediaIds]);

  const handleRemoveBookmarkAction = useCallback(
    (id: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (onRemoveSentenceBookmark) {
        onRemoveSentenceBookmark(id);
      } else {
        StorageService.removeSentenceBookmark(id)
          .then(setStoredBookmarks)
          .catch(() => {});
      }
      if (effectiveBookmarks.length <= 1) {
        setIsBmEditing(false);
      }
    },
    [onRemoveSentenceBookmark, effectiveBookmarks.length]
  );

  // ── AB 루프 상태 & 편집 상태 ──
  const [storedLoops, setStoredLoops] = useState<SavedLoop[]>(propSavedLoops ?? []);
  const [isAbEditing, setIsAbEditing] = useState(false);

  useEffect(() => {
    if (propSavedLoops) {
      setStoredLoops(propSavedLoops);
    }
  }, [propSavedLoops]);

  useEffect(() => {
    if (!visible || propSavedLoops) return;
    let mounted = true;
    StorageService.getSavedLoops()
      .then((list) => {
        if (mounted && Array.isArray(list)) {
          setStoredLoops(list);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [visible, propSavedLoops]);

  const effectiveAbLoops = useMemo(() => {
    const source = propSavedLoops ?? storedLoops;
    if (targetMediaIds.size === 0) return [];
    return source
      .filter((loop) => Boolean(loop.videoId && targetMediaIds.has(loop.videoId)))
      .sort((a, b) => (a.start - b.start) || (a.end - b.end) || (a.id - b.id));
  }, [propSavedLoops, storedLoops, targetMediaIds]);

  // 모달이 열리거나 닫힐 때 항상 기본 탭(defaultTab -> 'bookmarks') 및 편집/스크롤 상태 초기화
  useEffect(() => {
    setActiveTab(resolvedDefaultTab === 'trackmarks' ? 'abLoops' : resolvedDefaultTab);
    setIsBmEditing(false);
    setIsQueueEditing(false);
    setIsAbEditing(false);
    if (visible) {
      bookmarksScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [visible, resolvedDefaultTab]);

  // ⭐️ 트랙마크(챕터) 갯수 비동기 로드
  useEffect(() => {
    if (!visible) return;
    let mounted = true;
    StorageService.getTrackmarks().then((list) => {
      if (!mounted || !Array.isArray(list)) return;
      const counts: Record<string, number> = {};
      for (const t of list) {
        if (t.videoId) counts[t.videoId] = (counts[t.videoId] || 0) + 1;
      }
      setTrackmarksMap(counts);
    }).catch(() => {});
    return () => { mounted = false; };
  }, [visible]);

  const handleSheetClose = useCallback(() => {
    setIsBmEditing(false);
    setIsQueueEditing(false);
    setIsAbEditing(false);
    onClose();
  }, [onClose]);

  // ⭐️ 자유 드래그 크기 조절 & 30% 닫힘 팬 훅
  const { heightAnim, dragTranslateY, panResponder, handleClose } = usePlaylistSheetPan({
    visible,
    onClose: handleSheetClose,
  });

  // ⭐️ 롱프레스 배속 오버라이드 (0.8x / 1.5x / 2.0x)
  const originalSpeedRef = useRef<number>(speed);
  const handlePlayBtnLongPress = useCallback(() => {
    originalSpeedRef.current = speed;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onSetSpeed?.(0.8);
  }, [speed, onSetSpeed]);

  const handlePlayBtnPressOut = useCallback(() => {
    onSetSpeed?.(originalSpeedRef.current);
  }, [onSetSpeed]);

  // ── 재생목록 핸들러 (이전/이후 곡 유무와 무관하게 항상 동작) ──
  const handlePlayPreviousTrack = useCallback(() => {
    if (queueItems.length > 0 && onPlayQueueItem) {
      if (queueCurrentIndex > 0) {
        onPlayQueueItem(queueCurrentIndex - 1);
      } else {
        onPlayQueueItem(queueItems.length - 1);
      }
    } else if (onSeek) {
      onSeek(0);
    }
  }, [queueCurrentIndex, queueItems.length, onPlayQueueItem, onSeek]);

  const handlePlayNextTrack = useCallback(() => {
    if (queueItems.length > 0 && onPlayQueueItem) {
      if (queueCurrentIndex < queueItems.length - 1) {
        onPlayQueueItem(queueCurrentIndex + 1);
      } else {
        onPlayQueueItem(0);
      }
    } else if (onSeek) {
      onSeek(0);
    }
  }, [queueCurrentIndex, queueItems.length, onPlayQueueItem, onSeek]);

  const handlePrevStepLongPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    handlePlayPreviousTrack();
  }, [handlePlayPreviousTrack]);

  const handleNextStepLongPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    handlePlayNextTrack();
  }, [handlePlayNextTrack]);

  const handleRemoveQueueItemAction = useCallback((idx: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onRemoveQueueItem?.(idx);
    if (queueItems.length <= 1) setIsQueueEditing(false);
  }, [onRemoveQueueItem, queueItems.length]);

  const handleMoveQueueItemAction = useCallback((idx: number, dir: -1 | 1) => {
    onMoveQueueItem?.(idx, dir);
  }, [onMoveQueueItem]);

  const handleConfirmClearQueue = useCallback(() => {
    if (queueItems.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onClearQueue?.();
    setIsQueueEditing(false);
    handleClose();
  }, [queueItems.length, onClearQueue, handleClose]);

  // ── AB 루프 삭제 핸들러 ──
  const handleDeleteAbLoopAction = useCallback((id: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (onRemoveSavedLoop) {
      onRemoveSavedLoop(id);
    } else {
      StorageService.removeLoop(id).then(setStoredLoops).catch(() => {});
    }
    if (effectiveAbLoops.length <= 1) {
      setIsAbEditing(false);
    }
  }, [onRemoveSavedLoop, effectiveAbLoops.length]);

  const handleConfirmClearAbLoops = useCallback(() => {
    if (effectiveAbLoops.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const ids = effectiveAbLoops.map((l) => l.id);
    if (onClearSavedLoops) {
      onClearSavedLoops(ids);
    } else {
      StorageService.removeLoops(ids).then(setStoredLoops).catch(() => {});
    }
    setIsAbEditing(false);
  }, [effectiveAbLoops, onClearSavedLoops]);

  if (!visible) return null;

  const isQueueActive = queueItems.length > 0 && queueCurrentIndex >= 0;
  const isEditing =
    activeTab === 'bookmarks'
      ? isBmEditing
      : activeTab === 'queue'
      ? isQueueEditing && !isBrowsingOtherFolder
      : isAbEditing;
  const canEdit =
    activeTab === 'bookmarks'
      ? effectiveBookmarks.length > 0
      : activeTab === 'queue'
      ? !isBrowsingOtherFolder && isQueueActive && queueItems.length > 0
      : effectiveAbLoops.length > 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleClose}
      supportedOrientations={ALL_MODAL_ORIENTATIONS}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <Animated.View style={{ width: '100%', transform: [{ translateY: dragTranslateY }] }}>
          <Animated.View
            style={[
              styles.sheet,
              {
                backgroundColor: HUB_TOKENS.sheetBg,
                borderColor: HUB_TOKENS.sheetBorder,
                height: heightAnim,
                paddingBottom: onTogglePlay ? 0 : Math.max(insets.bottom, 12),
              },
            ]}
          >
            {/* 1. 상단 그랩 바 (Grabber) - 중앙 영역 한정 드래그 핸들 */}
            <View
              style={styles.grabberWrap}
              {...panResponder.panHandlers}
              hitSlop={{ top: 12, bottom: 4, left: 16, right: 16 }}
            >
              <View style={[styles.grabber, { backgroundColor: HUB_TOKENS.dragPill }]} />
            </View>

            {/* 2. 세그먼트 헤더 ([ 북마크 문장 | 목록 | AB 루프 ]) */}
            <PlayerQueueTrackmarkHeader
              activeTab={activeTab}
              onTabChange={(tab) => {
                setIsBmEditing(false);
                setIsQueueEditing(false);
                setIsAbEditing(false);
                setActiveTab(tab);
              }}
              bookmarkCount={effectiveBookmarks.length}
              queueCount={queueItems.length}
              abLoopCount={effectiveAbLoops.length}
              isEditing={isEditing}
              canEdit={canEdit}
              onClose={handleClose}
              onToggleEditing={() => {
                if (activeTab === 'bookmarks') {
                  setIsBmEditing((prev) => !prev);
                } else if (activeTab === 'queue') {
                  setIsQueueEditing((prev) => !prev);
                } else {
                  setIsAbEditing((prev) => !prev);
                }
              }}
              tokens={HUB_TOKENS}
            />

            {/* 3. 본문 영역 */}
            <View style={{ flex: 1 }}>
              {activeTab === 'bookmarks' ? (
                <View style={styles.contentContainer}>
                  {isBmEditing && effectiveBookmarks.length > 0 && (
                    <View style={styles.selectionBar}>
                      <Text style={[styles.editBarInfoText, { color: HUB_TOKENS.textSecondary }]}>
                        {`북마크 문장 ${effectiveBookmarks.length}개`}
                      </Text>
                    </View>
                  )}
                  <ScrollView
                    ref={bookmarksScrollRef}
                    style={{ flex: 1 }}
                    contentContainerStyle={{
                      flexGrow: 1,
                      paddingBottom: onTogglePlay ? 16 : 12,
                    }}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                  >
                    <BookmarkedSentencesWidget
                      bookmarks={effectiveBookmarks}
                      onPressBookmark={(bm) => {
                        onPlayBookmark?.(bm);
                      }}
                      onRemoveBookmark={handleRemoveBookmarkAction}
                      variant="modal"
                      isEditing={isBmEditing}
                      showHeader={false}
                    />
                  </ScrollView>
                </View>
              ) : activeTab === 'queue' ? (
                <>
                  {/* ⭐️ 폴더식 플레이리스트 스위처 바 */}
                  <View style={styles.queueFolderBar}>
                    <TouchableOpacity
                      style={styles.queueFolderPill}
                      onPress={handleOpenFolderPicker}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`플레이리스트 변경: 현재 ${currentFolderName}`}
                    >
                      <Ionicons
                        name={isBrowsingOtherFolder ? 'folder-open' : 'list'}
                        size={14}
                        color={isBrowsingOtherFolder ? '#38bdf8' : '#ffffff'}
                      />
                      <Text style={styles.queueFolderTitle} numberOfLines={1}>
                        {currentFolderName}
                      </Text>
                      <Text style={styles.queueFolderCountBadge}>
                        ({effectiveQueueItems.length}곡)
                      </Text>
                      <Ionicons name="chevron-down" size={13} color="rgba(255, 255, 255, 0.5)" />
                    </TouchableOpacity>

                    {isBrowsingOtherFolder ? (
                      <TouchableOpacity
                        style={styles.queueReturnChip}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setBrowsingFolderId('current');
                        }}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        activeOpacity={0.7}
                        accessibilityLabel="현재 재생 큐로 복귀"
                      >
                        <Ionicons name="arrow-undo-outline" size={13} color="#38bdf8" />
                        <Text style={styles.queueReturnText}>현재 큐로 복귀</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {/* ⭐️ 둘러보기 중일 때 상단 안내 바 */}
                  {isBrowsingOtherFolder && (
                    <View style={styles.browsingNoticeBanner}>
                      <Ionicons name="information-circle-outline" size={15} color="#38bdf8" />
                      <Text style={styles.browsingNoticeText} numberOfLines={1}>
                        곡을 터치하면 이 플레이리스트로 대기열이 교체됩니다
                      </Text>
                    </View>
                  )}

                  {isQueueEditing && !isBrowsingOtherFolder && queueItems.length > 0 && (
                    <PlayerPlaylistQueueEditBar
                      totalCount={queueItems.length}
                      onClearAll={handleConfirmClearQueue}
                      tokens={HUB_TOKENS as any}
                    />
                  )}

                  {effectiveQueueItems.length > 0 ? (
                    <PlayerPlaylistQueueList
                      items={effectiveQueueItems}
                      currentIndex={effectiveCurrentIndex}
                      isEditing={isQueueEditing && !isBrowsingOtherFolder}
                      trackmarksMap={trackmarksMap}
                      onPlayItem={handlePlayEffectiveItem}
                      onRemoveItem={handleRemoveQueueItemAction}
                      onMoveItem={handleMoveQueueItemAction}
                      colors={colors}
                      hasMiniControls={Boolean(onTogglePlay)}
                    />
                  ) : (
                    <View style={styles.emptyContainer}>
                      <Ionicons
                        name={isBrowsingOtherFolder ? 'folder-open-outline' : 'list-outline'}
                        size={36}
                        color={HUB_TOKENS.textMuted}
                        style={{ marginBottom: 8 }}
                      />
                      <Text style={[styles.emptyText, { color: HUB_TOKENS.textSecondary }]}>
                        {isBrowsingOtherFolder
                          ? '이 플레이리스트에 담긴 영상이 없습니다.'
                          : `재생 대기열이 비어 있습니다.\n웹 플레이리스트나 보관함에서 곡을 재생해보세요.`}
                      </Text>
                    </View>
                  )}
                </>
              ) : (
                <PlayerTrackmarkTabContent
                  abLoops={effectiveAbLoops}
                  isAbActive={isAbActive}
                  pointA={pointA}
                  pointB={pointB}
                  isEditing={isAbEditing}
                  onSelectAbLoop={(loop) => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                    onToggleTrackmarkAbLoop?.(loop.start, loop.end);
                  }}
                  onDeleteAbLoop={handleDeleteAbLoopAction}
                  onClearAll={handleConfirmClearAbLoops}
                  tokens={HUB_TOKENS}
                />
              )}
            </View>

            {/* 4. 하단 간이 재생 컨트롤러 */}
            {onTogglePlay && (
              <PlayerPlaylistMiniControls
                currentIndex={queueCurrentIndex}
                totalCount={queueItems.length}
                currentTime={currentTime}
                duration={duration}
                isPlaying={isPlaying}
                onTogglePlay={onTogglePlay}
                onSeek={onSeek ?? (() => {})}
                onPrevSectionOrStart={onPrevSectionOrStart ?? (() => {})}
                onNextSentence={onNextSentence ?? (() => {})}
                onPlayPreviousTrack={handlePlayPreviousTrack}
                onPlayNextTrack={handlePlayNextTrack}
                onPrevStepLongPress={handlePrevStepLongPress}
                onNextStepLongPress={handleNextStepLongPress}
                onPlayBtnLongPress={onSetSpeed ? handlePlayBtnLongPress : undefined}
                onPlayBtnPressOut={onSetSpeed ? handlePlayBtnPressOut : undefined}
                loopMode={loopMode}
                onCycleLoopMode={onCycleLoopMode}
                repeatMode={repeatMode}
                onToggleRepeat={onToggleRepeat}
                hasSegments={hasSegments}
                mediaSeekSeconds={mediaSeekSeconds}
              />
            )}
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
});

PlayerQueueTrackmarkModal.displayName = 'PlayerQueueTrackmarkModal';
