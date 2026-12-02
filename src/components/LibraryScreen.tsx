import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ExportedFileItem, FolderItem, LocalPlaylist, HistoryItem, SentenceBookmark, Trackmark, VideoData, PlayerQueueState } from '../types';
import { shareExportedFile } from '../services/exportService';
import { useTheme } from '../theme';
import { findAutoMatchingSubtitle, isMatchingSubtitleName } from '../core/localMediaManager';
import { useMediaImporter } from '../hooks/useMediaImporter';
import {
  splitFileName,
} from './libraryUtils';
import { getStyles } from './LibraryScreen.styles';
import { LibraryPlaylistsView } from './library/LibraryPlaylistsView';
import { LibraryHeader, ExplorerViewMode } from './library/LibraryHeader';
import { LibraryExplorerTreeView } from './library/LibraryExplorerTreeView';
import { LibraryModals } from './library/LibraryModals';
import { useLibraryTreeState, ExplorerSortBy } from '../hooks/useLibraryTreeState';

export type { ExplorerViewMode, ExplorerSortBy };

export interface LibraryScreenProps {
  exportedFiles?: ExportedFileItem[];
  folders?: FolderItem[];
  localPlaylists?: LocalPlaylist[];
  currentVideo?: VideoData;
  localQueue?: PlayerQueueState | null;
  watchHistory?: HistoryItem[];
  bookmarks?: SentenceBookmark[];
  trackmarks?: Trackmark[];
  onDeleteExportedFile?: (id: string) => void;
  onDeleteExportedFiles?: (ids: string[]) => void;
  onUpdateExportedFile?: (file: ExportedFileItem) => void;
  onToggleFavoriteFile?: (fileId: string) => Promise<boolean>;
  onCreateFolder?: (name: string, parentId: string | null) => void;
  onUpdateFolder?: (id: string, updates: Partial<FolderItem>) => void;
  onDeleteFolder?: (id: string) => void;
  onMoveItems?: (fileIds: string[], folderIds: string[], targetFolderId: string | null) => void;
  onPlayLocalMedia?: (file: ExportedFileItem, subtitleFile?: ExportedFileItem, startAt?: number) => void;
  onPlayPlaylistQueue?: (files: ExportedFileItem[], startIndex?: number, playlistName?: string) => void;
  onCreatePlaylist?: (name: string, fileIds?: string[]) => Promise<LocalPlaylist | null>;
  onUpdatePlaylist?: (id: string, updates: Partial<LocalPlaylist>) => Promise<void>;
  onDeletePlaylist?: (id: string) => Promise<void>;
  onAddFilesToPlaylist?: (playlistId: string, fileIds: string[]) => Promise<void>;
  onRemoveFileFromPlaylist?: (playlistId: string, fileId: string) => Promise<void>;
  onReorderPlaylistFiles?: (playlistId: string, fileIds: string[]) => Promise<void>;
  onOpenSubtitle?: (file: ExportedFileItem) => void;
  onImportFiles?: (files: ExportedFileItem[]) => void | Promise<void>;
}

const STORAGE_KEY_LIBRARY_VIEW_MODE = '@loopy_library_view_mode';

export const SORT_OPTIONS: { id: ExplorerSortBy; label: string }[] = [
  { id: 'newest', label: '최신순' },
  { id: 'oldest', label: '오래된순' },
  { id: 'name', label: '이름순' },
  { id: 'size', label: '크기순' },
];

export const LibraryScreen = React.memo<LibraryScreenProps>(({
  exportedFiles = [],
  folders = [],
  localPlaylists = [],
  currentVideo,
  localQueue,
  watchHistory = [],
  bookmarks = [],
  trackmarks = [],
  onDeleteExportedFile,
  onDeleteExportedFiles,
  onUpdateExportedFile,
  onToggleFavoriteFile,
  onCreateFolder,
  onUpdateFolder,
  onDeleteFolder,
  onMoveItems,
  onPlayLocalMedia,
  onPlayPlaylistQueue,
  onCreatePlaylist,
  onUpdatePlaylist,
  onDeletePlaylist,
  onAddFilesToPlaylist,
  onRemoveFileFromPlaylist,
  onReorderPlaylistFiles,
  onOpenSubtitle,
  onImportFiles,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  const [activeLibraryTab, setActiveLibraryTab] = useState<'explorer' | 'playlists'>('explorer');
  const [viewMode, setViewMode] = useState<ExplorerViewMode>('list');
  const [addToPlaylistFileIds, setAddToPlaylistFileIds] = useState<string[] | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY_LIBRARY_VIEW_MODE)
      .then((saved) => {
        if (saved === 'grid' || saved === 'list') {
          setViewMode(saved);
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleViewMode = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setViewMode((prev: ExplorerViewMode) => {
      const next: ExplorerViewMode = prev === 'grid' ? 'list' : 'grid';
      AsyncStorage.setItem(STORAGE_KEY_LIBRARY_VIEW_MODE, next).catch(() => {});
      return next;
    });
  }, []);

  // 모달 상태
  const [viewerFile, setViewerFile] = useState<ExportedFileItem | null>(null);
  const [detailsFile, setDetailsFile] = useState<ExportedFileItem | null>(null);
  const [renamingFile, setRenamingFile] = useState<ExportedFileItem | null>(null);
  const [pairingMediaFile, setPairingMediaFile] = useState<ExportedFileItem | null>(null);
  const [showImportActionSheet, setShowImportActionSheet] = useState(false);
  const [importTargetFolderId, setImportTargetFolderId] = useState<string | null>(null);
  const pendingImportFolderIdRef = useRef<string | null | undefined>(undefined);
  const pendingImportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showSortModal, setShowSortModal] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isFolderCreateModalVisible, setIsFolderCreateModalVisible] = useState(false);
  const [createFolderParentId, setCreateFolderParentId] = useState<string | null>(null);
  const [editingFolder, setEditingFolder] = useState<FolderItem | null>(null);
  const [optionsFolder, setOptionsFolder] = useState<FolderItem | null>(null);
  const [swipedRowId, setSwipedRowId] = useState<string | null>(null);

  // Hook: 계층형 트리 및 정렬/검색/선택 상태
  const {
    sortBy,
    setSortBy,
    searchQuery,
    setSearchQuery,
    showFavoritesOnly,
    setShowFavoritesOnly,
    expandedFolderIds,
    videoThumbnails,
    isSelectMode,
    setIsSelectMode,
    selectedFileIds,
    setSelectedFileIds,
    selectedFolderIds,
    setSelectedFolderIds,
    isMoveModalVisible,
    setIsMoveModalVisible,
    movingFileIds,
    movingFolderIds,
    totalStorageBytes,
    favoriteCount,
    flatNodes,
    chunks,
    isAllExpanded,
    selectedCount,
    toggleAllExpand,
    toggleFolder,
    toggleSelectFile,
    toggleSelectFolder,
    handleToggleSelectAll,
    handleBatchDelete,
    handleOpenMoveForSelected,
    handleOpenMoveSingleFile,
    handleOpenMoveSingleFolder,
    handleConfirmMove,
  } = useLibraryTreeState({
    folders,
    exportedFiles,
    watchHistory,
    onDeleteExportedFile,
    onDeleteExportedFiles,
    onDeleteFolder,
    onMoveItems,
  });

  // Hook: 미디어 파일 가져오기
  const { isImporting, handleImportFiles } = useMediaImporter({
    exportedFiles,
    folders,
    onImportFiles,
    onUpdateExportedFile,
    onImportStart: () => setShowImportActionSheet(false),
  });

  const runPendingImport = useCallback(() => {
    if (pendingImportTimerRef.current) {
      clearTimeout(pendingImportTimerRef.current);
      pendingImportTimerRef.current = null;
    }
    const folderId = pendingImportFolderIdRef.current;
    if (folderId === undefined) return;
    pendingImportFolderIdRef.current = undefined;
    handleImportFiles(folderId);
  }, [handleImportFiles]);

  const queueImportAfterSheetClose = useCallback((folderId: string | null) => {
    pendingImportFolderIdRef.current = folderId;
    setShowImportActionSheet(false);
    if (pendingImportTimerRef.current) clearTimeout(pendingImportTimerRef.current);
    pendingImportTimerRef.current = setTimeout(runPendingImport, 500);
  }, [runPendingImport]);

  useEffect(() => () => {
    if (pendingImportTimerRef.current) clearTimeout(pendingImportTimerRef.current);
  }, []);

  // 미디어 재생 핸들러
  const handlePlayMedia = useCallback((file: ExportedFileItem, specificSubtitle?: ExportedFileItem, startAt?: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    let matchedSubtitle: ExportedFileItem | undefined = specificSubtitle;
    if (!matchedSubtitle && file.pairedSubtitleId) {
      matchedSubtitle = exportedFiles.find((f) => f.id === file.pairedSubtitleId);
      // ⭐️ 유효성 검증: 만약 pairedSubtitleId로 연결된 자막의 파일명이 미디어와 전혀 무관하다면 잘못된 자동연결이므로 해제 및 저장소 자동 치유
      if (matchedSubtitle && !isMatchingSubtitleName(file.fileName, matchedSubtitle.fileName)) {
        matchedSubtitle = undefined;
        onUpdateExportedFile?.({
          ...file,
          pairedSubtitleId: undefined,
          pairedSubtitleUri: undefined,
          pairedSubtitleFormat: undefined,
        });
      }
    }
    if (!matchedSubtitle) {
      matchedSubtitle = findAutoMatchingSubtitle(file.fileName, exportedFiles, file.folderId);
    }

    if (onPlayLocalMedia) {
      onPlayLocalMedia(file, matchedSubtitle, startAt);
    } else {
      Alert.alert('미디어 재생', `'${file.fileName}' 재생`);
    }
  }, [exportedFiles, onPlayLocalMedia, onUpdateExportedFile]);

  const handleSelectPairSubtitle = useCallback((mediaItem: ExportedFileItem, subItem: ExportedFileItem | null) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updated: ExportedFileItem = {
      ...mediaItem,
      pairedSubtitleId: subItem ? subItem.id : undefined,
      pairedSubtitleUri: subItem ? subItem.fileUri : undefined,
      pairedSubtitleFormat: subItem ? (subItem.format === 'smi' ? 'smi' : 'srt') : undefined,
    };
    onUpdateExportedFile?.(updated);
    setPairingMediaFile(null);
    setDetailsFile((prev) => (prev && prev.id === mediaItem.id ? updated : prev));
  }, [onUpdateExportedFile]);

  // 파일 열기 / 뷰어
  const handleOpenFile = useCallback((file: ExportedFileItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const ext = (file.fileName.split('.').pop() || file.format || '').toLowerCase();
    const isSubtitleScript =
      ext === 'srt' ||
      ext === 'smi' ||
      file.format === 'srt' ||
      file.format === 'smi';

    if (isSubtitleScript && onOpenSubtitle) {
      onOpenSubtitle(file);
      return;
    }

    const isSupportedViewer = ['pdf', 'txt', 'csv', 'srt', 'smi', 'vtt'].includes(ext);
    if (isSupportedViewer) {
      setViewerFile(file);
    } else {
      shareExportedFile(file).then((res) => {
        if (!res.success && res.error) {
          Alert.alert(
            '미리보기 미지원',
            `'${file.fileName}' 형식은 인앱 미리보기를 지원하지 않습니다.\n\n해당 형식을 지원하는 다른 앱을 선택해 열어보세요.`
          );
        }
      });
    }
  }, [onOpenSubtitle]);

  const handleShare = useCallback(async (file: ExportedFileItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const res = await shareExportedFile(file);
    if (!res.success && res.error) {
      Alert.alert('알림', res.error);
    }
  }, []);

  const handleCopy = useCallback(async (file: ExportedFileItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const textToCopy = file.content || file.fileName;
    await Clipboard.setStringAsync(textToCopy);
    setCopiedId(file.id);
    setTimeout(() => setCopiedId((curr) => (curr === file.id ? null : curr)), 1800);
  }, []);

  const handleDeleteFile = useCallback((file: ExportedFileItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onDeleteExportedFile?.(file.id);
    if (detailsFile?.id === file.id) {
      setDetailsFile(null);
    }
  }, [onDeleteExportedFile, detailsFile]);

  const handleDeleteFolderWithPrompt = useCallback((folder: FolderItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onDeleteFolder?.(folder.id);
  }, [onDeleteFolder]);

  const handleSubmitRenameFile = useCallback((name: string) => {
    const target = renamingFile;
    if (!target) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    const { base: oldBase, ext } = splitFileName(target.fileName);
    const base = ext && trimmed.toLowerCase().endsWith(ext.toLowerCase())
      ? trimmed.slice(0, trimmed.length - ext.length)
      : trimmed;
    const nextFileName = `${base.trim()}${ext}`;

    setRenamingFile(null);
    if (!base.trim() || nextFileName === target.fileName) return;

    const updated: ExportedFileItem = {
      ...target,
      fileName: nextFileName,
      ...(target.videoTitle === oldBase ? { videoTitle: base.trim() } : {}),
    };
    onUpdateExportedFile?.(updated);
    setDetailsFile((prev) => (prev && prev.id === updated.id ? updated : prev));
    setViewerFile((prev) => (prev && prev.id === updated.id ? updated : prev));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [renamingFile, onUpdateExportedFile]);

  const renamingFileParts = renamingFile ? splitFileName(renamingFile.fileName) : null;

  const selectedMediaIds = useMemo(() => {
    if (selectedFileIds.size === 0) return [];
    return Array.from(selectedFileIds).filter((id) => {
      const f = exportedFiles.find((file) => file.id === id);
      return f && (f.format === 'video' || f.format === 'audio' || f.mediaType === 'video' || f.mediaType === 'audio');
    });
  }, [selectedFileIds, exportedFiles]);

  const totalItemCount = exportedFiles.length + folders.length;
  const isAllSelected = selectedCount === totalItemCount && selectedCount > 0;

  return (
    <View style={styles.screen}>
      {/* 1. 미니멀 순정 헤더 & 세그먼트 & 검색 & 통계 */}
      <LibraryHeader
        activeLibraryTab={activeLibraryTab}
        onSelectTab={(tab) => {
          setActiveLibraryTab(tab);
          if (tab === 'playlists') setIsSelectMode(false);
        }}
        viewMode={viewMode}
        onToggleViewMode={handleToggleViewMode}
        fileCount={exportedFiles.length}
        folderCount={folders.length}
        playlistCount={localPlaylists.length + (favoriteCount > 0 ? 1 : 0)}
        totalStorageBytes={totalStorageBytes}
        favoriteCount={favoriteCount}
        showFavoritesOnly={showFavoritesOnly}
        onToggleFavoritesOnly={() => setShowFavoritesOnly((prev) => !prev)}
        isSelectMode={isSelectMode}
        onToggleSelectMode={() => {
          setIsSelectMode((prev) => !prev);
          setSelectedFileIds(new Set());
          setSelectedFolderIds(new Set());
          setSwipedRowId(null);
        }}
        onCreateFolderPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setCreateFolderParentId(null);
          setIsFolderCreateModalVisible(true);
        }}
        onAddFilePress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setImportTargetFolderId(null);
          setShowImportActionSheet(true);
        }}
        onOpenSortModal={() => setShowSortModal(true)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      {/* 2. 탭 본문 분기: 플레이리스트 vs 탐색기 */}
      {activeLibraryTab === 'playlists' ? (
        <LibraryPlaylistsView
          exportedFiles={exportedFiles}
          folders={folders}
          playlists={localPlaylists}
          currentVideo={currentVideo}
          localQueue={localQueue}
          onPlayMedia={handlePlayMedia}
          onPlayPlaylistQueue={onPlayPlaylistQueue}
          onCreatePlaylist={onCreatePlaylist || (async () => null)}
          onUpdatePlaylist={onUpdatePlaylist || (async () => {})}
          onDeletePlaylist={onDeletePlaylist || (async () => {})}
          onRemoveFileFromPlaylist={onRemoveFileFromPlaylist || (async () => {})}
          onReorderPlaylistFiles={onReorderPlaylistFiles || (async () => {})}
        />
      ) : (
        <>
          {/* 가져오는 중 인디케이터 배너 */}
          {isImporting && (
            <View style={styles.importingBanner}>
              <ActivityIndicator size="small" color={colors.textSecondary} style={{ marginRight: 8 }} />
              <Text style={styles.importingBannerText}>iCloud / 내 iPhone에서 파일을 가져오는 중...</Text>
            </View>
          )}

          {/* 3. 메인 계층형 트리 탐색기 본문 */}
          <LibraryExplorerTreeView
            chunks={chunks}
            flatNodes={flatNodes}
            folders={folders}
            exportedFiles={exportedFiles}
            totalStorageBytes={totalStorageBytes}
            viewMode={viewMode}
            searchQuery={searchQuery}
            expandedFolderIds={expandedFolderIds}
            selectedFolderIds={selectedFolderIds}
            selectedFileIds={selectedFileIds}
            isSelectMode={isSelectMode}
            swipedRowId={swipedRowId}
            videoThumbnails={videoThumbnails}
            onSetSwipedRowId={setSwipedRowId}
            onResetSearch={() => setSearchQuery('')}
            onCreateFolderPress={() => {
              setCreateFolderParentId(null);
              setIsFolderCreateModalVisible(true);
            }}
            onImportPress={() => {
              setImportTargetFolderId(null);
              setShowImportActionSheet(true);
            }}
            onToggleSelectFolder={toggleSelectFolder}
            onToggleSelectFile={toggleSelectFile}
            onToggleFolder={toggleFolder}
            onOptionsFolder={(folder) => setOptionsFolder(folder)}
            onDeleteFolder={(folder) => handleDeleteFolderWithPrompt(folder)}
            onAddFilesToFolder={(folderId) => {
              setImportTargetFolderId(folderId);
              setShowImportActionSheet(true);
            }}
            onOpenFile={handleOpenFile}
            onDetailsFile={(file) => setDetailsFile(file)}
            onDeleteFile={handleDeleteFile}
          />

          {/* 4. 다중 선택 플로팅 액션 바 */}
          {isSelectMode && (
            <View style={styles.batchActionBar}>
              {/* 좌측: 전체/해제 토글 및 선택 개수 뱃지 */}
              <View style={styles.batchActionLeftGroup}>
                <TouchableOpacity
                  style={styles.batchSelectAllBtn}
                  onPress={handleToggleSelectAll}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                >
                  <Ionicons
                    name={isAllSelected ? 'checkbox' : 'checkbox-outline'}
                    size={16}
                    color={colors.primary}
                  />
                  <Text style={styles.batchSelectAllText} numberOfLines={1}>
                    {isAllSelected ? '해제' : '전체'}
                  </Text>
                </TouchableOpacity>

                <View style={styles.batchCountBadge}>
                  <Text style={styles.batchCountBadgeText}>{selectedCount}개</Text>
                </View>
              </View>

              {/* 우측: 액션 버튼 그룹 (이동, 재생목록, 삭제) */}
              <View style={styles.batchActionButtonsRow}>
                <TouchableOpacity
                  style={[styles.batchActionBtn, selectedCount === 0 && styles.batchActionBtnDisabled]}
                  onPress={handleOpenMoveForSelected}
                  disabled={selectedCount === 0}
                  activeOpacity={0.8}
                  hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                >
                  <Ionicons name="arrow-redo-outline" size={15} color={colors.textPrimary} />
                  <Text style={styles.batchActionBtnText} numberOfLines={1}>이동</Text>
                </TouchableOpacity>

                {selectedMediaIds.length > 0 && (
                  <TouchableOpacity
                    style={styles.batchActionBtn}
                    onPress={() => setAddToPlaylistFileIds(selectedMediaIds)}
                    activeOpacity={0.8}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                  >
                    <Ionicons name="musical-notes-outline" size={15} color={colors.textPrimary} />
                    <Text style={styles.batchActionBtnText} numberOfLines={1}>재생목록</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={[
                    styles.batchActionBtn,
                    styles.batchActionBtnDanger,
                    selectedCount === 0 && styles.batchActionBtnDisabled,
                  ]}
                  onPress={handleBatchDelete}
                  disabled={selectedCount === 0}
                  activeOpacity={0.8}
                  hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                >
                  <Ionicons name="trash-outline" size={15} color={isDark ? '#f87171' : '#dc2626'} />
                  <Text style={styles.batchActionBtnDangerText} numberOfLines={1}>삭제</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </>
      )}

      {/* 5. 보관함 모달 세트 (새폴더, 이름변경, 옵션, 이동, 상세, 정렬, 뷰어, 서버, 가져오기, 자막연결, 재생목록담기) */}
      <LibraryModals
        isFolderCreateModalVisible={isFolderCreateModalVisible}
        createFolderParentId={createFolderParentId}
        onCloseFolderCreateModal={() => setIsFolderCreateModalVisible(false)}
        onCreateFolder={onCreateFolder}
        editingFolder={editingFolder}
        onCloseEditingFolder={() => setEditingFolder(null)}
        onUpdateFolder={onUpdateFolder}
        renamingFile={renamingFile}
        renamingFileParts={renamingFileParts}
        onCloseRenamingFile={() => setRenamingFile(null)}
        onSubmitRenameFile={handleSubmitRenameFile}
        optionsFolder={optionsFolder}
        optionsFolderChildCount={
          optionsFolder
            ? ((flatNodes.find((n) => n.id === optionsFolder.id && n.type === 'folder') as any)?.childFolderCount || 0) +
              ((flatNodes.find((n) => n.id === optionsFolder.id && n.type === 'folder') as any)?.childFileCount || 0)
            : 0
        }
        onCloseOptionsFolder={() => setOptionsFolder(null)}
        onRenameFolderFromOptions={(folder) => setEditingFolder(folder)}
        onNewSubFolderFromOptions={(folder) => {
          setCreateFolderParentId(folder.id);
          setIsFolderCreateModalVisible(true);
        }}
        onMoveFolderFromOptions={(folder) => handleOpenMoveSingleFolder(folder)}
        onAddFilesFromOptions={(folder) => {
          setImportTargetFolderId(folder.id);
          setShowImportActionSheet(true);
        }}
        onDeleteFolderFromOptions={(folder) => onDeleteFolder?.(folder.id)}
        isMoveModalVisible={isMoveModalVisible}
        folders={folders}
        movingFileIds={movingFileIds}
        movingFolderIds={movingFolderIds}
        onCloseMoveModal={() => setIsMoveModalVisible(false)}
        onConfirmMove={handleConfirmMove}
        detailsFile={detailsFile}
        copiedId={copiedId}
        onCloseDetailsFile={() => setDetailsFile(null)}
        onDeleteFile={handleDeleteFile}
        onShareFile={handleShare}
        onCopyFile={handleCopy}
        onRenameFileClick={(file) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setRenamingFile(file);
        }}
        onMoveSingleFile={(file) => handleOpenMoveSingleFile(file)}
        onOpenFile={handleOpenFile}
        onPlayMedia={handlePlayMedia}
        onToggleFavoriteFile={onToggleFavoriteFile}
        setDetailsFile={setDetailsFile}
        onAddToPlaylistClick={(file) => setAddToPlaylistFileIds([file.id])}
        onPairSubtitleClick={(mediaFile) => {
          setPairingMediaFile(mediaFile);
          setDetailsFile(null);
        }}
        onUnpairSubtitleClick={(mediaFile) => handleSelectPairSubtitle(mediaFile, null)}
        watchHistory={watchHistory}
        bookmarks={bookmarks}
        trackmarks={trackmarks}
        exportedFiles={exportedFiles}
        videoThumbnails={videoThumbnails}
        showSortModal={showSortModal}
        sortBy={sortBy}
        onCloseSortModal={() => setShowSortModal(false)}
        onSelectSortBy={(opt) => setSortBy(opt)}
        onToggleAllExpand={toggleAllExpand}
        isAllExpanded={isAllExpanded}
        viewerFile={viewerFile}
        onCloseViewerFile={() => setViewerFile(null)}
        onUpdateViewerFile={(updated) => {
          onUpdateExportedFile?.(updated);
          setViewerFile(updated);
        }}
        showImportActionSheet={showImportActionSheet}
        importTargetFolderId={importTargetFolderId}
        onCloseImportActionSheet={() => setShowImportActionSheet(false)}
        onSelectIndividualFile={() => queueImportAfterSheetClose(importTargetFolderId)}
        runPendingImport={runPendingImport}
        pairingMediaFile={pairingMediaFile}
        onClosePairingMediaFile={() => setPairingMediaFile(null)}
        onSelectPairSubtitle={handleSelectPairSubtitle}
        addToPlaylistFileIds={addToPlaylistFileIds}
        localPlaylists={localPlaylists}
        onCloseAddToPlaylist={() => setAddToPlaylistFileIds(null)}
        onAddFilesToPlaylist={onAddFilesToPlaylist}
        onCreatePlaylist={onCreatePlaylist}
        onClearSelection={() => {
          if (isSelectMode) {
            setIsSelectMode(false);
            setSelectedFileIds(new Set());
            setSelectedFolderIds(new Set());
          }
        }}
      />
    </View>
  );
});

LibraryScreen.displayName = 'LibraryScreen';
