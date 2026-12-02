import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  Download,
  Folder,
  FolderPlus,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import { FolderManageModal, type FolderManageModalState } from '../../components/FolderManageModal';
import { usePlayer } from '../../context/PlayerContext';
import { useTheme } from '../../context/ThemeContext';
import { DownloadedEpisode, getSubscriptions } from '../../db/storage';
import { DownloadQueueItem } from '../../services/downloadService';
import { FONTS, HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import type { StackParamList } from '../../types/navigation';
import type { PodcastChannel, PodcastEpisode } from '../../types/podcast';
import { SwipeableLibraryRow } from '../bookmarks/components/SwipeableLibraryRow';
import { ChannelDownloadRow } from './components/ChannelDownloadRow';
import { TempAudioCacheSection } from './components/TempAudioCacheSection';
import { DOWNLOAD_SORT_LABELS, DOWNLOAD_SORT_OPTIONS, useLibraryDownloads } from './hooks/useLibraryDownloads';
import { formatApplePodcastDate } from './utils/libraryDates';

type ChannelEpisodeEntry =
  | { kind: 'queue'; key: string; item: DownloadQueueItem }
  | { kind: 'saved'; key: string; item: DownloadedEpisode };

function buildSubsByTitle(): Map<string, PodcastChannel> {
  const map = new Map<string, PodcastChannel>();
  for (const sub of getSubscriptions()) {
    if (sub.title && !map.has(sub.title)) map.set(sub.title, sub);
  }
  return map;
}

function toPodcastEpisode(
  saved: DownloadedEpisode,
  subsByTitle: Map<string, PodcastChannel>
): { episode: PodcastEpisode; channel?: PodcastChannel } {
  const subMatch = subsByTitle.get(saved.channelTitle);
  return {
    episode: {
      id: saved.episodeId,
      channelId: subMatch?.id || '',
      channelTitle: saved.channelTitle,
      title: saved.title,
      description: '',
      audioUrl: saved.audioUrl,
      artworkUrl: saved.artworkUrl,
      durationSec: saved.durationSec,
      publishedAt: saved.publishedAt || '',
      episodeNumber: saved.episodeNumber,
    },
    channel: subMatch,
  };
}

function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function LibraryDownloadsScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<StackParamList>>();
  const route = useRoute<RouteProp<StackParamList, 'LibraryDownloads'>>();
  const activeChannelTitle = route.params?.folderName ?? route.params?.channelTitle;
  const { playEpisode, playQueue, currentEpisode } = usePlayer();
  const [modalState, setModalState] = useState<FolderManageModalState | null>(null);
  const openCreateFolderModal = useCallback(() => setModalState({ mode: 'create' }), []);

  const {
    downloads,
    allFolderNames,
    webStorageEstimate,
    tempCachedItems,
    promotingTempIds,
    sortOrder,
    applySortOrder,
    activeQueueItems,
    channelGroups,
    activeGroup,
    selectMenuActionLabel,
    totalCount,
    selectMode,
    setSelectMode,
    selectedIds,
    setSelectedIds,
    selectedSavedItems,
    isSelectionActive,
    isAllSelected,
    menuVisible,
    setMenuVisible,
    isPaused,
    pauseQueue,
    resumeQueue,
    cancelItem,
    retryItem,
    retryAllFailed,
    toggleSelect,
    toggleSelectChannel,
    toggleSelectAll,
    handleDeleteChannelFolder,
    createFolder,
    renameFolder,
    moveSelectedToFolder,
    exportSelectedToDevice,
    exportFolderToDevice,
    deleteSelectedItems,
    deleteSingleSavedEpisode,
    promoteTempItem,
    promoteAllTempItems,
    deleteTempItem,
    clearAllTempItems,
    openSelectOrSortMenu,
  } = useLibraryDownloads(activeChannelTitle, { onRequestCreateFolder: openCreateFolderModal });

  const channelEntries = useMemo<ChannelEpisodeEntry[]>(() => {
    if (!activeGroup) return [];
    return [
      ...activeGroup.queueItems.map((item) => ({ kind: 'queue' as const, key: `q_${item.episode.id}`, item })),
      ...activeGroup.savedItems.map((item) => ({ kind: 'saved' as const, key: `s_${item.episodeId}`, item })),
    ];
  }, [activeGroup]);

  const relevantQueueItems = activeChannelTitle ? activeGroup?.queueItems ?? [] : activeQueueItems;
  const relevantQueueCount = relevantQueueItems.length;
  const failedCount = relevantQueueItems.filter((q) => q.status === 'failed').length;
  const hasPausableOrResumableQueue = relevantQueueItems.some(
    (q) => q.status === 'queued' || q.status === 'downloading' || q.status === 'paused'
  );

  const savedItemsForPlay = useMemo(() => {
    if (activeChannelTitle) return activeGroup?.savedItems ?? [];
    return channelGroups.flatMap((g) => g.savedItems);
  }, [activeChannelTitle, activeGroup, channelGroups]);

  const handlePlaySavedList = useCallback(
    (startIndex: number, ignoreChannelContinuousSetting: boolean) => {
      if (savedItemsForPlay.length === 0) return;
      const subsByTitle = buildSubsByTitle();
      const mapped = savedItemsForPlay.map((item) => toPodcastEpisode(item, subsByTitle));
      const safeIndex = Math.max(0, Math.min(mapped.length - 1, startIndex));
      void playQueue(
        mapped.map((m) => m.episode),
        safeIndex,
        mapped[safeIndex]?.channel,
        ignoreChannelContinuousSetting ? { ignoreChannelContinuousSetting: true } : undefined
      );
    },
    [playQueue, savedItemsForPlay]
  );

  const webStorageSubtitle =
    Platform.OS === 'web' && !activeChannelTitle && webStorageEstimate && webStorageEstimate.usageBytes > 0
      ? ` · 웹 저장소 ${formatStorageBytes(webStorageEstimate.usageBytes)} 사용`
      : '';

  return (
    <View style={[styles.root, { backgroundColor: colors.bgPrimary }]}>
      {/* Navigation Bar */}
      <View style={styles.navBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={HIT_SLOP_44}
          style={styles.backButton}
          accessibilityLabel={activeChannelTitle ? '다운로드됨으로 돌아가기' : '뒤로가기'}
        >
          <ChevronLeft size={28} color={colors.brandAccent} />
          {activeChannelTitle ? (
            <Text style={[styles.backLabel, { color: colors.brandAccent }]}>다운로드됨</Text>
          ) : null}
        </Pressable>

        <View style={styles.navRightActions}>
          {hasPausableOrResumableQueue ? (
            <Pressable
              onPress={() => (isPaused ? void resumeQueue() : void pauseQueue())}
              hitSlop={HIT_SLOP_44}
              style={[styles.queueToggleBtn, { backgroundColor: colors.bgGrouped }]}
            >
              {isPaused ? (
                <Play size={13} color={colors.textPrimary} fill={colors.textPrimary} />
              ) : (
                <Pause size={13} color={colors.textPrimary} fill={colors.textPrimary} />
              )}
              <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600', marginLeft: 4 }]}>
                {isPaused ? '재개' : '일시정지'}
              </Text>
            </Pressable>
          ) : null}

          {!activeChannelTitle && !isSelectionActive ? (
            <Pressable
              onPress={openCreateFolderModal}
              hitSlop={HIT_SLOP_44}
              style={[styles.newFolderNavBtn, { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle }]}
              accessibilityRole="button"
              accessibilityLabel="새 폴더 만들기"
            >
              <FolderPlus size={14} color={colors.brandAccent} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.brandAccent, fontWeight: '700' }]}>새 폴더</Text>
            </Pressable>
          ) : null}

          {totalCount > 0 ? (
            <Pressable
              onPress={openSelectOrSortMenu}
              hitSlop={HIT_SLOP_44}
              style={styles.selectToggleBtn}
              accessibilityLabel={selectMode ? '선택 완료' : '선택 및 정렬'}
            >
              <Text style={[styles.selectToggleText, { color: colors.brandAccent }, selectMode && { fontWeight: '700' }]}>
                {selectMode ? '완료' : '선택'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Screen Title */}
      <View style={styles.titleHeader}>
        <Text
          style={[activeChannelTitle ? TYPOGRAPHY.title1 : TYPOGRAPHY.largeTitle, styles.titleText, { color: colors.textPrimary }]}
          numberOfLines={2}
        >
          {activeChannelTitle || '다운로드됨'}
        </Text>
        <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
          {activeChannelTitle ? (
            <>
              {activeGroup?.savedItems.length ?? 0}개 에피소드 오프라인 저장됨
              {relevantQueueCount > 0 ? ` (${relevantQueueCount}개 다운로드 중)` : ''}
              {totalCount > 0 ? ` · ${DOWNLOAD_SORT_LABELS[sortOrder]}` : ''}
            </>
          ) : (
            <>
              총 {downloads.length}개 에피소드 · {channelGroups.length}개 폴더
              {activeQueueItems.length > 0 ? ` (${activeQueueItems.length}개 다운로드 중)` : ''}
              {tempCachedItems.length > 0 ? ` · 임시 캐시 ${tempCachedItems.length}개` : ''}
              {totalCount > 0 ? ` · ${DOWNLOAD_SORT_LABELS[sortOrder]}` : ''}
              {webStorageSubtitle}
            </>
          )}
        </Text>

        {!isSelectionActive && (savedItemsForPlay.length > 0 || failedCount > 0 || Boolean(activeChannelTitle && activeGroup)) ? (
          <View style={styles.titleActionsRow}>
            {savedItemsForPlay.length > 0 ? (
              <Pressable
                onPress={() => handlePlaySavedList(0, true)}
                hitSlop={HIT_SLOP_44}
                style={({ pressed }) => [styles.playAllBtn, { backgroundColor: colors.brandAccent }, pressed && { opacity: 0.85 }]}
                accessibilityRole="button"
                accessibilityLabel="전체 재생"
              >
                <Play size={14} color="#FFFFFF" fill="#FFFFFF" />
                <Text style={styles.playAllText}>
                  {activeChannelTitle ? `전체 재생 (${savedItemsForPlay.length})` : `전체 순차 재생 (${savedItemsForPlay.length})`}
                </Text>
              </Pressable>
            ) : null}

            {activeChannelTitle && activeGroup ? (
              <Pressable
                onPress={() => setModalState({ mode: 'rename', currentName: activeChannelTitle })}
                hitSlop={HIT_SLOP_44}
                style={({ pressed }) => [
                  styles.secondaryActionBtn,
                  { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
                  pressed && { opacity: 0.8 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="폴더 이름 변경"
              >
                <Pencil size={13} color={colors.textPrimary} />
                <Text style={[styles.secondaryActionText, { color: colors.textPrimary }]}>폴더 이름 변경</Text>
              </Pressable>
            ) : null}

            {activeChannelTitle && activeGroup && savedItemsForPlay.length > 0 ? (
              <Pressable
                onPress={() =>
                  setModalState({
                    mode: 'export',
                    episodeCount: savedItemsForPlay.length,
                    selectedQueueCount: relevantQueueCount,
                    targetLabel: activeChannelTitle,
                    folderName: activeChannelTitle,
                  })
                }
                hitSlop={HIT_SLOP_44}
                style={({ pressed }) => [
                  styles.secondaryActionBtn,
                  { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
                  pressed && { opacity: 0.8 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="기기 폴더로 내보내기"
              >
                <Download size={13} color={colors.brandAccent} />
                <Text style={[styles.secondaryActionText, { color: colors.brandAccent }]}>기기 폴더로 내보내기</Text>
              </Pressable>
            ) : null}

            {failedCount > 0 ? (
              <Pressable
                onPress={() => retryAllFailed(activeChannelTitle)}
                hitSlop={HIT_SLOP_44}
                style={({ pressed }) => [styles.playAllBtn, { backgroundColor: '#EF4444' }, pressed && { opacity: 0.85 }]}
                accessibilityRole="button"
                accessibilityLabel={`실패 ${failedCount}개 모두 재시도`}
              >
                <RotateCcw size={14} color="#FFFFFF" />
                <Text style={styles.playAllText}>실패 {failedCount}개 재시도</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Select Mode Sub-bar */}
      {isSelectionActive ? (
        <View style={[styles.selectSubBar, { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle }]}>
          <Pressable onPress={toggleSelectAll} hitSlop={HIT_SLOP_44}>
            <Text style={[TYPOGRAPHY.subhead, { color: colors.brandAccent, fontWeight: '600' }]}>
              {isAllSelected ? '선택 해제' : '전체 선택'}
            </Text>
          </Pressable>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
            {selectedIds.size}개 선택됨
          </Text>
        </View>
      ) : null}

      {/* Main List: Top-level Folder List OR Drill-down Episode List */}
      {activeChannelTitle ? (
        !activeGroup ? (
          <View style={styles.empty}>
            <Folder size={36} color={colors.textSecondary} />
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, textAlign: 'center' }]}>
              이 폴더의 모든 항목이 이동되었거나 삭제되었습니다
            </Text>
            <Pressable
              onPress={() => navigation.goBack()}
              style={[styles.playAllBtn, { backgroundColor: colors.brandAccent, marginTop: 4 }]}
              accessibilityRole="button"
              accessibilityLabel="폴더 목록으로 돌아가기"
            >
              <Text style={styles.playAllText}>폴더 목록으로 돌아가기</Text>
            </Pressable>
          </View>
        ) : channelEntries.length === 0 ? (
          <View style={styles.empty}>
            <Folder size={36} color={colors.textSecondary} />
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
              이 폴더에 저장된 에피소드가 없습니다
            </Text>
            <Text style={[TYPOGRAPHY.footnote, { color: colors.textSecondary, textAlign: 'center' }]}>
              다른 폴더에서 에피소드를 선택해 이 폴더로 이동할 수 있습니다.
            </Text>
          </View>
        ) : (
          <FlatList
            data={channelEntries}
            keyExtractor={(entry) => entry.key}
            contentContainerStyle={[styles.list, isSelectionActive && selectedIds.size > 0 && { paddingBottom: 190 }]}
            renderItem={({ item: entry }) => {
              if (entry.kind === 'queue') {
                const qItem = entry.item;
                const ep = qItem.episode;
                return (
                  <SwipeableLibraryRow
                    id={ep.id}
                    title={ep.title ?? ''}
                    artworkUrl={ep.artworkUrl}
                    durationSec={ep.durationSec}
                    downloadState={{
                      status: qItem.status,
                      progress: qItem.progress,
                      bytesWritten: qItem.bytesWritten,
                      totalBytes: qItem.totalBytes,
                      speedBps: qItem.speedBps,
                      error: qItem.error,
                    }}
                    selectMode={isSelectionActive}
                    isSelected={selectedIds.has(ep.id)}
                    onPress={() => {
                      if (isSelectionActive) toggleSelect(ep.id);
                      else if (qItem.status === 'failed') retryItem(ep.id);
                      else if (qItem.status === 'downloading') void pauseQueue();
                      else if (qItem.status === 'paused') void resumeQueue();
                    }}
                    onDelete={() => cancelItem(ep.id)}
                  />
                );
              }

              const saved = entry.item;
              const dateLabel = formatApplePodcastDate(saved.publishedAt);
              const badgeParts = [dateLabel, saved.archivedFromFeed ? '피드 종료' : ''].filter(Boolean);

              return (
                <SwipeableLibraryRow
                  id={saved.episodeId}
                  title={saved.title ?? ''}
                  artworkUrl={saved.artworkUrl}
                  durationSec={saved.durationSec}
                  badgeText={badgeParts.length > 0 ? badgeParts.join(' · ') : undefined}
                  selectMode={isSelectionActive}
                  isSelected={selectedIds.has(saved.episodeId)}
                  onPress={() => {
                    if (isSelectionActive) {
                      toggleSelect(saved.episodeId);
                    } else {
                      const idx = savedItemsForPlay.findIndex((item) => item.episodeId === saved.episodeId);
                      handlePlaySavedList(idx >= 0 ? idx : 0, false);
                    }
                  }}
                  onDelete={() =>
                    setModalState({
                      mode: 'confirm',
                      title: '다운로드 삭제',
                      message: `"${saved.title}" 오프라인 오디오 파일을 삭제하시겠습니까?`,
                      confirmLabel: '삭제',
                      destructive: true,
                      onConfirm: () => deleteSingleSavedEpisode(saved.episodeId),
                    })
                  }
                />
              );
            }}
          />
        )
      ) : channelGroups.length === 0 && tempCachedItems.length === 0 ? (
        <View style={styles.empty}>
          <Download size={36} color={colors.textSecondary} />
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            다운로드 중이거나 저장된 에피소드가 없습니다
          </Text>
        </View>
      ) : (
        <FlatList
          data={channelGroups}
          keyExtractor={(group) => group.channelTitle}
          contentContainerStyle={[styles.list, isSelectionActive && selectedIds.size > 0 && { paddingBottom: 190 }]}
          ListEmptyComponent={
            <View style={{ paddingVertical: 16, alignItems: 'center' }}>
              <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
                영구 저장된 다운로드 폴더가 아직 없습니다
              </Text>
            </View>
          }
          ListFooterComponent={
            tempCachedItems.length > 0 ? (
              <TempAudioCacheSection
                items={tempCachedItems}
                promotingIds={promotingTempIds}
                formatBytes={formatStorageBytes}
                onPlayItem={(item) => {
                  const subMatch = buildSubsByTitle().get(item.episode.channelTitle);
                  void playEpisode(item.episode, undefined, subMatch);
                }}
                onPromoteItem={(item) => {
                  void promoteTempItem(item);
                }}
                onPromoteAll={() => {
                  void promoteAllTempItems();
                }}
                onDeleteItem={(item) => deleteTempItem(item)}
                onRequestClearAll={() =>
                  setModalState({
                    mode: 'confirm',
                    title: '임시 캐시 비우기',
                    message: `받아쓰기 중 저장된 임시 오디오 ${tempCachedItems.length}개를 삭제하시겠습니까?\n(생성된 자막은 유지되며, 영구 다운로드된 파일은 삭제되지 않습니다.)`,
                    confirmLabel: '모두 비우기',
                    destructive: true,
                    onConfirm: () => {
                      void clearAllTempItems();
                    },
                  })
                }
              />
            ) : undefined
          }
          renderItem={({ item: group }) => {
            const groupIds = [
              ...group.queueItems.map((q) => q.episode.id),
              ...group.savedItems.map((s) => s.episodeId),
            ];
            const isGroupSelected = groupIds.length > 0 && groupIds.every((id) => selectedIds.has(id));

            return (
              <ChannelDownloadRow
                group={group}
                selectMode={isSelectionActive}
                isSelected={isGroupSelected}
                onPress={() => {
                  if (isSelectionActive) {
                    toggleSelectChannel(group);
                  } else {
                    navigation.push('LibraryDownloads', {
                      channelTitle: group.channelTitle,
                      folderName: group.channelTitle,
                    });
                  }
                }}
                onDeleteChannel={handleDeleteChannelFolder}
                onRequestDeleteChannel={(targetGroup) => {
                  const groupCount = targetGroup.queueItems.length + targetGroup.savedItems.length;
                  const label = targetGroup.channelTitle || '선택한 폴더';
                  setModalState({
                    mode: 'confirm',
                    title: '폴더 삭제',
                    message:
                      groupCount > 0
                        ? `"${label}"의 모든 다운로드 파일 및 대기열을 삭제하시겠습니까?\n(총 ${groupCount}개)`
                        : `"${label}" 빈 폴더를 삭제하시겠습니까?`,
                    confirmLabel: groupCount > 0 ? '전체 삭제' : '삭제',
                    destructive: true,
                    onConfirm: () => handleDeleteChannelFolder(targetGroup.channelTitle),
                  });
                }}
              />
            );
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
          <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700' }]}>
            {selectedIds.size}개 선택됨
            {selectedSavedItems.length !== selectedIds.size ? ` (저장됨 ${selectedSavedItems.length}개)` : ''}
          </Text>

          <View style={styles.batchActionsRow}>
            <Pressable
              disabled={selectedSavedItems.length === 0}
              onPress={() =>
                setModalState({
                  mode: 'move',
                  selectedCount: selectedSavedItems.length,
                  currentFolder: activeChannelTitle,
                })
              }
              style={[
                styles.batchActionBtn,
                { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle, borderWidth: StyleSheet.hairlineWidth },
                selectedSavedItems.length === 0 && { opacity: 0.45 },
              ]}
            >
              <Folder size={14} color={colors.textPrimary} />
              <Text style={[styles.batchActionText, { color: colors.textPrimary }]}>폴더 이동</Text>
            </Pressable>

            <Pressable
              disabled={selectedSavedItems.length === 0}
              onPress={() =>
                setModalState({
                  mode: 'export',
                  episodeCount: selectedSavedItems.length,
                  selectedQueueCount: Math.max(0, selectedIds.size - selectedSavedItems.length),
                  targetLabel: '선택한 에피소드',
                })
              }
              style={[
                styles.batchActionBtn,
                { backgroundColor: colors.brandAccent },
                selectedSavedItems.length === 0 && { opacity: 0.45 },
              ]}
            >
              <Download size={14} color="#FFFFFF" />
              <Text style={[styles.batchActionText, { color: '#FFFFFF' }]}>기기 저장</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                setModalState({
                  mode: 'confirm',
                  title: '다운로드 삭제 / 대기열 취소',
                  message: `선택한 ${selectedIds.size}개 항목을 오프라인 저장소에서 삭제하시겠습니까?`,
                  confirmLabel: '삭제',
                  destructive: true,
                  onConfirm: () => deleteSelectedItems(),
                })
              }
              style={[styles.batchActionBtn, { backgroundColor: '#EF4444' }]}
            >
              <Trash2 size={14} color="#FFFFFF" />
              <Text style={[styles.batchActionText, { color: '#FFFFFF' }]}>삭제</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Android & Web Select / Folder / Sort Bottom Sheet Modal */}
      <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
        <View style={styles.menuBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="메뉴 닫기"
          />
          <View
            style={[styles.menuSheet, { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle }]}
          >
            <Text style={[TYPOGRAPHY.caption, styles.menuTitle, { color: colors.textSecondary }]}>
              다운로드 목록 관리
            </Text>

            <Pressable
              onPress={() => {
                setMenuVisible(false);
                setSelectMode(true);
                setSelectedIds(new Set());
              }}
              style={[styles.menuRow, { borderBottomColor: colors.borderSubtle }]}
            >
              <CheckCircle2 size={18} color={colors.brandAccent} />
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary, flex: 1, fontWeight: '600' }]}>
                {selectMenuActionLabel}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setMenuVisible(false);
                openCreateFolderModal();
              }}
              style={[styles.menuRow, { borderBottomColor: colors.borderSubtle }]}
            >
              <FolderPlus size={18} color={colors.brandAccent} />
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary, flex: 1, fontWeight: '600' }]}>
                새 폴더 만들기
              </Text>
            </Pressable>

            {DOWNLOAD_SORT_OPTIONS.map((opt) => {
              const active = sortOrder === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    applySortOrder(opt.key);
                    setMenuVisible(false);
                  }}
                  style={[styles.menuRow, { borderBottomColor: colors.borderSubtle }]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.body,
                      { color: active ? colors.brandAccent : colors.textPrimary, fontWeight: active ? '700' : '400', flex: 1 },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  {active ? <Check size={18} color={colors.brandAccent} /> : null}
                </Pressable>
              );
            })}

            <Pressable
              onPress={() => setMenuVisible(false)}
              style={[styles.menuCancelBtn, { backgroundColor: colors.bgGrouped }]}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.textPrimary, fontWeight: '600' }]}>취소</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Cross-Platform Folder Create / Rename / Move / Export / Confirm Modal */}
      <FolderManageModal
        state={modalState}
        folders={allFolderNames}
        onClose={() => setModalState(null)}
        onCreateFolder={(name) => createFolder(name)}
        onRenameFolder={async (oldName, newName) => {
          await renameFolder(oldName, newName);
          if (activeChannelTitle === oldName) {
            navigation.setParams({ channelTitle: newName, folderName: newName });
          }
        }}
        onMoveToFolder={async (targetFolder) => moveSelectedToFolder(targetFolder)}
        onStartExport={async (mode, onProgress, signal) => {
          if (modalState?.mode === 'export' && modalState.folderName) {
            return exportFolderToDevice(modalState.folderName, mode, onProgress, signal);
          }
          return exportSelectedToDevice(mode, onProgress, signal);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 12 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginBottom: 4,
  },
  backButton: { flexDirection: 'row', alignItems: 'center', padding: 6 },
  backLabel: { fontSize: 16, fontWeight: '500', fontFamily: FONTS.medium, marginLeft: -2 },
  navRightActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  queueToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  newFolderNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  selectToggleBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  selectToggleText: { fontSize: 16, fontWeight: '500', fontFamily: FONTS.medium },
  titleHeader: { paddingHorizontal: SPACING.screenPadding, marginBottom: 12, gap: 2 },
  titleText: { fontWeight: '700' },
  titleActionsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
  },
  playAllText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', fontFamily: FONTS.bold },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  secondaryActionText: { fontSize: 13, fontWeight: '600', fontFamily: FONTS.semiBold },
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
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.screenPadding, gap: 10 },
  list: { paddingHorizontal: SPACING.screenPadding, paddingBottom: 140 },
  batchDock: {
    position: 'absolute',
    left: SPACING.screenPadding,
    right: SPACING.screenPadding,
    bottom: 60,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  batchActionsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  batchActionBtn: {
    flex: 1,
    minWidth: 88,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 9,
    gap: 5,
  },
  batchActionText: { fontWeight: '600', fontSize: 13, fontFamily: FONTS.semiBold },
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end', padding: SPACING.screenPadding },
  menuSheet: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    marginBottom: 12,
  },
  menuTitle: { textAlign: 'center', fontWeight: '600', marginBottom: 8 },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, gap: 10 },
  menuCancelBtn: { marginTop: 12, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
